import { useEffect, useRef, useState } from 'react';
import type { usePet } from '../hooks/usePet';
import { foods, items, level, mood, wearables, type Food, type Mode } from '../utils/pet';
import { Mascot } from './Mascot';
import { PetIcon } from './PetIcon';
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

function Garden() {
  return <svg className="pet-garden" viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true">
    <path fill="#fff2b6" d="M320 24a21 21 0 1 0 24 31 23 23 0 0 1-24-31"/>
    {[[73,57],[105,89],[140,28],[277,62],[354,99],[42,100],[299,113],[377,33],[94,23],[36,30]].map(([x,y],i)=>
      <path key={i} transform={'translate('+x+' '+y+') scale('+(i%3 ? .52 : 1)+')'} fill="#fff3ac" d="M0 -5Q1 0 4 0Q0 1 0 5Q-1 0-4 0Q0-1 0-5"/>)}
    <path fill="#406665" d="M0 125Q58 86 150 148T400 109V200H0Z"/>
    <path fill="#26524e" d="M0 144Q130 177 267 140T400 147V200H0Z"/>
    <path fill="#193e3b" d="M0 128Q51 172 200 162T400 138V200H0Z"/>
    <ellipse cx="200" cy="181" rx="83" ry="9" fill="#102d2e" opacity=".67"/>
    {[0,1].map(i=><g key={i} transform={i?'translate(400 3) scale(-1 1)':''}>
      <path fill="#4d8c76" d="M0 151Q23 152 25 179Q25 140 57 135Q53 161 36 175Q67 149 85 160L47 200H0Z"/>
      <path fill="#316855" d="M0 158Q19 159 26 190Q29 166 51 158L40 190Q62 165 98 175L71 200H0Z"/>
      {[[16,153],[59,173],[102,188],[74,151]].map(([cx,cy])=><circle key={cx} cx={cx} cy={cy} r="2.6" fill="#ffdb9d"/>)}
    </g>)}
  </svg>;
}

export function PetPanel({name,companion,character,motionMode}:{
  name:string; companion:ReturnType<typeof usePet>; character:'male'|'female'; motionMode?:'full'|'calm'|'still';
}) {
  const {pet, reaction, line, unsaved, dispatch, setOpen} = companion;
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
  const favorite = character==='male'?'coffee':'tea';
  const wearing = Object.values(pet.outfit);
  const message = unsaved ? 'Storage unavailable. Changes will last until you quit.' : line || hints[tab].replace('Salieri',()=>name);
  return <dialog ref={dialog} className="pet-panel" aria-label="Companion" onCancel={()=>setOpen(false)}>
    <header data-tauri-drag-region>
      <PetIcon name="paw" size={26}/><strong data-tauri-drag-region>Companion</strong>
      <span aria-label={pet.stars+' stars'}><PetIcon name="star" size={22}/>{pet.stars}</span>
      <button aria-label="Close companion" onClick={()=>setOpen(false)}>×</button>
    </header>
    <div className="pet-stage" ref={stage} data-drag={!!drag}>
      <Garden/>
      <div className="pet-caption"><b title={name}>{name}</b><span>Level {level(pet)}</span></div>
      <button aria-label={'Pat '+name} onClick={()=>dispatch({type:'play',activity:'pat'})}>
        <Mascot size="call" character={character} emotion="neutral" isSpeaking={false}
          motionMode={motionMode} outfit={pet.outfit} reaction={reaction}/>
      </button>
      <span className="pet-mood">{mood(pet)}</span>
    </div>
    <div className="pet-stats">
      {(['bond','energy','fullness'] as const).map(k=><div key={k}>{k} <b>{Math.round(pet[k])}</b>
        <div><i style={{width:pet[k]+'%'}}/></div></div>)}
    </div>
    <p role="status">{message}</p>
    <nav aria-label="Companion activities">{tabs.map(t=>
      <button key={t} aria-pressed={t===tab} onClick={()=>setTab(t)}>{t}</button>)}</nav>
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
        <PetIcon name={f} size={46}/>{items[f].name}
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
          <PetIcon name={activity}/>{games[activity]}</button>)}
      {tab==='Wardrobe' && <>
        {pet.owned.map(w=><button key={w} title={items[w].hint} aria-pressed={wearing.includes(w)}
          onClick={()=>dispatch({type:wearing.includes(w)?'remove':'wear',item:w})}>
          <PetIcon name={w}/>{items[w].name}<small>{wearing.includes(w)?'On':'Wear'}</small>
        </button>)}
        <button disabled={!wearing.length} onClick={()=>dispatch({type:'clear'})}>Clear all</button>
      </>}
      {tab==='Shop' && [...foods,...wearables].map(id=>{
        const owned=pet.owned.some(w=>w===id);
        const item=items[id];
        return <button key={id} title={item.hint} disabled={owned || pet.stars<item.price}
          aria-label={owned?item.name+' owned':'Buy '+item.name+' for '+item.price+' stars'}
          onClick={()=>dispatch({type:'buy',item:id})}>
          <PetIcon name={id}/><b>{item.name}</b><small>{owned?'Owned':<><PetIcon name="star" size={15}/>{item.price}</>}</small>
        </button>;
      })}
    </section>
    <footer><span>{modes[pet.mode]}</span>
      <select aria-label="Behavior mode" value={pet.mode} onChange={e=>dispatch({type:'mode',mode:e.target.value as Mode})}>
        <option value="assistant">Assistant</option><option value="companion">Companion</option><option value="pet">Pet</option>
      </select>
    </footer>
    {drag && <span className="pet-drag" style={{left:drag.x,top:drag.y}}><PetIcon name={drag.food} size={54}/></span>}
  </dialog>;
}
