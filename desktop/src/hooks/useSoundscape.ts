import { useEffect, useState } from 'react';
import { ambience, type Scene } from '../utils/ambience';
import { loopScene } from '../utils/sfx';
import { useEffectsVolume } from '../components/SoundControl';

const cache=new Map<Scene,Float32Array>();
const rate=22050;

export function useSoundscape(scene:Scene|'off',enabled:boolean) {
  const [visible,setVisible]=useState(!document.hidden);
  const audible=useEffectsVolume()>0;
  useEffect(()=>{
    const sync=()=>setVisible(!document.hidden);
    document.addEventListener('visibilitychange',sync);
    return ()=>document.removeEventListener('visibilitychange',sync);
  },[]);
  useEffect(()=>{
    if(!enabled || !visible || !audible || scene==='off')return;
    let stop:(()=>void)|undefined;
    // Give the room time to paint and avoid generating audio for quick switches.
    const timer=setTimeout(()=>{
      try{
        let samples=cache.get(scene);
        if(!samples){
          samples=ambience(scene,rate,18,713);
          cache.set(scene,samples);
        }
        stop=loopScene(samples,rate);
      }catch{/* A missing audio device never blocks a focus session. */}
    },90);
    return ()=>{clearTimeout(timer); stop?.();};
  },[scene,enabled,visible,audible]);
}
