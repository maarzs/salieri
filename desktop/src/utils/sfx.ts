/**
 * Local Web Audio cues. Audio data is synthesized in memory.
 */
export type Cue = 'pat'|'poke'|'ball'|'sip'|'bite'|'music'|'wave'|'nap'|'read'|'equip'|'buy'|'reward'|'timer'|'lift'|'land'|'pack'|'open'|'step';
export type SfxCharacter = 'female' | 'male';
let character: SfxCharacter = 'female';

export function setSfxCharacter(next: SfxCharacter) {
  character = next;
}

let context: AudioContext | undefined;
let master: GainNode | undefined;
let volume = .45;
let muted = false;
let revision = 0;
const lastPlayed = new Map<Cue, number>();
const active = new Map<AudioScheduledSourceNode, () => void>();

function output() {
  if (muted || !volume || typeof AudioContext === 'undefined') return;
  if (!context || context.state === 'closed') {
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = volume;
    master.connect(context.destination);
  }
  return context;
}

export function primeSfx() {
  try {
    const ctx = output();
    if (ctx?.state === 'suspended') void ctx.resume().catch(() => {});
  } catch { /* Audio is optional. */ }
}

function silence() {
  ++revision;
  lastPlayed.clear();
  for (const [source, dispose] of active) {
    try { source.stop(); } catch { /* Already stopped. */ }
    dispose();
  }
}

export function setSfxVolume(next: number) {
  volume = Number.isFinite(next) ? Math.max(0, Math.min(1, next)) : 0;
  if (!volume) silence();
  if (master && context) master.gain.setTargetAtTime(volume, context.currentTime, .012);
}

export function setSfxMuted(next: boolean) {
  muted = next;
  if (muted) silence();
}

function schedule(source: AudioScheduledSourceNode, start: number, end: number, ...nodes: AudioNode[]) {
  const dispose = () => {
    source.onended = null;
    active.delete(source);
    source.disconnect();
    for (const node of nodes) node.disconnect();
  };
  active.set(source, dispose);
  source.onended = dispose;
  source.start(start);
  source.stop(end);
}

type Voice = 'marimba' | 'bell' | 'pop' | 'foley';

interface NoteOpts {
  freq: number;
  at: number;
  dur: number;
  gain: number;
  voice: Voice;
  slideTo?: number;
  pan?: number;
}

function makeVoice(ctx: AudioContext, opts: NoteOpts) {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  const start = ctx.currentTime + opts.at;
  const bell = opts.voice === 'bell';
  const end = start + opts.dur * (bell ? 1.65 : 1);

  // Female leans glassy and lifted; male is rounder and slightly lower, without changing cue identity.
  osc.type = character === 'female'
    ? (opts.voice === 'pop' || opts.voice === 'foley' ? 'triangle' : 'sine')
    : (opts.voice === 'pop' || opts.voice === 'foley' ? 'sine' : 'triangle');
  const tone = character === 'female' ? 1.025 : .975;
  osc.frequency.setValueAtTime(Math.max(30, opts.freq * tone), start);
  if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, opts.slideTo * tone), end);

  env.gain.setValueAtTime(0.0001, start);
  if (opts.voice === 'pop' || opts.voice === 'foley') {
    env.gain.exponentialRampToValueAtTime(opts.gain, start + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, end);
  } else if (opts.voice === 'bell') {
    env.gain.linearRampToValueAtTime(opts.gain, start + .006);
    env.gain.exponentialRampToValueAtTime(opts.gain * .32, start + opts.dur * .4);
    env.gain.exponentialRampToValueAtTime(0.0001, end);
  } else {
    env.gain.exponentialRampToValueAtTime(opts.gain, start + 0.012);
    env.gain.exponentialRampToValueAtTime(opts.gain * 0.4, start + opts.dur * 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, end);
  }

  let out: AudioNode = env;
  if (opts.pan && typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, opts.pan));
    env.connect(panner);
    out = panner;
  }
  osc.connect(env);
  out.connect(master!);
  schedule(osc, start, end + .02, env, out);
  // A short, slightly inharmonic strike distinguishes glass from wood.
  if (bell || opts.voice === 'marimba') {
    const partial = ctx.createOscillator();
    const tap = ctx.createGain();
    const decay = start + Math.min(.16, opts.dur * .66);
    partial.frequency.value = opts.freq * (bell ? 2.39 : 3.98);
    tap.gain.setValueAtTime(0, start);
    tap.gain.linearRampToValueAtTime(opts.gain * (bell ? .26 : .15), start + .004);
    tap.gain.exponentialRampToValueAtTime(.0001, decay);
    partial.connect(tap);
    tap.connect(master!);
    schedule(partial, start, decay + .01, tap);
  }
}

