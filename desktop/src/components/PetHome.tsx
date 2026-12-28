import { useEffect, useState, type ReactNode } from 'react';
import type { usePet } from '../hooks/usePet';
import { arrange, furniture } from '../utils/home';
import { moments, stickers, type Moment } from '../utils/moments';
import type { Trip } from '../utils/roam';
import { playCue } from '../utils/sfx';
import {gardenDay} from '../utils/garden';
import {GardenFlower} from './GardenFlower';
import { RoomObject, type RoomItem } from './RoomObject';
import { Sticker } from './Illustration';
import { useEffectsVolume } from './SoundControl';
import './weather.css';
import './home.css';

type Pet=ReturnType<typeof usePet>;
export type HomeActions={
  working:boolean; focusBusy:boolean; start:()=>void;
  previewRoom:(playing:boolean)=>void; still:boolean; quiet:boolean;
  travel:(trip:Trip)=>void; canMove:boolean;
};
const labels:Record<RoomItem,string>={plant:'Water plant', lamp:'Switch lamp', books:'Read a book',radio:'Play music',pillow:'Take a nap',desk:'Focus for 25 minutes'};
const spots=['Upper left','Upper right','Middle left','Middle right','Lower left','Lower right'];
const visitorStore='salieri-room-visitor';
function readVisitorPref() {
  try { return window.localStorage.getItem(visitorStore)!=='off'; } catch { return true; }
}
function RoomVisitor({quiet,still,tell}:{quiet:boolean;still:boolean;tell:(text:string)=>void}) {
  const [perch,setPerch]=useState(1);
  const [affection,setAffection]=useState(0);

  const motion=still||quiet;

  useEffect(()=>{
    if(motion||matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const idle=window.setTimeout(()=>{setPerch(p=>((p+1)%3));},18000);
    return ()=>window.clearTimeout(idle);
  },[motion,perch,affection]);

  const visit=()=>{

    setPerch(p=>(p+1)%3);
    setAffection(a=>Math.min(a+1,9));
    tell(affection>=4?'Pip fluffs up and sings for you.':affection>=2?'Pip has decided you’re a friend.':'A quick hop. Pip is watching you.');

  };
  const say=affection>5?'Chirps happily':affection>2?'Perches closer':'Watching the room';
  return <div className="visitor-perch" data-quiet={motion} style={{left:(29+perch*21)+'%'}}>
      <button type="button" className="visitor-bird" aria-label={'Pip, '+say+'. Tap to hop.'} onClick={visit}>
        <svg viewBox="0 0 48 46" width="46" height="46" aria-hidden="true" className="visitor-svg" key={perch}>
          <g className="visitor-wing"><path d="M19 23c-7-9-15-6-17 2 6-1 10 1 15 3z" fill="#f2b35e"/><path d="M22 27c-7 1-12 6-11 11 5-2 9-3 15-5z" fill="#d99143"/></g>
          <path d="M25 20c-8 1-11 8-9 14 3 3 7 4 11 3 7-2 10-7 8-12-1-3-5-5-10-5z" fill="#78c8d2"/>
          <circle cx="33" cy="19" r="9" fill="#9adce1"/>
          <circle cx="37" cy="17" r="2.1" fill="#16282e"/><circle cx="37.7" cy="16.3" r=".6" fill="#fff"/>
          <path d="M41 20l7 2-6 3z" fill="#f0a04b"/>
          <path d="M18 32c4 2 8 3 13 1" stroke="#4f9aa5" strokeWidth="1.4" fill="none"/>
          <path d="M27 36v5m6-7v5" stroke="#6b4932" strokeWidth="1.5"/>
        </svg>
      </button>
    </div>;
}
export function Room({pet:c,actions,children,garden}:{garden:()=>void;pet:Pet;actions:HomeActions;children:ReactNode}) {
  const {layout,light,scene}=c.home;
  const [visitor,setVisitor]=useState(readVisitorPref);
  function toggleVisitor(){
    try{localStorage.setItem(visitorStore,visitor?'off':'on');}catch{/* Session only. */}
    setVisitor(!visitor);
    tell(visitor?'Pip flew home.':'Pip is back! Tap the bird to say hello.');
  }
  const volume=useEffectsVolume();
  const {previewRoom}=actions;
  useEffect(()=>()=>previewRoom(false),[previewRoom]);
  const [editing,edit]=useState(false);
  const [choice,choose]=useState<RoomItem|null>('plant');
  const [note,tell]=useState('');
  function touch(item:RoomItem|null,i:number) {
    if (editing) {
      const next=arrange(layout,choice,i);
      if (next!==layout) {
        c.configure({layout:next,light:choice==='lamp' || (next.includes('lamp') && light)});
        c.record('room');
        playCue('equip');
      }
      return;
    }
    if (!item) return;
    if (item==='desk') {
      if (!actions.focusBusy) actions.start();
      else tell('A session is already open. Use the timer to manage it.');
    } else if (item==='plant') {
      c.secret('butterfly');
      playCue('sip');
      const day=gardenDay(Date.now());
      c.tend({type:'water',day});
      tell(c.garden.growth===3?'A flower is ready in the garden!':
        c.garden.watered===day?'Already watered. A focus session helps it grow.':
        c.garden.growth===2?'It bloomed! Pick it in the garden.':'A drink for our '+c.garden.seed+'.');
    } else if (item==='lamp') {
      c.configure({light:!light});
      c.secret('comet');
      playCue('equip');
      tell(light?'Moonlight suits this room.':'There. Much cozier.');
    } else tell(c.dispatch({type:'play',activity:item==='radio'?'music':item==='pillow'?'nap':'read'}));
  }
  const rare=c.rare?.kind;
  return <section className="home-room">
    <div className="home-scene" data-still={actions.still} data-light={light && layout.includes('lamp')} data-edit={editing}>
      {scene!=='off' && <div className="room-weather" data-scene={scene} aria-hidden="true"/>}
      <div className="home-resident">{children}</div>
      {layout.map((item,i)=><button key={i} className="home-prop" data-item={item} disabled={!editing && !item}
        aria-label={editing?spots[i]+', '+(item||'empty'):item?labels[item]:spots[i]}
        title={editing?spots[i]:item?labels[item]:undefined} onClick={()=>touch(item,i)}>
        {item==='plant'?<GardenFlower seed={c.garden.seed} growth={c.garden.growth}/>:item?<RoomObject item={item}/>:editing?'＋':null}
      </button>)}
      {!editing && visitor && <RoomVisitor tell={tell} quiet={actions.quiet} still={actions.still}/>}
    </div>
    <div className="home-heading"><h2>My room</h2>
      {!editing && <button aria-pressed={visitor} onClick={toggleVisitor}>{visitor?'Visitor on':'Visitor off'}</button>}
      {!editing && <button onClick={garden}>{c.garden.growth===3?'In bloom!':'Garden'}</button>}
      <button aria-pressed={editing} onClick={()=>{edit(!editing);tell('');}}>{editing?'Done':'Decorate'}</button>
    </div>
    <div role="status" className="home-hint">{c.unsaved?'Changes will last until you quit.':editing?
      'Pick a piece, then a spot to place or swap it.':rare?stickers[rare]?.name+'! See Diary for the story.':note||'Tap the furniture to spend time together.'}</div>
    {editing?<div className="home-tray">{[...furniture,null].map(item=>
      <button key={item||'remove'} aria-pressed={choice===item} aria-label={item?'Place '+item:'Remove furniture'} title={item||'Remove'} onClick={()=>choose(item)}>
        {item?<RoomObject item={item}/>:'−'}
      </button>)}</div>:<div className="home-keys">
      {layout.map((item,i)=>item && <button key={item} onClick={()=>touch(item,i)}>{item==='desk' && actions.focusBusy?'Session open':labels[item]}</button>)}
      {!layout.some(Boolean) && 'Choose Decorate to put the furniture back.'}
    </div>}
    {!editing && <>
      <div className="home-mix" role="group" aria-label="Focus sounds">
        <strong>Focus sounds</strong>
        {(['off','rain','shore','fire'] as const).map(kind=><button key={kind} aria-pressed={scene===kind}
          onClick={()=>{
            c.configure({scene:kind});
            previewRoom(kind!=='off');
          }}>{kind==='off'?'Off':kind==='rain'?'Rain':kind==='shore'?'Shore':'Fire'}</button>)}
      </div>
      {scene!=='off' && <small className="mix-note">{!volume?'Unmute sound effects to hear the room.':actions.quiet?'Quiet mode is on.':'Preview here. Plays during focus, pauses on breaks.'}</small>}
    </>}
  </section>;
}

export function Diary({pet:c,albumOpen,postcard}:{pet:Pet;albumOpen:boolean;postcard:()=>void}) {
  const [album,show]=useState(albumOpen);
  const {entries,counts,stickers:earned}=c.journal;
  const items=entries.slice().reverse();
  const [selected,select]=useState<Moment>();
  const active=selected || moments.find(k=>earned[k]) || 'pat';
  const info=stickers[active]!;
  return <section className="home-page">
    <div className="home-heading"><h2>{album?'Sticker book':'Dear diary'}</h2>
      <button onClick={()=>show(!album)}>{album?'Diary entries':'Stickers · '+Object.keys(earned).length+'/'+moments.length}</button>
    </div>
    {c.unsaved && <div className="home-hint">Changes will last until you quit.</div>}
    {!album && <div className="home-heading home-hint"><span>Last 60 memories · This device</span><button onClick={postcard}>Postcard</button></div>}
    {album?<div className="album">
      <div className="sticker-preview" role="status">
        <Sticker kind={active} size={62}/>
        <div><b>{info.name}</b><small>{earned[active]?'Collected':(counts[active]||0)+' / '+info.goal} · {info.hint}</small></div>
      </div>
      <div className="sticker-grid">{moments.map(kind=>
        <button key={kind} aria-pressed={active===kind} data-earned={!!earned[kind]} onClick={()=>select(kind)}
          aria-label={stickers[kind]!.name+(earned[kind]?', collected':', locked')}>
          <Sticker kind={kind} size={56}/>
          {stickers[kind]!.name}
        </button>)}
      </div>
    </div>:items.length?items.map((entry,i)=><div key={entry.day+entry.kind}>
      {entry.day!==items[i-1]?.day && <h3>{new Date(entry.day+'T12:00:00').toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})}</h3>}
      <div className="memory"><Sticker kind={entry.kind} size={36}/>{entry.line}</div>
    </div>):<div className="home-empty"><Sticker kind="journal" size={92}/>Our first page is waiting. Try a headpat or a snack.</div>}
  </section>;
}

