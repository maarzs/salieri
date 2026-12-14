import { playBase64Audio, prepareAudio, stopCurrentAudio } from './audio';
import type { WSMessage } from '../types';

export type VoicePhase = 'ready' | 'starting' | 'listening' | 'transcribing' | 'thinking'
  | 'synthesizing' | 'speaking' | 'waiting' | 'paused';
export interface VoiceState {
  call: boolean;
  phase: VoicePhase;
  automatic: boolean;
  level: number;
  speechLevel?: number;
  caption: string;
  heard: string;
  notice: string;
}

const initial: VoiceState = {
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

  constructor(private send: Send) {}
  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private update(patch: Partial<VoiceState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach(listener => listener());
  }

  private clear() {
    clearTimeout(this.next);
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
      level: 0, speechLevel: undefined });
  };
  suspend = () => {
    if (this.state.call || this.turn || this.playing) this.pause();
  };
  start = (automatic = false) => {
    clearTimeout(this.next);
    if (this.turn || this.playing) this.pause('');
    prepareAudio();
    this.turn = 'voice-' + (++this.sequence);
    this.update({ phase: 'starting', automatic: automatic && this.state.call,
      notice: '', level: 0, speechLevel: undefined });
    this.send({ type: 'stt_start', hands_free: this.state.automatic, voice_turn: this.turn });
  };
  finish = () => {
    if (!this.turn || this.state.phase !== 'listening') return;
    this.update({ phase: 'transcribing', level: 0 });
    this.send({ type: 'stt_stop', voice_turn: this.turn });
  };

  private complete() {
    this.playing = false;
    this.turn = undefined;
    const repeat = this.state.call && this.state.automatic;
    this.update({ phase: repeat ? 'waiting' : 'ready', level: 0, speechLevel: undefined });
    // Start another capture only after audio really ended, leaving a brief echo gap.
    if (repeat) this.next = setTimeout(() => this.start(true), 600);
  }

  /** False means the frame belongs to a cancelled or superseded turn. */
  receive(msg: WSMessage) {
    if (msg.voice_turn && msg.voice_turn !== this.turn) return false;
    const mine = !!msg.voice_turn;
    switch (msg.type) {
      case 'status':
        if (mine && (msg.status === 'listening' || msg.status === 'transcribing')) {
          this.update({ phase: msg.status, level: 0 });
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
        if (mine) this.update({ phase: 'synthesizing', caption: msg.content ?? '' });
        break;
      case 'tts_audio':
        if (!msg.audio || (!mine && (this.turn || this.state.call))) break;
        this.playing = true;
        playBase64Audio(msg.audio, {
          onStart: () => this.update({ phase: 'speaking', speechLevel: undefined }),
          onLevel: speechLevel => this.update({ speechLevel, level: speechLevel }),
          onEnd: () => this.complete(),
          onError: () => this.pause('Playback failed. Your reply is available in chat.'),
        });
        break;
      case 'tts_done':
        // This frame only marks the end of synthesis, not of speaker output.
        if (mine && !this.playing) {
          if (msg.audio_unavailable) this.pause('Voice unavailable. Read the reply above.');
          else this.complete();
        }
        break;
      case 'error':
        if (mine) this.pause(msg.message);
        break;
    }
    return true;
  }
}