function noiseBurst(ctx: AudioContext, at: number, dur: number, gain: number, pan = 0, sweep: [number,number] = [1480,630]) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    // Rounded pressure envelope avoids a static hiss when sounds overlap.
    const fade = Math.sin(Math.PI*i/length)**2;
    data[i] = (Math.random() * 2 - 1) * fade;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  const start = ctx.currentTime + at;
  const drift=.94+Math.random()*.12;
  filter.frequency.setValueAtTime(sweep[0]*drift,start);
  filter.frequency.exponentialRampToValueAtTime(sweep[1]*drift,start+dur);
  const env = ctx.createGain();
  env.gain.value = gain;
  let out: AudioNode = env;
  if (typeof ctx.createStereoPanner === 'function') {
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    env.connect(p);
    out = p;
  }
  src.connect(filter);
  filter.connect(env);
  out.connect(master!);
  schedule(src, start, start + dur + .01, filter, env, out);
}

function baseNote(cue: Cue): number {
  // Small per-cue melodic center, nudged slightly each time for variation.
  const roots: Record<Cue, number> = {
    pat: 523.25, poke: 392.0, ball: 440.0, sip: 493.88, bite: 415.3,
    music: 523.25, wave: 466.16, nap: 329.63, read: 392.0, equip: 587.33,
    buy: 493.88, reward: 659.25, timer: 783.99,
    lift: 349.23, land: 196.0, pack: 440.0, open: 587.33, step: 164.81,
  };
  const jitter = 1 + (Math.random() - 0.5) * 0.04;
  return roots[cue] * jitter;
}

const variations = new Map<Cue, number>();

function render(ctx: AudioContext, cue: Cue) {
  // Advance only when a cue actually renders, not when a request is gated.
  const variant = variations.get(cue) ?? 0;
  variations.set(cue, (variant + 1) % 3);
  const root = baseNote(cue) * [1, 1.045, .955][variant];
  const pan = (Math.random() - 0.5) * 0.3;
  const note = (freq: number, at: number, dur: number, gain: number, voice: Voice, extra: Partial<NoteOpts> = {}) =>
    makeVoice(ctx, { freq, at, dur: dur * [1, .86, 1.12][variant], gain, voice, pan, ...extra });

  switch (cue) {
    case 'pat':
      noiseBurst(ctx, 0, .08, .035, pan);
      note(root, 0, 0.16, 0.11, 'marimba');
      note(root * 1.5, 0.07, 0.16, 0.075, 'marimba');
      break;
    case 'poke':
      noiseBurst(ctx, 0, .04, .04, -pan);
      note(root, 0, 0.12, 0.105, 'pop', { slideTo: root * 1.4 });
      note(root * 0.6, 0.02, 0.2, 0.055, 'foley');
      break;
    case 'ball':
      noiseBurst(ctx, 0, .05, .035, pan);
      note(root, 0, 0.16, 0.125, 'pop', { slideTo: root * 0.55 });
      note(root * 1.2, 0.08, 0.14, 0.085, 'marimba');
      break;
    case 'sip':
      noiseBurst(ctx, 0, .16, .043, pan, [660,1550]);
      noiseBurst(ctx, .04, .07, .035, -pan);
      note(root * .77, .12, .19, .08, 'pop', {slideTo:root * 1.35});
      note(root, 0.02, 0.16, 0.07, 'pop', { slideTo: root * 1.7 });
      break;
    case 'bite':
      noiseBurst(ctx, 0, .05, .098, pan, [3100,1150]);
      noiseBurst(ctx, .052, .035, .09, -pan);
      noiseBurst(ctx, .092, .055, .06, pan);
      note(root * .78, .015, .15, .085, 'pop', { slideTo: root * .49 });
      break;
    case 'music':
      [1, 1.5, 1.25, 1.875].forEach((m, i) => note(root * m, i * .125, .26, .09, 'marimba'));
      break;
    case 'wave':
      note(root, 0, 0.2, 0.08, 'bell', { slideTo: root * 1.06 });
      break;
    case 'nap':
      note(root, 0, 0.35, 0.09, 'marimba', { slideTo: root * 0.94 });
      note(root * 0.75, 0.16, 0.4, 0.07, 'marimba');
      break;
    case 'read':
      noiseBurst(ctx, 0, .12, .032, pan, [700,2350]);
      noiseBurst(ctx, .1, .14, .035, -pan);
      note(root, 0, 0.1, 0.072, 'marimba');
      note(root * 1.25, 0.07, 0.12, 0.072, 'marimba');
      break;
    case 'lift':
      noiseBurst(ctx, 0, .19, .029, -pan, [420,2350]);
      note(root*.84, .01, .28, .075, 'pop', {slideTo:root*1.74});
      note(root*1.42, .069, .15, .042, 'marimba');
      break;
    case 'land':
      noiseBurst(ctx, 0, .076, .054, pan, [1160,300]);
      note(root*1.24, 0, .27, .096, 'pop', {slideTo:root*.5});
      note(root*.74, .041, .19, .043, 'marimba');
      break;
    case 'pack':
      noiseBurst(ctx, 0, .092, .042, pan, [900,3000]);
      noiseBurst(ctx, .072, .09, .038, -pan, [2700,880]);
      note(root * 1.25, .13, .17, .082, 'pop', { slideTo: root * 1.05 });
      note(root, .02, .1, .045, 'foley');
      break;
    case 'open':
      noiseBurst(ctx, 0, .035, .055, pan);
      note(root, 0, .09, .085, 'pop', { slideTo: root * .9 });
      note(root * 1.5, .05, .09, .055, 'marimba');
      break;
    case 'equip':
      note(root, 0, 0.12, 0.11, 'bell');
      note(root * 1.5, 0.06, 0.16, 0.09, 'bell');
      break;
    case 'buy':
      note(root, 0, 0.12, 0.11, 'bell');
      note(root * 1.25, 0.07, 0.12, 0.1, 'bell');
      note(root * 1.5, 0.14, 0.2, 0.09, 'bell');
      break;
    case 'reward':
      [1, 1.25, 1.5, 2].forEach((m, i) => note(root * m, i * 0.075, 0.25, i === 3 ? 0.11 : 0.085, 'bell'));
      break;
    case 'timer':
      note(root, 0, 0.36, 0.14, 'bell');
      note(root * .75, .17, .55, .14, 'bell');
      break;
    case 'step':
      // A deliberately tiny, rounded footfall for walk-triggered use.
      noiseBurst(ctx, 0, .035, .008, pan, [520, 190]);
      note(root * .48, 0, .055, .012, 'foley');
      break;
  }
}