export function Life({pet:c,actions,children}:{pet:Pet;actions:HomeActions;children:ReactNode}) {
  const option=(id:'voices'|'work'|'wander'|'perch',name:string)=>(
    <label>{name}<input type="checkbox" checked={c.home[id]} onChange={e=>c.configure({[id]:e.target.checked})}/></label>);
  return <section className="home-page home-life">
    <h2>Life on your desktop</h2>
    <div className="home-hint">Stroke my hair back and forth. Drag to carry me, or hold Shift and click to poke.</div>
    {option('voices','Little voice reactions')}
    {option('work','Work beside me during focus')}
    <div className="home-mode">{children}</div>
    <h3>Movement</h3>
    {option('wander','Take occasional walks')}
    {option('perch','Sit on window edges')}
    <div className="home-hint">Sitting uses the front window’s position only. If the edge is out of reach, I’ll bring a shelf. Automatic trips pause in Assistant mode.</div>
    <div className="home-trips">
      <button disabled={!actions.canMove} onClick={()=>actions.travel('walk')}>Walk now</button>
      <button disabled={!actions.canMove} onClick={()=>actions.travel('perch')}>Sit in 3 seconds</button>
    </div>
    {!actions.canMove && <div className="home-hint">Movement pauses during focus, quiet hours, calls or reduced motion.</div>}
    {c.unsaved && <div role="alert">Changes will last until you quit.</div>}
  </section>;
}
