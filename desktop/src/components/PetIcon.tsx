import { cells } from './careArt'
import { Illustration } from './Illustration'
import type {Item} from '../utils/pet'

export type IconName = Item|'pat'|'poke'|'ball'|'read'|'nap'|'music'|'wave'|'star'|'heart'|'paw'

const INK = '#3d2c28'
const MINT = '#bff0dd'
const PINK = '#ffb7c5'
const GOLD = '#ffe1a3'
const CREAM = '#fff8ee'

const dots = (x: number, y: number) => <circle cx={x} cy={y} r={1.1} fill={CREAM} />

const wrap = (body: JSX.Element, size: number) =>
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false"
    stroke={INK} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{body}</svg>

// Tiny status glyphs stay vector at title-bar sizes.
const ICONS = {
  star: <>
    <path d="M16 6.2l2.9 6 6.6.9-4.8 4.6 1.2 6.5L16 21.1l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9L16 6.2z" fill={GOLD} />
    {dots(13.4, 13.4)}
  </>,
  heart: <>
    <path d="M16 26.4S5.6 19.6 5.6 12.6a5 5 0 0 1 10.4-2.4 5 5 0 0 1 10.4 2.4C26.4 19.6 16 26.4 16 26.4z" fill={PINK} />
    {dots(11.4, 12.2)}
  </>,
  paw: <>
    <path d="M16 17c4.2 0 7 2.6 7 5.4 0 2.8-2.8 3.2-7 3.2s-7-.4-7-3.2C9 19.6 11.8 17 16 17z" fill={MINT} />
    <g fill={MINT}>
      <circle cx="8.8" cy="14.6" r="3" /><circle cx="13.4" cy="10.4" r="3" /><circle cx="18.6" cy="10.4" r="3" /><circle cx="23.2" cy="14.6" r="3" />
    </g>
    {dots(14, 22.4)}
  </>,
}

export function PetIcon({name, size = 32}:{name: IconName; size?: number}) {
  if (name==='star' || name==='heart' || name==='paw') return wrap(ICONS[name],size)
  return <Illustration sheet="care" index={cells[name]} size={size}/>
}
