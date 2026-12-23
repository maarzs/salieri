import { useSyncExternalStore } from 'react';
import { playCue, setSfxVolume } from '../utils/sfx';
import { Icon } from './Icon';

const key = 'salieri.effects.volume';
function load() {
  try {
    const raw = localStorage.getItem(key);
    const n = raw === null ? 45 : Number(raw);
    if (Number.isInteger(n) && n >= 0 && n <= 100) return n;
  } catch { /* Keep the default if storage is disabled. */ }
  return 45;
}

let level = load();
let previous = level || 45;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
};
setSfxVolume(level / 100);

function update(value: number) {
  level = value;
  if (value) previous = value;
  setSfxVolume(value / 100);
  try { localStorage.setItem(key, String(value)); } catch { /* Session only. */ }
  listeners.forEach(fn => fn());
}

export const useEffectsVolume=()=>useSyncExternalStore(subscribe,()=>level);

export function SoundControl({ compact = false }: { compact?: boolean }) {
  const volume = useEffectsVolume();
  if (compact) {
    const label = volume ? 'Mute sound effects' : 'Enable sound effects';
    return <button type="button" aria-label={label} title={label} onClick={() => {
      update(volume ? 0 : previous);
      if (!volume) playCue('pat');
    }}><Icon name={volume ? 'volume' : 'muted'} size={17}/></button>;
  }
  return <>
    <h2>Sound effects</h2>
    <label className="settings-field">Volume · {volume ? volume + '%' : 'Off'}
      <input type="range" min="0" max="100" step="5" value={volume}
        onChange={e => update(Number(e.target.value))}
        onPointerUp={() => playCue('pat')} onKeyUp={() => playCue('pat')}/>
    </label>
    <p className="connection-note">Applies immediately to companion actions, focus sounds, rewards and timers. Set to zero to mute effects without changing spoken replies.</p>
  </>;
}
