// This Vite entry point is only built by the visual test runner.
import React from 'react';
import {createRoot} from 'react-dom/client';
import {App} from '../../src/App';
import {VoiceCall} from '../../src/components/VoiceCall';
import {perform} from '../../src/components/puppet';
import {drawBody} from '../../src/components/puppetArt';
import {drawActivity} from '../../src/components/petActivity';
import {paintItem} from '../../src/components/careArt';
import {hitsRig,makeRig} from '../../src/components/mascotRig';
import {motion} from '../../src/components/rigMotion';
import {storageKey} from '../../src/utils/focus';
import {character, phase} from './shell.js';

const root = createRoot(document.querySelector('#root'));
const now = Date.now();
const blocks = [20, 0, 60, 30, 90, 45, 25].flatMap((minutes,i)=>
  minutes ? [{minutes,end:now-(6-i)*86400000}] : []);
if(!localStorage.getItem(storageKey))localStorage.setItem(storageKey, JSON.stringify({active:null,blocks}));

if (phase) {
  const voice = {phase,level:.78,notice:'',heard:phase==='listening'?'':'What’s on my schedule today?',
    caption:phase==='speaking'?'Your next task is to review the sketches. You also have a tea break at three.':'',
    speechLevel:.67, speechShape:'open'};
  root.render(<div className="app-container app-container--expanded">
    <VoiceCall character={character} emotion={phase==='speaking'?'happy':'neutral'} motionMode="still"
      ttsEnabled voice={voice} session={{}} />
  </div>);
} else root.render(<App/>);

// Use the production canvas renderer and a fixed clock for the motion strip.
window.drawFrame = (state, mood, time, level, pose) => {
  const canvas = document.querySelector('.mascot canvas');
  const male = character==='male';
  const draw = makeRig(canvas.getContext('2d'), document.querySelector('.mascot img'), male, drawBody);
  const sample = motion(male,()=>.4);
  const input = {status:state,mood,level,shape:'open',x:0,y:0,near:false,drag:0,pokes:0,pokeAt:-100,still:false};
  for(let i=0;i<time*30;i++) sample(i/30,input);
  const acted=perform({...sample(time,input),...pose},pose?.gesture,pose?.stride,pose?.passing,pose?.seated);
  const wrist=draw(acted,undefined,0,pose);
  if(pose?.gesture) {
    const {activity,time,still}=pose.gesture;
    drawActivity(canvas.getContext('2d'),male,activity,time,still,paintItem,wrist);
  }
  if (pose) {
    const r=canvas.getBoundingClientRect();
    const hit=(x,y)=>hitsRig(canvas.parentElement,r.left+x*r.width/500,r.top+y*r.height/500);
    return {image:canvas.toDataURL(),head:hit(250,110),corner:hit(30,30),gap:hit(255,465)};
  }
};
