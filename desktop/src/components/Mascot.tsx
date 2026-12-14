import React, { useRef } from 'react';
import { PhysicalPosition } from '@tauri-apps/api/dpi';
import { getCurrentWindow } from '@tauri-apps/api/window';

import maleNeutral from '../assets/mascots/male/neutral.png';
import femaleNeutral from '../assets/mascots/female/neutral.png';
import './mascot.css';

// Artwork coordinates in the original 500 x 500 sprites. The gentleman's
// other eye is hidden by his fringe. Leave that part of the art untouched.
const faces = {
  male: {
    sprite: maleNeutral, skin: '#fce6d4', mouth: 'translate(243 203) rotate(-8)',
    lids: 'M249 168Q262 151 303 152L291 174Q272 184 251 176Z',
    lashes: 'M253 170Q272 180 294 162',
    cheeks: 'M210 200l3 -4m4 4 3 -4M271 187l4 -5m3 5 4 -5',
  },
  female: {
    sprite: femaleNeutral, skin: '#fbe4d4', mouth: 'translate(240 180)',
    lids: 'M185 138Q203 133 221 135L224 155Q210 169 193 158Z M253 132Q276 126 299 130L290 154Q266 163 254 153Z',
    lashes: 'M190 146Q203 158 219 147M258 144Q275 154 293 139',
    cheeks: 'M204 169l3 -5m4 5 3 -5M265 165l3 -5m4 5 3 -5',
  },
};

interface MascotProps {
  character: 'male' | 'female';
  emotion: string;
  isSpeaking: boolean;
  speechLevel?: number;
  status?: string;
  onClick?: () => void;
  size?: 'normal' | 'small' | 'call';
}

export const Mascot: React.FC<MascotProps> = ({
  character,
  emotion,
  isSpeaking,
  speechLevel,
  status = 'idle',
  onClick,
  size = 'normal'
}) => {
  const press = useRef<{
    x: number; y: number; scale: number; origin: Promise<PhysicalPosition>; dragging: boolean;
  } | null>(null);

  // Keep the original grab point under the pointer. Starting an OS move after
  // a short swipe can arrive after pointerup and leave the window attached.
  const move = (event: React.PointerEvent) => {
    const start = press.current;
    if (!start) return;
    const dx = event.screenX - start.x;
    const dy = event.screenY - start.y;
    if (!start.dragging && Math.hypot(dx, dy) <= 4) return;
    start.dragging = true;
    start.origin.then(origin => getCurrentWindow().setPosition(new PhysicalPosition(
      origin.x + Math.round(dx * start.scale), origin.y + Math.round(dy * start.scale)
    ))).catch(console.error);
  };
  const face = faces[character];
  const state = isSpeaking ? 'speaking' : status;
  const mood = status === 'sleeping' ? 'sleepy' : emotion;
  const level = speechLevel === undefined ? undefined : Math.max(0, Math.min(1, speechLevel));
  const awake = state === 'listening' || state === 'thinking' || isSpeaking;
  const still = !awake && mood === 'sleepy';
  const smile = mood === 'happy';
  const surprised = mood === 'surprised';
  const artwork = (
    <>
      <img key={character} src={face.sprite} alt="" className="mascot__image" draggable={false} />
      <svg className="mascot__face" viewBox="0 0 500 500" aria-hidden="true" strokeLinecap="round">
        <g className={still ? undefined : 'mascot__blink'}>
          <path d={face.lids} fill={face.skin} />
          <path d={face.lashes} stroke="#38272b" strokeWidth="5" fill="none" />
        </g>
        {smile && <path d={face.cheeks} stroke="#df766b" strokeWidth="3" opacity=".78" />}
        {(isSpeaking || smile || surprised || mood === 'sad' || mood === 'concerned' || still) && (
          <g transform={face.mouth}>
            <ellipse rx={character === 'male' ? 21 : 12} ry="6.5" fill={face.skin} />
            {isSpeaking || surprised ? (
              <g className={isSpeaking ? (level === undefined ? 'mascot__talk' : 'mascot__mouth') : undefined}
                style={isSpeaking && level !== undefined ? { transform: 'scaleY(' + (0.14 + 0.86 * level) + ')' } : undefined}>
                <ellipse rx={surprised ? 5 : 9} ry="8" fill="#642f38" />
                <ellipse cy="4" rx="4.5" ry="2.4" fill="#e58c87" />
              </g>
            ) : (
              <path d={smile ? 'M-10 -2Q0 8 11 -3' : still ? 'M-6 0h12' : 'M-8 2Q0 -5 8 2'}
                fill="none" stroke="#753f38" strokeWidth="2.8" />
            )}
          </g>
        )}
        {state === 'listening' && (
          <path className="mascot__listen" d="M386 116q21 20 0 40m16 -54q35 34 0 68"
            fill="none" stroke="#87ddaf" strokeWidth="9" />
        )}
        {smile && !awake && (
          <path className="mascot__spark" d="M391 52q3 23 20 24-17 1-20 24-3-23-20-24 17-1 20-24"
            fill="#ffe39a" stroke="#95652d" strokeWidth="2" />
        )}
      </svg>
    </>
  );
  const appearance = {
    className: 'mascot mascot--' + size,
    'data-character': character,
    'data-mood': mood,
    'data-state': state,
  };
  if (size === 'call') return <div {...appearance} aria-hidden="true">{artwork}</div>;

  return (
    <div
      {...appearance}
      role="button"
      tabIndex={0}
      aria-label={size === 'small' ? 'Collapse chat' : 'Expand chat'}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (!e.repeat) onClick?.();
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
        move(e);
        const clicked = press.current && !press.current.dragging;
        press.current = null;
        if (clicked) onClick?.();
      }}
      onLostPointerCapture={() => { press.current = null; }}
      onPointerCancel={() => { press.current = null; }}
    >
      {artwork}
    </div>
  );
};
