/** A reversal across the crown counts, a single mouse pass does not. */
export function strokeTracker() {
  let last = -Infinity, fired = -Infinity, anchor = 0, peak = 0, direction = 0;
  function reset() { last = -Infinity; direction = 0; }
  function sample(x:number,y:number,now:number) {
    if (![x,y,now].every(Number.isFinite) || x<0 || x>1 || y<0 || y>1) {
      reset();
      return false;
    }
    if (now-last>260 || now<last) { anchor=peak=x; direction=0; }
    last=now;
    if (!direction && Math.abs(x-anchor)>=.22) {
      direction=Math.sign(x-anchor);
      peak=x;
    }
    if ((x-peak)*direction>0) peak=x;
    if ((peak-x)*direction<.19 || now-fired<850) return false;
    fired=now;
    reset();
    return true;
  }
  return {reset,sample};
}

export function carrySpring() {
  const LIMIT = .2, A = 90, RAMP = 350;
  let x = 0, v = 0, last = -1, carry = 0;
  return (nowMs: number, velocityX: number, held: boolean): number => {
    if (!Number.isFinite(nowMs)) return x;
    const vel = Number.isFinite(velocityX) ? velocityX : 0;
    const dt = last < 0 || nowMs <= last ? 0 : Math.min(.05, (nowMs - last) / 1000);
    last = nowMs;
    const target = held ? Math.max(-LIMIT, Math.min(LIMIT, vel * .00016)) : 0;
    carry = Math.max(0, Math.min(1, carry + (held ? 1 : -1) * dt / (RAMP / 1000)));
    const goal = target * carry, steps = Math.max(1, Math.ceil(dt / .008));
    for (let i = 0; i < steps; i++) {
      const h = dt / steps;
      v += ((goal - x) * A - 2 * Math.sqrt(A) * v) * h;
      x += v * h;
    }
    if (!held && Math.abs(x) < 1e-5 && Math.abs(v) < 1e-4) { x = 0; v = 0; }
    return Math.max(-LIMIT, Math.min(LIMIT, x));
  };
}
