import type { JSX } from 'react'

type Seed = 'sunflower' | 'tulip' | 'daisy'

const INK = '#3d2c28'
const SOIL = '#5a3d2e'
const SOIL_DARK = '#4a3024'
const CLAY = '#c96f4a'
const CLAY_DARK = '#a85536'
const CLAY_LIGHT = '#e39a76'
const LEAF = '#4f9a55'
const LEAF_DARK = '#37774a'
const MOSS = '#9fc46b'

function bloom(seed: Seed): JSX.Element {
  if (seed === 'sunflower') {
    return (
      <g>
        <g fill="#f7c948" stroke={INK} strokeWidth="0.8" strokeLinejoin="round">
          <ellipse cx="50" cy="23" rx="4.4" ry="8" />
          <ellipse cx="50" cy="43" rx="4.4" ry="8" />
          <ellipse cx="30" cy="33" rx="8" ry="4.4" />
          <ellipse cx="70" cy="33" rx="8" ry="4.4" />
          <ellipse cx="36" cy="24" rx="4.2" ry="7.6" transform="rotate(-45 36 24)" />
          <ellipse cx="64" cy="24" rx="4.2" ry="7.6" transform="rotate(45 64 24)" />
          <ellipse cx="36" cy="42" rx="4.2" ry="7.6" transform="rotate(45 36 42)" />
          <ellipse cx="64" cy="42" rx="4.2" ry="7.6" transform="rotate(-45 64 42)" />
        </g>
        <circle cx="50" cy="33" r="8.6" fill="#8a5a34" stroke={INK} strokeWidth="0.9" />
        <circle cx="47" cy="30.5" r="1.1" fill="#b47b47" />
        <circle cx="52.5" cy="31" r="1.1" fill="#b47b47" />
        <circle cx="49.5" cy="35.5" r="1.1" fill="#b47b47" />
      </g>
    )
  }
  if (seed === 'tulip') {
    return (
      <g>
        <path d="M43 44c-4-5-4-13 1-17 3 4 4 8 6 12 2-4 3-8 6-12 5 4 5 12 1 17-4 4-10 4-14 0z"
          fill="#f08fa8" stroke={INK} strokeWidth="0.9" strokeLinejoin="round" />
        <path d="M50 39c-2-4-2-8-1-11 2 3 3 7 3 11z" fill="#f9b3c4" />
        <path d="M47 43c-2-3-2-6-1-8 2 2 3 5 3 8z" fill="#e8748f" />
      </g>
    )
  }
  return (
    <g>
      <g fill="#fffaf0" stroke={INK} strokeWidth="0.8" strokeLinejoin="round">
        <ellipse cx="50" cy="23" rx="4.2" ry="7.6" />
        <ellipse cx="50" cy="43" rx="4.2" ry="7.6" />
        <ellipse cx="30" cy="33" rx="7.6" ry="4.2" />
        <ellipse cx="70" cy="33" rx="7.6" ry="4.2" />
        <ellipse cx="36" cy="24" rx="4" ry="7.2" transform="rotate(-45 36 24)" />
        <ellipse cx="64" cy="24" rx="4" ry="7.2" transform="rotate(45 64 24)" />
        <ellipse cx="36" cy="42" rx="4" ry="7.2" transform="rotate(45 36 42)" />
        <ellipse cx="64" cy="42" rx="4" ry="7.2" transform="rotate(-45 64 42)" />
      </g>
      <circle cx="50" cy="33" r="7.2" fill="#f7c948" stroke={INK} strokeWidth="0.9" />
      <circle cx="48" cy="31.5" r="1" fill="#e8a92c" />
      <circle cx="52" cy="34.5" r="1" fill="#e8a92c" />
    </g>
  )
}

