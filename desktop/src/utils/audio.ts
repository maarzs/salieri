/** Use the same samples for output and facial animation. */
let context: AudioContext | undefined;
let release: (() => void) | undefined;

export function prepareAudio() {
  try {
    if (!context || context.state === 'closed') context = new AudioContext();
    if (context.state === 'suspended') void context.resume().catch(() => {});
  } catch { /* Audio elements still work without a Web Audio analyser. */ }
}

export interface PlaybackCallbacks {
  onStart: () => void;
  onLevel: (value: number) => void;
  onEnd: () => void;
  onError: () => void;
}

export function stopCurrentAudio() {
  release?.();
}

export function playBase64Audio(data: string, callbacks: PlaybackCallbacks) {
  stopCurrentAudio();
  prepareAudio();
  const audio = new Audio('data:audio/mpeg;base64,' + data);
  let source: MediaElementAudioSourceNode | undefined;
  let analyser: AnalyserNode | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let active = true;
  const cleanup = () => {
    active = false;
    release = undefined;
    clearInterval(timer);
    audio.onplaying = audio.onended = audio.onerror = null;
    audio.pause();
    source?.disconnect();
    analyser?.disconnect();
    audio.removeAttribute('src');
  };
  release = cleanup;
  const finish = (failed: boolean) => {
    if (!active) return;
    cleanup();
    if (failed) callbacks.onError();
    else callbacks.onEnd();
  };
  audio.onplaying = () => {
    if (!active || timer) return;
    callbacks.onStart();
    if (context?.state !== 'running') return;
    try {
      analyser = context.createAnalyser();
      analyser.fftSize = 512;
      analyser.connect(context.destination);
      source = context.createMediaElementSource(audio);
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      let envelope = 0;
      timer = setInterval(() => {
        analyser!.getFloatTimeDomainData(samples);
        let power = 0;
        for (const sample of samples) power += sample * sample;
        const rms = Math.sqrt(power / samples.length);
        envelope = Math.max(envelope * 0.62, Math.min(1, Math.max(0, rms - 0.004) * 8));
        callbacks.onLevel(envelope);
      }, 50);
    } catch {
      // A media element routed into a failed analyser still needs a destination.
      if (source) { source.disconnect(); source.connect(context.destination); }
    }
  };
  audio.onended = () => finish(false);
  audio.onerror = () => finish(true);
  void audio.play().catch(() => finish(true));
}
