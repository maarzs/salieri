import React, { useEffect, useRef, useState } from 'react';
import {readPins,togglePin,pinnedFirst} from '../utils/chatPins';
import { Icon } from './Icon';
import {currentPlayback} from '../utils/audio';
import './chatLibrary.css';

const pinKey='salieri.pinnedChats.v1';
type Thread = { id: number; title: string; count: number; named?:boolean };
type Hit = { id: number; thread: number; role: string; text: string; time: string };
type Result = {
  action: string; active: number; request: number; threads?: Thread[];
  matches?: Hit[]; path?: string; error?: string;
};

export type LibraryProps = {
  onClearHistory: () => void;
  recovery:{remember:boolean; toggle:(on:boolean)=>void; error:string};
  drafts: ReadonlyMap<number, string>;
  onActions:()=>void;
  localOnly:boolean;
  send: (data: Record<string, unknown>) => void;
  disabled: boolean;
  speaking: boolean;
  performing?: boolean;
  isThinking: boolean;
  onStop: () => void;
};

function Transport(){
  const clip=currentPlayback();
  const [,refresh]=React.useReducer((v:number)=>v+1,0);
  useEffect(()=>{
    if(!clip || clip.paused)return;
    const timer=setInterval(refresh,150);
    return ()=>clearInterval(timer);
  },[clip,clip?.paused]);
  if(!clip)return null;
  return <>
    <button type="button" aria-label={clip.paused?'Resume performance':'Pause performance'} onClick={()=>{clip.toggle();refresh();}}>
      <Icon name={clip.paused?'play':'pause'} size={16}/>
    </button>
    <input className="performance-position" type="range" min={0} max={clip.duration} step=".01"
      value={clip.position} aria-label="Performance position"
      aria-valuetext={Math.floor(clip.position)+' of '+Math.round(clip.duration)+' seconds'}
      onChange={e=>{clip.seek(e.currentTarget.valueAsNumber);refresh();}}/>
    <button type="button" className="encore" onClick={()=>{clip.replay();refresh();}}>Encore</button>
  </>;
}

