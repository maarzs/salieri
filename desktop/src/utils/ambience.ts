export type Scene = 'rain' | 'shore' | 'fire';


function mixSeed(seed: number): number {
  let x = seed | 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return (x >>> 0) || 0x9e3779b9;
}

/**
 * One-pole lowpass coefficient for the given cutoff/rate.
 */
function lpAlpha(rate: number, cutoff: number): number {
  return 1 - Math.exp((-2 * Math.PI * cutoff) / Math.max(1, rate));
}

/**
 * Pure math offline generator. One mono Float32Array, loopable via end crossfade.
 */
export function ambience(scene: Scene, rate: number, seconds: number, seed: number): Float32Array {
  const sr = Number.isFinite(rate) ? Math.min(48000,Math.max(8000,Math.floor(rate))) : 22050;
  const dur = Number.isFinite(seconds) ? Math.min(30,Math.max(0,seconds)) : 0;
  const total = Math.max(1, Math.floor(sr * dur));
  if (dur <= 0) return new Float32Array(0);

  // Crossfade fraction keeps seams inaudible while preserving loop length.
  const fade = Math.min(total, Math.max(1, Math.floor(sr * Math.min(0.25, dur * 0.2))));
  const body = total + fade;
  const out = new Float32Array(body);

  // Core layers
  let s = mixSeed(seed);
  let s2 = mixSeed(seed ^ 0x5f3759df);
  let s3 = mixSeed(seed ^ 0x1b873593);

  // Small helpers for deterministic noise
  const next1 = (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
  const next2 = (): number => {
    s2 = (Math.imul(s2, 22695477) + 1) >>> 0;
    return s2 / 0x100000000;
  };
  const next3 = (): number => {
    s3 = (Math.imul(s3, 1103515245) + 12345) >>> 0;
    return s3 / 0x100000000;
  };

  // Layer gains tuned to achieve roughly 0.07 RMS with sparse transients.
  const noise = (): number => (next1() * 2 - 1);

  if (scene === 'rain') {
    // Soft hiss: highpassed/filtered noise, plus sparse droplets.
    const aHp = lpAlpha(sr, 1200);
    const aLp = lpAlpha(sr, 6000);
    let zHp = 0;
    let zLp = 0;
    let hissRms = 0;
    // Predecessor for warmth
    let zLo = 0;
    const aLo = lpAlpha(sr, 160);
    const hiss = new Float32Array(body);
    for (let i = 0; i < body; i++) {
      const w = noise();
      zHp += aHp * (w - zHp);
      const hp = w - zHp;
      zLp += aLp * (hp - zLp);
      zLo += aLo * (zLp - zLo);
      const v = 0.16 * (zLp * 0.75 + zLo * 0.25);
      hiss[i] = v;
      hissRms += v * v;
    }
    hissRms = Math.sqrt(hissRms / body) || 1;
    const norm = 0.065 / hissRms;

    // Sparse droplets: exponential decay ticks on a Poisson-ish schedule.
    const drops = new Float32Array(body);
    let nextDrop = 0;
    const dropMean = sr * 0.035; // ~one every 35ms
    while (nextDrop < body) {
      const u = next2();
      const gap = -Math.log(1 - Math.min(0.9999, u)) * dropMean;
      const pos = Math.floor(nextDrop + gap);
      if (pos >= body) break;
      const amp = 0.35 + 1.05 * next3();
      const decay = 40 + 220 * next2();
      const len = Math.min(body - pos, Math.floor(decay * 4));
      for (let k = 0; k < len; k++) {
        const env = Math.exp(-k / decay);
        drops[pos + k] += amp * env * (k === 0 ? 0.8 : (next1() * 2 - 1) * 0.35);
      }
      nextDrop = pos + 1;
    }

    for (let i = 0; i < body; i++) {
      out[i] = hiss[i] * norm + drops[i] * 0.12;
    }
  } else if (scene === 'shore') {
    // Darker rolling wash: lowpassed noise with slow swell modulation.
    const aWash = lpAlpha(sr, 420);
    const aSub = lpAlpha(sr, 110);
    let zW = 0;
    let zS = 0;
    let washRms = 0;
    const swell = dur/Math.max(1,Math.round(dur/6));
    const wash = new Float32Array(body);
    for (let i = 0; i < body; i++) {
      const w = noise();
      zW += aWash * (w - zW);
      zS += aSub * (zW - zS);
      const t = i / sr;
      const mod = 0.66 + 0.34 * Math.sin((2 * Math.PI * t) / swell);
      const v = (zW * 0.6 + zS * 0.4) * mod;
      wash[i] = v;
      washRms += v * v;
    }
    washRms = Math.sqrt(washRms / body) || 1;
    const norm = 0.068 / washRms;

    // Occasional brighter foam accents
    const foam = new Float32Array(body);
    const foamCut = lpAlpha(sr, 1600);
    let zF = 0;
    for (let i = 0; i < body; i++) {
      const t = i / sr;
      const crest = Math.max(0, Math.sin((2 * Math.PI * t) / swell));
      const g = crest * crest * crest * 0.12;
      const w = noise();
      zF += foamCut * (w - zF);
      foam[i] = zF * g;
    }

    for (let i = 0; i < body; i++) {
      out[i] = wash[i] * norm + foam[i] * 0.5;
    }
  } else {
    // Fire: low roar with a gentle flicker and sparse wood crackles.
    const aRoar = lpAlpha(sr, 180);
    const aAir = lpAlpha(sr, 900);
    let zR = 0;
    let zA = 0;
    let roarRms = 0;
    const roar = new Float32Array(body);
    let flick = 0;
    const aFlick = lpAlpha(sr, 3);
    for (let i = 0; i < body; i++) {
      const w = noise();
      zR += aRoar * (w - zR);
      zA += aAir * (w - zA);
      flick += aFlick * ((next2() * 2 - 1) - flick);
      const mod = 0.72 + 0.28 * flick;
      const v = (zR * 0.8 + zA * 0.2) * mod;
      roar[i] = v;
      roarRms += v * v;
    }
    roarRms = Math.sqrt(roarRms / body) || 1;
    const norm = 0.066 / roarRms;

    // Wood crackles: brief band-limited bursts.
    const crackle = new Float32Array(body);
    const mean = sr * 0.23;
    let nextC = 0;
    while (nextC < body) {
      const u = next3();
      const gap = -Math.log(1 - Math.min(0.9999, u)) * mean;
      const pos = Math.floor(nextC + gap);
      if (pos >= body) break;
      const amp = 0.25 + 0.55 * next2();
      const decay = 18 + 90 * next1();
      const len = Math.min(body - pos, Math.floor(decay * 5));
      for (let k = 0; k < len; k++) {
        const env = Math.exp(-k / decay);
        // Filtered noise burst to avoid harsh clicks.
        const n = next1() * 2 - 1;
        crackle[pos + k] += amp * env * n * (k === 0 ? 0.5 : 0.28);
      }
      nextC = pos + 1;
    }

    for (let i = 0; i < body; i++) {
      out[i] = roar[i] * norm + crackle[i] * 0.46;
    }
  }

  // Continue rendering through the loop boundary. Blend this extra tail
  // into the opening samples so the seam has no silence or hard reset.
  for(let i=0;i<fade;i++){
    const angle=i/fade*Math.PI/2;
    out[i]=out[i]*Math.sin(angle)+out[total+i]*Math.cos(angle);
  }
  let sum=0, sq=0;
  for(let i=0;i<total;i++){
    sum+=out[i];
    sq+=out[i]*out[i];
  }
  const dc=sum/total;
  const gain=.07/Math.sqrt(Math.max(1e-8,sq/total-dc*dc));
  for(let i=0;i<total;i++) out[i]=Math.max(-.5,Math.min(.5,(out[i]-dc)*gain));
  return out.subarray(0,total);
}
