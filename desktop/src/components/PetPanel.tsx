import { memo, useEffect, useRef, useState } from 'react';
import type { usePet } from '../hooks/usePet';
import { foods, items, level, mood, wearables, type Food, type Mode } from '../utils/pet';
import { Diary, Room, Life, type HomeActions } from './PetHome';
import { strokeTracker } from '../utils/gestures';
import { Mascot } from './Mascot';
import {Postcard} from './Postcard';
import {WindowGarden} from './WindowGarden';
import {SavedLooks} from './SavedLooks';
import { PetIcon } from './PetIcon';
import { SoundControl } from './SoundControl';
import { Icon } from './Icon';
import './pet.css';

const tabs = ['Feed','Play','Wardrobe','Shop'] as const;
const games = {pat:'Headpat',poke:'Poke',ball:'Ball',read:'Read',nap:'Nap',music:'Music',wave:'Wave'};
const modes = {assistant:'Manual play only', companion:'Occasional idle activities', pet:'Frequent idle activities'};
const hints = {
  Feed:'Pick a treat or drag one to Salieri.',
  Play:'Pick an activity. Play earns 1 star every 30 seconds.',
  Wardrobe:'Choose a piece to wear or take it off.',
  Shop:'Earn 5 stars per task, 10 per routine and 20 per 25-minute focus block.',
};

// Keep the moving highlights independent of the painted lake.
const Garden = memo(function Garden() {
  return <svg className="pet-garden" viewBox="0 0 420 270" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <radialGradient id="pet-glow"><stop stopColor="#fff0b6" stopOpacity=".55"/><stop offset="1" stopColor="#ffd8c4" stopOpacity="0"/></radialGradient>
    </defs>
    <ellipse cx="210" cy="246" rx="54" ry="7" fill="#112e32" opacity=".5"/>
    {[[50,180],[84,192],[124,221],[105,164],[305,168],[392,198],[64,237],[281,236],[330,201]].map(([cx,cy],i)=>
      <g key={cx} className="pet-firefly" style={{animationDelay:-i*1.3+'s'}}>
        <circle cx={cx} cy={cy} r="10" fill="url(#pet-glow)"/><circle cx={cx} cy={cy} r={i%2?1.3:2} fill="#fff3b2"/>
      </g>)}
  </svg>;
});

