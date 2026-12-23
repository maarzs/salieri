import React, { useState } from 'react';
import { Icon } from './Icon';
import {PlanMessage,type Capture} from './PlanMessage';
import { Message } from '../types';

export type Resend = (text: string, image?: string) => void;

type Props = {
  message: Message;
  prompt?: Message;
  disabled: boolean;
  onSend: Resend;
  onRead: () => void;
  onPlan: Capture;
};

const compact = new Intl.DateTimeFormat(undefined, {hour:'numeric', minute:'2-digit'});
const stamp = new Intl.DateTimeFormat(undefined, {dateStyle:'medium', timeStyle:'short'});
const imagePrefix = '▧ Image shared\n';

export const MessageActions = ({message, prompt, disabled, onSend, onRead, onPlan}: Props) => {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState('');
  const [text, setText] = useState('');
  const edit = React.useRef<HTMLDialogElement>(null);
  const isUser = message.role === 'user';
  const isError = message.role === 'system';
  const original = isUser ? message : prompt;
  const hadImage = original?.content.startsWith(imagePrefix);
  const content = hadImage ? original!.content.slice(imagePrefix.length) : original?.content || '';
  const canRepeat = original && (!hadImage || original.image);
  const resend = () => {
    if (!isUser && !hadImage) {
      onSend(content);
      setExpanded(false);
    } else {
      setText(content);
      edit.current?.showModal();
    }
  };
  const time = new Date(message.timestamp);
  const today = time.toDateString() === new Date().toDateString();
  return <>
    <div className="message-info">
      {message.source && <span>{message.source === 'local' ? 'Local' : message.source === 'assisted' ? 'AI-assisted' : 'AI'}</span>}
      <time dateTime={time.toISOString()} title={stamp.format(time)}>
        {(today ? compact : stamp).format(time)}
      </time>
      {isError && message.failed && canRepeat &&
        <button type="button" disabled={disabled} onClick={resend}>Retry</button>}
      {!isError && <button type="button" aria-expanded={expanded}
        onClick={() => {setExpanded(!expanded); setCopied('');}} aria-label="Message actions" title="Message actions"><Icon name="more" size={16}/></button>}
    </div>
    {expanded && <div className="message-actions">
      <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(message.content); setCopied('Copied'); }
        catch { setCopied('Select text and press Ctrl+C'); }
      }}>{copied || 'Copy'}</button>
      <button type="button" disabled={disabled} onClick={onRead}>Read aloud</button>
      {!disabled && <PlanMessage text={message.content} onPick={(kind,title)=>{
        setExpanded(false);
        onPlan(kind,title);
      }}/>}
      {isUser && <button type="button" disabled={disabled} onClick={resend}>Edit &amp; resend</button>}
      {!isUser && message.source === 'ai' && canRepeat &&
        <button type="button" disabled={disabled} onClick={resend}
          title="Ask again in this chat and keep both answers">Regenerate</button>}
    </div>}
    {(expanded || isError) && <dialog className="keep-note" ref={edit} aria-label="Edit and resend">
      <form onSubmit={event => {
        event.preventDefault();
        edit.current?.close();
        setExpanded(false);
        onSend(text.trim(), original?.image);
      }}>
        <h2>{isUser ? 'Edit & resend' : 'Send image again?'}</h2>
        <p>Send a new message and keep the original.</p>
        {hadImage && <p>{original?.image
          ? 'The image will be sent again to the current provider.'
          : 'The original image was not saved. Only the text will be sent.'}</p>}
        <textarea className="settings-field__input" rows={5} value={text} aria-label="Message text"
          onChange={event=>setText(event.target.value)}/>
        <div className="settings-actions">
          <button type="button" className="settings-btn" onClick={()=>edit.current?.close()}>Cancel</button>
          <button className="settings-btn settings-btn--primary" disabled={disabled || (!text.trim() && !original?.image)}>Resend</button>
        </div>
      </form>
    </dialog>}
  </>;
};
