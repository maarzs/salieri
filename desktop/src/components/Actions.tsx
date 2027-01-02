import React, {useEffect, useRef, useState} from 'react';
import {parseQuickTimer} from '../utils/quickTimer';
import {parseQuickCapture} from '../utils/quickCapture';
import {FocusPlanFields} from './FocusPlanFields';
import type {FocusPlan} from '../utils/focusPlan';
import type {Focus} from '../utils/focus';
import {findItems, type SearchItem} from '../utils/plannerSearch';
import type {Board} from './Organizer';
import {Icon} from './Icon';

// Send only complete offline commands. Search terms and drafts stay in the editor.
const repertoire = [
  ['Play a violin','Chamber piece','strings fiddle biola gesek music'],
  ['Music box','Clockwork waltz','play wind up kotak musik'],
  ['Sing for me','Solo','song sing nyanyi lagu'],
  ['Sing a duet','Both voices','together nyanyi berdua'],
  ['Hum a tune','Soft melody','humming bersenandung'],
  ['Lullaby','Bedtime song','sing sleep lagu tidur'],
  ['Dance for me','Dance','moves joget menari'],
  ['Tell me a joke','Comedy','funny laugh lelucon ketawa'],
  ['Spin around','Twirl','pirouette berputar'],
  ['Take a bow','Curtain call','hormat membungkuk'],
  ['Surprise me','Your pick','random kejutan'],
];

type Props = {
  command:(text:string)=>void;
  clipboard:()=>void; close:()=>void; localOnly:boolean; toggleLocal:()=>void; focus:Focus|null;
  start:(task?:number,minutes?:number,plan?:FocusPlan)=>void;
  tasks:{id:number;title:string}[];
  board?:Board|null; openItem:(item:SearchItem)=>void;
  timer:(seconds:number,title:string)=>void;
  openPanel:(page:'Room'|'Diary'|'Life'|'Care'|'Stickers'|'Garden'|'Postcard')=>void;
  studio:()=>void;
  planner:(kind?:'Tasks'|'Notes'|'Reminders',title?:string,day?:string)=>void;
};

