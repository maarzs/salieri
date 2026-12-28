import React, { useEffect, useRef } from 'react';
import { PhysicalPosition } from '@tauri-apps/api/dpi';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import maleNeutral from '../assets/mascots/male/portrait.png';
import femaleNeutral from '../assets/mascots/female/portrait.png';
import type { WalkSample } from '../utils/stride';
import { perform, gaitAt } from './puppet';
import { drawBody, puppetImages } from './puppetArt';
import { PackContext } from '../utils/packStore';
import { drawLayers } from './layerRig';
import { hitsRig, makeRig } from './mascotRig';
import { motion, type PoseInput } from './rigMotion';
import type { Outfit } from '../utils/pet';
import type { Reaction } from '../hooks/usePet';
import { careImage, paintItem } from './careArt';
import { drawOutfit } from './petArt';
import { drawRare, type RareKind } from './rareArt';
import { deskImage, drawDesk } from './deskArt';
import { carrySpring, strokeTracker } from '../utils/gestures';
import { drawJob, type JobProp } from './pocketArt';
import { drawActivity } from './petActivity';
import {useCharacterStyle} from '../utils/characterStyle';
import {playCue} from '../utils/sfx';
import './mascot.css';

interface MascotProps {
  character: 'male' | 'female';
  emotion: string;
  isSpeaking: boolean;
  speechLevel?: number;
  speechShape?: PoseInput['shape'];
  status?: string;
  onClick?: () => void;
  motionMode?: 'full' | 'calm' | 'still';
  job?: JobProp;
  onOrbit?: () => void;
  onPetMenu?: () => void;
  shelf?:boolean;
  work?: boolean;
  rare?: {kind:RareKind;start:number};
  gait?: 'walk'|'perch';
  step?:React.RefObject<WalkSample|undefined>;
  onCarry?: () => void;
  onPat?: () => void;
  onWave?: () => void;
  onResize?: (step:number)=>void;
  study?:{angle:number;lift:boolean};
  preview?:string;
  onStillFrame?:(canvas:HTMLCanvasElement)=>void;
  outfit?: Outfit;
  reaction?: Reaction;
  onPoke?: (streak: number) => void;
  size?: 'normal' | 'small' | 'call';
}

