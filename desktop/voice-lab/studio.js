import {acquire} from '../scripts/chibi/desktop.mjs';
import {motion} from '../src/components/rigMotion.ts';
import {decodePCM,encodePCM,sampleBank,rate,render} from './sound.js';

const $=id=>document.getElementById(id);
const icons={
 play:'M6 4L20 12L6 20Z',stop:'M5 5H19V19H5Z',prev:'M15 6L9 12L15 18',next:'M9 6L15 12L9 18',
 folder:'M2 19V5H10L12 8H22V19Z',save:'M4 20V4H17L20 7V20ZM8 4V10H15V4M8 20V14H16V20',
 upload:'M12 16V3M6 9L12 3L18 9M4 16V21H20V16',down:'M12 3V16M7 11L12 16L17 11M4 17V21H20V17',
 loop:'M3 11V8Q3 5 6 5H20M17 2L20 5L17 8M21 13V16Q21 19 18 19H4M7 16L4 19L7 22',
 copy:'M9 9H20V21H9ZM5 15H3V3H14V5',shuffle:'M3 6H5C12 6 12 18 19 18H21M18 15L21 18L18 21M3 18H5Q8 18 10 15M14 9Q16 6 19 6H21M18 3L21 6L18 9',
 dice:'M3 5Q3 3 5 3H19Q21 3 21 5V19Q21 21 19 21H5Q3 21 3 19ZM8 8L8 8.5M16 8L16 8.5M12 12L12 12.5M8 16L8 16.5M16 16L16 16.5',
 reset:'M4 10A8 8 0 1 1 5 17M4 4V10H10',speaker:'M3 9H7L12 5V19L7 15H3ZM16 8Q20 12 16 16M19 5Q26 12 19 19'
};
function icon(node,name,label){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 for(const [key,value] of Object.entries({width:18,height:18,viewBox:'0 0 24 24',fill:['play','stop'].includes(name)?'currentColor':'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
 const path=document.createElementNS(svg.namespaceURI,'path');
 path.setAttribute('d',icons[name]);svg.append(path);
 node.replaceChildren(svg,label??node.textContent);
}
document.querySelectorAll('[data-icon]').forEach(n=>icon(n,n.dataset.icon));
const banks=STUDIO_SAMPLES.map(bank=>bank.map(decodePCM));
const definitions=[
 ['pitch','Pitch',-12,12,.5,' st'],['speed','Pace',3,12,.5,' /s'],
 ['tone','Brightness',0,100,1,'%'],['soft','Softness',0,100,1,'%'],
 ['variation','Variation',0,100,1,'%'],['swing','Inflection',0,150,5,'%']
];
const moods=['neutral','happy','curious','sleepy','grumpy'];
const names=['Salieri','Maestro'];
const key='salieri.voiceStudio.v1';
const fresh=(who,take)=>({source:take?'puff':'tape',pitch:who?1.5:0,speed:who?6.5:8,tone:who?43:55,
 soft:68,variation:40,swing:90,mood:who?'neutral':'curious',seed:who?250:812});
function validate(v){
 if(!v || !moods.includes(v.mood)||!['tape','puff','custom'].includes(v.source))throw Error('Invalid preset.');
 const clean={source:v.source,mood:v.mood};
 for(const [id,,lo,hi,step] of [...definitions,['seed','',1,9999,1]]){
   if(!Number.isFinite(v[id])||v[id]<lo||v[id]>hi||v[id]%step)throw Error('Invalid '+id+' in preset.');
   clean[id]=v[id];
 }
 if(v.source==='custom'){
   if(typeof v.audio!=='string'||v.audio.length>200000||v.audio.length%4)throw Error('Invalid sample.');
   sampleBank(decodePCM(v.audio));clean.audio=v.audio;
 }
 return clean;
}
const takes=names.map((_,i)=>[fresh(i,0),fresh(i,1)]);
try{
 const saved=JSON.parse(localStorage.getItem(key));
 if(saved)for(const who of [0,1])for(const slot of [0,1])takes[who][slot]=validate(saved[who][slot]);
}catch{}
let who=0,slot=0,clip,player,ctx,gain,started=0,repeat=false,timer,request=0;
try{
 const prefs=JSON.parse(localStorage.getItem(key+'.selection'));
 if(prefs){
   who=Number(prefs.who===1);slot=Number(prefs.slot===1);
   $('auto').checked=prefs.auto!==false;
   $('level').value=prefs.volume??70;
 }
}catch{}
const active=()=>takes[who][slot];
function note(msg){$('status').textContent=msg}
function store(){
 try{
  localStorage.setItem(key+'.selection',JSON.stringify({who,slot,auto:$('auto').checked,volume:$('level').value}));
  // Local samples stay in this tab unless explicitly exported.
  localStorage.setItem(key,JSON.stringify(takes.map((pair,i)=>pair.map((t,j)=>t.source==='custom'?fresh(i,j):{...t,audio:undefined}))));
 }catch{note('Save a preset to keep these settings after closing.')}
}
function track(input){
 input.style.setProperty('--v',100*(input.value-input.min)/(input.max-input.min)+'%');
}
function display(id,unit){
 const v=active()[id];
 $(id+'Value').textContent=(id==='pitch'&&v>0?'+':'')+v+unit;
 track($(id));
}
for(const [id,name,min,max,step,unit] of definitions){
 const label=document.createElement('label');
 label.innerHTML='<output id="'+id+'Value"></output>'+name+'<input id="'+id+'" aria-label="'+name+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'">';
 $('sliders').append(label);
 $(id).oninput=()=>{active()[id]=Number($(id).value);display(id,unit);edited()};
}
const moodButtons=moods.map(m=>{
 const b=document.createElement('button');b.textContent=m[0].toUpperCase()+m.slice(1);
 b.onclick=()=>{active().mood=m;refresh();edited()};$('mood').append(b);return b;
});
function refresh(){
 last=-1;
 const t=active();
 $('who').textContent=names[who];
 for(const [i,id] of ['a','b'].entries())$(id).setAttribute('aria-pressed',i===slot);
 icon($('copy'),'copy','Copy to '+(slot?'A':'B'));
 $('source').querySelector('option[value=custom]')?.remove();
 if(t.audio)$('source').add(new Option('My audio · local sample','custom'));
 $('source').value=t.source;
 $('seed').value=t.seed;
 moodButtons.forEach((b,i)=>b.setAttribute('aria-pressed',t.mood===moods[i]));
 for(const [id,,,,,unit] of definitions){$(id).value=t[id];display(id,unit)}
 track($('level'));
}
function update(){
 const t=active();
 const bank=t.source==='custom'?sampleBank(decodePCM(t.audio)):banks[who];
 clip=render($('line').value,{...t,variation:t.variation/100},!!who,bank);
 $('play').disabled=$('wav').disabled=!clip.events.length;
 $('duration').textContent=(clip.events.length?clip.pcm.length/rate:0).toFixed(2)+'s';
 drawWave(0);
}
function edited(){
 const resume=!!player;
 stop();store();update();
 if((resume||$('auto').checked)&&clip.events.length)timer=setTimeout(play,240);
}
function drawWave(progress){
 const c=$('wave'),g=c.getContext('2d'),data=clip.pcm;
 g.clearRect(0,0,c.width,c.height);
 for(let i=0;i<112;i++){
  let peak=0;
  for(let j=Math.floor(data.length*i/112);j<data.length*(i+1)/112;j++)peak=Math.max(peak,Math.abs(data[j]));
  const h=3+Math.sqrt(peak)*110;
  g.fillStyle=i/112<progress?'#ffd08b':'#91cbb6';
  g.beginPath();g.roundRect(8*i,60-h/2,5,h,2.5);g.fill();
 }
}
function stop(){
 request++;clearTimeout(timer);
 if(player){
  player.onended=null;
  const now=ctx.currentTime;
  const fader=player.fader;
  fader.gain.setTargetAtTime(0,now,.004);player.stop(now+.022);
  player=null;
 }
 last=-1;
 icon($('play'),'play','Play voice');
 if(clip)drawWave(0);
}
async function play(){
 stop();
 if(!clip.events.length)return;
 const id=request;
 try{
  if(!ctx){
    ctx=new AudioContext();gain=ctx.createGain();gain.connect(ctx.destination);
    gain.gain.value=$('level').value/100;
  }
  await ctx.resume();
  if(id!==request)return;
  const node=ctx.createBufferSource();
  node.buffer=ctx.createBuffer(1,clip.pcm.length,rate);
  node.buffer.copyToChannel(clip.pcm,0);
  node.fader=ctx.createGain();node.connect(node.fader).connect(gain);
  node.onended=()=>{
    if(request!==id)return;
    if(repeat){
      timer=setTimeout(play,380);
    }else{
      player=null;
      stop();
    }
  };
  started=ctx.currentTime;node.start();player=node;icon($('play'),'stop','Stop');
 }catch{note('Audio could not start. Try opening this file in Chrome or Edge.')}
}
function select(person,index){
 stop();who=person;slot=index;refresh();update();store();
 note(names[who]+' · Take '+(slot?'B':'A')+(active().source==='custom'?' · Save preset to keep your sample.':''));
 if($('auto').checked)play();
}
$('next').onclick=$('prev').onclick=()=>select(1-who,slot);
$('a').onclick=()=>select(who,0);$('b').onclick=()=>select(who,1);
$('copy').onclick=()=>{takes[who][1-slot]={...active()};store();note('Copied to '+(slot?'A':'B')+'. Select it to try another change.')};
$('reset').onclick=()=>{takes[who][slot]=fresh(who,slot);refresh();edited();note('Current take reset.')};
$('source').onchange=()=>{active().source=$('source').value;edited()};
$('seed').onchange=()=>{active().seed=Math.min(9999,Math.max(1,Math.round(Number($('seed').value)||1)));refresh();edited()};
$('shuffle').onclick=()=>{active().seed=1+Math.floor(Math.random()*9999);refresh();edited()};
$('level').onchange=store;
$('level').oninput=()=>{track($('level'));if(gain)gain.gain.setTargetAtTime($('level').value/100,ctx.currentTime,.015)};
$('loop').onclick=()=>{repeat=!repeat;$('loop').setAttribute('aria-pressed',repeat);if(!repeat&&player&&ctx.currentTime-started>=clip.pcm.length/rate)stop()};
$('auto').onchange=()=>{store();if(!$('auto').checked&&!player)clearTimeout(timer)};
$('play').onclick=()=>player?stop():play();
$('line').oninput=()=>{stop();update()};
$('line').onkeydown=e=>{if(e.key==='Enter')play()};
const phrases=['Oh, you\'re back! Missed me?','Kopi buatku? Makasih!','Just five more minutes…','Hey! Hands off the hair!','A present? For me?','Tunggu sebentar, ya.'];
let phrase=0;
$('phrase').onclick=()=>{$('line').value=phrases[++phrase%phrases.length];update();play()};
document.addEventListener('keydown',e=>{
 if(e.key==='Escape')stop();
 if(e.code==='Space'&&!e.repeat&&!e.target.closest('input,select,button')){
   e.preventDefault();if(player)stop();else play();
 }
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
function download(data,mime,ext){
 const a=document.createElement('a');
 const url=URL.createObjectURL(new Blob([data],{type:mime}));
 a.href=url;a.download=names[who]+'-'+(slot?'B':'A')+'-'+active().seed+'.'+ext;
 a.click();setTimeout(()=>URL.revokeObjectURL(url),15000);
}
$('wav').onclick=()=>download(globalThis.packWave(clip.pcm,rate),'audio/wav','wav');
$('save').onclick=()=>{
 const voice=validate(active());
 download(JSON.stringify({type:'Salieri Voice 1',who,voice},null,2),'application/json','json');
 note(voice.audio?'Preset includes your audio.':'Saved the voice settings without your test phrase.');
};
$('load').onclick=()=>{stop();$('presetfile').click()};
$('sample').onclick=()=>{stop();note('Choose a short sound up to 3 seconds and 3 MB.');$('audiofile').click()};
async function importFile(input,preset){
 const file=input.files[0];input.value='';if(!file)return;
 const take=slot,person=who;
 try{
  if(file.size>(preset?220000:3000000))throw Error('File too large. Use a voice preset or audio under 3 MB.');
  if(preset){
   const obj=JSON.parse(await file.text());
   if(obj.type!=='Salieri Voice 1'||![0,1].includes(obj.who))throw Error('Choose a Salieri voice preset.');
   takes[obj.who][take]=validate(obj.voice);
   select(obj.who,take);
  }else{
   const decoder=new OfflineAudioContext(1,rate,rate);
   const sound=await decoder.decodeAudioData(await file.arrayBuffer());
   if(sound.duration>3)throw Error('Pick a short recording of 3 seconds or less.');
   const data=sound.getChannelData(0);
   sampleBank(data);
   Object.assign(takes[person][take],{source:'custom',audio:encodePCM(data)});
   select(person,take);
  }
  store();
 }catch(err){note(err instanceof SyntaxError?'This file is not a voice preset.':err.message)}
}
$('audiofile').onchange=e=>importFile(e.target,false);
$('presetfile').onchange=e=>importFile(e.target,true);

const g=$('model').getContext('2d');
let model,person=-1,pose,last=-1;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
function frame(now){
 const t=now/1000;
 requestAnimationFrame(frame);
 if(t-last < (player ? .032 : .085))return;
 if(reduced.matches&&!player&&person===who&&last>=0)return;
 last=t;
 const time=player?ctx.currentTime-started:-1;
 const sound=player&&clip.events.find(e=>time>=e.at+.025&&time<e.at+.025+e.length);
 const level=sound?Math.sin(Math.PI*(time-sound.at-.025)/sound.length)*sound.gain:0;
 if(player)drawWave(time*rate/clip.pcm.length);
 if(person!==who){
   person=who;model?.release();model=null;
   try{model=acquire(!!who,()=>{last=-1});pose=motion(!!who);$('fallback').hidden=true}
   catch{$('fallback').hidden=false}
 }
 if(!model)return;
 const mood=active().mood;
 const still=reduced.matches;
 const p=pose(t,{x:0,y:0,near:false,drag:0,pokes:0,pokeAt:-10,still,
   status:player?'speaking':'idle',mood:({curious:'thinking',grumpy:'concerned'})[mood]||mood,
   level,shape:sound?['round','wide','open'][sound.unit%3]:'closed'});
 model.paint(g,{pose:p,time:t,age:t,held:false,still,tilt:0,level,stride:0,passing:0,direction:1});
}
refresh();update();requestAnimationFrame(frame);
