import { renderLine, type Card } from '../utils/cards';
import React from 'react';
import { Message } from '../types';
import { Icon } from './Icon';
import type { Board } from './Organizer';
import { ChatChoices, AlertActions } from './ChatChoices';
import { ReplyText } from './ReplyText';

import { ChatLibrary, type LibraryProps } from './ChatLibrary';
import { MessageActions, type Resend } from './MessageActions';

interface ChatAreaProps extends LibraryProps {
  readingHistory:boolean;
  onReading:(reading:boolean)=>void;
  onSend: Resend;
  onPlan: import('./PlanMessage').Capture;
  board?: Board;
  onChoice: (text:string, token:string) => void;
  card?:Card;
  character: 'female'|'male';
  onKeep: (message: string) => void;
  onStart: (message: string) => void;
  connected: boolean;
  messages: Message[];
  messagesEndRef: React.RefObject<HTMLDivElement>;
  scrollHeight: React.MutableRefObject<number>;
  chatId: number;
  isThinking: boolean;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}

export const ChatArea: React.FC<ChatAreaProps> = ({
  readingHistory, onReading, onClearHistory, drafts, recovery, card, character, board, onChoice, onStart, onKeep, connected, onSend, onPlan, send, onActions, localOnly, disabled, onStop, speaking,
  messages, performing,
  messagesEndRef, scrollHeight, chatId,
  isThinking,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}) => {
  const alertById = new Map(board?.alerts.map(a => [a.id,a]));
  const missed = board?.alerts.find(a => !messages.some(m => m.alertId === a.id));
  const latest = [...messages].reverse().find(m => m.role !== 'system');
  const due = board?.tasks.filter(t => !t.done && t.day <= board.today) ?? [];
  const active = board?.reminders.some(r => r.kind === 'timer');
  const today = new Date();
  const day = today.toLocaleDateString([], {weekday:'long', month:'short', day:'numeric'});
  const starters = [
    due.length ? 'Show my agenda' : 'Brief me.',
    active ? 'How much time is left?' : 'Start a 30 second timer.',
    localOnly ? 'Take a note' : 'Help me think through a decision.',
  ];
  // Follow the bottom through streaming, delayed alerts and editor resizing.
  // Preserve the reading position while browsing older messages.
  const pinned = React.useRef(true);
  const [showLatest, setShowLatest] = React.useState(false);
  const jumpToLatest = React.useCallback(() => {
    const list = messagesEndRef.current?.parentElement;
    if (list) list.scrollTop = list.scrollHeight;
    pinned.current = true;
    setShowLatest(false);
    onReading(false);
  }, [messagesEndRef,onReading]);
  React.useLayoutEffect(() => {
    jumpToLatest();
    const list = messagesEndRef.current?.parentElement;
    if (!list) return;
    const observer = new ResizeObserver(() => {
      if (pinned.current) jumpToLatest();
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [chatId, jumpToLatest, messagesEndRef]);
  // Re-anchor after the desk opens, before the browser sends its queued scroll
  // event for the smaller portrait layout.
  React.useLayoutEffect(() => {
    if (!readingHistory && pinned.current) jumpToLatest();
  }, [readingHistory, jumpToLatest]);
  const last = messages.at(-1);
  const showingAlert = last?.alertId != null && alertById.has(last.alertId);
  React.useLayoutEffect(() => {
    const list = messagesEndRef.current?.parentElement;
    if (list && scrollHeight.current) {
      list.scrollTop += list.scrollHeight - scrollHeight.current;
    } else if (pinned.current || last?.role === 'user' || !last) {
      jumpToLatest();
    }
    scrollHeight.current = 0;
  }, [messages, last, showingAlert, isThinking, jumpToLatest, messagesEndRef, scrollHeight]);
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
      <ChatLibrary performing={performing} recovery={recovery} onClearHistory={onClearHistory} drafts={drafts} localOnly={localOnly} onActions={onActions} send={send} disabled={disabled || loadingMore} isThinking={isThinking} speaking={speaking}
        onStop={onStop} onJump={setTarget}/>
      {missed && <AlertActions key={missed.id} alert={missed} missed send={send} disabled={!connected || disabled} />}
      <dialog className="keep-note" ref={dialog} aria-labelledby="keep-title">
        <form method="dialog" onSubmit={e => {
          e.preventDefault();
          if (note.trim()) onKeep(note.trim());
          dialog.current?.close();
        }}>
          <h2 id="keep-title">Keep in memory</h2>
          <p>Saved notes may appear in future prompts.</p>
          <textarea className="settings-field__input" aria-label="Memory" maxLength={500} rows={5}
            value={note} onChange={e=>setNote(e.target.value)} />
          <div className="settings-actions">
            <button type="button" className="settings-btn" onClick={()=>dialog.current?.close()}>Cancel</button>
            <button type="submit" className="settings-btn settings-btn--primary" disabled={!note.trim()}>Keep note</button>
          </div>
        </form>
      </dialog>
      <div className="messages-container" onScroll={event=>{
        const list = event.currentTarget;
        const below = list.scrollHeight - list.clientHeight - list.scrollTop;
        pinned.current = below < 18;
        setShowLatest(below > 80);
        // Hysteresis keeps the extra space from immediately reopening the scene.
        if (pinned.current) onReading(false);
        else if (below > 160) onReading(true);
      }}>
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
            {connected && <div className="welcome-day">{day}</div>}
            {connected && card ? <h2 className="card-greeting">{renderLine(card.first_mes || card.alternate_greetings[0] || 'Hello.',card.name)}</h2> :
              <h2>{connected ? character === 'female' ? 'What’s on your mind?' : 'Standing by.' : 'Connecting…'}</h2>}
            <p className="welcome-question">{!connected ? 'Starting the local backend.' :
              due.length ? due.length + (due.length === 1 ? ' task due' : ' tasks due') + ' · ' + due[0].title :
              localOnly ? 'Local Only is on. Timers, tasks and notes are ready.' :
              character === 'male' ? 'Ready when you are.' : 'We can make a plan or just talk.'}</p>
            {connected && starters.map((item, index) =>
              <button type="button" key={item} disabled={disabled} onClick={()=>{
                onStart(item);
                document.querySelector<HTMLTextAreaElement>('.input-area .message-editor textarea')?.focus();
              }}>
                <Icon name={index === 0 ? 'sun' : index === 1 ? 'timer' : localOnly ? 'pen' : 'chat'} size={17}/>
                <span className="starter-label">{item}</span><Icon name="arrow" size={16}/>
              </button>)}
          </div>
        )}
        {messages.map((msg, index) => (
          <div key={msg.id} id={msg.id} className={'message message--' + msg.role}>
            {msg.role === 'salieri' ? <ReplyText text={msg.content} local={msg.source === "local"} /> :
              msg.role === 'user' ? <div className="bubble-text">{msg.content}</div> : msg.content}
            {msg.localMiss && localOnly ? index===messages.length-1 && (
              <div className="chat-choices" role="group" aria-label="Local options">
                <button type="button" disabled={disabled} onClick={onActions}>Browse actions</button>
                <button type="button" disabled={disabled} onClick={()=>onSend('/help')}>Show examples</button>
              </div>
            ) : <MessageActions message={msg} onPlan={onPlan}
              prompt={msg.role === 'system' && msg.failed
                ? messages.slice(0,index).reverse().find(item => item.role === 'user')
                : messages[index-1]?.role === 'user' ? messages[index-1] : undefined}
              disabled={disabled || isThinking || speaking} onSend={onSend}
              onRead={() => send({type:'read_aloud', content:msg.content})}/>}
            {msg === latest && msg.followup && connected && !isThinking &&
              <ChatChoices key={msg.followup.token} offer={msg.followup} onChoice={onChoice} disabled={disabled || speaking} />}
            {msg.alertId != null && alertById.has(msg.alertId) &&
              <AlertActions alert={alertById.get(msg.alertId)!} send={send} disabled={disabled || !connected} />}
            {msg.role !== 'system' && !isThinking && <button className="keep-action" type="button"
              aria-label="Keep in memory" onMouseDown={e=>e.preventDefault()}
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
      {showLatest && <button className="to-latest" onClick={jumpToLatest}
        aria-label="Jump to latest message"><Icon name="collapse"/></button>}
    </div>
  );
};
