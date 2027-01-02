export type QuickTimerResult = {seconds:number;label:string};

const MAX_SECONDS = 86400;
const MAX_LABEL_LENGTH = 80;

const UNITS: Record<string, number> = {
  h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600,
  jam: 3600,
  m: 60, min: 60, mins: 60, minute: 60, minutes: 60,
  menit: 60,
  s: 1, sec: 1, secs: 1, second: 1, seconds: 1,
  detik: 1,
};

function parseColonDuration(text: string): number | null {
  const match = text.match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  if (match[3] === undefined) {
    const minutes = Number(match[1]);
    const seconds = Number(match[2]);
    if (seconds > 59 || minutes > 1440) return null;
    return minutes * 60 + seconds;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  if (minutes > 59 || seconds > 59 || hours > 24) return null;
  return hours * 3600 + minutes * 60 + seconds;
}

export function parseQuickTimer(input:string): QuickTimerResult | null {
  if(typeof input!=='string'||input.length>160)return null;
  let text=input.trim().replace(/\s+/g,' ');
  // Allow only complete command prefixes. "Remind me in" and ordinary
  // sentences about time must never produce a quick-start option.
  text=text.replace(/^(?:(?:can|could|would) you )?(?:(?:please|tolong) )?(?:(?:set|start|begin|buatkan|buat|atur|mulai|pasang) (?:a |the )?)?(?:(?:timer|countdown) (?:for |selama )?)?(?=\d)/i,'');
  let seconds=0;
  const colon=text.match(/^(\d+:\d{2}(?::\d{2})?)(?=\s|$)/);
  if(colon){
    seconds=parseColonDuration(colon[1])??0;
    text=text.slice(colon[0].length).trim();
  }else{
    let prev=Infinity;
    while(/^\d/.test(text)){
      const pair=text.match(/^(\d+)\s*([a-z]+)(?=\d|\s|$)/i);
      if(!pair)return null;
      const unit=UNITS[pair[2].toLowerCase()];
      if(!Number.isFinite(unit)||unit>=prev)return null;
      seconds+=Number(pair[1])*unit;
      prev=unit;
      text=text.slice(pair[0].length).trim();
      if(/^(and|dan)\b/i.test(text)){
        if(!/^(and|dan) \d/i.test(text))return null;
        text=text.slice(4);
      }
    }
  }
  if(!Number.isSafeInteger(seconds)||seconds<=0||seconds>MAX_SECONDS)return null;
  text=text.replace(/^(?:timer|countdown)(?: |$)/i,'');
  if(/^(?:for|untuk|and|dan)$/i.test(text))return null;
  text=text.replace(/^(?:for|untuk) /i,'');
  if(text.length>MAX_LABEL_LENGTH || /^[+\-.:]?\d/.test(text))return null;
  return {seconds,label:text};
}
