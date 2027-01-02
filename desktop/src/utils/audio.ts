/** Use the same samples for output and facial animation. */
let context: AudioContext | undefined;
let release: (() => void) | undefined;
let playing: HTMLAudioElement | undefined;
let transport: ReturnType<typeof controls> | undefined;

// Only expose the current clip to the UI. Old controls become inert as soon
// as another reply replaces it, including while play() is pending.
function controls(audio:HTMLAudioElement, fail:()=>void) {
  let held=false;
  function resume(){
    if(playing!==audio)return;
    held=false;
    prepareAudio();
    void audio.play().catch(()=>{if(!held && playing===audio && audio.paused)fail();});
  }
  return {
    get paused(){return held;},
    get duration(){return Number.isFinite(audio.duration)?audio.duration:0;},
    get position(){return audio.currentTime;},
    toggle(){
      if(playing!==audio)return;
      if(held)return resume();
      held=true;
      audio.pause();
    },
    seek(at:number){
      if(playing===audio && Number.isFinite(at) && this.duration)
        audio.currentTime=Math.min(this.duration-.01,Math.max(0,at));
    },
    replay(){
      this.seek(0);
      if(held)resume();
    }
  };
}
export const currentPlayback=()=>transport;

// Sample once per paint, including after a stalled stream or a remounted rig.
export function playbackSeconds() {
  return playing?.currentTime ?? 0;
}

export function prepareAudio() {
  try {
    if (!context || context.state === 'closed') context = new AudioContext();
    if (context.state === 'suspended') void context.resume().catch(() => {});
  } catch { /* Audio elements still work without a Web Audio analyser. */ }
}

export type SpeechShape = 'closed' | 'round' | 'open' | 'wide';

export interface PlaybackCallbacks {
  onStart: () => void;
  onLevel: (value: number, shape?: SpeechShape) => void;
  onEnd: () => void;
  onError: (reason?: string) => void;
}

export function stopCurrentAudio() {
  release?.();
}

export function playBase64Audio(data: string, callbacks: PlaybackCallbacks, timings?: unknown) {
  // Ignore malformed timing metadata rather than compromising playback or the analyser.
  const cues: [number, number, SpeechShape][] = Array.isArray(timings) ? timings.filter(
    (cue): cue is [number, number, SpeechShape] => Array.isArray(cue) && cue.length === 3 &&
      typeof cue[0] === 'number' && Number.isFinite(cue[0]) && cue[0] >= 0 &&
      typeof cue[1] === 'number' && Number.isFinite(cue[1]) && cue[1] > cue[0] &&
      (cue[2] === 'closed' || cue[2] === 'open' || cue[2] === 'wide' || cue[2] === 'round')
  ) : [];
  stopCurrentAudio();
  prepareAudio();
  const audio = new Audio('data:audio/wav;base64,' + data);
  let source: MediaElementAudioSourceNode | undefined;
  let analyser: AnalyserNode | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let watchdog: ReturnType<typeof setInterval> | undefined;
  let active = true;
  let started = false;
  let timedTimer: ReturnType<typeof setInterval> | undefined;
  let analyserLevel: number | undefined;
  const cleanup = () => {
    active = false;
    if (playing === audio) {
      playing = undefined;
      transport = undefined;
    }
    release = undefined;
    clearInterval(timer);
    clearInterval(timedTimer);
    clearInterval(watchdog);
    audio.onplaying = audio.onended = audio.onerror = null;
    audio.pause();
    source?.disconnect();
    analyser?.disconnect();
    audio.removeAttribute('src');
  };
  release = cleanup;
  const finish = (failed: boolean, reason?: string) => {
    if (!active) return;
    cleanup();
    if (failed) callbacks.onError(reason);
    else callbacks.onEnd();
  };
  audio.onplaying = () => {
    if (!active || started) return;
    started = true;
    playing = audio;
    transport = controls(audio,()=>finish(true));
    callbacks.onStart();
    if (!active) return;
    if (cues.length) {
      const sampleTiming = () => {
        if (!active) return;
        const ms = audio.currentTime * 1000;
        const shape = cues.find(cue => ms >= cue[0] && ms < cue[1])?.[2] ?? 'closed';
        callbacks.onLevel(shape === 'closed' ? 0 : Math.max(analyserLevel ?? .6, .25), shape);
      };
      sampleTiming();
      if (!active) return;
      timedTimer = setInterval(sampleTiming, 33);
    }
    if (context?.state !== 'running') return;
    try {
      analyser = context.createAnalyser();
      analyser.fftSize = 512;
      // The default .8 smoothing retains the previous vowel well into the
      // next syllable. Keep just enough history to steady the mouth shape.
      analyser.smoothingTimeConstant = .32;
      analyser.connect(context.destination);
      source = context.createMediaElementSource(audio);
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const bins = new Float32Array(analyser.frequencyBinCount);
      const step = context.sampleRate / analyser.fftSize;
      let envelope = 0;
      const sampleSpeech = () => {
        if (!active) return;
        analyser!.getFloatTimeDomainData(samples);
        let power = 0;
        for (const sample of samples) power += sample * sample;
        const rms = Math.sqrt(power / samples.length);
        envelope = Math.max(envelope * .65, Math.min(1, Math.max(0, rms - 0.004) * 8));
        // Energy above the first formant separates rounder vowels from
        // brighter speech sounds. This is an animation cue, not phoneme ASR.
        let shape: SpeechShape = envelope < .085 ? 'closed' : 'open';
        if (shape !== 'closed' && bins.length) {
          analyser!.getFloatFrequencyData(bins);
          let total = 0, centroid = 0;
          for (let i = 1; i < bins.length && i * step < 4200; i++) {
            const magnitude = 10 ** (bins[i] / 20);
            total += magnitude;
            centroid += magnitude * i * step;
          }
          if (total > 0) {
            const center = centroid / total;
            shape = center < 650 ? 'round' : center > 1300 ? 'wide' : 'open';
          }
        }
        analyserLevel = envelope;
        if (!cues.length) callbacks.onLevel(envelope, shape);
      };
      timer = setInterval(sampleSpeech, 33);
    } catch {
      // A media element routed into a failed analyser still needs a destination.
      if (source) { source.disconnect(); source.connect(context.destination); }
    }
  };
  audio.onended = () => finish(false);
  audio.onerror = () => finish(true);
  // A lost output device can leave play() pending or stop progress without
  // an error event. A failed reply must pause hands-free, never reopen the mic.
  let position = audio.currentTime;
  let stalled = 0;
  watchdog = setInterval(() => {
    if (!active) return;
    stalled = audio.currentTime !== position || (playing===audio && transport?.paused) ? 0 : stalled + 1;
    position = audio.currentTime;
    if (stalled >= 12) finish(true, 'Playback stalled. Check your audio output and try again.');
  }, 1000);
  void audio.play().catch(() => finish(true));
}

