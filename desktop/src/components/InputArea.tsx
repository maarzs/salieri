import React from 'react';
import type { VoiceState } from '../utils/voiceSession';
import { Attachment, prepareImage } from './Attachment';
import { usePartialTranscript } from './VoiceSettings';
import { Icon } from './Icon';

interface InputAreaProps {
  name?:string;
  draft: string;
  onDraft: (value: string) => void;
  onSend: (content: string, image?: string) => boolean | void;
  tools?: React.ReactNode;
  imageTarget?: string;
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
  name="Salieri", draft, onDraft, onSend, tools, imageTarget, onVoiceRecord, onVoiceCall, onOpenSettings, onToggleChat,
  isRecording, disabled, visible, voice, onCancel,
}: InputAreaProps) {
  const [image, setImage] = React.useState('');
  const chooser = React.useRef<HTMLInputElement>(null);
  const selecting = React.useRef(0);
  const choose = async (file?: File) => {
    if (!file || !imageTarget) return;
    const seq = ++selecting.current;
    setImage('Preparing image…');
    try {
      const result = await prepareImage(file);
      if (seq === selecting.current) setImage(result);
    } catch (err) {
      if (seq === selecting.current) setImage((err as Error).message || 'Cannot open image.');
    }
  };
  const canSend = !disabled && !isRecording && (image ? image.startsWith('data:image/') : !!draft.trim());
  const compact = !!onToggleChat;
  const partial = usePartialTranscript(voice.phase);
  const editor = React.useRef<HTMLTextAreaElement>(null);
  const formId = React.useId();
  React.useLayoutEffect(() => {
    const area = editor.current;
    if (!area || compact) return;
    // Keep the editor's footprint while measuring. A temporary one-line
    // editor otherwise expands the transcript and clamps its scroll position.
    const form = area.form;
    if (!form) return;
    form.style.height = area.offsetHeight + 'px';
    area.style.height = 'auto';
    area.style.height = Math.min(108, area.scrollHeight) + 'px';
    form.style.removeProperty('height');
  }, [draft, partial, compact, voice.phase]);
  const micLabel = isRecording ? 'Stop and transcribe' : 'Voice input';
  const speaking = voice.phase === 'speaking';
  const capturing = ['starting', 'listening', 'transcribing'].includes(voice.phase);
  const reveal = visible || capturing || !!draft;
  const hint = isRecording ? 'Listening...' : voice.phase === 'transcribing' ? 'Transcribing...'
    : voice.phase === 'starting' ? 'Starting mic...' : 'Message '+name;
  return (
    <div className={compact ? 'quick-reply' : 'input-area'} data-visible={reveal}>
      {image && <Attachment image={image} label={imageTarget || 'your provider'}
        clear={()=>{selecting.current++;setImage('');}}/>}
      {imageTarget && <input type="file" hidden ref={chooser} accept="image/png,image/jpeg,image/webp"
        onChange={e=>{void choose(e.target.files?.[0]);e.target.value='';}}/>}
      <div className={compact ? 'composer compact-input' : 'composer-box'}>
      <form id={formId} className="message-editor" onSubmit={event => {
        event.preventDefault();
        if (!canSend) return;
        if (onSend(draft.trim() || 'Describe this image.', image || undefined) === false) return;
        setImage('');
        onDraft('');
        editor.current?.focus();
      }}>
        <textarea ref={editor} rows={1} enterKeyHint="send"
          title="Enter to send · Shift+Enter for a new line"
          onKeyDown={event=>{
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
            event.preventDefault();
            if (!event.repeat) event.currentTarget.form?.requestSubmit();
          }}
          onPaste={event=>{
          const file = event.clipboardData.files[0];
          if (imageTarget && file) {event.preventDefault(); void choose(file);}
        }} value={capturing ? partial : draft} onChange={event => onDraft(event.target.value)}
          placeholder={hint} aria-label={'Message '+name}
          autoFocus={!compact} disabled={capturing} />
      </form>
      <div className="composer-footer">
        {tools}
        <div className="composer-buttons">
        {imageTarget && !capturing && <button type="button" aria-label="Attach image" title="Attach or paste an image"
          onClick={()=>chooser.current?.click()}><Icon name="photo"/></button>}
        {(speaking || capturing) && (
          <button type="button" title={speaking ? 'Stop playback' : 'Cancel voice input'}
            aria-label={speaking ? 'Stop playback' : 'Cancel voice input'} onClick={onCancel}>
            <Icon name={speaking ? 'stop' : 'close'} />
          </button>
        )}
        <button type="button" title={micLabel} aria-label={micLabel} aria-pressed={isRecording}
          onClick={onVoiceRecord} disabled={disabled && !isRecording}>
          {isRecording ? <span style={{display:'flex', alignItems:'center', gap:2, color:'var(--danger, #ef785f)'}}>
            {[.5,1,.65].map(scale=><i key={scale} style={{display:'block', borderRadius:4,
              background:'currentColor', width:3, height:5+Math.round(voice.level*scale*16)}}/>)}
          </span> : <Icon name="mic" />}
        </button>
        {onVoiceCall && !capturing && <button type="button" title="Voice call" aria-label="Voice call"
          onClick={onVoiceCall} disabled={disabled || isRecording}><Icon name="phone" /></button>}
        {onOpenSettings && !capturing && <button type="button" title="Settings" aria-label="Settings"
          onClick={onOpenSettings}><Icon name="settings" /></button>}
        {onToggleChat && <button type="button" title="Open chat" aria-label="Open chat"
          onClick={onToggleChat}><Icon name="chat" /></button>}
        {!capturing && <button type="submit" form={formId} className="send" aria-label="Send message" title="Send message"
          disabled={!canSend}><Icon name="send" /></button>}
        </div>
      </div>
      </div>
    </div>
  );
}
