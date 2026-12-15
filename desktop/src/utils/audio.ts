/** Use the same samples for output and facial animation. */
let context: AudioContext | undefined;
let release: (() => void) | undefined;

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
      const bins = new Float32Array(analyser.frequencyBinCount);
      const step = context.sampleRate / analyser.fftSize;
      let envelope = 0;
      timer = setInterval(() => {
        analyser!.getFloatTimeDomainData(samples);
        let power = 0;
        for (const sample of samples) power += sample * sample;
        const rms = Math.sqrt(power / samples.length);
        envelope = Math.max(envelope * 0.62, Math.min(1, Math.max(0, rms - 0.004) * 8));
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
        callbacks.onLevel(envelope, shape);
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

interface LocalSpeech {
  text: string;
  lang: string;
  rate: number;
  pitch: number;
}

/** Never use the browser default. It can be a network voice. */
export function playLocalSpeech(spec: LocalSpeech, callbacks: PlaybackCallbacks) {
  stopCurrentAudio();
  const synth = window.speechSynthesis;
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
    callbacks.onError('Local speech is unavailable in this WebView. Read the reply in chat.');
    return;
  }
  const utterance = new SpeechSynthesisUtterance(spec.text);
  let active = true, started = false;
  let timeout: ReturnType<typeof setTimeout>;
  const cleanup = () => {
    active = false;
    release = undefined;
    clearTimeout(timeout);
    synth.removeEventListener('voiceschanged', speak);
    utterance.onstart = utterance.onend = utterance.onerror = null;
  };
  const fail = () => {
    if (!active) return;
    cleanup();
    if (started) synth.cancel();
    callbacks.onError('Local voice unavailable. Install a Windows speech voice for ' + spec.lang + '.');
  };
  const speak = () => {
    if (!active || started) return;
    const lang = spec.lang.toLowerCase();
    const voices = synth.getVoices().filter(v => v.localService);
    const voice = voices.find(v => v.lang.toLowerCase() === lang) ??
      voices.find(v => v.lang.toLowerCase().split('-')[0] === lang.split('-')[0]);
    if (!voice) return; // Wait briefly for asynchronous Windows voice enumeration.
    started = true;
    clearTimeout(timeout);
    timeout = setTimeout(fail, 12000 + spec.text.length * 250);
    utterance.lang = voice.lang;
    utterance.voice = voice;
    utterance.rate = spec.rate;
    utterance.pitch = spec.pitch;
    utterance.onstart = callbacks.onStart;
    utterance.onerror = fail;
    utterance.onend = () => { if (active) { cleanup(); callbacks.onEnd(); } };
    try { synth.speak(utterance); } catch { fail(); }
  };
  release = () => { cleanup(); if (started) synth.cancel(); };
  timeout = setTimeout(fail, 1800);
  synth.addEventListener('voiceschanged', speak);
  speak();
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
      if (consecutive >= 6) { stop(); onSpeech(); }
    }, 30);
    onReady();
  };
  void listen().catch(failed);
  return stop;
}
