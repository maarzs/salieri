import React, { useEffect, useRef } from 'react';
import { PhysicalPosition } from '@tauri-apps/api/dpi';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import maleNeutral from '../assets/mascots/male/neutral.png';
import femaleNeutral from '../assets/mascots/female/neutral.png';
import { makeRig } from './mascotRig';
import { motion, type PoseInput } from './rigMotion';
import type { Outfit } from '../utils/pet';
import type { Reaction } from '../hooks/usePet';
import { drawOutfit } from './petArt';
import { drawActivity } from './petActivity';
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
  onPetMenu?: () => void;
  onPat?: () => void;
  outfit?: Outfit;
  reaction?: Reaction;
  onPoke?: (streak: number) => void;
  size?: 'normal' | 'small' | 'call';
}

export const Mascot: React.FC<MascotProps> = ({
  character, emotion, isSpeaking, speechLevel, speechShape, status = 'idle',
  onClick, onPoke, onPetMenu, onPat, outfit, reaction, size = 'normal', motionMode = 'full',
}) => {
  const press = useRef<{
    x: number; y: number; scale: number; origin: Promise<PhysicalPosition>; dragging: boolean;
  } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const activeReaction = isSpeaking || ['thinking','working','listening','transcribing'].includes(status) ? undefined : reaction;
  const action = activeReaction?.activity;
  const state = isSpeaking ? 'speaking' : action === 'nap' ? 'sleeping' : action === 'music' ? 'music'
    : action === 'read' ? 'reading' : action ? 'idle' : status;
  const expression = !action ? emotion : action === 'poke' ? 'surprised'
    : ['nap','read'].includes(action) ? 'neutral' : 'happy';
  const extras = useRef({outfit, activeReaction});
  const settings = { status: state, mood: expression, level: speechLevel, shape: speechShape };
  const input = useRef<PoseInput>({ ...settings, x: 0, y: 0, near: false, drag: 0, pokeAt: -100, pokes: 0, still: false });
  const wake = useRef<() => void>(() => {});
  useEffect(() => {
    extras.current = {outfit,activeReaction};
    Object.assign(input.current, { status: state, mood: expression, level: speechLevel, shape: speechShape });
    wake.current();
  }, [state, expression, speechLevel, speechShape, outfit, activeReaction]);

  useEffect(() => {
    const el = canvas.current!;
    const img = image.current!;
    const ctx = el.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const pref = window.matchMedia('(prefers-reduced-motion: reduce)');
    const p = input.current;
    if (motionMode !== 'full') Object.assign(p, {x:0,y:0,near:false});
    const male = character === 'male';
    const sample = motion(male);
    let active = true;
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
      const pose = sample(now / 1000, p);
      const {outfit, activeReaction: moment} = extras.current;
      const t = moment ? Math.max(0,(now - moment.start)/1000) : 0;
      if (moment?.activity === 'pat') {
        pose.closed = Math.max(pose.closed, p.still ? 1 : Math.min(1,t*5,Math.max(0,(4-t)*2)));
        if (!p.still) pose.nod += 4 * Math.sin(t*5);
      }
      if (moment && !p.still) {
        if (moment.activity === 'wave') pose.reach += .8 * Math.sin(t * 8);
        if (['coffee','tea','cake','berry'].includes(moment.activity)) {
          pose.reach += Math.sin(t * Math.PI / 4);
          if (t > 1.5 && t < 3.4) pose.jaw = .45 * Math.abs(Math.sin(t*9));
        }
      }
      draw(pose, outfit ? () => drawOutfit(ctx!, male, outfit) : undefined);
      if (moment) drawActivity(ctx!,male,moment.activity,t,p.still);
      el.hidden = false;
      img.hidden = true;
      if (!p.still) timer = setTimeout(queue, pose.fast || moment ? 24 : pose.asleep ? 136 : 67);
    }
    function begin() {
      if (draw || !active || !img.naturalWidth) return;
      draw = makeRig(ctx!, img, male);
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
      const dy = point ? (point[1] - box.top) / box.height - (male ? .34 : .29) : 0;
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
    img.addEventListener('load', begin);
    wake.current = queue;
    if (img.complete) begin();
    return () => {
      active = false;
      stop();
      img.removeEventListener('load', begin);
      pref.removeEventListener('change', queue);
      document.removeEventListener('visibilitychange', visibility);
      document.removeEventListener('pointerleave', away);
      window.removeEventListener('pointermove', pointer);
      unsub?.then(fn => fn());
      wake.current = () => {};
    };
  }, [character, size, motionMode]);

  const poke = () => {
    const p = input.current;
    const time = performance.now() / 1000;
    p.pokes = time - p.pokeAt < 2.2 ? p.pokes + 1 : 1;
    p.pokeAt = time;
    wake.current();
    onPoke?.(p.pokes);
  };
  const release = () => {
    press.current = null;
    input.current.drag = 0;
    wake.current();
  };
  const move = (event: React.PointerEvent) => {
    const start = press.current;
    if (!start) return;
    const dx = event.screenX - start.x;
    const dy = event.screenY - start.y;
    if (!start.dragging && Math.hypot(dx, dy) <= 4) return;
    start.dragging = true;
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
    'data-mood': expression,
    'data-state': state,
  };
  if (size === 'call') return <div {...appearance} aria-hidden="true">{artwork}</div>;

  return (
    <div
      {...appearance}
      role="button"
      tabIndex={0}
      aria-label={size === 'small' ? 'Collapse chat' : 'Expand chat'}
      aria-keyshortcuts="Shift+Enter Shift+F10"
      title="Click for chat · Drag to move · Right-click for companion · Shift-click to pet or poke"
      onContextMenu={e => { e.preventDefault(); if(e.shiftKey || !onPetMenu) poke(); else onPetMenu(); }}
      onKeyDown={e => {
        if (e.key === 'F10' && e.shiftKey) { e.preventDefault(); onPetMenu?.(); return; }
        if (!e.ctrlKey && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          if (!e.repeat) e.shiftKey ? poke() : onClick?.();
        }
      }}
      onPointerDown={e => {
        if (e.button !== 0) return;
        press.current = {
          x: e.screenX, y: e.screenY, scale: window.devicePixelRatio,
          origin: getCurrentWindow().outerPosition(), dragging: false,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => { if (e.buttons & 1) move(e); }}
      onPointerUp={e => {
        if (e.button !== 0) return;
        move(e);
        const clicked = press.current && !press.current.dragging;
        release();
        if (clicked && e.shiftKey) {
          const bounds = e.currentTarget.getBoundingClientRect();
          const y = (e.clientY - bounds.top) / bounds.height;
          if (onPat && y < (character === 'male' ? .30 : .26)) onPat();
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
