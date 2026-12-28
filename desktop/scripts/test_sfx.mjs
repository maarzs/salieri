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
const cues=['lift','land','pat','poke','open','pack','sip','bite','ball','read'];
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
