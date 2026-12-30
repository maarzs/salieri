// This Vite entry point is only built by the visual test runner.
import React from 'react';
import {createRoot} from 'react-dom/client';
import {App} from '../../src/App';
import {VoiceCall} from '../../src/components/VoiceCall';
import {acquire} from '../chibi/desktop.mjs';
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
window.drawFrame = (state, mood, time, level, frame = {}) => {
  const canvas = document.querySelector('.mascot canvas');
  const male = character==='male';
  const rig = acquire(male,()=>{});
  const sample = motion(male,()=>.4);
  const input = {status:state,mood,level,shape:'open',x:0,y:0,near:false,drag:0,pokes:0,pokeAt:-100,still:!!frame.still};
  for(let i=0;i<time*30;i++) sample(i/30,input);
  try {
    return rig.paint(canvas.getContext('2d'),{pose:sample(time,input),time,age:time,
      held:false,still:false,tilt:0,stride:0,passing:0,direction:1,...frame});
  } finally { rig.release(); }
};
