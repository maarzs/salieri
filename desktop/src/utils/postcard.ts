// Wrap once for both the preview and the exported image. Measure rendered
// widths rather than guessing line lengths from a character count.
export function wrapCaption(text:string,maxWidth:number,measure:(s:string)=>number,maxLines=2){
  if(!(maxWidth>0) || !(maxLines>=1))return [];
  const chars=Array.from(text.replace(/\r\n?/g,'\n'));
  const visible=chars.length>200 ? chars.slice(0,199).join('')+'…' : chars.join('');
  const lines:string[]=[];
  for(const paragraph of visible.split('\n')){
    let line='';
    for(const word of paragraph.trim().split(/\s+/)){
      const next=line?line+' '+word:word;
      if(measure(next)<=maxWidth){line=next;continue;}
      if(line)lines.push(line);
      line='';
      for(const cp of word){
        if(measure(line+cp)>maxWidth){
          if(line)lines.push(line);
          line='';
        }
        if(measure(cp)<=maxWidth)line+=cp;
      }
    }
    lines.push(line);
  }
  if(lines.length<=maxLines)return lines;
  const kept=lines.slice(0,maxLines);
  const last=Array.from(kept.pop()??'');
  while(last.length && measure(last.join('')+'…')>maxWidth)last.pop();
  kept.push(measure('…')<=maxWidth?last.join('').trimEnd()+'…':'');
  return kept;
}

/** Format a local calendar date as YYYY-MM-DD. */
function localDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Reduce an optional character name to a short Windows-safe fragment. */
function safeCharacterName(name: string): string {
  const cleaned = (typeof name === 'string' ? name : '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');
  if (!cleaned) return '';
  const words = cleaned.split(' ').filter(Boolean);
  const first = words[0] ?? '';
  const fragment = first.replace(/[^\p{L}\p{N}_-]/gu, '');
  const short = Array.from(fragment).slice(0, 24).join('');
  return short.replace(/^[. ]+|[. ]+$/g, '');
}

/**
 * Build a Windows-safe .png filename for a saved postcard.
 * Format: YYYY-MM-DD-Salieri-<short-name>.png or YYYY-MM-DD-Salieri.png
 */
export function postcardName(name: string, date: Date): string {
  const valid = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const stamp = localDate(valid);
  const character = safeCharacterName(name);
  return character ? `${stamp}-Salieri-${character}.png` : `${stamp}-Salieri.png`;
}