export function Actions({command,clipboard,close,localOnly,toggleLocal,focus,start,tasks,board,openItem,timer,planner,openPanel,studio}:Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query,setQuery] = useState('');
  const [index,setIndex] = useState(0);
  const [page,setPage] = useState<'list'|'stage'|'timer'|'privacy'|'focus'>('list');
  const listPage=page==='list'||page==='stage';
  const [lastQuery,setLastQuery]=useState('');
  const switchList=(stage:boolean)=>{
    if(stage)setLastQuery(query);
    setPage(stage?'stage':'list');
    setQuery(stage?'':lastQuery);
    setIndex(0);
  };
  const [task,setTask] = useState<number>();
  const [min,setMin] = useState('5');
  const [rest,setRest]=useState(5);
  const [rounds,setRounds]=useState(1);
  const plan={work:Number(min),rest,rounds};
  const [sec,setSec] = useState('0');
  const [label,setLabel] = useState('');
  const finish = (run:()=>void)=>{
    dialog.current?.close();
    close();
    run();
  };
  const chooseFocus = (id?:number)=>{
    setTask(id);
    setMin('25');
    setRest(5);setRounds(1);
    setPage('focus');
  };
  const choices = [
    {title:'Today',hint:'Agenda and routines',tags:'habits progress',run:()=>finish(()=>planner())},
    {title:'Add task',hint:'Pick a due date',run:()=>finish(()=>planner('Tasks'))},
    {title:'Start timer',hint:'Minutes and seconds',run:()=>{setMin('5');setPage('timer');}},
    {title:'Performances',hint:'Songs & gestures',tags:'show stage recital musik music tricks',run:()=>switchList(true)},
    {title:'Set reminder',hint:'Choose a time',run:()=>finish(()=>planner('Reminders'))},
    {title:'Clipboard tools',hint:'Translate, summarize or read',tags:'explain paste copy',run:()=>finish(clipboard)},
    {title:'Pocket',hint:'Resize or zip files',tags:'image file drop archive',run:()=>finish(()=>command('open pocket'))},
    {title:'Check-ins',hint:'Follow up later',tags:'ask follow ups checkins',run:()=>finish(()=>command('open check-ins'))},
    {title:'Save note',hint:'Shared memory',run:()=>finish(()=>planner('Notes'))},
    {title:'Local Only',hint:localOnly?'On · no model calls':'Off · model enabled',run:()=>setPage('privacy'),tags:'offline privacy'},
    {title:'Character studio',hint:'Saved packs and expressions',tags:'customize avatar character edit skin import export pack color motion',run:()=>finish(studio)},
    {title:'Room',hint:'Decorate or work together',tags:'companion pet home desk focus',run:()=>finish(()=>openPanel('Room'))},
    {title:'Window garden',hint:'Grow flowers',tags:'pet plant seed grow water garden kebun',run:()=>finish(()=>openPanel('Garden'))},
    {title:'Make a postcard',hint:'Pose and save a PNG',tags:'photo picture portrait postcard card kartu pos',run:()=>finish(()=>openPanel('Postcard'))},
    {title:'Stickers',hint:'View your collection',tags:'companion pet album diary',run:()=>finish(()=>openPanel('Stickers'))},
    {title:'Diary',hint:'Revisit shared moments',tags:'companion pet journal memories',run:()=>finish(()=>openPanel('Diary'))},
    {title:'Life',hint:'Walks, activities and sounds',tags:'companion pet idle stroll perch movement',run:()=>finish(()=>openPanel('Life'))},
    {title:'Care',hint:'Treats, play and outfits',tags:'companion pet care feed play wardrobe',run:()=>finish(()=>openPanel('Care'))},
    ...(!focus ? [
      {title:'Focus session',hint:'Custom duration',tags:'pomodoro focus plan rounds sprint deep work',run:()=>chooseFocus()},
      ...tasks.map(t=>({title:t.title,hint:'Focus on task',run:()=>chooseFocus(t.id)}))
    ] : []),
  ];
  const shows=repertoire.map(([title,hint,tags])=>({title,hint,tags,run:()=>finish(()=>command(title))}));
  const available=page==='stage'?shows:query.trim()?[...choices,...shows]:choices;
  const words = query.toLowerCase().trim().split(/\s+/);
  const results = available.filter(c=>words.every(w=>(c.title+' '+c.hint+' '+('tags' in c?c.tags:'')).toLowerCase().includes(w)));
  const matches=page==='stage'?[]:findItems(board,query);
  const found=matches.map(item=>({
    title:item.title,
    hint:item.kind==='Tasks' ? board?.tasks.find(t=>t.id===item.id)?.done ? 'Edit done task' : 'Edit task'
      : item.kind==='Notes' ? 'Edit note' : 'Edit reminder',
    run:()=>finish(()=>openItem(item))
  }));
  results.push(...found);
  const quick=page==='list' && parseQuickTimer(query);
  const capture=parseQuickCapture(query);
  if(quick){
    const {seconds,label}=quick;
    const duration=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60]
      .map((n,i)=>n?n+['h','m','s'][i]:'').filter(Boolean).join(' ');
    results.unshift({title:'Start '+duration+(label?' · '+label:''),hint:'Timer',run:()=>finish(()=>timer(seconds,label))});
  }else if(page==='list' && capture){
    const {kind,title,day}=capture;
    const hint=day?day.replace('T',' · '):'Draft '+kind.slice(0,-1).toLowerCase();
    results.unshift({title,hint,run:()=>{
      const fresh=parseQuickCapture(query);
      if(fresh)finish(()=>planner(fresh.kind,fresh.title,fresh.day));
    }});
  }
  const current = index < results.length ? index : 0;
  useEffect(()=>{ dialog.current?.showModal(); },[]);
  useEffect(()=>{dialog.current?.querySelector<HTMLElement>('[data-first]')?.focus();},[page]);
  useEffect(()=>{dialog.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'});},[current,query,page]);
  const duration = Number(min)*60 + Number(sec);
  const isTimer = page==='timer';
  return <dialog ref={dialog} className="planner actions" aria-label="Quick actions"
    onCancel={event=>{event.preventDefault(); if(page==='list') close(); else if(page==='stage')switchList(false); else setPage('list');}}>
    <header>{page==='stage' && <button aria-label="Back to actions" onClick={()=>switchList(false)}><Icon name="back"/></button>}
      <strong>{page==='list'?'Quick actions':page==='stage'?'Performances':page==='privacy'?'Local Only':isTimer?'Start timer':'Focus session'}</strong>
      <button onClick={close} aria-label="Close actions"><Icon name="close"/></button></header>
    {listPage ? <>
      <input data-first role="combobox" aria-label={page==='stage'?'Search performances':'Search actions and tasks'} aria-expanded="true" aria-controls="actions-list"
        aria-keyshortcuts="ArrowUp ArrowDown Enter Escape"
        aria-activedescendant={results.length?'action-'+current:undefined}
        placeholder={page==='stage'?'Find a song or gesture…':'Search or type “3m tea”, “task call Sam”…'} value={query} onChange={e=>{setQuery(e.target.value);setIndex(0);}}
        onKeyDown={e=>{
          if (e.nativeEvent.isComposing || !results.length) return;
          if (e.key==='Enter') { e.preventDefault(); results[current].run(); }
          if (e.key==='ArrowDown'||e.key==='ArrowUp') {
            e.preventDefault();
            setIndex((current+(e.key==='ArrowDown'?1:-1)+results.length)%results.length);
          }
        }}/>
      <div role="listbox" id="actions-list" aria-label="Actions">
        {results.map((c,i)=><button key={i} id={'action-'+i} role="option" tabIndex={-1} aria-selected={current===i} onClick={c.run}>
          <span>{c.title}</span><small>{c.hint}</small>
        </button>)}
      </div>
      {!results.length && <p>{page==='stage'?'Try “violin”, “dance” or “joke”.':'No matches. Try “timer”, “task” or “local”.'}</p>}
    </> : page==='privacy' ? <>
      <p>{localOnly?'Turning this off allows requests to your configured provider again. Later prompts may include earlier chat history and saved notes.':'Use local commands, the planner, installed voices and downloaded Whisper models. This turns off chat model requests, including Ollama, Edge speech and model downloads.'}</p>
      <p>Chat history and notes stay saved. This setting applies to all profiles.</p>
      <footer><button data-first onClick={()=>setPage('list')}>Back</button>
        <button aria-pressed="true" onClick={()=>finish(toggleLocal)}>Turn {localOnly?'off':'on'} Local Only</button></footer>
    </> : <form onSubmit={e=>{
      e.preventDefault();
      if(isTimer && duration>0 && duration<=86400) finish(()=>timer(duration,label.trim()));
      if(!isTimer && !focus) finish(()=>start(task,Number(min),plan));
    }}>
      {!isTimer && <label>Task<select value={task??''} onChange={e=>setTask(Number(e.target.value)||undefined)}>
        <option value="">No linked task</option>
        {tasks.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select></label>}
      <div className={isTimer?'two-fields':'work-length'}>
        <label>{isTimer?'Minutes':'Focus minutes'}<input data-first type="number" min={isTimer?0:1} max={isTimer?1440:180} required value={min} onChange={e=>setMin(e.target.value)}/></label>
        {isTimer && <label>Seconds<input type="number" min="0" max="59" required value={sec} onChange={e=>setSec(e.target.value)}/></label>}
      </div>
      {isTimer ? <input aria-label="Timer name" value={label} maxLength={80} placeholder="Timer name (optional)" onChange={e=>setLabel(e.target.value)}/> :
        <FocusPlanFields value={plan} onChange={p=>{
          setMin(String(p.work));setRest(p.rest);setRounds(p.rounds);
        }}/>}
      <footer><button type="button" onClick={()=>setPage('list')}>Back</button>
        <button aria-pressed="true" disabled={isTimer?duration<=0||duration>86400:!!focus}>Start {isTimer?'timer':'focus'}</button></footer>
    </form>}
  </dialog>;
}
