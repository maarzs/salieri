import type { Scene } from './ambience';
import type { RoomItem } from '../components/RoomObject';
import type { RareKind } from '../components/rareArt';

export const furniture: RoomItem[] = ['lamp','plant','books','radio','pillow','desk'];
export type Room = (RoomItem|null)[];
export type Home = { scene:Scene|'off';layout:Room; light:boolean; voices:boolean; wander:boolean; perch:boolean; work:boolean };

export function restoreHome(raw:string|null):Home {
  let stored:Partial<Home> = {};
  try { stored = JSON.parse(raw || '{}') || {}; } catch { /* start fresh */ }
  const layout = stored.layout;
  const valid = Array.isArray(layout) && layout.length===6 &&
    layout.every((item,i)=>item===null || (furniture.includes(item) && layout.indexOf(item)===i));
  const scene=stored.scene;
  return {scene:scene==='rain'||scene==='shore'||scene==='fire'?scene:'off',
    layout:valid ? layout : [...furniture], light:stored.light!==false, voices:stored.voices!==false,
    wander:stored.wander===true, perch:stored.perch===true, work:stored.work!==false};
}

export function arrange(layout:Room, item:RoomItem|null, slot:number):Room {
  if (!Number.isInteger(slot) || slot<0 || slot>=layout.length || layout[slot]===item) return layout;
  const next = layout.slice();
  const prev = item ? layout.indexOf(item) : -1;
  if (prev>=0) next[prev]=layout[slot];
  next[slot]=item;
  return next;
}

export function secrets() {
  let last:RareKind|undefined, taps=0, time=-Infinity;
  return (kind:RareKind, now:number) => {
    taps = last===kind && now>=time && now-time<(kind==='sneeze'?1800:5500) ? taps+1 : 1;
    last=kind;
    time=now;
    if (taps<3) return false;
    taps=0;
    return true;
  };
}
