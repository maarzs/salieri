export function extractText(value: string, kind: 'links' | 'emails'): string {
  const input = value.slice(0, 12000);
  const seen = new Set<string>();
  const found: string[] = [];
  const add = (item: string) => {
    const key = kind === 'emails' ? item.toLowerCase() : item;
    if (!seen.has(key)) {
      seen.add(key);
      found.push(item);
    }
  };

  // Count unmatched closing punctuation once, even for long pasted strings.
  const trimLink=(raw:string)=>{
    let parens=0,brackets=0;
    for(const c of raw){
      if(c==='(') parens++;
      if(c===')') parens--;
      if(c==='[') brackets++;
      if(c===']') brackets--;
    }
    let end=raw.length;
    while(end){
      const last=raw[end-1];
      if(last===')' && parens<0) parens++;
      else if(last===']' && brackets<0) brackets++;
      else if(!'.,;:!?'.includes(last)) break;
      end--;
    }
    return raw.slice(0,end);
  };

  const urlPattern=/\b[a-z][a-z\d+.-]{0,20}:\/\/[^\s<>"'‘’“”`]+/gi;
  if(kind==='links'){
    for(const [raw] of input.matchAll(urlPattern)){
      if(!/^https?:\/\//i.test(raw))continue;
      const cleaned=trimLink(raw);
      try{if(new URL(cleaned).hostname)add(cleaned);}catch{/* Ignore incomplete URLs. */}
    }
  }else{
    const plain=input.replace(urlPattern,' ');
    const emailPattern=/(?:^|[^\w.+%-])([\w.+%-]{1,64}@[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?)+)(?![\w-])/gi;
    for(const [,email] of plain.matchAll(emailPattern)){
      if(!email.startsWith('.')&&!email.includes('..')&&!email.includes('.@'))add(email);
    }
  }
  return found.join('\n');
}
