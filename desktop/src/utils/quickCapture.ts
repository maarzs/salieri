// Ctrl+K opens a draft for review. Only consume an unambiguous trailing date.
type Capture={kind:'Tasks'|'Notes'|'Reminders'; title:string; day?:string};
const pad=(n:number)=>String(n).padStart(2,'0');
const civil=(d:Date)=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
const stamp=(d:Date)=>civil(d)+'T'+pad(d.getHours())+':'+pad(d.getMinutes());

export function parseQuickCapture(input:string,now=new Date()):Capture|null{
  const capture=input.trim().match(/^(task|note|remind(?:er)?|tugas|catat|ingatkan)[:\s]+(.+)$/i);
  if(!capture)return null;
  let title=capture[2].trim();
  if(!title)return null;
  if(/^(note|catat)$/i.test(capture[1]))return {kind:'Notes',title};
  const task=/^(task|tugas)$/i.test(capture[1]);
  const draft:Capture={kind:task?'Tasks':'Reminders',title};
  if(!task){
    // Accept the same everyday phrasing whichever side of the time the topic is on.
    const topic=title.replace(/^(?:me(?:\s+to)?|saya(?:\s+untuk)?)\s+/i,'');
    draft.title=topic;
    const first=/^((?:(?:today|tomorrow|hari ini|besok)\s+)?(?:at|jam|pukul)\s+\d{1,2}(?::\d\d)?(?:\s*(?:am|pm))?|(?:in|dalam)\s+\d{1,4}\s*(?:minutes?|mins?|menit|hours?|jam))\s+(?:to|about|untuk)\s+(.+)$/i.exec(topic);
    title=first ? first[2]+' '+first[1] : topic;
  }
  if(task){
    const match=/^(.+?)\s+(today|tomorrow|hari ini|besok|\d{4}-\d\d-\d\d)$/i.exec(title);
    if(!match)return draft;
    const day=new Date(now);
    day.setHours(12,0,0,0);
    if(/^\d/.test(match[2])){
      const [y,m,d]=match[2].split('-').map(Number);
      day.setFullYear(y,m-1,d);
      if(civil(day)!==match[2])return draft;
    }else if(/^(tomorrow|besok)$/i.test(match[2]))day.setDate(day.getDate()+1);
    return {...draft,title:match[1],day:civil(day)};
  }
  const delay=/^(.+?)\s+(?:in|dalam)\s+(\d{1,4})\s*(minutes?|mins?|menit|hours?|jam)$/i.exec(title);
  if(delay){
    const minutes=Number(delay[2])*(/^(hours?|jam)$/i.test(delay[3])?60:1);
    if(minutes<1 || minutes>10080)return draft;
    const when=new Date(Math.ceil(now.getTime()/60000)*60000+minutes*60000);
    return {...draft,title:delay[1],day:stamp(when)};
  }
  const at=/^(.+?)\s+(?:(today|tomorrow|hari ini|besok)\s+)?(?:at|jam|pukul)\s+(\d{1,2})(?::(\d\d))?\s*(am|pm)?$/i.exec(title);
  // An unsupported day must stay in the draft instead of silently choosing today.
  if(!at || /\b(?:yesterday|kemarin|lusa|next|monday|tuesday|wednesday|thursday|friday|saturday|sunday|senin|selasa|rabu|kamis|jum['’]?at|sabtu|minggu|\d{4}-\d\d-\d\d)$/i.test(at[1]))return draft;
  const [,topic,day,h,m,period]=at;
  let hours=Number(h);
  const minutes=Number(m??0);
  if(minutes>59 || hours>23)return draft;
  if(period){
    if(!hours || hours>12)return draft;
    hours=hours%12+(period.toLowerCase()==='pm'?12:0);
  }
  const when=new Date(now);
  if(day && /^(tomorrow|besok)$/i.test(day))when.setDate(when.getDate()+1);
  when.setHours(hours,minutes,0,0);
  if(!day && when<=now)when.setDate(when.getDate()+1);
  if(when<=now || when.getHours()!==hours || when.getMinutes()!==minutes)return draft;
  return {...draft,title:topic,day:stamp(when)};
}
