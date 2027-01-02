import './phrasing.js';
import './wave.js';
export const rate=24000;
export const packWave=globalThis.packWave;

export function decodePCM(str) {
  const bytes=Uint8Array.from(atob(str), c=>c.charCodeAt(0));
  const data=new DataView(bytes.buffer);
  return Float32Array.from({length:bytes.length/2},(_,i)=>data.getInt16(i*2,true)/32768);
}
export function encodePCM(x) {
  const data=globalThis.packWave(x,rate).subarray(44);
  let out='';
  for(let i=0;i<data.length;i+=8192) out+=String.fromCharCode(...data.subarray(i,i+8192));
  return btoa(out);
}
export function sampleBank(x) {
  const start=x.findIndex(v=>Math.abs(v)>.018);
  let end=x.length;
  while(end>0&&Math.abs(x[end-1])<.018)end--;
  if(start<0 || end-start<1200) throw Error('Choose a clearer recording with at least 50 ms of sound.');
  const n=Math.min(10, Math.max(1,Math.round((end-start)/(rate*.16))));
  const parts=[];
  for(let i=0;i<n;i++) {
    const at=start+Math.floor(i*(end-start)/n);
    const slice=x.subarray(at,at+Math.ceil((end-start)/n));
    if(slice.some(v=>Math.abs(v)>.03))parts.push(slice);
  }
  if(!parts.length)throw Error('The sample is too quiet.');
  return Array.from({length:10},(_,i)=>parts[i%parts.length]);
}
const mix=(a,b,t)=>a+(b-a)*t;
const pi=Math.PI;
const sine=p=>Math.sin(2*pi*p);
// A separate buffer for each utterance makes A/B playback and the WAV export identical.
export function render(text, p, male, bank=[]) {
  // Preserve each selected seed and timbre. The two Puff performers phrase
  // the same words differently in both the app and the Voice Studio.
  const events=globalThis.planChatter(text,p.source==='puff'
    ? {...p, delivery:male?'conductor':'scientist'} : p);
  const last=events.at(-1);
  const pcm=new Float32Array(Math.ceil(((last?last.at+last.duration:0)+.08)*rate));
  const tone=p.tone/100, soft=p.soft/100;
  const filter=1-Math.exp(-2*pi*(1150+tone*6300)/rate);
  for(const e of events) {
    const sample=bank[e.unit];
    const offset=Math.round((e.at+.025)*rate);
    const ratio=2**((p.pitch+e.accent*p.swing/100)/12);
    const puff=p.source==='puff';
    const limit=Math.floor(e.duration*rate);
    const n=puff ? limit : Math.min(limit,Math.floor((sample.length-1)/(ratio*2**(Math.abs(e.bend)*p.swing/2400))));
    e.length=n/rate;
    let pos=0, phase=0, power=0, low=0;
    // Attack and release stay proportional for short syllables.
    const attack=.055+.32*soft, release=.11+.45*soft;
    for(let i=0;i<n;i++) {
      const t=i/n;
      const step=ratio*2**((t-.5)*e.bend*p.swing/1200);
      let v;
      if(puff) {
        // A rounded pulse with two moving resonances. No stored note sequence.
        phase+=(male?224:321)*step*(1-.032*Math.cos(2*pi*t))/rate;
        const color=(e.unit%5)/4;
        const mouth=Math.sin(pi*t);
        v=sine(phase)*.63 + sine(2*phase)*(.22+.27*(1-color)*mouth)
          + sine(3*phase+.02)*(.15+.25*color*mouth)
          + tone*mouth*(.14*sine(4*phase)+.09*sine(5*phase));
      } else {
        const j=Math.floor(pos);
        v=mix(sample[j],sample[j+1],pos-j);
        pos+=step;
      }
      low+=filter*(v-low);
      const env=Math.sin(.5*pi*Math.min(1,t/attack,(1-t)/release))**2;
      pcm[offset+i]=low*env;
      power+=pcm[offset+i]**2;
    }
    const gain=e.gain*Math.min(5,.186/Math.max(.001,Math.sqrt(power/n)));
    for(let i=0;i<n;i++)pcm[offset+i]=.86*Math.tanh(pcm[offset+i]*gain);
  }
  return {pcm,events};
}