export function GardenFlower({ seed, growth }: { seed: Seed; growth: number }) {
  const stage = growth
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      {/* ground shadow */}
      <ellipse cx="50" cy="95" rx="33" ry="3.6" fill="#3d2c28" opacity="0.16" />

      {/* back rim */}
      <ellipse cx="50" cy="66" rx="27" ry="6.2" fill={CLAY_DARK} />
      <ellipse cx="50" cy="65.4" rx="24.5" ry="4.8" fill={SOIL_DARK} />

      {/* soil crumbs */}
      <g fill={SOIL}>
        <circle cx="36" cy="64" r="1.6" />
        <circle cx="44" cy="66.6" r="1.3" />
        <circle cx="57" cy="65.6" r="1.5" />
        <circle cx="64" cy="64.2" r="1.2" />
      </g>

      {/* plant */}
      <g strokeLinejoin="round">
        {stage === 0 && (
          <g>
            <path d="M50 66c0-4 0-6 0-8" fill="none" stroke={LEAF_DARK} strokeWidth="1.8" strokeLinecap="round" />
            <path d="M50 60c-3-1-5-3-5-5 3 0 5 2 5 5z" fill={LEAF} stroke={INK} strokeWidth="0.7" />
            <path d="M50 61c3-1 5-3 5-5-3 0-5 2-5 5z" fill={LEAF} stroke={INK} strokeWidth="0.7" />
          </g>
        )}
        {stage >= 1 && (
          <g>
            <path d="M50 66c0-8 1-14 0-20" fill="none" stroke={LEAF_DARK} strokeWidth="2.2" strokeLinecap="round" />
            <path d="M49.6 57c-6-1-10-4-11-8 5-1 9 1 11 8z" fill={LEAF} stroke={INK} strokeWidth="0.8" />
            <path d="M50.4 52c6-1 10-4 11-8-5-1-9 1-11 8z" fill={LEAF} stroke={INK} strokeWidth="0.8" />
            <path d="M49.8 57c-3-1-5-3-6-5" fill="none" stroke={LEAF_DARK} strokeWidth="0.7" strokeLinecap="round" />
          </g>
        )}
        {stage === 2 && (
          <g>
            <path d="M50 46c0-3 0-5 0-7" fill="none" stroke={LEAF_DARK} strokeWidth="1.6" strokeLinecap="round" />
            <path d="M50 39c-3.4 0-5.4-2.6-5-6 3 .4 5 2.6 5 6z" fill="#f9c4d4" stroke={INK} strokeWidth="0.8" />
            <path d="M50 39c3.4 0 5.4-2.6 5-6-3 .4-5 2.6-5 6z" fill="#f08fa8" stroke={INK} strokeWidth="0.8" />
            <path d="M50 40c-1.6-2-2-4-1.6-6 1.6 1.6 2.4 3.6 1.6 6z" fill={LEAF} stroke={INK} strokeWidth="0.7" />
          </g>
        )}
        {stage === 3 && (
          <g>
            <path d="M50 46c0-3 0-5 0-6" fill="none" stroke={LEAF_DARK} strokeWidth="1.8" strokeLinecap="round" />
            {bloom(seed)}
          </g>
        )}
      </g>

      {/* front planter body */}
      <path d="M25 66h50l-5.5 21c-.6 2.2-2.2 3.4-4.4 3.4H34.9c-2.2 0-3.8-1.2-4.4-3.4L25 66z"
        fill={CLAY} stroke={INK} strokeWidth="1.1" strokeLinejoin="round" />
      {/* left soft light */}
      <path d="M27.4 68.6h6.2l-4.8 18.2c-.5 .9-1.2 1.4-2 1.6z" fill={CLAY_LIGHT} opacity="0.75" />
      {/* right shade */}
      <path d="M70 68.6h2.6l-4.4 17.2c-.6 2.2-2.2 3.4-4.4 3.4h-3z" fill={CLAY_DARK} opacity="0.45" />
      {/* rim highlight */}
      <path d="M26.4 67.4c7.6 2.4 39.6 2.4 47.2 0" fill="none" stroke="#f3b795" strokeWidth="1" strokeLinecap="round" opacity="0.8" />
      {/* engraved leaf on planter */}
      <g fill="none" stroke="#8a4229" strokeWidth="0.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M50 82.5c-4.4-.4-7.2-3-7.6-6.8 4.2.2 7.2 2.6 7.6 6.8z" />
        <path d="M50 82.5c4.4-.4 7.2-3 7.6-6.8-4.2.2-7.2 2.6-7.6 6.8z" />
        <path d="M50 83.5v-8.6" />
      </g>
      {/* moss flecks */}
      <g fill={MOSS} opacity="0.9">
        <circle cx="32" cy="78" r="1.1" />
        <circle cx="35" cy="80.6" r="0.7" />
        <circle cx="65" cy="86" r="1" />
        <circle cx="62" cy="84" r="0.6" />
        <circle cx="45" cy="88.6" r="0.7" />
      </g>
      {/* base foot shadow */}
      <path d="M33 91h34" fill="none" stroke={INK} strokeWidth="0.9" strokeLinecap="round" opacity="0.25" />
    </svg>
  )
}
