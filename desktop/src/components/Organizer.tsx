import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { Routines, type Routine } from './Routines';
import { FocusWeek } from './FocusWeek';
import {nextTaskDate,dayDistance} from '../utils/taskDates';
import {RepeatPicker} from './RepeatPicker';
import { Actions } from './Actions';
import type {Focus} from '../utils/focus';
import './organizer.css';

type Plan = import('../utils/focusPlan').FocusPlan;
type Tab = 'Week' | 'Today' | 'Tasks' | 'Reminders' | 'Notes';
type Draft = { kind: Exclude<Tab, 'Today'|'Week'>; id?: number; title: string; day?: string; recurring?:string };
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

const filters = {
  Tasks: ['All','Open','Overdue','Due today','Upcoming','Done'],
  Reminders: ['All','Today','Upcoming','Recurring','Recent alerts'],
} as const;
type Filter = (typeof filters)[keyof typeof filters][number];

function dayLabel(day: string, today: string) {
  if (day === today) return 'Today';
  const date = new Date(day+'T12:00:00');
  const tomorrow = new Date(today+'T12:00:00');
  tomorrow.setDate(tomorrow.getDate()+1);
  if (date.getTime() === tomorrow.getTime()) return 'Tomorrow';
  return date.toLocaleDateString(undefined, {
    month:'short', day:'numeric', year:day.slice(0,4)===today.slice(0,4)?undefined:'numeric'
  });
}