export function ChatLibrary({onClearHistory, drafts, recovery, onActions,send, disabled, speaking, isThinking, onStop, onJump, performing}: LibraryProps & {onJump: (id:string) => void}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [active, setActive] = useState<number>();
  const [pins,setPins]=useState(()=>{
    try{return readPins(localStorage.getItem(pinKey));}catch{return [];}
  });
  function pin(id:number){
    const next=togglePin(pins.filter(p=>threads.some(t=>t.id===p)),id);
    if(!next){setNotice('Unpin a chat first. You can pin up to ten.');return;}
    setPins(next);
    try{localStorage.setItem(pinKey,JSON.stringify(next));setNotice('');}
    catch{setNotice('Could not save pinned chats to this device.');}
  }
  const [hits, setHits] = useState<Hit[]>([]);
  const [editing,setEditing]=useState<number>();
  const [name,setName]=useState('');
  const [here,setHere]=useState(false);
  const [searched,setSearched]=useState(false);
  const [query, setQuery] = useState('');
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const latest = useRef(0);
  const jump = useRef('');
  const search = useRef<HTMLInputElement>(null);
  const locked = disabled || speaking || isThinking || busy;

  function request(action: string, extra: Record<string, unknown> = {}) {
    jump.current = typeof extra.match === 'string' ? extra.match : '';
    setBusy(true);
    setNotice('');
    const request = ++latest.current;
    const {match: _jump, ...payload} = extra;
    send({type:'chat_library', action, request, ...payload});
  }

  useEffect(() => {
    const receive = (event: Event) => {
      const result = (event as CustomEvent<Result>).detail;
      if (result.request !== latest.current) return;
      setBusy(false);
      if (result.error) { setNotice(result.error); return; }
      setActive(result.active);
      if (result.threads) setThreads(result.threads);
      if(result.action==='rename'){
        setEditing(undefined);
        setQuery('');
        setSearched(false);
        setHits([]);
        requestAnimationFrame(()=>search.current?.focus());
      }
      if (result.action === 'list') requestAnimationFrame(() => search.current?.focus());
      if (result.matches) {
        setSearched(true);
        const matches = result.matches;
        setMore(matches.length === 30);
        setHits(previous => previous.concat(matches));
        if (!matches.length) setNotice('No matching messages.');
      }
      if (result.path) setNotice('Saved to ' + result.path);
      if (jump.current) onJump(jump.current);
      if (result.action === 'switch' || result.action === 'create') modal.current?.close();
    };
    window.addEventListener('chat-library', receive);
    return () => window.removeEventListener('chat-library', receive);
  }, [onJump]);

  useEffect(() => {
    if (!busy) return;
    const timer = window.setTimeout(() => {
      latest.current++;
      setBusy(false);
      setNotice('No response. Reopen Chats to refresh.');
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [busy]);

  const open = (create = false,current=false) => {
    setEditing(undefined);
    setHere(current);
    setSearched(false);
    setMore(false);
    setQuery('');
    setHits([]);
    setThreads([]);
    request(create ? 'create' : 'list');
    modal.current?.showModal();
  };
  useEffect(()=>{
    const find=(e:KeyboardEvent)=>{
      if(locked || e.defaultPrevented || e.isComposing || e.repeat ||
        !(e.ctrlKey||e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase()!=='f' ||
        document.querySelector('dialog[open]'))return;
      e.preventDefault();
      open(false,true);
    };
    window.addEventListener('keydown',find);
    return ()=>window.removeEventListener('keydown',find);
  },[locked,send]);
  const runSearch=(before?:number)=>request('search',{query,before,...(here?{thread:active}:{})});
  const names=pinnedFirst(threads,pins).filter(thread=>
    (!here || thread.id===active) && (!query.trim() ||
      (!searched && thread.title.toLowerCase().includes(query.trim().toLowerCase()))));

  return <>
    <nav className="chat-nav" aria-label="Chat tools">
      {performing && speaking ? <Transport/> : <>
      <button disabled={locked} onClick={() => open()}>
        <Icon name="chat" size={15}/> Chats
      </button>
      <button disabled={locked} onClick={() => open(true)}><Icon name="pen" size={15}/> New chat</button>
      {!speaking && !isThinking && <button className="action-key" disabled={locked} onClick={onActions} aria-keyshortcuts="Control+K">
        Actions <kbd>Ctrl K</kbd>
      </button>}
      </>}
      {(isThinking || speaking) && <button className="chat-stop" onClick={onStop}>
        <Icon name="stop" size={14}/>{performing ? 'Stop playback' : speaking ? 'Stop reading' : 'Stop'}
      </button>}
    </nav>
    <dialog ref={modal} className="keep-note chat-library" aria-labelledby="library-title"
      onCancel={e=>{if(editing!=null){e.preventDefault();setEditing(undefined);}}}>
      <header>
        <h2 id="library-title">Chats</h2>
        <button onClick={() => modal.current?.close()} aria-label="Close chats"><Icon name="close"/></button>
      </header>
      <form onSubmit={event => {
        event.preventDefault();
        if (!locked && query.trim()) {
          setHits([]);
          setMore(false);
          runSearch();
        }
      }}>
        <input ref={search} className="settings-field__input" type="search"
          placeholder={here?'Find in this chat':'Search all messages'}
          aria-label={here?'Find in this chat':'Search all messages'} maxLength={200} value={query}
          disabled={busy || editing!=null} onChange={event => {
            setSearched(false);
            setQuery(event.target.value);
            setHits([]);
            setMore(false);
            setNotice('');
          }} />
        <button className="settings-btn" disabled={locked || editing!=null || !query.trim()}>Search</button>
      </form>
      <label className="recover-drafts"><input type="checkbox" checked={here}
        disabled={busy || editing!=null} onChange={event=>{
          setHere(event.target.checked);setHits([]);setSearched(false);setMore(false);setNotice('');
          search.current?.focus();
        }}/>This chat only <kbd>Ctrl F</kbd></label>
      <div className="chat-results">
        {names.map(thread => editing===thread.id ?
          <form className="chat-rename" key={thread.id} onSubmit={e=>{
            e.preventDefault();
            if(!locked)request('rename',{thread:thread.id,title:name.trim()});
          }}>
            <input className="settings-field__input" aria-label="Chat name" autoFocus
              onFocus={e=>e.currentTarget.select()} value={name} maxLength={80} disabled={busy}
              placeholder="Use first message" onChange={e=>setName(e.target.value)}/>
            <button type="submit" disabled={locked}>{name.trim()?'Save':'Reset'}</button>
            <button type="button" aria-label="Cancel rename" disabled={busy} onClick={()=>setEditing(undefined)}><Icon name="close"/></button>
          </form> :
          <div key={thread.id} className="chat-thread">
          <button disabled={locked} aria-current={thread.id === active}
            onClick={() => thread.id === active ? modal.current?.close() : request('switch',{thread:thread.id})}>
            <strong>{drafts.get(thread.id)?.trim() && <em>Draft · </em>}{thread.title}</strong>
            <span>{thread.id === active ? 'Current · ' : ''}{thread.count} {thread.count === 1 ? 'exchange' : 'exchanges'}</span>
          </button>
          <button className="rename-chat" disabled={locked || editing!=null} aria-label={'Rename '+thread.title}
            onClick={()=>{setEditing(thread.id);setName(thread.named?thread.title:'');setNotice('');}}>
            <Icon name="pen" size={15}/>
          </button>
          <button className="pin-chat" disabled={locked} onClick={()=>pin(thread.id)}
            aria-label={(pins.includes(thread.id)?'Unpin ':'Pin ')+thread.title}
            aria-pressed={pins.includes(thread.id)}>
            {pins.includes(thread.id)?'Unpin':'Pin'}
          </button>
          </div>)}
        {hits.map(hit => <button key={hit.id} disabled={locked}
          onClick={() => request('switch',{thread:hit.thread, match:(hit.role === 'You' ? 'h-u-' : 'h-s-') + hit.id})}>
          <strong>{threads.find(t=>t.id === hit.thread)?.title}</strong>
          <span>{hit.role} · {new Date(hit.time.replace(' ', 'T')+'Z').toLocaleString()}</span>
          <div>{hit.text}</div>
        </button>)}
        {more && hits.length > 0 && <button disabled={locked}
          onClick={() => runSearch(hits.at(-1)?.id)}>More matches</button>}
      </div>
      <label className="recover-drafts">
        <input type="checkbox" checked={recovery.remember} onChange={e=>recovery.toggle(e.target.checked)}/>
        Remember unsent text on this device
      </label>
      {recovery.remember && <small>Last 20 text drafts. Turn off to erase saved copies.</small>}
      {recovery.error && <small role="alert">{recovery.error}</small>}
      <p role="status">{busy ? 'Working…' : notice || 'Saved memories are shared across chats.'}</p>
      <button className="settings-btn" disabled={locked || !threads.find(t=>t.id === active)?.count}
        onClick={() => request('export')}>Export current chat to Downloads (.txt)</button>
      <button className="clear-chat" disabled={locked || !threads.find(t=>t.id === active)?.count}
        onClick={() => {
          if (window.confirm('Clear the messages in this conversation?')) {
            modal.current?.close();
            onClearHistory();
          }
        }}><Icon name="clear" size={15}/> Clear chat</button>
    </dialog>
  </>;
}