export function PetPanel({name,companion,character,motionMode,actions,initialPage}:{
  initialPage:string;
  actions:HomeActions;
  name:string; companion:ReturnType<typeof usePet>; character:'male'|'female'; motionMode?:'full'|'calm'|'still';
}) {
  const {pet, reaction, line, unsaved, dispatch, setOpen} = companion;
  const [page,setPage]=useState(initialPage==='Stickers'?'Diary':initialPage);
  const stroke=useRef(strokeTracker());
  const [tab,setTab] = useState<typeof tabs[number]>('Feed');
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [drag,setDrag] = useState<{food:Food;x:number;y:number}|null>(null);
  const start = useRef<{x:number;y:number}|null>(null);
  const dragged = useRef(false);
  useEffect(()=>{
    const el = dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  const [gain, setGain] = useState<{stars:number; bond:number; id:number}>();
  const prior = useRef(pet);
  useEffect(() => {
    const stars = pet.stars - prior.current.stars, bond = Math.round(pet.bond - prior.current.bond);
    prior.current = pet;
    setGain(stars || bond > 0 ? {stars,bond,id:performance.now()} : undefined);
  }, [pet]);
  useEffect(() => {
    if (!gain) return;
    const timer = setTimeout(() => setGain(undefined), 1500);
    return () => clearTimeout(timer);
  }, [gain]);
  const favorite = companion.favorite;
  const wearing = Object.values(pet.outfit);
  const message = unsaved ? 'Storage unavailable. Changes will last until you quit.' : line || hints[tab].replace('Salieri',()=>name);
  const resident = <button aria-label={'Pat '+name} onPointerMove={e=>{
          const box=e.currentTarget.getBoundingClientRect();
          if (!e.buttons && stroke.current.sample(((e.clientX-box.left)/box.width-.30)/.4,
            ((e.clientY-box.top)/box.height-.035)/.26,performance.now())) dispatch({type:'play',activity:'pat'});
        }} onPointerLeave={()=>stroke.current.reset()} onClick={()=>dispatch({type:'play',activity:'pat'})}>
        <Mascot size="call" character={character} emotion="neutral" isSpeaking={false}
          motionMode={motionMode} outfit={pet.outfit} reaction={reaction} rare={companion.rare} work={actions.working && companion.home.work}/>
      </button>;
  return <dialog data-page={page} ref={dialog} className="pet-panel" data-motion={motionMode} aria-label="Companion" onCancel={()=>setOpen(false)}>
    <header data-tauri-drag-region>
      <PetIcon name="paw" size={26}/><strong data-tauri-drag-region>Companion</strong>
      <span aria-label={pet.stars+' stars'}><PetIcon name="star" size={22}/>{pet.stars}</span>
      <SoundControl compact/>
      <button aria-label="Close companion" onClick={()=>setOpen(false)}>×</button>
    </header>
    {page==='Postcard' ? <Postcard character={character} name={name} garden={companion.garden} outfit={pet.outfit} back={()=>setPage('Diary')}/> :
     page==='Garden' ? <WindowGarden companion={companion} back={()=>setPage('Room')} postcard={()=>setPage('Postcard')}>{resident}</WindowGarden> :
     page==='Room' ? <Room garden={()=>setPage('Garden')} pet={companion} actions={actions}>{resident}</Room> :
     page==='Diary' ? <Diary postcard={()=>setPage('Postcard')} pet={companion} albumOpen={initialPage==='Stickers'}/> :
     page==='Life' ? <Life pet={companion} actions={actions}>
       <span>{modes[pet.mode]}</span>
       <select aria-label="Behavior mode" value={pet.mode} onChange={e=>dispatch({type:'mode',mode:e.target.value as Mode})}>
         <option value="assistant">Assistant</option><option value="companion">Companion</option><option value="pet">Pet</option>
       </select>
     </Life> : <>
    <div className="pet-stage"  ref={stage} data-drag={!!drag}>
      <Garden/>
      <div className="pet-caption"><b title={name}>{name}</b><span>Level {level(pet)}</span></div>
      {resident}
      {gain && <div key={gain.id} className="pet-gain" aria-hidden="true">
        {gain.bond > 0 && <span><PetIcon name="heart" size={21}/>+{gain.bond}</span>}
        {!!gain.stars && <span><PetIcon name="star" size={21}/>{gain.stars>0?'+':''}{gain.stars}</span>}
      </div>}
      <span className="pet-mood">{mood(pet)}</span>
    </div>
    <div className="pet-stats">
      {(['bond','energy','fullness'] as const).map(k=><div key={k}>{k} <b>{Math.round(pet[k])}</b>
        <div><i style={{width:pet[k]+'%'}}/></div></div>)}
    </div>
    <p role="status" data-reply={!!line}>{message}</p>
    <nav aria-label="Companion activities">{tabs.map(t=>
      <button key={t} aria-pressed={t===tab} onClick={()=>{setTab(t);setGain(undefined);}}>{t}</button>)}</nav>
    <section className="pet-grid" key={tab} aria-label={tab}>
      {tab==='Feed' && foods.map(f=><button key={f} className="pet-treat" disabled={!pet.stock[f]}
        aria-label={'Feed '+items[f].name+', '+pet.stock[f]+' left'} title={items[f].hint}
        onPointerDown={e=>{
          if(e.button!==0)return;
          start.current={x:e.clientX,y:e.clientY};
          dragged.current=false;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e=>{
          if(!start.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          if(Math.hypot(e.clientX-start.current.x,e.clientY-start.current.y)>6) dragged.current=true;
          if(dragged.current) setDrag({food:f,x:e.clientX,y:e.clientY});
        }}
        onPointerUp={e=>{
          const target=document.elementFromPoint(e.clientX,e.clientY);
          if(dragged.current && start.current && stage.current?.contains(target)) dispatch({type:'feed',item:f});
          start.current=null;
          setDrag(null);
        }}
        onLostPointerCapture={()=>{start.current=null;setDrag(null);}}
        onClick={e=>{if(!e.detail || !dragged.current)dispatch({type:'feed',item:f});}}>
        <PetIcon name={f} size={56}/>{items[f].name}
        <small>{f===favorite && pet.favorites.includes(f) && <PetIcon name="heart" size={16}/>}
          {pet.stock[f] ? '× '+pet.stock[f] : 'Empty'}</small>
      </button>)}
      {tab==='Feed' && <div className="pet-favorite">
        <PetIcon name="heart" size={24}/>
        {pet.favorites.includes(favorite) ? 'Favorite treat · '+items[favorite].name : 'Try different treats to find my favorite.'}
        <button onClick={()=>setTab('Shop')}>Restock</button>
      </div>}
      {tab==='Play' && (Object.keys(games) as (keyof typeof games)[]).map(activity=>
        <button key={activity} onClick={()=>dispatch({type:'play',activity})}>
          <PetIcon name={activity} size={40}/>{games[activity]}</button>)}
      {tab==='Wardrobe' && <>
        {pet.owned.map(w=><button key={w} title={items[w].hint} aria-pressed={wearing.includes(w)}
          onClick={()=>dispatch({type:wearing.includes(w)?'remove':'wear',item:w})}>
          <PetIcon name={w} size={42}/>{items[w].name}<small>{wearing.includes(w)?'On':'Wear'}</small>
        </button>)}
        <button disabled={!wearing.length} onClick={()=>dispatch({type:'clear'})}>Clear all</button>
        <SavedLooks pet={pet} dispatch={dispatch}/>
      </>}
      {tab==='Shop' && [...foods,...wearables].map(id=>{
        const owned=pet.owned.some(w=>w===id);
        const item=items[id];
        return <button key={id} title={item.hint} disabled={owned || pet.stars<item.price}
          aria-label={owned?item.name+' owned':'Buy '+item.name+' for '+item.price+' stars'}
          onClick={()=>dispatch({type:'buy',item:id})}>
          <PetIcon name={id} size={38}/><b>{item.name}</b><small>{owned?'Owned':<><PetIcon name="star" size={15}/>{item.price}</>}</small>
        </button>;
      })}
    </section>
    </>}
    <footer>{['Care','Room','Diary','Life'].map(label=>
      <button key={label} aria-pressed={(page==='Garden'?'Room':page==='Postcard'?'Diary':page)===label} onClick={()=>setPage(label)}>{label}</button>)}</footer>
    {drag && <span className="pet-drag" style={{left:drag.x,top:drag.y}}><PetIcon name={drag.food} size={54}/></span>}
  </dialog>;
}