export function Organizer({command,captureRef,openRef,board,send,focus,blocks,stats,onFocus,actions,closeActions,clipboard,localOnly,toggleLocal,openPanel,studio}: {
  openRef?: React.Ref<() => void>;
  command:(text:string)=>void;
  blocks: {end:number;minutes:number}[];
  board?: Board | null; send: Send; focus: Focus|null; stats:{minutes:number;count:number};
  captureRef:React.Ref<import('./PlanMessage').Capture>;
  onFocus:(id?:number,minutes?:number,plan?:Plan)=>void; actions:boolean; closeActions:()=>void;
  openPanel:(page:'Room'|'Diary'|'Life'|'Care'|'Stickers'|'Garden'|'Postcard')=>void; studio:()=>void;
  clipboard:()=>void; localOnly:boolean; toggleLocal:()=>void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab,setTab] = useState<Tab>('Today');
  const [query,setQuery] = useState('');
  const [scope,setScope] = useState<Filter>('All');
  const resetSearch = () => { setQuery(''); setScope('All'); };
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
  const words = query.toLowerCase().trim().split(/\s+/);
  const match = (value:string) => words.every(word=>value.toLowerCase().includes(word));
  const today = board?.today ?? local(new Date()).slice(0,10);
  const tasks = (board?.tasks ?? []).filter(t=>{
    if (tab==='Today') return !t.done && t.day<=today;
    if (!match(t.title)) return false;
    switch (scope) {
      case 'Open': return !t.done;
      case 'Done': return t.done;
      case 'Due today': return !t.done && t.day===today;
      case 'Overdue': return !t.done && t.day<today;
      case 'Upcoming': return !t.done && t.day>today;
      default: return true;
    }
  });
  const reminders = (board?.reminders ?? []).filter(r=>{
    if (r.kind!=='reminder' || !match(r.message)) return false;
    const day = local(new Date(r.fire_at*1000)).slice(0,10);
    if (tab==='Today' || scope==='Today') return day===today;
    if (scope==='Upcoming') return day>today;
    if (scope==='Recurring') return !!r.recurring;
    return scope!=='Recent alerts';
  });
  const alerts = (board?.alerts ?? []).filter(a=>
    (scope==='All' || scope==='Recent alerts') && match(a.message));
  const notes = (board?.notes ?? []).filter(n=>match(n.content));
  const filtering = !!query.trim() || scope!=='All';
  const addKind = tab==='Today' ? 'Tasks' : tab;
  const edit = (value: Draft) => {
    if(value.kind==='Reminders' && value.id){
      const original=board?.reminders.find(r=>r.id===value.id);
      setDraft({...value,recurring:original?.recurring??''});
    }else setDraft(value);
    setRemove(false);
  };
  const invalidRepeat=draft?.recurring==='weekdays' && !!draft.day && [0,6].includes(new Date(draft.day).getDay());
  React.useImperativeHandle(openRef,()=>()=>{request(); dialog.current?.showModal();});
  React.useImperativeHandle(captureRef,()=> (kind,title)=>{
    resetSearch();
    setTab(kind);
    edit({kind,title,day:kind==='Tasks'?today:kind==='Reminders'?local(new Date(Date.now()+900000)):undefined});
    if(!board) request();
    dialog.current?.showModal();
  });
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || (invalidRepeat&&!remove)) return;
    const type = draft.kind==='Notes'?'note':draft.kind==='Tasks'?'task':'reminder';
    const action = remove ? 'remove_'+type : draft.id ? 'edit_'+type : type==='note' ? type : 'add_'+type;
    request(action, draft.id, { title:draft.title, day:draft.day,
      recurring:type==='reminder'?draft.recurring||null:undefined,
      when:type==='reminder' ? new Date(draft.day!).getTime()/1000 : undefined });
    setSaving(true);
  };

  const due = board?.tasks.filter(t=>t.day<=today) ?? [];
  const done = due.filter(t=>t.done && t.day===today).length;
  const open = due.filter(t=>!t.done);
  const linked = board?.tasks.find(t=>t.id===focus?.taskId);
  const start = (id?:number, minutes?:number,plan?:Plan) => {
    if (focus) return;
    onFocus(id,minutes,plan);
    dialog.current?.close();
  };
  return <>
    {actions && <Actions command={command} openPanel={openPanel} studio={studio} clipboard={clipboard} close={closeActions} localOnly={localOnly} toggleLocal={toggleLocal}
      board={board} openItem={item=>{
        resetSearch();
        setTab(item.kind);
        edit(item);
        dialog.current?.showModal();
      }}
      focus={focus} start={start} tasks={board?.tasks.filter(t=>!t.done)??[]}
      timer={(seconds,title)=>request('add_timer',undefined,{seconds,title})}
      planner={(kind,title='',day)=>{
        const next = kind || 'Today';
        setTab(next);
        resetSearch();
        if (kind) edit({kind,title,day:day??(kind==='Tasks'?today:local(new Date(Date.now()+900000)))});
        else setDraft(undefined);
        request();
        dialog.current?.showModal();
      }}/>}
    <button type="button" className="planner-open"
      onClick={()=>{request(); dialog.current?.showModal();}}>
      <svg width="15" height="15" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" fill="none">
        <rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M7 2v6m10-6v6M7 15h4"/>
      </svg>
      Planner{board?.alerts.length ? ' · '+board.alerts.length : ''}
    </button>
    <dialog className="planner agenda" ref={dialog} aria-label="Planner"
      onClose={()=>{setDraft(undefined); resetSearch(); setSaving(false);}}>
      <header>
        <div className="agenda-heading">
          <strong>Planner</strong>
          <time className="agenda-date" dateTime={today}>{new Date(today+'T12:00:00').toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'})}</time>
        </div>
        {!draft && board && addKind!=='Week' &&
          <button className="agenda-add" onClick={()=>edit({kind:addKind,title:'',day:addKind==='Tasks'?today:local(new Date(Date.now()+900000))})}>
            + {addKind.slice(0,-1)}</button>}
        <button aria-label="Close planner" onClick={()=>dialog.current?.close()}><Icon name="close"/></button>
      </header>
      <nav>{(['Today','Tasks','Reminders','Notes','Week'] as Tab[]).map(t=>
        <button key={t} aria-pressed={tab===t} onClick={()=>{setTab(t); resetSearch(); setDraft(undefined); request();}}>{t}</button>)}</nav>
      {board && !draft && tab!=='Today' && tab!=='Week' &&
        <div className="planner-tools">
          <input type="search" placeholder={'Search '+tab.toLowerCase()} aria-label={'Search '+tab}
            value={query} onChange={e=>setQuery(e.target.value)}/>
          {tab!=='Notes' && <select aria-label={'Filter '+tab} value={scope}
            onChange={e=>setScope(e.target.value as Filter)}>
            {filters[tab].map(option=><option key={option}>{option}</option>)}
          </select>}
        </div>}
      <div className="agenda-list" key={tab + scope + (draft ? 'edit' : 'list') + query}>
        {!board ? <p>Loading planner…</p> : <>
          {board.error && <p role="alert">{board.error}</p>}
          {draft ? <form onSubmit={save}>
            {draft.title.length>500 && <small role="alert">Shorten this by {draft.title.length-500} characters to save it. The chat will stay unchanged.</small>}
            <strong>{draft.id ? 'Edit' : 'New'} {draft.kind.slice(0,-1).toLowerCase()}</strong>
            <textarea rows={draft.kind==='Notes'?5:2} autoFocus required maxLength={draft.title.length>500?undefined:500} aria-label="Text"
              placeholder={draft.kind==='Tasks'?'What needs doing?':draft.kind==='Notes'?'Write a note…':'Remind me to…'}
              value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/>
            {draft.kind!=='Notes' && <input required type={draft.kind==='Tasks'?'date':'datetime-local'} aria-label="Due"
              value={draft.day} onChange={e=>setDraft({...draft,day:e.target.value})}/>}
            {draft.kind==='Reminders' && <RepeatPicker value={draft.recurring??''} day={draft.day??''}
              onChange={recurring=>setDraft({...draft,recurring})}/>}
            {draft.kind==='Tasks' && <div className="date-picks" role="group" aria-label="Quick dates">
              {(['today','tomorrow','weekend','monday'] as const).map((target,i)=>{
                const date=nextTaskDate(today,target);
                return <button key={target} type="button" title={dayLabel(date,today)}
                  aria-pressed={draft.day===date} onClick={()=>setDraft({...draft,day:date})}>
                  {['Today','Tomorrow','Sat','Mon'][i]}</button>;
              })}
            </div>}
            <footer>
              {draft.id && <button type="button" className="danger" onClick={()=>setRemove(!remove)}>{remove?'Keep':'Delete'}</button>}
              <button type="button" onClick={()=>setDraft(undefined)}>Cancel</button>
              <button type="submit" aria-pressed="true" formNoValidate={remove} disabled={saving || (!remove && (invalidRepeat || !draft.title.trim() || draft.title.length>500))}>
                {remove?'Confirm delete':'Save'}</button>
            </footer>
          </form> : <>
            {tab==='Today' && <section className="day-card">
              <div className="day-summary">
                <strong>{open.length ? open.length+' task'+(open.length===1?'':'s')+' left' : 'No tasks due'}</strong>
                <span title={stats.count+' focus sessions'}><Icon name="timer" size={15}/>{stats.minutes} min focused</span>
              </div>
              {!!(done+open.length) && <progress value={done} max={done+open.length} aria-label="Task progress"
                aria-valuetext={done+' of '+(done+open.length)+' due tasks complete'}/>}
              {focus && <small>{focus.phase==='break' ? 'On a break' : focus.paused ? 'Paused' : 'Focusing'} · {linked?.title || 'Open session'}</small>}
            </section>}
            {tab==='Week' && <FocusWeek blocks={blocks} routines={board.routines} today={today}/>}
            {(tab==='Today'||tab==='Reminders') && !!alerts.length && <>
              <h3>Recent alerts</h3>
              {alerts.map(a=><article key={a.id}><span>{a.message}<small>{new Date(a.fired_at*1000).toLocaleString()}</small></span>
                <button onClick={()=>request('snooze_alert',a.id)}>Snooze 10m</button>
                <button onClick={()=>request('dismiss',a.id)}>Done</button></article>)}
            </>}
            {(tab==='Today'||tab==='Tasks') && <>
              {tab==='Today' && !!alerts.length && !!tasks.length && <h3>Open tasks</h3>}
              {tab==='Tasks' && !tasks.length && <p role="status">{filtering?'No matching tasks.':'No tasks here yet.'}
                {filtering && <button onClick={resetSearch}>Clear filters</button>}</p>}
              {tasks.map((t,index)=><article key={t.id}>
                <input type="checkbox" checked={t.done} aria-label={t.title} onChange={()=>request('toggle_task',t.id)}/>
                <span className={t.done?'done':''}>{t.title}
                  {(tab!=='Today' || t.day<today) && <small className={!t.done && t.day<today?'danger':''}>
                    {!t.done && t.day<today && 'Overdue '+dayDistance(t.day,today)+'d · '}{dayLabel(t.day,today)}
                  </small>}
                </span>
                {!t.done && !focus && <button onClick={()=>start(t.id)} aria-description="Starts a 25-minute focus session">
                  {tab==='Today' && index===0?'Focus 25m':'Focus'}</button>}
                <button onClick={()=>edit({...t,kind:'Tasks'})}>Edit</button>
              </article>)}
            </>}
            {(tab==='Today'||tab==='Reminders') && <>
              {!!reminders.length && (tab==='Today' || !!alerts.length) && <h3>Scheduled reminders</h3>}
              {tab==='Reminders' && !reminders.length && !alerts.length && <p role="status">
                {filtering?'No matching reminders.':'No reminders scheduled.'}
                {filtering && <button onClick={resetSearch}>Clear filters</button>}</p>}
              {reminders.map(r=><article key={r.id}>
                <span>{r.message}<small>
                  {tab!=='Today' && dayLabel(local(new Date(r.fire_at*1000)).slice(0,10),today)+' · '}
                  {new Date(r.fire_at*1000).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'})}
                  {r.recurring && ' · '+r.recurring}
                </small></span>
                <button aria-label="Postpone by ten minutes" onClick={()=>request('snooze',r.id)}>+10m</button>
                <button onClick={()=>edit({kind:'Reminders',id:r.id,title:r.message,day:local(new Date(r.fire_at*1000))})}>Edit</button>
              </article>)}
            </>}
            {tab==='Today' && <Routines items={board.routines} send={send} today={today}/>}
            {tab==='Notes' && <>
              <p>Notes are kept in Memory and can appear in chat context.</p>
              {!notes.length && <p>No notes found.</p>}
              {notes.map(n=><article key={n.id}><span>{n.content}</span>
                <button onClick={()=>edit({kind:'Notes',id:n.id,title:n.content})}>Edit</button></article>)}
            </>}
          </>}
        </>}
      </div>
    </dialog>
  </>;
}
