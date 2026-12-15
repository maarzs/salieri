import React, { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { clock } from '../utils/focus';

export type Timer = { id: number; kind: string; fire_at: number; label?: string; paused?: number | null };

export function Timers({ items, cancel, compact = false, send }: {
  items: Timer[]; cancel: (id:number)=>void; compact?: boolean;
  send?: (msg:Record<string, unknown>)=>void;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!items.length) return;
    setNow(Date.now());
    const tick = window.setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(tick);
  }, [items]);
  if (!items.length) return null;
  const rows = compact ? items.slice(0,1) : items;
  return <div className="timers">
    {rows.map(timer => <div key={timer.id}>
      <Icon name="timer" size={16}/>
      <span style={{overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}} title={timer.label}>
        {timer.label || 'Timer #'+timer.id}{timer.paused ? ' · paused' : ''}
      </span>
      <time>{clock(timer.paused != null ? timer.paused * 1000 : Math.max(0, timer.fire_at * 1000 - now))}</time>
      {send && <>
        <button type="button" onClick={()=>send({type:'organizer',action:'extend',item_id:timer.id,seconds:60})}
          title="Add one minute" aria-label="Add one minute">+1m</button>
        <button type="button" onClick={()=>send({type:'organizer',action:timer.paused ? 'resume':'pause',item_id:timer.id})}
          aria-label={timer.paused?'Resume timer':'Pause timer'} title={timer.paused?'Resume timer':'Pause timer'}>
          <Icon name={timer.paused?'play':'pause'} size={15}/>
        </button>
      </>}
      {compact && items.length > 1 && <span>+{items.length - 1}</span>}
      <button type="button" onClick={()=>cancel(timer.id)}
        aria-label={'Cancel timer ' + timer.id} title="Cancel timer"><Icon name="close" size={14}/></button>
    </div>)}
  </div>;
}
