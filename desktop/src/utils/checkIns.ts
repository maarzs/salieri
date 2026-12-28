export type CheckIn={id:string;topic:string;due:number};

const MAX_TOPIC=140;
const MAX_ENTRIES=8;
const STALE_MS=7*86400000;
const MINUTE=60000;
const DAY=86400000;
const DEFAULT_HOUR=17;
const DEFAULT_MINUTE=0;

function cleanTopic(raw:string):string {
  return raw.replace(/[.!?,;:]+$/,'').replace(/\s+/g,' ').trim();
}

function parseTimeOfDay(text:string):{hour:number;minute:number}|null {
  const m=text.match(/^(?:tomorrow|besok) (?:at|jam) (\d{1,2})(?:[:.](\d{2}))?(?: ?([ap])\.?m\.?)?$/i);
  if (!m) return null;
  let hour=Number(m[1]);
  const minute=m[2]!==undefined?Number(m[2]):0;
  const meridiem=m[3];
  if (!Number.isInteger(hour)||!Number.isInteger(minute)||minute<0||minute>59) return null;
  if (meridiem) {
    if (hour<1||hour>12) return null;
    const isPm=meridiem.toLowerCase()==='p';
    hour=(hour%12)+(isPm?12:0);
  } else if (hour<0||hour>23) {
    return null;
  }
  return {hour,minute};
}

// Only a direct request with an explicit date or delay creates a local record.
// Ordinary reminders stay on the backend, even in Local Only mode.
const delay=/^(?:in|dalam) \d{1,4} (?:minutes?|mins?|hours?|menit|jam)$/i;

function requestBody(text:string){
  return text.normalize('NFKC').trim().replace(/\s+/g,' ').replace(/[.?!]+$/,'')
    .match(/^(?:(?:please|tolong) )?(?:ask me|check in with me|follow up with me|tanya(?:kan)? aku)(?: again| lagi)? (.+)$/i)?.[1];
}

// Keep malformed attempts at the local command off the chat socket, including
// the topic-first form. An ordinary question without a schedule is still chat.
export function isCheckInRequest(text:string){
  const body=requestBody(text);
  return !!body && /^(?:(?:about|tentang|soal) .+ )?(?:(?:tomorrow|besok)\b|(?:in|dalam) [+-]?\d)/i.test(body);
}

export function parseCheckIn(text:string,now:number):CheckIn|null{
  if(!Number.isFinite(now)||text.length>350)return null;
  const request=requestBody(text);
  if(!request)return null;
  const parts=request.match(/^(?:(.+?) )?(?:about|tentang|soal) (.+)$/i);
  if(!parts)return null;
  let when=parts[1],topic=cleanTopic(parts[2]);
  if(!when){
    const tail=topic.match(/^(.+) ((?:tomorrow|besok|in|dalam)\b.*)$/i);
    if(!tail)return null;
    topic=cleanTopic(tail[1]);
    when=tail[2];
  }
  if(!topic||topic.length>MAX_TOPIC)return null;
  let due:number;
  if(/^(?:tomorrow|besok)(?: |$)/i.test(when)){
    const date=new Date(now);
    const clock=when.includes(' ')?parseTimeOfDay(when):{hour:DEFAULT_HOUR,minute:DEFAULT_MINUTE};
    if(!clock)return null;
    date.setDate(date.getDate()+1);
    date.setHours(clock.hour,clock.minute,0,0);
    if(date.getHours()!==clock.hour||date.getMinutes()!==clock.minute)return null;
    due=date.getTime();
  }else{
    if(!delay.test(when))return null;
    const [,count,unit]=when.split(' ');
    due=now+Number(count)*MINUTE*(/^(hours?|jam)$/i.test(unit)?60:1);
  }
  if(!Number.isFinite(due)||due<=now||due-now>STALE_MS)return null;
  return {id:due+'-'+topic.toLowerCase(),topic,due};
}

export function readCheckIns(raw:string|null,now:number):CheckIn[] {
  if (typeof raw!=='string'||!raw.trim()||!Number.isFinite(now)) return [];
  let parsed:unknown;
  try { parsed=JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  const seenIds=new Set<string>();
  const seenTopics=new Set<string>();
  const out:CheckIn[]=[];
  for (const item of parsed) {
    if (!item||typeof item!=='object') continue;
    const rec=item as Record<string,unknown>;
    const id=rec.id, topic=rec.topic, due=rec.due;
    if (typeof id!=='string'||!id.trim()) continue;
    if (typeof topic!=='string'||!topic.trim()) continue;
    if (typeof due!=='number'||!Number.isFinite(due)||due<=0) continue;
    if (due-now>STALE_MS||now-due>=7*DAY) continue;
    const cleanT=cleanTopic(topic).slice(0,MAX_TOPIC);
    if (!cleanT) continue;
    if (seenIds.has(id)) continue;
    const key=cleanT.toLowerCase()+'|'+due;
    if (seenTopics.has(key)) continue;
    seenIds.add(id);
    seenTopics.add(key);
    out.push({id,topic:cleanT,due});
    if (out.length>=MAX_ENTRIES) break;
  }
  return out;
}

// Optional recognition is deliberately narrow. Only personal statements with
// an unambiguous tomorrow and a known milestone qualify, never a transcript.
export function milestone(text:string){
  const match=text.trim().match(/^(?:i have|i['’]ve got|i have got) (?:an?|my) ((?:job |final |school |college |driving )?(?:interview|exam|date|test|presentation|audition|appointment|competition)) tomorrow[.!]*$/i);
  if(match)return 'my '+match[1];
  const id=text.trim().match(/^(?:besok )?(?:aku|saya) (?:ada|punya) (wawancara|ujian|presentasi|kencan)(?: besok)?[.!]*$/i);
  if(id&&/^besok | besok[.!]*$/i.test(text.trim()))return id[1];
  return '';
}