export function playCue(cue: Cue) {
  if (muted || !volume || (active.size >= 14 && cue !== 'timer')) return;
  const now = performance.now();
  if (now - (lastPlayed.get(cue) ?? -Infinity) < (cue === 'timer' || cue === 'reward' ? 500 : cue === 'lift' || cue === 'land' ? 180 : 135)) return;
  try {
    const ctx = output();
    if (!ctx) return;
    lastPlayed.set(cue, now);
    const ticket = revision;
    if (ctx.state === 'running') render(ctx, cue);
    else void ctx.resume().then(() => {
      if (ticket === revision && ctx.state === 'running' && performance.now() - now < 500) render(ctx, cue);
    }).catch(() => {});
  } catch { /* No audio device, or WebView autoplay policy. */ }
}

// Clips are served from the app itself. A mute or new request invalidates pending decodes.
let clipId = 0;
let lastClip = -Infinity;
const clips = new Map<string,AudioBuffer>();
let playing:AudioBufferSourceNode|undefined;

export function stopReaction() {
  clipId++;
  if (playing) {
    try { playing.stop(); } catch { /* already stopped */ }
    active.get(playing)?.();
    playing = undefined;
  }
}
export async function playReaction(clip:string|(()=>string)) {
  try {
    const ctx = output();
    if (!ctx || performance.now()-lastClip<900) return;
    lastClip=performance.now();
    stopReaction();
    const id=clipId, generation=revision;
    if (ctx.state==='suspended') await ctx.resume();
    const data=typeof clip==='function'?clip():clip;
    let buffer=clips.get(data);
    if (!buffer) {
      // Bundled assets and user-provided pack data are the only allowed sources.
      const url=new URL(data,location.href);
      if (url.protocol!=='data:' && url.origin!==location.origin) return;
      const bytes=url.protocol==='data:' ?
        Uint8Array.from(atob(data.split(',')[1]),ch=>ch.charCodeAt(0)).buffer :
        await (await fetch(url)).arrayBuffer();
      buffer=await ctx.decodeAudioData(bytes);
      if (revision!==generation || id!==clipId) return;
      if (clips.size>=4) clips.delete(clips.keys().next().value!);
      clips.set(data,buffer);
    }
    if (revision!==generation || id!==clipId || performance.now()-lastClip>500) return;
    playing=ctx.createBufferSource();
    playing.buffer=buffer;
    playing.connect(master!);
    schedule(playing,ctx.currentTime,ctx.currentTime+buffer.duration);
  } catch { /* Typing, pet actions and cues keep working without an audio device. */ }
}

/** Loop a locally generated sound through the same mute and volume controls as cues. */
export function loopScene(samples:Float32Array,rate:number){
  const ctx=output();
  if(!ctx || !master) return;
  const buffer=ctx.createBuffer(1,samples.length,rate);
  buffer.getChannelData(0).set(samples);
  const source=ctx.createBufferSource();
  source.buffer=buffer;
  source.loop=true;
  const gain=ctx.createGain();
  gain.gain.value=0;
  gain.gain.setTargetAtTime(.52,ctx.currentTime,.15);
  source.connect(gain);
  gain.connect(master);
  const dispose=()=>{
    source.onended=null;
    active.delete(source);
    source.disconnect();
    gain.disconnect();
  };
  active.set(source,dispose);
  source.onended=dispose;
  source.start();
  return ()=>{
    if(!active.has(source)) return;
    gain.gain.setTargetAtTime(0,ctx.currentTime,.035);
    source.stop(ctx.currentTime+.2);
  };
}
