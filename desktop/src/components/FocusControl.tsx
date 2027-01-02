import React, { useEffect, useState } from 'react';
import { beginFocus, clock, remaining, toggleFocus, type Focus } from '../utils/focus';
import { Icon } from './Icon';
import './voice.css';

export function FocusControl({ value, change, compact = false, task }: {
  task?:string;
  value: Focus | null; change: (next: Focus | null) => void; compact?: boolean;
}) {
  const [choose, setChoose] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!value || value.paused) return;
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 1000);
    tick();
    return () => clearInterval(timer);
  }, [value]);
  if (!value && !choose) return <button className="focus-start" onClick={() => setChoose(true)}><Icon name="timer" size={15}/> Focus</button>;
  if (!value) return <div className="focus-choice focus-radio" role="group" aria-label="Focus duration">
    <span className="tuning">Focus</span>
    {[15,25,50].map(n => <button key={n} aria-description={'Focus for ' + n + ' minutes'} onClick={() => {
      const time = Date.now();
      setNow(time);
      change(beginFocus(n, time));
      setChoose(false);
    }}>{n}m</button>)}
    <button aria-label="Cancel" onClick={() => setChoose(false)}><Icon name="close" size={14}/></button>
  </div>;
  const left = remaining(value,now);
  return <div className={`focus-choice active-timer focus-radio${compact ? ' focus-radio--compact' : ''}`}>
    {!compact && <span className="tuning">{value.waiting?'Ready':value.paused?'Paused':value.phase==='break'?'Break':'Focus'}
      {task && <small className="focus-name">{task}</small>}</span>}
    <time>{value.plan && value.plan.rounds>1 && <small className="focus-round">
      {value.waiting?'Ready':value.phase==='break'?'Break':'Round'} {value.round}/{value.plan.rounds}
    </small>}{value.phase==='break' && (value.plan?.rounds??1)===1?'Break ':''}{clock(left)}</time>
    <button onClick={()=>{ const time = Date.now(); setNow(time); change(toggleFocus(value,time)); }}
      aria-label={value.waiting?'Start round '+value.round:value.paused?'Resume':'Pause'} title={value.waiting?'Start round':value.paused?'Resume':'Pause'}>
      <Icon name={value.paused?'play':'pause'} size={15}/></button>
    <button onClick={()=>change(null)} aria-label="End timer" title="End timer"><Icon name="close" size={14}/></button>
    <progress aria-label="Session progress" value={value.duration-left} max={value.duration} />
  </div>;
}
