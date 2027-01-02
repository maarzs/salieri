import React, { useEffect, useRef } from 'react';
import { PhysicalPosition } from '@tauri-apps/api/dpi';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import maleNeutral from '../assets/mascots/male/tiny.png';
import femaleNeutral from '../assets/mascots/female/tiny.png';
import type { WalkSample } from '../utils/stride';
import { perform, gaitAt } from './puppet';
import { PackContext } from '../utils/packStore';
import { edgePeek, footContacts, hitsRig } from './mascotRig';
import { motion, type PoseInput } from './rigMotion';
import type { Outfit } from '../utils/pet';
import type { Reaction } from '../hooks/usePet';
import type { PerformanceKind } from '../types';
import { playbackSeconds } from '../utils/audio';
import { drawRare, type RareKind } from './rareArt';
import { deskImage, deskPose, drawDesk } from './deskArt';
import { carrySpring, strokeTracker } from '../utils/gestures';
import type { JobProp } from './pocketArt';
import { drawActivity } from './petActivity';
import {playCue} from '../utils/sfx';
import './mascot.css';

interface MascotProps {
  show?: PerformanceKind;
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

function registerPoke(p:PoseInput,time:number) {
  if (time <= p.pokeAt) return;
  p.pokes = time - p.pokeAt < 2.2 ? p.pokes + 1 : 1;
  p.pokeAt = time;
}

export const Mascot: React.FC<MascotProps> = ({
  character, emotion, isSpeaking, speechLevel, speechShape, status = 'idle', show,
  onClick, onPoke, onPetMenu, job, onOrbit, onPat, onWave, onResize, study, preview, onStillFrame, onCarry, shelf, work, rare, gait, step, outfit, reaction, size = 'normal', motionMode = 'full',
}) => {
  const activePack=React.useContext(PackContext);
  const pack=activePack?.avatar===character ? activePack : undefined;
  const press = useRef<{
    cheek:boolean; stroke:boolean; prev:number; at:number; x: number; y: number; scale: number; origin: Promise<PhysicalPosition>; dragging: boolean;
  } | null>(null);
  const pull=useRef(0);
  const patSide=useRef(0);
  const speed=useRef({vx:0,at:0});
  const stroke=useRef(strokeTracker());
  const canvas = useRef<HTMLCanvasElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const busy = isSpeaking || ['thinking','working','listening','transcribing'].includes(status);
  const attending = !isSpeaking && status==='listening' && reaction?.special==='attend';
  const activeReaction = show || (busy && !attending) || (reaction?.special && motionMode==='still') ? undefined : reaction;
  const showStart=useRef(0);
  useEffect(()=>{showStart.current=performance.now();},[show]);
  const jobStart=useRef(0);
  useEffect(()=>{jobStart.current=performance.now();},[job]);
  const props = {study,show,job:show?undefined:job,work:work && !job && !busy && !activeReaction && !show,
    rare:busy||show?undefined:rare,gait:busy||show?undefined:gait};
  // Specials reuse the pat event envelope but have their own face and body.
  const action = activeReaction?.special ? undefined : activeReaction?.activity;
  const state = isSpeaking ? 'speaking' : action === 'nap' ? 'sleeping' : action === 'music' ? 'music'
    : action === 'read' ? 'reading' : activeReaction && !attending ? 'idle' : status;
  const expression = !activeReaction ? emotion : activeReaction.special || action === 'poke' ||
    action === 'nap' || action === 'read' ? 'neutral' : 'happy';
  const extras = useRef({outfit,activeReaction,...props});
  const settings = { status: state, mood: expression, level: speechLevel, shape: speechShape };
  const input = useRef<PoseInput>({ ...settings, x: 0, y: 0, near: false, drag: 0, pokeAt: -100, pokes: 0, still: false });
  const wake = useRef<() => void>(() => {});
  useEffect(() => {
    // Care dispatches reactions directly instead of using desktop pointer events.
    if (size==='call' && activeReaction?.activity==='poke')
      registerPoke(input.current,activeReaction.start/1000);
    if (action !== 'pat') patSide.current=0;
    extras.current = {outfit,activeReaction,...props};
    Object.assign(input.current, { status: state, mood: expression, level: speechLevel, shape: speechShape });
    wake.current();
  }, [state, expression, speechLevel, speechShape, outfit, activeReaction, action, work, rare, gait, busy, job, study, size, show]);

  useEffect(() => {
    const el = canvas.current!;
    const img = image.current!;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const pref = window.matchMedia('(prefers-reduced-motion: reduce)');
    const p = input.current;
    if (motionMode !== 'full') Object.assign(p, {x:0,y:0,near:false});
    const male = character === 'male';
    const sample = motion(male,Math.random,pack?.motion);
    const spring = carrySpring();
    const contact = footContacts();
    let perchedAt:number|undefined;
    let lastPaint = -Infinity;
    let inView = true;
    let active = true;
    let model:ReturnType<typeof import('../../scripts/chibi/desktop.mjs').acquire>|undefined;
    // Always start the model, even for an old pack or saved style preference.
    // A still rendered from this same model covers startup and GPU outages.
    let unavailable=false;
    function fallback(){
      model?.release();
      model=undefined;
      unavailable=true;
      queue();
    }
    let loading=false;
    function ensureModel(){
      if(model || loading || unavailable || !active || document.hidden || !inView)return;
      loading=true;
      void import('../../scripts/chibi/desktop.mjs').then(({acquire})=>{
        loading=false;
        if(!active || document.hidden || !inView)return;
        model=acquire(male,queue);
        queue();
      }).catch(()=>{if(active)fallback();});
    }
    ensureModel();
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function stop() {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      frame = 0;
      contact();
    }
    function queue() {
      if (!active || document.hidden || !inView || frame) return;
      clearTimeout(timer);
      frame = requestAnimationFrame(paint);
    }
    function paint(now: number) {
      frame = 0;
      if (!active || document.hidden || !inView || (!model && !unavailable)) return;
      // Gaze, voice and pointer events can all wake the same animation. Coalesce
      // their paints on high refresh rate screens without queuing stale input.
      if (now - lastPaint < 15) { queue(); return; }
      lastPaint = now;
      p.still = pref.matches || motionMode === 'still';
      const {outfit,activeReaction:moment,work,rare,gait,job,study,show}=extras.current;
      p.engaged=!!(moment || work || rare || gait || job || show);
      const pose = sample(now / 1000, p);
      const showAge=show && ['violin','music_box','music','dance','sing','hum'].includes(show)
        ? playbackSeconds() : Math.max(0,(now-showStart.current)/1000);
      if(show){
        pose.asleep=false;
        if(show==='music'||show==='violin'||show==='music_box'||show==='dance'||show==='hum'){
          pose.talking=false;
          pose.jaw=0;
        }
        if(show==='hum')pose.closed=1;
        if(show==='joke' && !p.still && !pose.talking) {
          pose.happy=showAge>1.5;
          pose.jaw=showAge>1.5 ? .35*Math.abs(Math.sin(showAge*12)) : 0;
        }
      }
      const t = moment ? Math.max(0,(now - moment.start)/1000) : 0;
      if (!moment?.special && moment?.activity === 'pat') {
        pose.closed = Math.max(pose.closed, p.still ? 1 : Math.min(1,t*5,Math.max(0,(4-t)*2)));
        if (!p.still) {
          const lean = Math.min(1,t*4,Math.max(0,(4-t)*1.5));
          const side = size==='call' && pose.near ? pose.x : patSide.current;
          pose.angle += side * .18 * lean;
          pose.nod += (4 * Math.sin(t*5)-3) * lean;
        }
      }
      const holdTime=Math.max(0,(now-jobStart.current)/1000);
      const gesture=job ? {activity:'hold',time:holdTime,still:p.still}
        : moment && !moment.special ? {activity:moment.activity,time:t,still:p.still} : undefined;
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
      if (contact(motionMode==='full' ? walking?.passing : undefined)) playCue('step');
      if (!seated) perchedAt=undefined;
      else perchedAt ??= time;
      const peeking = perchedAt !== undefined && !moment && !job && !rare && !work &&
        !p.still && motionMode==='full' && edgePeek(pose,time-perchedAt);
      const {stride,passing}=!p.still && !held && gait
        ? walking ?? gaitAt(time,seated)
        : {stride:held&&!p.still ? Math.sin(time*8)*.5 : 0,passing:0};
      const writing=!!work && !held && deskImage.complete && deskImage.naturalWidth>0;
      const pen=writing ? deskPose(time,p.still) : undefined;
      if (pen) {
        pose.nod+=p.still?3:3+Math.sin(time*3)*1.8;
        pose.y=.7;
        pose.x=(pen.x-280)*.012;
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
      if(pack) body.jaw=Math.min(1,body.jaw*pack.expression.mouth);
      let live=false;
      if(model){
        try{
          live=model.paint(ctx!,{pose:body,time,age:t,held,still:p.still,tilt,angle:study?.angle,job,outfit,
            show,showAge,level:p.level,
            expression:pack?.expression,activity:moment?.special ? undefined : moment?.activity,special:moment?.special,gait,stride,passing,
            direction:walking?.direction??1,desk:pen && {image:deskImage,pen}});
        }catch{fallback();}
      }
      if(!live){
        if(!img.naturalWidth) return;
        // A lost context will wake this canvas again when WebGL is restored.
        ctx!.clearRect(0,0,el.width,el.height);
        ctx!.drawImage(img,0,0,el.width,el.height);
      }
      const renderStyle=live?'3d':'still';
      if(el.dataset.style!==renderStyle)el.dataset.style=renderStyle;
      if(pen)drawDesk(ctx!,pen,live);
      if(live){
        if(moment && !moment.special && ['music','nap','poke'].includes(moment.activity)){
          // Keep notes and particles clear of the face.
          ctx!.save();
          if(moment.activity==='music')ctx!.translate(106,-64);
          if(moment.activity==='poke')ctx!.translate(104,-40);
          if(moment.activity==='nap')ctx!.translate(54,-8);
          drawActivity(ctx!,male,moment.activity,t,p.still);
          ctx!.restore();
        }
      }
      if (rare) drawRare(ctx!,rare.kind,age,p.still);
      el.hidden = false;
      img.hidden = true;
      if(p.still)onStillFrame?.(el);
      if (live && !p.still) {
        const moving=show || pose.fast || moment || (job && holdTime<2) || held || tilt || gait==='walk' || peeking || rare;
        timer = setTimeout(queue, moving ? 12 : pose.asleep ? 180 : writing ? 50 : 90);
      }
    }
    function visibility() {
      if (document.hidden || !inView) {
        stop();
        model?.release();
        model=undefined;
      } else {
        ensureModel();
        queue();
      }
    }
    // Observe the wrapper: the canvas is hidden during first paint. Exported
    // postcards must still be painted when their capture node is off screen.
    const observer = !onStillFrame && typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(entries => {
          inView = entries[entries.length-1].isIntersecting;
          visibility();
        }) : undefined;
    if (el.parentElement) observer?.observe(el.parentElement);
    function gaze(point: [number, number] | null) {
      if (motionMode !== 'full' || pref.matches || !active || document.hidden || !inView || p.drag) return;
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const dx = point ? (point[0] - box.left) / box.width - .5 : 0;
      const dy = point ? (point[1] - box.top) / box.height - .44 : 0;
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
    deskImage.addEventListener('load', queue);
    img.addEventListener('load', queue);
    wake.current = queue;
    return () => {
      active = false;
      observer?.disconnect();
      model?.release();
      stop();
      deskImage.removeEventListener('load', queue);
      img.removeEventListener('load', queue);
      pref.removeEventListener('change', queue);
      document.removeEventListener('visibilitychange', visibility);
      document.removeEventListener('pointerleave', away);
      window.removeEventListener('pointermove', pointer);
      unsub?.then(fn => fn());
      wake.current = () => {};
    };
  }, [character, size, motionMode, pack, preview, step, onStillFrame]);

  const poke = () => {
    if (busy) return;
    const p = input.current;
    registerPoke(p,performance.now()/1000);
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
  const patAt = (x:number) => {
    patSide.current=Math.max(-1,Math.min(1,(x-.5)*5));
    onPat?.();
  };
  const caress = (event:React.PointerEvent) => {
    if (!onPat || busy) return;
    const r=event.currentTarget.getBoundingClientRect();
    if (stroke.current.sample(((event.clientX-r.left)/r.width-.30)/.4,
        ((event.clientY-r.top)/r.height-.035)/.26,performance.now())) patAt((event.clientX-r.left)/r.width);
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
    const vx=1000*(event.screenX-start.prev)/Math.max(8,now-start.at);
    speed.current={vx,at:now};
    start.prev=event.screenX;
    start.at=now;
    // React to the current direction, even if we haven't crossed the starting point.
    input.current.drag = Math.sign(vx) || input.current.drag || Math.sign(dx) || 1;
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
    // The action stays active for four seconds, but the rig times its own
    // surprise so repeated pokes can progress to a frown.
    'data-mood': action==='poke' ? 'surprised' : expression,
    'data-state': state,
    'data-show': show,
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
      aria-keyshortcuts={size==='normal' ? 'Enter Space Shift+Enter Shift+F10 Alt+M' : 'Enter Space Shift+Enter Shift+F10'}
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
          cheek:Math.abs(v-.49)<.065,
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
          if (onPat && y < .31) patAt((e.clientX-bounds.left)/bounds.width);
          else if(onWave && y>.58 && y<.82 && Math.abs((e.clientX-bounds.left)/bounds.width-.5)>.09) onWave();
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
