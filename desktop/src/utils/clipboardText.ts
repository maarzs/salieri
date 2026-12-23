
function normalizeLines(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+$/gm, '');
}

function collapseBlankLines(text: string): string {
  return text.replace(/\n{3,}/g, '\n\n');
}

export function cleanText(text: string): string {
  if (!text) return '';
  const normalized = normalizeLines(text);
  const collapsed = collapseBlankLines(normalized);
  return collapsed.replace(/^\n+|\n+$/g, '');
}

const FENCE_RE = /^\s*(?:```|~~~)/;
const HEADING_RE = /^\s{0,3}#{1,6}(?:\s|$)/;
const BULLET_RE = /^\s*(?:[-*+]\s+|\u2022\s+)/;
const NUMBERED_RE = /^\s*(?:\d+[.)]|[a-zA-Z][.)]|[ivxlcdmIVXLCDM]+[.)])\s+/;
const HARD_BREAK_RE = /(?: {2}|\\)$/;

function isStructuralLine(line: string): boolean {
  return (
    /^\s*>/.test(line) ||
    HEADING_RE.test(line) ||
    BULLET_RE.test(line) ||
    NUMBERED_RE.test(line)
  );
}

/** Keep structural lines, Markdown hard breaks and code blocks separate. */
export function unwrapText(text:string):string{
  const lines=text.replace(/\r\n?/g,'\n').split('\n');
  const out:string[]=[];
  let fence='',join=false;
  for(const raw of lines){
    const marker=raw.trimStart().match(FENCE_RE)?.[0]?.trimStart().charAt(0);
    if(fence || marker){
      if(!fence) fence=marker!;
      else if(fence===marker) fence='';
      out.push(raw);
      join=false;
      continue;
    }
    const line=raw.trimEnd();
    if(!line){
      if(out.length && out[out.length-1]) out.push('');
      join=false;
    }else if(isStructuralLine(line)){
      out.push(line);
      join=false;
    }else{
      if(join) out[out.length-1]+=' '+line.trimStart();
      else out.push(line);
      join=!HARD_BREAK_RE.test(raw);
    }
  }
  if(out[out.length-1]==='') out.pop();
  return out.join('\n');
}

const segments=new Intl.Segmenter(undefined,{granularity:'word'});
export function wordCount(text:string){
  let words=0;
  for(const part of segments.segment(text)) if(part.isWordLike) words++;
  return words;
}
