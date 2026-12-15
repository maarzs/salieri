import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { Routines, type Routine } from './Routines';
import { FocusWeek } from './FocusWeek';
import { Actions } from './Actions';
import type {Focus} from '../utils/focus';
import './organizer.css';

type Tab = 'Week' | 'Today' | 'Tasks' | 'Reminders' | 'Notes';
type Draft = { kind: Exclude<Tab, 'Today'|'Week'>; id?: number; title: string; day?: string };
type Send = (packet: Record<string, unknown>) => void;
export type Board = {
  routines: Routine[];
  tasks: { id:number; title:string; done:boolean; day:string }[];
  alerts: { id:number; message:string; fired_at:number }[];
  notes: { id:number; content:string }[];
  reminders: { id:number; kind:string; message:string; fire_at:number; recurring?:string }[];
  today: string;
  error?: string;
};

function local(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

export function Organizer({board,send,focus,blocks,stats,onFocus,actions,closeActions,localOnly,toggleLocal}: {
  blocks: {end:number;minutes:number}[];
  board?: Board | null; send: Send; focus: Focus|null; stats:{minutes:number;count:number};
  onFocus:(id?:number,minutes?:number)=>void; actions:boolean; closeActions:()=>void;
  localOnly:boolean; toggleLocal:()=>void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab,setTab] = useState<Tab>('Today');
  const [query,setQuery] = useState('');
  const [draft,setDraft] = useState<Draft>();
  const [saving,setSaving] = useState(false);
  const [remove,setRemove] = useState(false);
  const request = (action?:string, item_id?:number, fields={}) => send({type:'organizer', action, item_id, ...fields});
  useEffect(() => {
    if (saving) {
      setSaving(false);
      if (!board?.error) setDraft(undefined);
    }
  }, [board]);
  useEffect(() => {
    if (!saving) return;
    const timer = window.setTimeout(()=>setSaving(false),5000);
    return ()=>window.clearTimeout(timer);
  }, [saving]);
  const match = (value:string) => value.toLowerCase().includes(query.toLowerCase());
  const today = board?.today ?? local(new Date()).slice(0,10);
  const tasks = (board?.tasks ?? []).filter(t=>match(t.title) && (tab !== 'Today' || t.day<=today && !t.done));
  const reminders = (board?.reminders ?? []).filter(r=>r.kind==='reminder' && match(r.message) &&
    (tab !== 'Today' || local(new Date(r.fire_at*1000)).startsWith(today)));
  const notes = (board?.notes ?? []).filter(n=>match(n.content));
  const edit = (value: Draft) => { setDraft(value); setRemove(false); };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const type = draft.kind==='Notes'?'note':draft.kind==='Tasks'?'task':'reminder';
    const action = remove ? 'remove_'+type : draft.id ? 'edit_'+type : type==='note' ? type : 'add_'+type;
    request(action, draft.id, { title:draft.title, day:draft.day,
      when:type==='reminder' ? new Date(draft.day!).getTime()/1000 : undefined });
    setSaving(true);
  };

  const due = board?.tasks.filter(t=>t.day<=today) ?? [];
  const done = due.filter(t=>t.done && t.day===today).length;
  const open = due.filter(t=>!t.done);
  const linked = board?.tasks.find(t=>t.id===focus?.taskId);
  const start = (id?:number, minutes?:number) => {
    if (focus) return;
    onFocus(id,minutes);
    dialog.current?.close();
  };
  return <>
    {actions && <Actions close={closeActions} localOnly={localOnly} toggleLocal={toggleLocal}
      focus={focus} start={start} tasks={board?.tasks.filter(t=>!t.done)??[]}
      timer={(seconds,title)=>request('add_timer',undefined,{seconds,title})}
      planner={kind=>{
        const next = kind || 'Today';
        setTab(next);
        setQuery('');
        if (kind) edit({kind,title:'',day:kind==='Tasks'?today:local(new Date(Date.now()+900000))});
        else setDraft(undefined);
        request();
        dialog.current?.showModal();
      }}/>}
    <button type="button" className="planner-open" title="Daily agenda, tasks, reminders and notes"
      onClick={()=>{request(); dialog.current?.showModal();}}>
      <svg width="15" height="15" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" fill="none">
        <rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M7 2v6m10-6v6M7 15h4"/>
      </svg>
      Planner{board?.alerts.length ? ' · '+board.alerts.length : ''}
    </button>
    <dialog className="planner" ref={dialog} aria-label="Planner"
      onClose={()=>{setDraft(undefined); setQuery(''); setSaving(false);}}>
      <header><strong>Planner</strong><span>{new Date().toLocaleDateString(undefined,{weekday:'short', month:'short',day:'numeric'})}</span>
        <button aria-label="Close planner" onClick={()=>dialog.current?.close()}><Icon name="close"/></button>
      </header>
      <nav>{(['Today','Tasks','Reminders','Notes','Week'] as Tab[]).map(t=>
        <button key={t} aria-pressed={tab===t} onClick={()=>{setTab(t); setQuery(''); setDraft(undefined); request();}}>{t}</button>)}</nav>
      {!board ? <p>Loading planner…</p> : <>
        {board.error && <p role="alert">{board.error}</p>}
        {draft ? <form onSubmit={save}>
          <strong>{draft.id ? 'Edit' : 'New'} {draft.kind.slice(0,-1).toLowerCase()}</strong>
          <textarea rows={draft.kind==='Notes'?5:2} autoFocus required maxLength={500} aria-label="Text"
            placeholder={draft.kind==='Tasks'?'What needs doing?':draft.kind==='Notes'?'Write a note…':'Remind me to…'}
            value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/>
          {draft.kind!=='Notes' && <input required type={draft.kind==='Tasks'?'date':'datetime-local'} aria-label="Due"
            value={draft.day} onChange={e=>setDraft({...draft,day:e.target.value})}/>}
          <footer>
            {draft.id && <button type="button" className="danger" onClick={()=>setRemove(!remove)}>{remove?'Keep':'Delete'}</button>}
            <button type="button" onClick={()=>setDraft(undefined)}>Cancel</button>
            <button type="submit" aria-pressed="true" formNoValidate={remove} disabled={saving || (!remove && !draft.title.trim())}>
              {remove?'Confirm delete':'Save'}</button>
          </footer>
        </form> : <>
          {tab==='Today' && <section className="day-card">
            <div><strong>{stats.minutes} min</strong><small>Focus today · {stats.count} {stats.count===1?'block':'blocks'}</small></div>
            <div><strong>{done} / {done+open.length}</strong><small>Done · due or overdue</small></div>
            <progress value={done} max={Math.max(1,done+open.length)} aria-label="Task progress"/>
            <div className="day-next">
              <span>{focus ? focus.phase==='break' ? 'On a break' : focus.paused ? 'Paused' : 'Focusing' : 'Up next'}
                <b>{linked?.title || (focus?'Open session':open[0]?.title || 'Plan your next task')}</b></span>
              {!focus && !!open.length && <button aria-pressed="true" onClick={()=>start(open[0].id)}>Focus 25m</button>}
              <button onClick={()=>edit({kind:'Tasks',title:'',day:today})}>+ Task</button>
            </div>
          </section>}
          {tab==='Today' && <Routines items={board.routines} send={send} today={today}/>}
          {tab==='Week' && <FocusWeek blocks={blocks} routines={board.routines} today={today}/>}
          {tab !== 'Today' && tab !== 'Week' && <div className="planner-tools">
            <input type="search" placeholder={'Search '+tab.toLowerCase()} aria-label={'Search '+tab}
              value={query} onChange={e=>setQuery(e.target.value)}/>
            <button aria-pressed="true" onClick={()=>edit({kind:tab,title:'',day:tab==='Tasks'?today:local(new Date(Date.now()+900000))})}>
              + {tab.slice(0,-1).toLowerCase()}</button>
          </div>}
          {(tab==='Today'||tab==='Reminders') && !!board.alerts.length && <>
            <h3>Recent alerts</h3>
            {board.alerts.map(a=><article key={a.id}><span>{a.message}<small>{new Date(a.fired_at*1000).toLocaleString()}</small></span>
              <button onClick={()=>request('snooze_alert',a.id)}>Snooze 10m</button>
              <button onClick={()=>request('dismiss',a.id)}>Done</button></article>)}
          </>}
          {(tab==='Today'||tab==='Tasks') && <>
            {tab==='Today' && <h3>Open tasks · {tasks.length}</h3>}
            {!tasks.length && <p>{tab==='Today'?'All caught up.':'No tasks here yet.'}</p>}
            {tasks.map(t=><article key={t.id}>
              <input type="checkbox" checked={t.done} aria-label={t.title} onChange={()=>request('toggle_task',t.id)}/>
              <span className={t.done?'done':''}>{t.title}<small>{t.day===today?'Today':t.day}</small></span>
              {!t.done && !focus && <button onClick={()=>start(t.id)} title="Start 25 minutes of focus">Focus</button>}
              <button onClick={()=>edit({...t,kind:'Tasks'})}>Edit</button>
            </article>)}
          </>}
          {(tab==='Today'||tab==='Reminders') && <>
            {tab==='Today' && <h3>Reminders · {reminders.length}</h3>}
            {!reminders.length && <p>No reminders scheduled{tab==='Today'?' today':''}.</p>}
            {reminders.map(r=><article key={r.id}>
              <span>{r.message}<small>{new Date(r.fire_at*1000).toLocaleString()} {r.recurring}</small></span>
              <button title="Postpone by ten minutes" onClick={()=>request('snooze',r.id)}>+10m</button>
              <button onClick={()=>edit({kind:'Reminders',id:r.id,title:r.message,day:local(new Date(r.fire_at*1000))})}>Edit</button>
            </article>)}
          </>}
          {tab==='Notes' && <>
            <p>Notes are kept in Memory and can appear in chat context.</p>
            {!notes.length && <p>No notes found.</p>}
            {notes.map(n=><article key={n.id}><span>{n.content}</span>
              <button onClick={()=>edit({kind:'Notes',id:n.id,title:n.content})}>Edit</button></article>)}
          </>}
        </>}
      </>}
    </dialog>
  </>;
}
