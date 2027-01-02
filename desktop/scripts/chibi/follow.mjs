const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const neutral = Object.freeze({swing: 0, hair: 0, squash: 0, lean: 0, hop: 0});

// Each rig owns its own spring state; no wall clock or shared mutable state.
export function followThrough() {
  let swing = 0, swingVelocity = 0;
  let hair = 0, hairVelocity = 0;
  let lean = 0, leanVelocity = 0;
  let landing = 0, landingVelocity = 0;
  let held = false, releaseAge = -1;

  function reset() {
    swing = swingVelocity = hair = hairVelocity = 0;
    lean = leanVelocity = landing = landingVelocity = 0;
    held = false;
    releaseAge = -1;
  }

  return ({action, dt, tilt, still, snap, desk, seat}) => {
    const carrying = action === 'carry';
    if (still || snap || desk || seat) {
      reset();
      held = carrying && !still && !desk && !seat;
      return neutral;
    }
    if (!held && !carrying && releaseAge < 0) return neutral;
    const drag = Number.isFinite(tilt) ? clamp(tilt, -1, 1) : 0;
    // Cap time after a suspended tab, and substep to keep springs stable at low FPS.
    const elapsed = Number.isFinite(dt) ? clamp(dt, 0, .25) : 0;
    if (held && !carrying) {
      landingVelocity = 1.22;
      leanVelocity += lean > 0 ? 1.05 : -1.05;
      releaseAge = 0;
    } else if (carrying) {
      landing = landingVelocity = 0;
      releaseAge = -1;
    }
    held = carrying;

    const steps = Math.max(1, Math.ceil(elapsed / .008));
    const h = elapsed / steps;
    for (let i = 0; i < steps; i++) {
      const swingTarget = carrying ? -drag * .25 : 0;
      const hairTarget = carrying ? -drag * .17 : 0;
      const leanTarget = carrying ? -drag * .035 : 0;
      swingVelocity += ((swingTarget - swing) * 65 - swingVelocity * 11) * h;
      swing += swingVelocity * h;
      hairVelocity += ((hairTarget - hair) * 42 - hairVelocity * 8) * h;
      hair += hairVelocity * h;
      leanVelocity += ((leanTarget - lean) * 55 - leanVelocity * 12) * h;
      lean += leanVelocity * h;
      landingVelocity += (-landing * 180 - landingVelocity * 18) * h;
      landing += landingVelocity * h;
    }
    if (releaseAge >= 0) releaseAge += elapsed;
    // A small positive-only rebound follows the initial compression.
    const hopAge = releaseAge - .12;
    const hop = hopAge > 0 && hopAge < .34
      ? .018 * Math.sin(Math.PI * hopAge / .34)
      : 0;
    if (releaseAge > 1.5) {
      reset();
      return neutral;
    }
    return {
      swing: clamp(swing, -.35, .35),
      hair: clamp(hair, -.25, .25),
      squash: clamp(landing, 0, .05),
      lean: clamp(lean, -.06, .06),
      hop
    };
  };
}
