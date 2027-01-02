import React, { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { clock } from '../utils/focus';
import { parseQuickTimer } from '../utils/quickTimer';

export type Timer = { id: number; kind: string; fire_at: number; label?: string; paused?: number | null };

export function Timers({ items, cancel, compact = false, send, expand }: {
  items: Timer[]; cancel: (id:number)=>void; compact?: boolean;
  expand?:()=>void;
  send?: (msg:Record<string, unknown>)=>void;
}) {
  const [now, setNow] = useState(Date.now);
  const [editing,setEditing]=useState<number>();
  const [duration,setDuration]=useState('');
  const dialog=React.useRef<HTMLDialogElement>(null);
  const selected=items.find(t=>t.id===editing);
  const parsed=parseQuickTimer(duration);
  const seconds=parsed&&!parsed.label?parsed.seconds:0;
  const ticking=items.some(t=>t.paused==null);
  useEffect(() => {
    setNow(Date.now());
    if(!ticking)return;
    const tick = window.setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(tick);
  }, [items,ticking]);
  useEffect(()=>{
    if(selected)dialog.current?.showModal();
    else dialog.current?.close();
  },[selected?.id]);
  if (!items.length) return null;
  const next=items.reduce((a,b)=>b.paused==null&&(a.paused!=null||b.fire_at<a.fire_at)?b:a);
  const rows = compact ? [next] : items;
  const left=(timer:Timer)=>timer.paused!=null?timer.paused:Math.max(0,timer.fire_at-now/1000);
  const adjust=(action:'extend'|'shorten'|'reset_timer')=>{
    if(!selected||!send||!seconds)return;
    send({type:'organizer',action,item_id:selected.id,seconds});
    dialog.current?.close();
  };
  return <div className="timers">
    {rows.map(timer => <div key={timer.id}>
      <Icon name="timer" size={16}/>
      <button className="timer-detail" type="button"
        aria-label={(compact?'Show all timers':'Adjust timer')+' · '+(timer.label||timer.id)}
        onClick={()=>{if(compact)expand?.();else{setDuration('1m');setEditing(timer.id);}}}>
        <span>{timer.label || 'Timer #'+timer.id}{timer.paused!=null ? ' · paused' : ''}</span>
        <time>{clock(left(timer)*1000)}</time>
        {compact && items.length>1 && <small>+{items.length-1}</small>}
      </button>
      {send && <>
        <button type="button" onClick={()=>send({type:'organizer',action:'extend',item_id:timer.id,seconds:60})}
          aria-label="Add one minute">+1m</button>
        <button type="button" onClick={()=>send({type:'organizer',action:timer.paused ? 'resume':'pause',item_id:timer.id})}
          aria-label={timer.paused?'Resume timer':'Pause timer'} title={timer.paused?'Resume timer':'Pause timer'}>
          <Icon name={timer.paused?'play':'pause'} size={15}/>
        </button>
      </>}
      <button type="button" onClick={()=>cancel(timer.id)}
        aria-label={'Cancel timer ' + timer.id} title="Cancel timer"><Icon name="close" size={14}/></button>
    </div>)}
    {send && <dialog ref={dialog} className="planner actions" aria-label="Adjust timer" onClose={()=>setEditing(undefined)}>
      <header><strong>{selected?.label || 'Timer #'+editing}</strong>
        <button type="button" aria-label="Close timer" onClick={()=>dialog.current?.close()}><Icon name="close"/></button>
      </header>
      {selected && <p>{selected.paused!=null?'Paused · ':''}{clock(left(selected)*1000)} left</p>}
      <form onSubmit={e=>{e.preventDefault();adjust('extend');}}>
        <label>Duration<input value={duration} onChange={e=>setDuration(e.target.value)} maxLength={30}
          placeholder="1m 30s" onFocus={e=>e.target.select()}/></label>
        <footer>
          <button type="button" disabled={!selected||!seconds||seconds>=left(selected)} onClick={()=>adjust('shorten')}>Subtract</button>
          <button type="button" disabled={!seconds} onClick={()=>adjust('reset_timer')}>Set remaining</button>
          <button type="submit" aria-pressed="true" disabled={!seconds}>Add</button>
        </footer>
      </form>
    </dialog>}
  </div>;
}