export const Mascot: React.FC<MascotProps> = ({
  character, emotion, isSpeaking, speechLevel, speechShape, status = 'idle',
  onClick, onPoke, onPetMenu, job, onOrbit, onPat, onWave, onResize, study, preview, onStillFrame, onCarry, shelf, work, rare, gait, step, outfit, reaction, size = 'normal', motionMode = 'full',
}) => {
  const activePack=React.useContext(PackContext);
  const pack=activePack?.avatar===character ? activePack : undefined;
  const style=useCharacterStyle();
  const tiny=style==='3d' && !pack && !preview;
  const press = useRef<{
    cheek:boolean; stroke:boolean; prev:number; at:number; x: number; y: number; scale: number; origin: Promise<PhysicalPosition>; dragging: boolean;
  } | null>(null);
  const pull=useRef(0);
  const speed=useRef({vx:0,at:0});
  const stroke=useRef(strokeTracker());
  const canvas = useRef<HTMLCanvasElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const busy = isSpeaking || ['thinking','working','listening','transcribing'].includes(status);
  const activeReaction = busy || (reaction?.special && motionMode==='still') ? undefined : reaction;
  const jobStart=useRef(0);
  useEffect(()=>{jobStart.current=performance.now();},[job]);
  const props = {study,job,work:work && !busy && !activeReaction,rare:busy?undefined:rare,gait:busy?undefined:gait};
  const action = activeReaction?.activity;
  const state = isSpeaking ? 'speaking' : action === 'nap' ? 'sleeping' : action === 'music' ? 'music'
    : action === 'read' ? 'reading' : action ? 'idle' : status;
  const expression = !action ? emotion : action === 'poke' ? 'surprised'
    : ['nap','read'].includes(action) ? 'neutral' : 'happy';
  const extras = useRef({outfit,activeReaction,...props});
  const settings = { status: state, mood: expression, level: speechLevel, shape: speechShape };
  const input = useRef<PoseInput>({ ...settings, x: 0, y: 0, near: false, drag: 0, pokeAt: -100, pokes: 0, still: false });
  const wake = useRef<() => void>(() => {});
  useEffect(() => {
    extras.current = {outfit,activeReaction,...props};
    Object.assign(input.current, { status: state, mood: expression, level: speechLevel, shape: speechShape });
    wake.current();
  }, [state, expression, speechLevel, speechShape, outfit, activeReaction, work, rare, gait, busy, job, study]);

  useEffect(() => {
    const el = canvas.current!;
    const img = image.current!;
    const ctx = el.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const pref = window.matchMedia('(prefers-reduced-motion: reduce)');
    const p = input.current;
    if (motionMode !== 'full') Object.assign(p, {x:0,y:0,near:false});
    const male = character === 'male';
    const parts=puppetImages(male);
    const sample = motion(male,Math.random,pack?.motion);
    const spring = carrySpring();
    let active = true;
    let model:ReturnType<typeof import('../../scripts/chibi/desktop.mjs').acquire>|undefined;
    let pending=tiny;
    function fallback(){
      model?.release();
      model=undefined;
      pending=false;
      queue();
    }
    if(tiny)void import('../../scripts/chibi/desktop.mjs').then(({acquire})=>{
      if(!active)return;
      model=acquire(male,queue);
      pending=false;
      queue();
    }).catch(()=>{if(active)fallback();});
    let draw: ReturnType<typeof makeRig> | undefined;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function stop() {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      frame = 0;
    }
    function queue() {
      if (!active || document.hidden || !draw || frame) return;
      clearTimeout(timer);
      frame = requestAnimationFrame(paint);
    }
    function paint(now: number) {
      frame = 0;
      if (!draw || !active || document.hidden) return;
      p.still = pref.matches || motionMode === 'still';
      const {outfit,activeReaction:moment,work,rare,gait,job,study}=extras.current;
      p.engaged=!!(moment || work || rare || gait);
      const pose = sample(now / 1000, p);
      const t = moment ? Math.max(0,(now - moment.start)/1000) : 0;
      if (!moment?.special && moment?.activity === 'pat') {
        pose.closed = Math.max(pose.closed, p.still ? 1 : Math.min(1,t*5,Math.max(0,(4-t)*2)));
        if (!p.still) pose.nod += 4 * Math.sin(t*5);
      }
      const holdTime=Math.max(0,(now-jobStart.current)/1000);
      const gesture=job ? {activity:'hold',time:holdTime,still:p.still} : moment && {activity:moment.activity,time:t,still:p.still};
      if(job && !p.still){
        const look=job==='packed'?0:Math.max(0,1-holdTime/2);
        pose.y=.9*look; pose.nod+=6*look;
        pose.angle+=.08*Math.sin(holdTime*3)*look;
        if(job==='packed') pose.closed=Math.max(pose.closed,Math.sin(Math.min(1,holdTime)*Math.PI));
      }
      if(moment?.special){
        const beat=p.still ? 1 : Math.sin(Math.min(1,t/4)*Math.PI);
        switch(moment.special){
          case 'peek': pose.angle-=.21*beat; pose.x=-beat; pose.y=-.32*beat; pose.curious=true; break;
          case 'stretch': pose.closed=beat; pose.reach=beat; pose.nod-=8*beat; pose.jaw=.35*beat; break;
          case 'proud':
            pose.closed=beat; pose.happy=true; pose.nod-=9*beat; pose.blush=beat;
            if(!p.still)pose.reach=.75*Math.max(0,Math.sin(Math.min(t,1.6)*Math.PI/1.6));
            break;
          case 'pout': pose.grumpy=true; pose.happy=false; pose.x=beat; pose.angle+=.13*beat; break;
        }
      }
      const time=now/1000;
      const held=!!p.drag||!!study?.lift;
      const tilt=p.still ? 0 : spring(now,now-speed.current.at<100 ? speed.current.vx : 0,held);
      const seated=gait==='perch'&&!held;
      const walking=gait==='walk' && !p.still && !held ? step?.current : undefined;
      const mirror=walking?.direction===1 && !pack?.art.base;
      const {stride,passing}=!p.still && !held && gait
        ? walking ?? gaitAt(time,seated)
        : {stride:held&&!p.still ? Math.sin(time*8)*.5 : 0,passing:0};
      const writing=!!work && !held && deskImage.complete && deskImage.naturalWidth>0;
      if (writing) {
        pose.nod+=p.still?3:3+Math.sin(time*3)*1.8;
        pose.y=.7;
      }
      const age=rare ? (now-rare.start)/1000 : 0;
      if (rare?.kind==='sneeze' && (p.still || (age>.7 && age<1.55))) {
        pose.closed=1;
        pose.jaw=.56;
        if (!p.still) pose.nod+=12*Math.sin((age-.7)*4);
      }
      if(pull.current && !p.still){
        pose.angle+=.19*pull.current;
        pose.nod+=3*Math.abs(pull.current);
        pose.x=pull.current;
        pose.closed=Math.max(pose.closed,Math.abs(pull.current)*.82);
        pose.jaw=.35;
        pose.shape='round';
        pose.blush=1.35;
      }
      if(preview==='Blink') pose.closed=1;
      if(preview==='Blush') pose.blush=1;
      if(preview==='Talk' || preview==='Wide' || preview==='Round') pose.jaw=.65;
      const body=perform(pose,gesture,stride,passing,seated);
      if(mirror) body.x=-body.x;
      if(pack){
        body.smile*=pack.expression.smile;
        body.jaw=Math.min(1,body.jaw*pack.expression.mouth);
        body.blush*=pack.expression.blush;
      }
      if(model){
        try{
          model.paint(ctx!,{pose,time,age:t,held,still:p.still,tilt,angle:study?.angle,job,outfit,activity:moment?.activity,
            special:moment?.special,gait,stride,passing,direction:walking?.direction??1,writing});
        }catch{fallback();}
      }
      const renderStyle=model?'3d':pending?'loading':'2d';
      if(el.dataset.style!==renderStyle)el.dataset.style=renderStyle;
      if(model){
        if(writing)drawDesk(ctx!,male,time,p.still,true);
        if(moment && !moment.special && ['music','nap','poke'].includes(moment.activity)){
          // Larger heads put the eyes directly under the illustrated rig's notes.
          ctx!.save();
          if(moment.activity==='music')ctx!.translate(106,-64);
          if(moment.activity==='poke')ctx!.translate(104,-40);
          if(moment.activity==='nap')ctx!.translate(54,-8);
          drawActivity(ctx!,male,moment.activity,t,p.still,paintItem,{x:250,y:310});
          ctx!.restore();
        }
      }else{
        const hand=pack?.art.base ? drawLayers(ctx!,pack,body,tilt,stride) : draw(body,
          outfit ? () => drawOutfit(ctx!, male, outfit) : undefined,tilt,
          {stride,passing,seated,writing,gesture,mirror,job});
        if(job && pack?.art.base)drawJob(ctx!,job,holdTime,p.still,male);
        if (writing) drawDesk(ctx!,male,time,p.still);
        if (moment && !moment.special) drawActivity(ctx!,male,moment.activity,t,p.still,paintItem,hand);
      }
      if (rare) drawRare(ctx!,rare.kind,age,p.still);
      el.hidden = false;
      img.hidden = true;
      if(p.still&&!pending)onStillFrame?.(el);
      if (!p.still) timer = setTimeout(queue, pose.fast || moment || (job && holdTime<2) || held || tilt || gait || rare ? 12 : pose.asleep ? 136 : 67);
    }
    function begin() {
      if (draw || !active || !img.naturalWidth || parts.some(part=>!part.naturalWidth)) return;
      draw = makeRig(ctx!, img, male, drawBody);
      queue();
    }
    function visibility() {
      if (document.hidden) stop();
      else queue();
    }
    function gaze(point: [number, number] | null) {
      if (motionMode !== 'full' || pref.matches || !active || document.hidden || p.drag) return;
      const box = el.getBoundingClientRect();
      if (!box.width) return;
      const dx = point ? (point[0] - box.left) / box.width - .49 : 0;
      const dy = point ? (point[1] - box.top) / box.height - (male ? .39 : .36) : 0;
      const distance = Math.hypot(dx, dy);
      const scale = Math.max(.52, distance + .12);
      const x = dx / scale;
      const y = dy / scale;
      const near = !!point && distance < .42;
      if (Math.abs(x - p.x) + Math.abs(y - p.y) < .027 && near === p.near) return;
      Object.assign(p, { x, y, near });
      queue();
    }
    const pointer = (e: PointerEvent) => gaze([e.clientX, e.clientY]);
    const away = () => gaze(null);
    const unsub = size === 'normal' ? listen<[number, number] | null>('gaze', e => gaze(e.payload)) : undefined;
    window.addEventListener('pointermove', pointer);
    document.addEventListener('pointerleave', away);
    document.addEventListener('visibilitychange', visibility);
    pref.addEventListener('change', queue);
    careImage.addEventListener('load', queue);
    deskImage.addEventListener('load', queue);
    for (const part of [img,...parts]) part.addEventListener('load', begin);
    wake.current = queue;
    if (img.complete) begin();
    return () => {
      active = false;
      model?.release();
      stop();
      careImage.removeEventListener('load', queue);
      deskImage.removeEventListener('load', queue);
      for (const part of [img,...parts]) part.removeEventListener('load', begin);
      pref.removeEventListener('change', queue);
      document.removeEventListener('visibilitychange', visibility);
      document.removeEventListener('pointerleave', away);
      window.removeEventListener('pointermove', pointer);
      unsub?.then(fn => fn());
      wake.current = () => {};
    };
  }, [character, size, motionMode, pack, preview, step, onStillFrame, tiny]);

  const poke = () => {
    const p = input.current;
    const time = performance.now() / 1000;
    p.pokes = time - p.pokeAt < 2.2 ? p.pokes + 1 : 1;
    p.pokeAt = time;
    wake.current();
    onPoke?.(p.pokes);
  };
  const release = () => {
    if (press.current?.dragging && !press.current.stroke){playCue('land');onCarry?.();}
    press.current = null;
    pull.current=0;
    input.current.drag = 0;
    wake.current();
  };
  const caress = (event:React.PointerEvent) => {
    if (!onPat || busy) return;
    const r=event.currentTarget.getBoundingClientRect();
    if (stroke.current.sample(((event.clientX-r.left)/r.width-.30)/.4,
        ((event.clientY-r.top)/r.height-.035)/.26,performance.now())) onPat();
  };
  const move = (event: React.PointerEvent) => {
    const start = press.current;
    if (!start) return;
    const dx = event.screenX - start.x;
    const dy = event.screenY - start.y;
    if (!start.dragging && Math.hypot(dx, dy) <= 4) return;
    if(!start.dragging&&!start.stroke)playCue('lift');
    start.dragging = true;
    if (start.stroke) {
      if(start.cheek && !busy){
        pull.current=Math.max(-1,Math.min(1,dx/(event.currentTarget.getBoundingClientRect().width*.17)));
        wake.current();
      } else caress(event);
      return;
    }
    const now=performance.now();
    speed.current={vx:1000*(event.screenX-start.prev)/Math.max(8,now-start.at),at:now};
    start.prev=event.screenX;
    start.at=now;
    input.current.drag = dx < 0 ? -1 : 1;
    wake.current();
    start.origin.then(origin => getCurrentWindow().setPosition(new PhysicalPosition(
      origin.x + Math.round(dx * start.scale), origin.y + Math.round(dy * start.scale)
    ))).catch(console.error);
  };
  const artwork = (
    <>
      <img key={character} ref={image} src={character === 'male' ? maleNeutral : femaleNeutral}
        alt="" className="mascot__image" draggable={false} />
      <canvas key={character + '-rig'} ref={canvas} width="500" height="500"
        className="mascot__image" aria-hidden="true" hidden />
      {state === 'listening' && <span className="mascot__listen" aria-hidden="true" />}
    </>
  );
  const appearance = {
    className: 'mascot mascot--' + size,
    'data-character': character,
    'data-layered': pack?.art.base ? true : undefined,
    'data-mood': expression,
    'data-state': state,
    'data-work': props.work,
    'data-shelf': shelf,
    'data-gait': props.gait,
    'data-rare': props.rare?.kind,
  };
  if (size === 'call') return <div {...appearance} aria-hidden="true">{artwork}</div>;

  return (
    <div
      {...appearance}
      role="button"
      tabIndex={0}
      aria-label={size === 'small' ? 'Collapse chat' : 'Expand chat'}
      aria-keyshortcuts="Shift+Enter Shift+F10"
      title="Click for chat · Drag to move · Scroll to resize on desktop · Right-click for shortcuts · Shift+F10 for companion · Shift-click head, cheek or hand · Shift-drag cheek to tug"
      onWheel={e=>{
        if(onResize && e.deltaY && !e.ctrlKey && hitsRig(e.currentTarget,e.clientX,e.clientY))
          onResize(e.deltaY<0?8:-8);
      }}
      onContextMenu={e => { e.preventDefault(); if(e.shiftKey || !onPetMenu) poke(); else (onOrbit ?? onPetMenu)(); }}
      onKeyDown={e => {
        if (e.key === 'F10' && e.shiftKey) { e.preventDefault(); onPetMenu?.(); return; }
        if (!e.ctrlKey && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          if (!e.repeat) e.shiftKey ? poke() : onClick?.();
        }
      }}
      onPointerDown={e => {
        if (e.button !== 0) return;
        const rect=e.currentTarget.getBoundingClientRect();
        const v=(e.clientY-rect.top)/rect.height;
        press.current = {
          cheek:Math.abs(v-(character==='male'?.43:.4))<.065,
          stroke:e.shiftKey && !!onPat, prev:e.screenX,at:performance.now(),
          x: e.screenX, y: e.screenY, scale: window.devicePixelRatio,
          origin: getCurrentWindow().outerPosition(), dragging: false,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => { if (e.buttons & 1) move(e); else if (!e.buttons) caress(e); }}
      onPointerLeave={()=>stroke.current.reset()}
      onPointerUp={e => {
        if (e.button !== 0) return;
        move(e);
        const clicked = press.current && !press.current.dragging;
        const tug=Math.abs(pull.current)>.38;
        release();
        if(tug && !busy) poke();
        else if (clicked && e.shiftKey) {
          const bounds = e.currentTarget.getBoundingClientRect();
          const y = (e.clientY - bounds.top) / bounds.height;
          if (onPat && y < (character === 'male' ? .34 : .31)) onPat();
          else if(onWave && y>.49 && y<.76 && Math.abs((e.clientX-bounds.left)/bounds.width-.5)>.09) onWave();
          else poke();
        } else if (clicked) onClick?.();
      }}
      onLostPointerCapture={release}
      onPointerCancel={release}
    >
      {artwork}
    </div>
  );
};