/** Optional interruption detector. Samples never leave the analyser. */
export function monitorInterruption(
  onReady: () => void, onSpeech: () => void, onUnavailable: () => void,
  micInput = '',
) {
  let stopped = false;
  let track: MediaStreamTrack | undefined;
  let source: MediaStreamAudioSourceNode | undefined;
  let analyser: AnalyserNode | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  const stop = () => {
    stopped = true;
    clearInterval(timer);
    source?.disconnect();
    analyser?.disconnect();
    if (track) { track.onended = null; track.stop(); }
  };
  const failed = () => {
    if (stopped) return;
    stop();
    onUnavailable();
  };
  const listen = async () => {
    if (!context || context.state !== 'running') throw new Error('Audio suspended');
    // Never start monitoring a different microphone to obtain permissions.
    const matches = micInput ? (await navigator.mediaDevices.enumerateDevices()).filter(
      d => d.kind === 'audioinput' && (d.label === micInput || d.label.startsWith(micInput + ' ('))
    ) : [];
    if (micInput && (matches.length !== 1 || !matches[0].deviceId)) throw new Error('Selected input unavailable');
    if (stopped) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { ...(micInput ? { deviceId: { exact: matches[0].deviceId } } : {}), echoCancellation: true, noiseSuppression: true, autoGainControl: false },
    });
    if (stopped) { stream.getTracks().forEach(t => t.stop()); return; }
    track = stream.getAudioTracks()[0];
    track.onended = failed;
    // Only enable automatic interruptions on devices reporting AEC.
    if (track.getSettings().echoCancellation !== true) { failed(); return; }
    source = context.createMediaStreamSource(stream);
    analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser); // Never connect the microphone to the speakers.
    const samples = new Float32Array(analyser.fftSize);
    let consecutive = 0;
    timer = setInterval(() => {
      if (stopped) return;
      analyser!.getFloatTimeDomainData(samples);
      let power = 0;
      for (const value of samples) power += value * value;
      consecutive = Math.sqrt(power / samples.length) > .025 ? consecutive + 1 : 0;
      // Four continuous samples (120 ms) reject a tap or transient, while
      // letting a short interjection cut off the reply promptly.
      if (consecutive >= 4) { stop(); onSpeech(); }
    }, 30);
    onReady();
  };
  void listen().catch(failed);
  return stop;
}
