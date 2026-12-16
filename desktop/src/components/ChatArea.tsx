import { renderLine, type Card } from '../utils/cards';
import React from 'react';
import { Message } from '../types';
import { Icon } from './Icon';
import { ReplyText } from './ReplyText';

import { ChatLibrary, type LibraryProps } from './ChatLibrary';
import { MessageActions, type Resend } from './MessageActions';

interface ChatAreaProps extends LibraryProps {
  onSend: Resend;
  card?:Card;
  character: 'female'|'male';
  onKeep: (message: string) => void;
  onStart: (message: string) => void;
  connected: boolean;
  messages: Message[];
  messagesEndRef: React.RefObject<HTMLDivElement>;
  isThinking: boolean;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}

export const ChatArea: React.FC<ChatAreaProps> = ({
  card, character, onStart, onKeep, connected, onSend, send, onActions, localOnly, disabled, onStop, speaking,
  messages,
  messagesEndRef,
  isThinking,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}) => {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [note,setNote] = React.useState('');
  const [target, setTarget] = React.useState('');
  React.useEffect(() => {
    if (!target || loadingMore) return;
    const node = document.getElementById(target);
    if (node) {
      const frame = requestAnimationFrame(() => {
        node.scrollIntoView({block: 'center'});
        node.animate([{outline: '2px solid var(--mint)'}, {outline: '2px solid transparent'}], 2500);
        setTarget('');
      });
      return () => cancelAnimationFrame(frame);
    }
    if (hasMore && connected && !messages.at(-1)?.failed) onLoadMore?.();
    else setTarget('');
  }, [target, messages, loadingMore, hasMore, onLoadMore, connected]);
  return (
    <div className="chat-area">
      <ChatLibrary localOnly={localOnly} onActions={onActions} send={send} disabled={disabled || loadingMore} isThinking={isThinking} speaking={speaking}
        onStop={onStop} onJump={setTarget}/>
      <dialog className="keep-note" ref={dialog} aria-labelledby="keep-title">
        <form method="dialog" onSubmit={e => {
          e.preventDefault();
          if (note.trim()) onKeep(note.trim());
          dialog.current?.close();
        }}>
          <h2 id="keep-title">Keep in memory</h2>
          <p>Edit this note before saving. It may appear in future prompts.</p>
          <textarea className="settings-field__input" aria-label="Memory" maxLength={500} rows={5}
            value={note} onChange={e=>setNote(e.target.value)} />
          <div className="settings-actions">
            <button type="button" className="settings-btn" onClick={()=>dialog.current?.close()}>Cancel</button>
            <button type="submit" className="settings-btn settings-btn--primary" disabled={!note.trim()}>Keep note</button>
          </div>
        </form>
      </dialog>
      <div className="messages-container">
        {hasMore && (
          <div className="chat-load-more">
            <button
              className="chat-load-more__btn"
              onClick={onLoadMore}
              disabled={loadingMore}
            >
              {loadingMore ? 'Loading...' : 'Load older messages'}
            </button>
          </div>
        )}
        {messages.length === 0 && (
          <div className="welcome">
            {connected && card ? <h2 className="card-greeting">{renderLine(card.first_mes || card.alternate_greetings[0] || 'Hello.',card.name)}</h2> :
              <h2>{connected ? character === 'female' ? 'What’s on your mind?' : 'Standing by.' : 'Connecting…'}</h2>}
            <p>{connected ? localOnly ? 'Local Only is on. Try a command or press Ctrl+K.' : 'Start a conversation or press Ctrl+K for local actions.' : 'Starting the local backend.'}</p>
            {connected && ['Brief me.', 'Start a 30 second timer.', localOnly?'Take a note':'Help me think through a decision.'].map(item =>
              <button type="button" key={item} onClick={()=>{onStart(item); document.querySelector<HTMLInputElement>('.composer input')?.focus();}}>
                {item.trimEnd()}{item.endsWith(' ') && '…'}<span>↗</span>
              </button>)}
          </div>
        )}
        {messages.map((msg, index) => (
          <div key={msg.id} id={msg.id} className={'message message--' + msg.role}>
            {msg.role === 'salieri' ? <ReplyText text={msg.content} /> : msg.content}
            <MessageActions message={msg}
              prompt={msg.role === 'system' && msg.failed
                ? messages.slice(0,index).reverse().find(item => item.role === 'user')
                : messages[index-1]?.role === 'user' ? messages[index-1] : undefined}
              disabled={disabled || isThinking || speaking} onSend={onSend}
              onRead={() => send({type:'read_aloud', content:msg.content})}/>
            {msg.role !== 'system' && !isThinking && <button className="keep-action" type="button"
              aria-label="Keep in memory" title="Keep in memory" onMouseDown={e=>e.preventDefault()}
              onClick={()=>{
                const selected = window.getSelection()?.toString().trim();
                setNote((selected && msg.content.includes(selected) ? selected : msg.content).slice(0,500));
                dialog.current?.showModal();
              }}><Icon name="bookmark" size={15}/></button>}
          </div>
        ))}
        {isThinking && messages.at(-1)?.role !== 'salieri' && (
          <div className="message message--salieri">
            <div className="loading-dots">
              <span /><span /><span />
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>
    </div>
  );
};
