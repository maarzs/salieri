import type { Outfit } from '../utils/pet';
import type { Reaction } from '../hooks/usePet';
import React, { useState, useEffect, useRef } from 'react';
import { usePartialTranscript } from './VoiceSettings';
import { Icon } from './Icon';
import { Mascot } from './Mascot';
import { ReplyText } from './ReplyText';
import type { VoiceSession, VoiceState, VoicePhase } from '../utils/voiceSession';
import './voice.css';

interface VoiceCallProps {
  show?:import('../types').PerformanceKind;
  name?:string;
  outfit?: Outfit;
  reaction?: Reaction;
  character: 'male' | 'female';
  emotion: string;
  voice: VoiceState;
  session: VoiceSession;
  motionMode?: 'full'|'calm'|'still';
  ttsEnabled: boolean;
  onPause: () => void;
  onEnd: () => void;
}

const labels: Record<VoicePhase, string> = {
  ready: 'Ready when you are', starting: 'Starting microphone', listening: 'Listening',
  transcribing: 'Transcribing', thinking: 'Thinking', synthesizing: 'Preparing reply',
  speaking: 'Speaking', waiting: 'Listening next', paused: 'Paused',
};

export function VoiceCall({ name='Salieri', outfit, reaction, show, character, emotion, voice, session, motionMode, ttsEnabled, onPause, onEnd }: VoiceCallProps) {
  const [seconds, setSeconds] = useState(0);
  const [automatic, setAutomatic] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  const { phase, caption, heard, level, notice } = voice;
  const reply = useRef<HTMLParagraphElement>(null);
  const hasReply = !!caption;
  useEffect(() => {
    if (hasReply) reply.current?.scrollIntoView({ block: 'start' });
  }, [hasReply]);
  const partial = usePartialTranscript(phase);
  const idle = phase === 'ready' || phase === 'paused';
  const listening = phase === 'listening';
  const speaking = phase === 'speaking';
  const mode = phase === 'transcribing' ? 'working' : idle ? 'idle' : phase;
  const action = idle ? automatic ? 'Start hands-free' : 'Start speaking'
    : listening ? 'Send now' : speaking ? 'Interrupt' : 'Pause';
  const toggle = () => {
    if (idle || speaking) session.start(automatic);
    else if (listening) session.finish();
    else onPause();
  };
  const hint = notice || (voice.monitoring ? 'Listening for interruption · Say “Hey”, then wait for Listening' : listening
    ? automatic ? 'Pause briefly to send' : 'Mic on'
    : phase === 'transcribing' ? 'The first transcription may download Whisper.'
    : automatic ? 'Your mic restarts after each reply.' : 'Your mic stays off between turns.');

  return (
    <section className="call" aria-label="Voice conversation">
      <header data-tauri-drag-region>
        <span data-tauri-drag-region>Voice call</span>
        <time>{String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</time>
      </header>
      <div className="call-stage" data-active={listening || speaking}>
        <Mascot show={show} outfit={outfit} reaction={reaction} character={character} emotion={emotion} size="call" motionMode={motionMode} status={mode}
          isSpeaking={speaking} speechLevel={voice.speechLevel} speechShape={voice.speechShape} />
      </div>
      <div className="call-status" role="status">{labels[phase]}</div>
      <div className="call-meter" aria-hidden="true">
        {Array.from({ length: 19 }, (_, i) => (
          <i key={i} style={{ height: 3 + level * (1 - Math.abs(i - 9) / 12) * (i % 2 ? 20 : 29) }} />
        ))}
      </div>
      <div className="call-text" aria-live="polite" aria-busy={phase === 'thinking'} key={heard}>
        {partial && <p><strong>{listening ? 'Hearing' : 'Whisper'}</strong> {partial}</p>}
        {!partial && heard && <p><strong>You</strong> {heard}</p>}
        {!partial && caption && <p ref={reply}><strong>{name}</strong> <ReplyText text={caption} /></p>}
        {!partial && !heard && !caption && <p>Speak naturally. Your words and {name}’s replies will appear here.</p>}
      </div>
      <p className="call-hint" role="status">{hint}</p>
      <div className="call-options">
        <label><input type="checkbox" checked={automatic} disabled={!idle}
          onChange={e => { setAutomatic(e.target.checked); if (!e.target.checked) session.setBargeIn(false); }} /> Hands-free</label>
        <span>{ttsEnabled ? 'Voice & text' : 'Text replies'}</span>
      </div>
      {automatic && ttsEnabled && <label className="interruption">
        <input type="checkbox" checked={voice.bargeIn} onChange={e=>session.setBargeIn(e.target.checked)} />
        Allow mic during replies to interrupt · Headphones
      </label>}
      <footer>
        {(!idle && (listening || speaking)) && <button className="call-pause" onClick={onPause}
          aria-label="Pause and discard" title="Pause and discard"><Icon name="stop" /></button>}
        <button className="call-talk" onClick={toggle}>
          <Icon name={listening ? 'send' : idle || speaking ? 'mic' : 'stop'} /> {action}
        </button>
        <button className="call-hangup" onClick={onEnd} aria-label="End call" aria-keyshortcuts="Escape">
          <Icon name="phone" size={20} />
        </button>
      </footer>
    </section>
  );
}
