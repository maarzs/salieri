/** Absolute deadlines survive a suspended or throttled WebView. */
export type Focus = { phase: 'focus' | 'break'; duration: number; end: number; paused: number };
export function beginFocus(minutes: number, now: number, phase: Focus['phase'] = 'focus'): Focus {
  const duration = minutes * 60000;
  return { phase, duration, end: now + duration, paused: 0 };
}
export function remaining(state: Focus, now: number) {
  return state.paused || Math.max(0, state.end - now);
}
export function toggleFocus(state: Focus, now: number): Focus {
  if (state.paused) return { ...state, end: now + state.paused, paused: 0 };
  return { ...state, paused: remaining(state, now) };
}
export function clock(ms: number) {
  const seconds = Math.ceil(ms / 1000);
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}
