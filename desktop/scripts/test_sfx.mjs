// Render the real interaction sounds without opening an output or recording device.
import {chromium} from 'playwright';
import ts from 'typescript';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';

const source=fs.readFileSync(new URL('../src/utils/sfx.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}});
const browser=await chromium.launch({headless:true,channel:process.platform==='win32'?'msedge':undefined});
const rate=24000;
const cues=['lift','land','pat','poke','open','pack','sip','bite','ball','read','step'];
try{
  const page=await browser.newPage();
  const frames=await page.evaluate(async({outputText,cues,rate})=>{
    const result=[];
    for(const cue of cues){
      const offline=new OfflineAudioContext(1,rate*.55,rate);
      // OfflineAudioContext only starts after all sources have been scheduled.
      const src='class AudioContext {constructor(){return new Proxy(offline,{get(o,k){'+
        'if(k==="state")return "running";const v=o[k];return typeof v==="function"?v.bind(o):v;}})}}\n';
      window.offline=offline;
      const url=URL.createObjectURL(new Blob([src,outputText],{type:'text/javascript'}));
      const fx=await import(url);
      URL.revokeObjectURL(url);
      fx.setSfxVolume(1);
      fx.playCue(cue);
      const audio=await offline.startRendering();
      result.push(Array.from(audio.getChannelData(0),n=>Math.round(n*32767)));
    }
    return result;
  },{outputText,cues,rate});
  // Render spaced calls with a controlled clock and random source, so differences
  // reflect the repeat cycle and character rather than incidental jitter.
  const checks=await page.evaluate(async({outputText,rate})=>{
    async function render(actions){
      const offline=new OfflineAudioContext(1,rate*5,rate);
      let time=0;
      const src='class AudioContext {constructor(){return new Proxy(offline,{get(o,k){'+
        'if(k==="state")return "running";if(k==="currentTime")return window.sfxTime;'+
        'const v=o[k];return typeof v==="function"?v.bind(o):v;}})}}\n';
      window.offline=offline;
      const url=URL.createObjectURL(new Blob([src,outputText],{type:'text/javascript'}));
      const fx=await import(url); URL.revokeObjectURL(url);
      const oldRandom=Math.random, oldNow=performance.now;
      Math.random=()=>.5;
      Object.defineProperty(performance,'now',{configurable:true,value:()=>time*1000});
      try{
        fx.setSfxVolume(1);
        for(const action of actions){
          time=action.time; window.sfxTime=time;
          if(action.character) fx.setSfxCharacter(action.character);
          if(action.mute!==undefined) fx.setSfxMuted(action.mute);
          if(action.cue) fx.playCue(action.cue);
        }
        const audio=await offline.startRendering();
        return Array.from(audio.getChannelData(0));
      }finally{
        Math.random=oldRandom;
        Object.defineProperty(performance,'now',{configurable:true,value:oldNow});
      }
    }
    const repeated=await render([0,1,2,3].map(time=>({time,cue:'wave',character:'female'})));
    const switched=await render([0,1,2,3].map(time=>({time,cue:'wave',character:time===3?'male':'female'})));
    const muted=await render([{time:0,mute:true,cue:'step'}]);
    const cooldown=await render([{time:0,cue:'wave'},{time:.05,cue:'wave'}]);
    const single=await render([{time:0,cue:'wave'}]);
    const step=await render([{time:0,cue:'step'}]);
    const slice=(data,n)=>data.slice(n*rate,n*rate+Math.floor(rate*.8));
    return {repeated:[0,1,2,3].map(n=>slice(repeated,n)),switched:slice(switched,3),
      muted:slice(muted,0),cooldown:slice(cooldown,0),single:slice(single,0),step:slice(step,0)};
  },{outputText,rate});
  const peakOf=pcm=>Math.max(...pcm.map(Math.abs));
  // Oscillator samples may differ by a fraction of a cycle between audio blocks.
  // Compare audible decay lengths and pitch instead of requiring bit equality.
  const duration=pcm=>pcm.findLastIndex(v=>Math.abs(v)>.001)/rate;
  const cycles=pcm=>pcm.slice(1,rate*.12).filter((v,i)=>v>0 && pcm[i]<=0).length;
  const [first,shorter,longer,repeat]=checks.repeated.map(duration);
  assert.ok(shorter<first-.015 && longer>first+.015,'distinct short and long variants');
  assert.ok(Math.abs(first-repeat)<.004,'three-variation cycle');
  assert.ok(cycles(checks.switched)<cycles(checks.repeated[3]),'character switch lowers pitch');
  assert.equal(peakOf(checks.muted),0,'muted step');
  assert.deepEqual(checks.cooldown,checks.single,'cooldown suppresses repeat');
  assert.ok(peakOf(checks.step)>0 && peakOf(checks.step)<peakOf(checks.single)*.5,'step is quiet');
  for(const [i,pcm] of frames.entries()){
    const peak=Math.max(...pcm.map(Math.abs));
    assert.ok(peak>200&&peak<32767,cues[i]+' out of range '+peak);
    assert.ok(pcm.slice(-400).every(v=>Math.abs(v)<5),cues[i]+' tail');
    console.log(cues[i],(20*Math.log10(peak/32767)).toFixed(1),'dBFS');
  }
  const pcm=frames.flat(), size=pcm.length*2;
  const file=Buffer.alloc(size+44);
  file.write('RIFF');file.writeUInt32LE(size+36,4);file.write('WAVEfmt ',8);
  file.writeUInt32LE(16,16);file.writeUInt16LE(1,20);file.writeUInt16LE(1,22);
  file.writeUInt32LE(rate,24);file.writeUInt32LE(rate*2,28);file.writeUInt16LE(2,32);file.writeUInt16LE(16,34);
  file.write('data',36);file.writeUInt32LE(size,40);
  pcm.forEach((s,i)=>file.writeInt16LE(s,44+2*i));
  const dir=fileURLToPath(new URL('../visual-results/',import.meta.url));
  fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(dir+'interaction-sounds.wav',file);
}finally{await browser.close();}
