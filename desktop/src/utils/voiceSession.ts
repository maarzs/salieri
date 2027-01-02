import { playBase64Audio, monitorInterruption, prepareAudio, stopCurrentAudio,
  type SpeechShape, type PlaybackCallbacks } from './audio';
import type { WSMessage, PerformanceKind } from '../types';

export type VoicePhase = 'ready' | 'starting' | 'listening' | 'transcribing' | 'thinking'
  | 'synthesizing' | 'speaking' | 'waiting' | 'paused';
export interface VoiceState {
  performance?: PerformanceKind;
  call: boolean;
  phase: VoicePhase;
  automatic: boolean;
  level: number;
  speechLevel?: number;
  speechShape?: SpeechShape;
  bargeIn: boolean;
  monitoring: boolean;
  caption: string;
  heard: string;
  notice: string;
}

const initial: VoiceState = {
  bargeIn: false, monitoring: false,
  call: false, phase: 'ready', automatic: false, level: 0, caption: '', heard: '', notice: '',
};

type Send = (message: Record<string, unknown>) => void;

/** A turn is scoped to one microphone start, including its reply and playback. */
export class VoiceSession {
  private state = initial;
  private listeners = new Set<() => void>();
  private sequence = 0;
  private turn?: string;
  private next?: ReturnType<typeof setTimeout>;
  private playing = false;
  private queue: WSMessage[] = [];
  private more = false;
  private failed = '';
  private generation = 0;
  private finishRequested = false;
  private stopMonitor?: () => void;
  private monitorId = 0;

  constructor(private send: Send) {}
  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private update(patch: Partial<VoiceState>) {
    this.state = { ...this.state, ...patch };
    if (this.state.phase !== 'speaking') this.state.performance = undefined;
    this.listeners.forEach(listener => listener());
  }

  private closeMonitor() {
    this.monitorId++;
    this.stopMonitor?.();
    this.stopMonitor = undefined;
  }

  private clear() {
    clearTimeout(this.next);
    this.generation++;
    this.closeMonitor();
    this.more = false;
    this.failed = '';
    this.queue = [];
    this.finishRequested = false;
    this.turn = undefined;
    this.playing = false;
    stopCurrentAudio();
  }
  reset = () => { this.clear(); this.update(initial); };
  open = () => {
    this.reset();
    prepareAudio();
    this.update({ call: true });
    this.send({ type: 'voice_call_start' });
  };
  end = () => {
    this.reset();
    this.send({ type: 'voice_call_end' });
  };
  pause = (notice = 'Microphone off') => {
    if (this.turn) this.send({ type: 'stt_cancel', voice_turn: this.turn });
    this.clear();
    this.update({ phase: this.state.call ? 'paused' : 'ready', notice, automatic: false,
      bargeIn: false, monitoring: false, level: 0, speechLevel: undefined, speechShape: undefined });
  };
  suspend = () => {
    if (this.state.call || this.turn || this.playing) this.pause();
  };
  start = (automatic = false) => {
    clearTimeout(this.next);
    const bargeIn = automatic && this.state.bargeIn;
    if (this.turn || this.playing) this.pause('');
    prepareAudio();
    this.turn = 'voice-' + (++this.sequence);
    this.update({ phase: 'starting', automatic: automatic && this.state.call,
      notice: '', bargeIn, level: 0, speechLevel: undefined, speechShape: undefined });
    this.send({ type: 'stt_start', hands_free: this.state.automatic, voice_turn: this.turn, desktop_first:true });
  };
  finish = () => {
    if (this.turn && this.state.phase === 'starting') {
      this.finishRequested = true;
      return;
    }
    if (!this.turn || this.state.phase !== 'listening') return;
    this.finishRequested = false;
    this.update({ phase: 'transcribing', level: 0 });
    this.send({ type: 'stt_stop', voice_turn: this.turn });
  };

  setBargeIn = (enabled: boolean) => {
    this.closeMonitor();
    this.update({ bargeIn: enabled && this.state.call, monitoring: false });
    if (this.state.phase === 'speaking') this.monitor();
  };

  micInput = "";

