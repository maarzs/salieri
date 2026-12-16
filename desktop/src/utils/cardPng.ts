// SillyTavern V2 cards store UTF-8 JSON as base64 in a PNG tEXt chunk.
const ascii = new TextDecoder('ascii');
const utf8 = new TextEncoder();
const signature = [137,80,78,71,13,10,26,10];
const maxText = 128 * 1024;

function crc32(bytes:Uint8Array) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i=0;i<8;i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ -1) >>> 0;
}

function* chunks(bytes:Uint8Array) {
  if (bytes.length > 8*1024*1024 || signature.some((b,i)=>bytes[i]!==b))
    throw new Error('Choose a PNG under 8 MB.');
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  let pos = 8;
  while(pos+12 <= bytes.length) {
    const end = pos + 12 + view.getUint32(pos);
    if (end > bytes.length) break;
    const type = ascii.decode(bytes.subarray(pos+4,pos+8));
    if(pos===8 && (type!=='IHDR' || end-pos!==25)) throw new Error('Missing PNG header.');
    const data = bytes.subarray(pos+8,end-4);
    const key = ['tEXt','iTXt','zTXt'].includes(type)
      ? ascii.decode(data.subarray(0,6)).toLowerCase() : '';
    const card = key==='chara\0' || key.startsWith('ccv3\0');
    if(card && (data.length>180000 || view.getUint32(end-4)!==crc32(bytes.subarray(pos+4,end-4))))
      throw new Error('Damaged or oversized card metadata.');
    yield {pos,end,type,data,card,key};
    if(type==='IEND' && !data.length) return;
    pos=end;
  }
  throw new Error('Incomplete PNG file.');
}

export function readCardPng(bytes:Uint8Array):string {
  let json = '';
  for (const {type,key,data} of chunks(bytes)) {
    if (type!=='tEXt' || key!=='chara\0') continue;
    const raw=atob(ascii.decode(data.subarray(6)));
    if(raw.length>maxText) throw new Error('Card exceeds 128 KB.');
    json=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(raw,c=>c.charCodeAt(0)));
  }
  if(!json) throw new Error('This PNG has no V2 character card. Try a JSON export.');
  return json;
}

export function writeCardPng(bytes:Uint8Array,json:string) {
  const raw=utf8.encode(json);
  if(raw.length>maxText) throw new Error('Card exceeds 128 KB.');
  let binary='';
  for(let i=0;i<raw.length;i+=8192) binary+=String.fromCharCode(...raw.subarray(i,i+8192));
  const payload = utf8.encode('tEXtchara\0'+btoa(binary));
  const chunk = new Uint8Array(payload.length+8);
  const view = new DataView(chunk.buffer);
  view.setUint32(0,payload.length-4);
  chunk.set(payload,4);
  view.setUint32(payload.length+4,crc32(payload));
  const out=new Uint8Array(bytes.length+chunk.length);
  out.set(signature);
  let offset=8;
  for (const {pos,end,type,card} of chunks(bytes)){
    if(card) continue;
    if(type==='IEND'){out.set(chunk,offset); offset+=chunk.length;}
    out.set(bytes.subarray(pos,end),offset);
    offset+=end-pos;
  }
  return out.slice(0,offset);
}
