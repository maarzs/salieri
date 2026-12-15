import type {Item} from '../utils/pet'

export type IconName = Item|'pat'|'poke'|'ball'|'read'|'nap'|'music'|'wave'|'star'|'heart'|'paw'

const INK = '#3d2c28'
const MINT = '#bff0dd'
const PINK = '#ffb7c5'
const GOLD = '#ffe1a3'
const LAV = '#d9ccf5'
const CREAM = '#fff8ee'

const dots = (x: number, y: number) => <circle cx={x} cy={y} r={1.1} fill={CREAM} />

const wrap = (body: JSX.Element, size: number) =>
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false"
    stroke={INK} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{body}</svg>

const ICONS: Record<IconName, JSX.Element> = {
  tea: <>
    <path d="M7 15h18l-2.4 9.2a3 3 0 0 1-2.9 2.3h-7.4a3 3 0 0 1-2.9-2.3L7 15z" fill={MINT} />
    <path d="M25 17.5h1.4a2.6 2.6 0 0 1 0 5.2H24" fill="none" />
    <path d="M8.4 15c1.6-2.6 5-2.6 6.6 0 1.6-2.6 5-2.6 6.6 0" fill={CREAM} />
    <path d="M19 16.5 16.4 12l2.6-.8 2.2 4.6" fill={GOLD} />
    {dots(11.6, 20.4)}
  </>,
  coffee: <>
    <path d="M8 12h16l-1.8 12.4a3 3 0 0 1-3 2.6h-6.4a3 3 0 0 1-3-2.6L8 12z" fill={GOLD} />
    <path d="M6.6 12h18.8l-1.2-3.6a2 2 0 0 0-1.9-1.4H9.7a2 2 0 0 0-1.9 1.4L6.6 12z" fill={PINK} />
    <path d="M8.8 17.6h14.4M9.6 22.4h12.8" />
    {dots(12, 25.6)}
  </>,
  cake: <>
    <path d="M6.4 15h19.2v7.6a2.4 2.4 0 0 1-2.4 2.4H8.8a2.4 2.4 0 0 1-2.4-2.4V15z" fill={GOLD} />
    <path d="M6.4 16.6c2 2 4.2 2 6.2 0s4.2-2 6.2 0 4.2 2 6.8 0" fill="none" stroke={PINK} strokeWidth="2.4" />
    <path d="M16 9.4v3.2" />
    <path d="M16 9.2c1.6-.2 2.4-1.4 2.4-2.8-1.6.2-2.4 1.4-2.4 2.8z" fill={PINK} />
    {dots(10.6, 21.6)}
  </>,
  berry: <>
    <path d="M16 10.4c5.4 0 9 3.2 9 8.2 0 4.4-3.6 8.6-9 8.6s-9-4.2-9-8.6c0-5 3.6-8.2 9-8.2z" fill={PINK} />
    <path d="M10 10.4c1.4-1 3-1.4 6-1.4s4.6.4 6 1.4c-.8 1.2-2.6 1.8-6 1.8s-5.2-.6-6-1.8z" fill={MINT} />
    <path d="M16 9V6.6" />
    <path d="M11.6 16.2v2.2M16 18.2v2.2M20.4 16.2v2.2M13.4 22.4v2M18.6 22.4v2" stroke={INK} strokeWidth="1.4" />
    {dots(13, 15.4)}
  </>,
  ears: <>
    <path d="M4 24 4 6Q10 7 16 16Q22 7 28 6L28 24Q16 13 4 24Z" fill={MINT} />
    <path d="M7 18 7 11 12 16ZM25 18 25 11 20 16Z" fill={PINK} />
    {dots(11.4, 15.6)}
  </>,
  crown: <>
    <path d="M5.6 22.4 6.4 11l4.6 4.4L16 7.6l5 7.8 4.6-4.4.8 11.4H5.6z" fill={GOLD} />
    <path d="M6 22.4h20v3.2H6z" fill={PINK} />
    <circle cx="16" cy="20.4" r="1.8" fill={LAV} />
    {dots(9.4, 20.4)}
  </>,
  glasses: <>
    <circle cx="10.4" cy="16.6" r="5" fill={MINT} fillOpacity="0.55" />
    <circle cx="21.6" cy="16.6" r="5" fill={MINT} fillOpacity="0.55" />
    <path d="M15.4 16.2c.6-.6 1.6-.6 2.2 0M5.4 15.6 4 14.4M26.6 15.6 28 14.4" fill="none" />
    {dots(8.8, 14.6)}
  </>,
  flower: <>
    <g fill={PINK}>
      <circle cx="16" cy="9.4" r="3.4" /><circle cx="22" cy="13.6" r="3.4" /><circle cx="20" cy="20.2" r="3.4" />
      <circle cx="12" cy="20.2" r="3.4" /><circle cx="10" cy="13.6" r="3.4" />
    </g>
    <circle cx="16" cy="15.4" r="3.6" fill={GOLD} />
    {dots(15.2, 14.4)}
  </>,
  bow: <>
    <path d="M15.4 13.4c-4-4.6-9.4-5-9.4-1.6s5.4 3.4 9.4 3.4zM16.6 13.4c4-4.6 9.4-5 9.4-1.6s-5.4 3.4-9.4 3.4z" fill={PINK} />
    <path d="M15 18c-4 4.6-9.4 5-9.4 1.6S11 16.2 15 16.2zM17 18c4 4.6 9.4 5 9.4 1.6S21 16.2 17 16.2z" fill={PINK} />
    <circle cx="16" cy="15.6" r="3" fill={LAV} />
    {dots(15, 14.6)}
  </>,
  pat: <>
    <path d="M9.4 26.6c-.6-6 2.4-10 6.6-10s7.2 4 6.6 10H9.4z" fill={MINT} />
    <circle cx="16" cy="12.4" r="5.4" fill={CREAM} />
    <path d="M13.4 12.4h.2M18.4 12.4h.2" strokeWidth="2.2" />
    <path d="M14.6 15.2c.8.8 2 .8 2.8 0" fill="none" />
    {dots(11.8, 26)}
  </>,
  poke: <>
    <path d="M10.4 26.6c-.6-6 2.2-10 5.6-10s6.2 4 5.6 10H10.4z" fill={LAV} />
    <circle cx="16" cy="12.4" r="5.2" fill={CREAM} />
    <path d="M13.6 11.6h.2M18 11.6h.2" strokeWidth="2.2" />
    <ellipse cx="16" cy="15" rx="1.4" ry="1.2" fill={PINK} />
    <path d="M22 7.6c1.6-.4 2.4.6 2.4 1.8" fill="none" />
    {dots(11.6, 25.6)}
  </>,
  ball: <>
    <circle cx="16" cy="16" r="9.6" fill={MINT} />
    <path d="M6.4 16h19.2" />
    <path d="M16 6.4v19.2" fill="none" stroke={CREAM} strokeWidth="1.2" />
    <circle cx="16" cy="16" r="3.2" fill={PINK} />
    {dots(11.2, 11.4)}
  </>,
  read: <>
    <path d="M4.6 9.4c3.8-1.2 7.4-.8 11.4 1.2v14c-4-2-7.6-2.4-11.4-1.2V9.4z" fill={MINT} />
    <path d="M27.4 9.4c-3.8-1.2-7.4-.8-11.4 1.2v14c4-2 7.6-2.4 11.4-1.2V9.4z" fill={CREAM} />
    <path d="M16 10.6v14" />
    {dots(8, 14)}
  </>,
  nap: <>
    <path d="M8 22.6c0-6 3.6-10.4 8-10.4s8 4.4 8 10.4H8z" fill={LAV} />
    <circle cx="16" cy="9.6" r="4.6" fill={CREAM} />
    <path d="M13.4 9.6c.8.8 1.6.8 2.2 0M16.8 9.6c.8.8 1.6.8 2.2 0" fill="none" />
    <path d="M6.6 27.4h18.8" />
    {dots(9.6, 21.6)}
  </>,
  music: <>
    <path d="M12.6 9.4 24 6.6v13.2" fill="none" strokeWidth="2" />
    <ellipse cx="10.4" cy="22.4" rx="3.4" ry="2.8" fill={PINK} />
    <ellipse cx="21.8" cy="19.8" rx="3.4" ry="2.8" fill={MINT} />
    {dots(9.6, 21.4)}
  </>,
  wave: <>
    <path d="M10 20.6c-.6-3 1-5 3-5.6V9.6a2 2 0 0 1 4 0v6" fill={CREAM} />
    <path d="M17 15.2v-2a2 2 0 0 1 4 0v8.2a6 6 0 0 1-6 6h-1.6a6 6 0 0 1-5.2-3.2L7 19.4c-.8-1.6.8-3.2 2.4-2.2l1.6 1.2" fill={CREAM} />
    <path d="M9.4 10.4c-1.4-1.2-1.4-3 0-4.2M6.6 6.4c1-.8 1.6-2 1.4-3.2" fill="none" stroke={PINK} />
    {dots(17.6, 24)}
  </>,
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

export function PetIcon({name, size = 32}:{name: Item|'pat'|'poke'|'ball'|'read'|'nap'|'music'|'wave'|'star'|'heart'|'paw'; size?: number}) {
  return wrap(ICONS[name], size)
}
