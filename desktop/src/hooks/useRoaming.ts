import { useCallback, useEffect, useRef, useState } from 'react';
import { PhysicalPosition } from '@tauri-apps/api/dpi';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { invoke } from '@tauri-apps/api/core';
import { walkSample, type WalkSample } from '../utils/stride';
import { destination, type Bounds, type Trip, type Route } from '../utils/roam';

export function useRoaming(blocked:boolean, hover:boolean, wander:boolean, perch:boolean, record:(kind:Trip)=>void) {
  const [gait,setGait]=useState<Trip>();
  const [shelf,setShelf]=useState(false);
  const token=useRef(0);
  const step=useRef<WalkSample>();
  const pressed=useRef(false);
  const guard=useRef({blocked,hover});
  guard.current={blocked,hover};
  const cancel=useCallback(()=>{
    token.current++;
    step.current=undefined;
    setGait(undefined);
    setShelf(false);
  },[]);
  useEffect(()=>{
    const down=()=>{pressed.current=true;cancel();};
    const up=()=>{pressed.current=false;};
    const media=matchMedia('(prefers-reduced-motion: reduce)');
    const hide=()=>{up();cancel();};
    window.addEventListener('pointerdown',down,true);
    window.addEventListener('pointerup',up,true);
    window.addEventListener('pointercancel',up,true);
    window.addEventListener('blur',up);
    document.addEventListener('visibilitychange',hide);
    media.addEventListener('change',cancel);
    return ()=>{
      token.current++;
      window.removeEventListener('pointerdown',down,true);
      window.removeEventListener('pointerup',up,true);
      window.removeEventListener('pointercancel',up,true);
      window.removeEventListener('blur',up);
      document.removeEventListener('visibilitychange',hide);
      media.removeEventListener('change',cancel);
    };
  },[cancel]);
  useEffect(()=>{ if (blocked) cancel(); },[blocked,cancel]);

  const travel=useCallback((trip:Route,manual=true)=>{
    const id=++token.current;
    const ok=()=>id===token.current && !document.hidden && !pressed.current && !guard.current.blocked &&
        (manual || !guard.current.hover) && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    async function go() {
      if (!ok()) return;
      const el=document.querySelector('.app-container--compact .mascot--normal');
      if (!el) return;
      const box=el.getBoundingClientRect(), scale=window.devicePixelRatio;
      const seat=Math.round((box.top+box.height*.72)*scale);
      const bounds=()=>invoke<Bounds|null>('companion_bounds',{perch:trip==='perch',approach:trip==='closer'});
      const b=await bounds();
      if (!b || !ok()) return;
      if(trip==='closer' && !b.cursor)return;
      const target=destination(b,trip,seat,scale);
      const dx=target.x-b.x,dy=target.y-b.y;
      const distance=Math.hypot(dx,dy)/scale;
      if (distance<1 && (trip==='walk'||trip==='closer')) return;
      const duration=Math.min(4300,1000*distance/90);
      const start=performance.now(), win=getCurrentWindow();
      setShelf(false);
      step.current=walkSample(dx,dy,0,scale,box.width);
      setGait('walk');
      // Wait for each move to land so a slow window manager never accumulates a queue.
      while (ok()) {
        const progress=duration ? Math.min(1,(performance.now()-start)/duration) : 1;
        const u=(1-Math.cos(Math.PI*progress))/2;
        await win.setPosition(new PhysicalPosition(Math.round(b.x+u*dx),Math.round(b.y+u*dy)));
        if(!ok()) return;
        step.current=walkSample(dx,dy,u,scale,box.width);
        if (progress===1) break;
        await new Promise(resolve=>setTimeout(resolve,34));
      }
      if (!ok()) return;
      if(trip==='away'){
        const sign=target.x===b.left?-1:1;
        const exit=el.animate([{translate:'0px',opacity:1},{translate:sign*b.w/scale+'px',opacity:0}],
          {duration:620,easing:'ease-in',fill:'forwards'});
        try {
          await exit.finished;
          if(ok())await invoke('hide_window');
        } finally {exit.cancel();}
        return;
      }
      if (trip==='perch') {
        step.current=undefined;
        setGait('perch');
        setShelf(!target.window);
        record(trip);
        // Follow the supporting foreground edge, or hop down if it disappears or strays too far.
        if (target.window) {
          let cur={x:target.x,y:target.y};
          let priorEdge=b.ledge!;
          while (ok()) {
            await new Promise(resolve=>setTimeout(resolve,400));
            if (!ok()) return;
            const next=await bounds();
            if (!ok() || !next) return;
            const shift=next.ledge?next.ledge[0]-priorEdge[0]:0;
            const dest=destination({...next,x:cur.x+shift},'perch',seat,scale);
            if(next.ledge)priorEdge=next.ledge;
            const dx=dest.x-cur.x, dy=dest.y-cur.y;
            const fall=!dest.window || Math.hypot(dx,dy)>90*scale;
            if (!fall && !dx && !dy) continue;
            const from=cur;
            const end=fall ? {
              x:Math.max(next.left,Math.min(next.left+next.width-next.w,cur.x)),
              y:Math.max(next.top,Math.min(next.top+next.height-next.h,cur.y+100*scale))
            } : dest;
            if (fall) setGait(undefined);
            const start=performance.now();
            while (ok()) {
              const t=Math.min(1,(performance.now()-start)/(fall?530:200));
              const u=fall ? (t<.72 ? (t/.72)**2 : 1-.13*Math.sin((t-.72)/.28*Math.PI))
                : (1-Math.cos(Math.PI*t))/2;
              cur={x:Math.round(from.x+(end.x-from.x)*u),y:Math.round(from.y+(end.y-from.y)*u)};
              await win.setPosition(new PhysicalPosition(cur.x,cur.y));
              if (!ok() || t===1) break;
              await new Promise(resolve=>setTimeout(resolve,28));
            }
            if (fall) return;
          }
        } else await new Promise(resolve=>setTimeout(resolve,18000));
      } else record('walk');
    }
    // Allow collapse to finish and give the user time to select a window.
    setTimeout(()=>void go().catch(()=>{}).finally(()=>{
      if (id===token.current) cancel();
    }),manual ? trip==='perch'?3000:400 : 0);
  },[record,cancel]);

  useEffect(()=>{
    if (blocked || gait || !(wander || perch)) return;
    const timer=setInterval(()=>travel(perch && (!wander || Math.random()<.5)?'perch':'walk',false),95000);
    return ()=>clearInterval(timer);
  },[blocked,gait,wander,perch,travel]);
  return {travel,gait,shelf,step};
}
