import React from 'react';
import type { VoiceState } from '../utils/voiceSession';
import { Icon } from './Icon';

interface InputAreaProps {
  draft: string;
  onDraft: (value: string) => void;
  onSend: (content: string) => void;
  onVoiceRecord: () => void;
  onVoiceCall?: () => void;
  onOpenSettings?: () => void;
  onToggleChat?: () => void;
  voice: VoiceState;
  onCancel: () => void;
  isRecording: boolean;
  disabled: boolean;
  visible?: boolean;
}

export function InputArea({
  draft, onDraft, onSend, onVoiceRecord, onVoiceCall, onOpenSettings, onToggleChat,
  isRecording, disabled, visible, voice, onCancel,
}: InputAreaProps) {
  const compact = !!onToggleChat;
  const micLabel = isRecording ? 'Stop and send' : 'Voice input';
  const speaking = voice.phase === 'speaking';
  const capturing = ['starting', 'listening', 'transcribing'].includes(voice.phase);
  const reveal = visible || capturing || !!draft;
  const hint = isRecording ? 'Listening...' : voice.phase === 'transcribing' ? 'Transcribing...'
    : voice.phase === 'starting' ? 'Starting mic...' : 'Message Salieri';
  return (
    <div className={compact ? 'quick-reply' : 'input-area'} data-visible={reveal}>
      <form className={compact ? 'composer compact-input' : 'composer'} onSubmit={event => {
        event.preventDefault();
        if (disabled || !draft.trim() || isRecording) return;
        onSend(draft.trim());
        onDraft('');
      }}>
        <input type="text" value={draft} onChange={event => onDraft(event.target.value)}
          placeholder={hint} aria-label="Message Salieri"
          autoFocus={!compact} disabled={capturing} />
        {(speaking || capturing) && (
          <button type="button" title={speaking ? 'Stop playback' : 'Cancel voice input'}
            aria-label={speaking ? 'Stop playback' : 'Cancel voice input'} onClick={onCancel}>
            <Icon name={speaking ? 'stop' : 'close'} />
          </button>
        )}
        <button type="button" title={micLabel} aria-label={micLabel} aria-pressed={isRecording}
          onClick={onVoiceRecord} disabled={disabled && !isRecording}>
          {isRecording ? <Icon name="send" /> : <Icon name="mic" />}
        </button>
        {onVoiceCall && !capturing && <button type="button" title="Voice call" aria-label="Voice call"
          onClick={onVoiceCall} disabled={disabled || isRecording}><Icon name="phone" /></button>}
        {onOpenSettings && !capturing && <button type="button" title="Settings" aria-label="Settings"
          onClick={onOpenSettings}><Icon name="settings" /></button>}
        {onToggleChat && <button type="button" title="Open chat" aria-label="Open chat"
          onClick={onToggleChat}><Icon name="chat" /></button>}
        {!capturing && <button type="submit" className="send" aria-label="Send message" title="Send message"
          disabled={disabled || !draft.trim() || isRecording}><Icon name="send" /></button>}
      </form>
    </div>
  );
}