  private monitor() {
    if (!this.state.call || !this.state.bargeIn || !this.state.automatic || this.stopMonitor) return;
    // A monitor can span several speech packets. Its callbacks must never
    // restart capture after a pause, a new turn or a device failure.
    const id = ++this.monitorId;
    const stop = monitorInterruption(
      () => { if (id === this.monitorId) this.update({ monitoring: true }); },
      () => {
        if (id === this.monitorId && this.playing && this.state.phase === 'speaking') this.start(true);
      },
      () => {
        if (id !== this.monitorId) return;
        this.closeMonitor();
        this.update({ monitoring: false, bargeIn: false,
          notice: 'Interruption detection unavailable. Use Interrupt to speak.' });
      },
      this.micInput,
    );
    if (id === this.monitorId) this.stopMonitor = stop;
    else stop();
  }

  private drain() {
    if (this.playing) return;
    const packet = this.queue.shift();
    if (!packet) {
      this.closeMonitor();
      if (this.more) {
        this.update({ phase: 'synthesizing', monitoring: false, level: 0,
          speechLevel: undefined, speechShape: undefined });
      } else if (this.failed) {
        this.pause(this.failed);
      } else {
        this.complete();
      }
      return;
    }
    const generation = ++this.generation;
    this.playing = true;
    const callbacks: PlaybackCallbacks = {
      onStart: () => {
        if (generation !== this.generation) return;
        const show=packet.show;
        this.update({ phase: 'speaking', speechLevel: undefined, speechShape: undefined,
          performance:show==='music'||show==='violin'||show==='music_box'||show==='dance'||show==='sing'||show==='hum' ? show : undefined });
        this.monitor();
      },
      onLevel: (speechLevel, speechShape) => {
        if (generation === this.generation) this.update({ speechLevel, speechShape, level: speechLevel });
      },
      onEnd: () => {
        if (generation !== this.generation) return;
        this.playing = false;
        this.drain();
      },
      onError: reason => {
        if (generation !== this.generation) return;
        this.playing = false;
        this.queue = [];
        this.failed = reason || 'Playback failed. Your reply is available in chat.';
        this.drain();
      },
    };
    if (packet.audio) playBase64Audio(packet.audio, callbacks,
      packet.timings);
  }

  private complete() {
    this.playing = false;
    this.turn = undefined;
    const repeat = this.state.call && this.state.automatic;
    this.update({ phase: repeat ? 'waiting' : 'ready', monitoring: false,
      level: 0, speechLevel: undefined, speechShape: undefined });
    // Start another capture only after audio really ended, leaving a brief echo gap.
    if (repeat) this.next = setTimeout(() => this.start(true), 380);
  }

  /** False means the frame belongs to a cancelled or superseded turn. */
  receive(msg: WSMessage) {
    if (msg.voice_turn && msg.voice_turn !== this.turn) return false;
    const mine = !!msg.voice_turn;
    switch (msg.type) {
      case 'status':
        if (mine && (msg.status === 'listening' || msg.status === 'transcribing')) {
          this.update({ phase: msg.status, level: 0 });
          if (msg.status === 'listening' && this.finishRequested) this.finish();
        }
        break;
      case 'mic_level':
        if (mine && this.state.phase === 'listening') this.update({ level: msg.level ?? 0 });
        break;
      case 'voice_paused':
        if (mine) this.pause(msg.message);
        break;
      case 'stt_result':
        if (mine) this.update({ phase: 'thinking', heard: msg.content ?? '', caption: '', level: 0 });
        break;
      case 'chat_stream':
        if (mine && this.state.call) this.update({ caption: this.state.caption + (msg.content ?? '') });
        break;
      case 'chat_response':
        if (mine) this.update({ phase: this.playing ? this.state.phase : 'synthesizing',
          caption: msg.content ?? '' });
        break;
      case 'tts_audio':
        if (!msg.audio || (!mine && (this.turn || this.state.call))) break;
        if (this.failed) break;
        this.more = mine && !!msg.segment;
        this.queue.push(msg);
        this.drain();
        break;
      case 'tts_done':
        // Keep the mic closed until synthesis AND all queued playback have ended.
        if (mine) {
          this.more = false;
          if (msg.audio_unavailable) this.failed = 'Voice unavailable. Read the reply above.';
          this.drain();
        }
        break;
      case 'error':
        if (mine) this.pause(msg.message);
        break;
    }
    return true;
  }
}
