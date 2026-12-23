import { useContext, useEffect, useRef, useState } from 'react';
import { defaultPack, parsePack, serializePack, type Pack, type Layer } from '../utils/companionPack';
import { PackLibrary } from './PackLibrary';
import { contrast, getPack, PackContext, preparePack, storePack, type CompanionPack } from '../utils/packStore';
import { serializeCard, type Library } from '../utils/cards';
import type { SettingsPatch } from '../types';
import { Mascot } from './Mascot';
import './packStudio.css';

const layers:Layer[]=['base','hair','blink','smile','sad','blush','talk','wide','round'];
const palettes={
  Ink:defaultPack('female').skin,
  Peach:{accent:'#ffb3a5',panel:'#32202b',bubble:'#553244',ink:'#fff3ed'},
  Lake:{accent:'#8dded7',panel:'#10252b',bubble:'#23434d',ink:'#e6fbff'},
  Linen:{accent:'#7c4229',panel:'#faf3df',bubble:'#efdfc6',ink:'#382b25'},
};
type Slot=Layer|'sound'|'background'|'import';

async function dataUrl(file:File){
  const bytes=new Uint8Array(await file.arrayBuffer());
  let binary='';
  for(let i=0;i<bytes.length;i+=16384) binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return btoa(binary);
}
export function PackStudio({avatar,library,close,save,activeId,saving,result}:{
  activeId?:string; saving:boolean; result:{ok:boolean;message:string}|null;
  avatar:Pack['avatar'];library:Library;close:()=>void;save:(patch:SettingsPatch)=>void;
}){
  const current=useContext(PackContext);
  const card=library.cards[library.active];
  const [pack,set]=useState<CompanionPack>(()=>{
    const initial=current?.avatar===avatar ? current : {...defaultPack(avatar),art:{}};
    return {...initial,card,name:initial===current ? initial.name : card?.name || initial.name};
  });
  const [source,setSource]=useState(current?.avatar===avatar ? activeId : undefined);
  const [previous,undo]=useState<{pack:CompanionPack;source?:string;dirty:boolean}>();
  const [dirty,setDirty]=useState(false);
  const exit=useRef<HTMLDialogElement>(null);
  function requestClose(){
    if(busy) return;
    if(dirty) exit.current?.showModal();
    else close();
  }
  const [pending,expect]=useState('');
  const [tab,select]=useState('Look');
  const [face,show]=useState('Idle');
  const [error,warn]=useState('');
  const [working,wait]=useState(false);
  const busy=working || !!pending;
  useEffect(()=>{
    if(!pending || saving || !result) return;
    if(result.ok && activeId===pending) close();
    else {
      warn('Saved in Packs. Could not activate it. '+result.message);
      expect('');
    }
  },[pending,saving,result,activeId,close]);
  useEffect(()=>{
    if(!pending) return;
    const timer=setTimeout(()=>{
      warn('Saved in Packs. Check your connection before trying to activate it again.');
      expect('');
    },15000);
    return ()=>clearTimeout(timer);
  },[pending]);
  function preview(next:CompanionPack,id?:string,edited=!id){
    undo({pack,source,dirty});
    setDirty(edited);
    set(next);setSource(id);select('Look');show('Idle');warn('');
  }
  const dialog=useRef<HTMLDialogElement>(null);
  const file=useRef<HTMLInputElement>(null);
  const slot=useRef<Slot>('import');
  useEffect(()=>{dialog.current?.showModal();},[]);
  const {art,...data}=pack;
  const {skin,motion}=pack;
  const readable=contrast(skin.ink,skin.panel)>=4.5 && contrast(skin.ink,skin.bubble)>=4.5 && contrast(skin.accent,skin.panel)>=3;
  function change(p:Partial<CompanionPack>){warn('');setDirty(true);set({...pack,...p});}
  function choose(key:Slot){
    slot.current=key;
    file.current!.accept=key==='import'?'.json':key==='sound'?'.wav':'.png';
    file.current!.click();
  }
  async function run(task:()=>Promise<void>){
    if(busy) return;
    wait(true);warn('');
    try{await task();}catch(e){warn(e instanceof Error?e.message:'Could not open pack.');}
    finally{wait(false);}
  }
  async function upload(f:File){
    const k=slot.current;
    if(f.size>12*1024*1024) throw Error('Choose a file under 12 MiB.');
    if(k==='import'){
      preview(await preparePack(parsePack(await f.text())));
      return;
    }
    const uri='data:'+(k==='sound'?'audio/wav':'image/png')+';base64,'+await dataUrl(f);
    const next=k==='sound'||k==='background'?{...data,[k]:uri}:{...data,layers:{...data.layers,[k]:uri}};
    set(await preparePack(parsePack(serializePack(next))));
    setDirty(true);
    if(k!=='sound' && k!=='background') show(k==='base'||k==='hair'?'Idle':k[0].toUpperCase()+k.slice(1));
  }
  function remove(k:Exclude<Slot,'import'>){
    if(k==='sound' || k==='background') return change({[k]:undefined});
    if(k==='base') return change({layers:{},art:{}});
    const images={...art},urls={...pack.layers};
    delete images[k];delete urls[k];
    change({art:images,layers:urls});
  }
  function asset(k:Exclude<Slot,'import'>,name:string){
    const present=k==='sound'||k==='background'?!!pack[k]:!!art[k];
    return <div key={k} className="studio-asset">
      <button disabled={!art.base && layers.includes(k as Layer) && k!=='base'} onClick={()=>choose(k)}>{present?'✓ ':'+ '}{name}</button>
      {present && <button aria-label={'Remove '+name} onClick={()=>remove(k)}>×</button>}
    </div>;
  }
  async function apply(){
    const normalized=parsePack(serializePack({...data,name:pack.name.trim()}));
    const incoming=normalized.card;
    let active=-1;
    const cards=library.cards.slice();
    if(incoming){
      active=cards.findIndex(c=>serializeCard(c)===serializeCard(incoming));
      if(active<0){
        if(cards.length>=12) throw Error('Your character library is full. Make space for this card first.');
        active=cards.push(incoming)-1;
      }
    }
    const id=await storePack(normalized,source);
    setSource(id);
    setDirty(false);
    expect(id);
    save({pack_id:id,pack_voice:pack.voice,mascot_character:pack.avatar,card_library:{active,cards}});
  }
  async function download(){
    const url=URL.createObjectURL(new Blob([serializePack(data)],{type:'application/json'}));
    const a=document.createElement('a');
    a.href=url;
    a.download=pack.name.replace(/[^\p{L}\p{N}_-]/gu,'_')+'.salieri.json';
    a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  const talking=['Talk','Wide','Round'].includes(face);
  return <dialog ref={dialog} className="pack-studio" aria-label="Character studio" onCancel={e=>{e.preventDefault();requestClose();}}>
    <input hidden ref={file} type="file" onChange={e=>{
      const f=e.target.files?.[0];e.target.value='';if(f) void run(()=>upload(f));
    }}/>
    <div className="studio-header"><h2>Character studio</h2>
      <button disabled={busy} aria-pressed={tab==='Packs'} onClick={()=>select('Packs')}>Packs</button>
      <button disabled={busy} onClick={()=>choose('import')}>Import</button>
      <button disabled={busy} onClick={()=>void run(download)} title={pack.card?'Includes the full card, notes and examples':'Export this pack'}>Export</button>
      <button disabled={busy} aria-label="Close studio" onClick={requestClose}>×</button>
    </div>
    <div className="studio-preview" style={{backgroundColor:skin.panel,backgroundImage:pack.background?'url("'+pack.background+'")':undefined}}>
      <PackContext.Provider value={pack}>
        <Mascot size="call" character={pack.avatar} preview={face} emotion={face==='Smile'?'happy':face==='Sad'?'sad':'neutral'}
          speechShape={face==='Round'?'round':face==='Wide'?'wide':'open'} isSpeaking={talking}/>
      </PackContext.Provider>
      <div style={{background:skin.bubble,color:skin.ink}}><b style={{color:contrast(skin.bubble,skin.accent)>3?skin.accent:skin.ink}}>{pack.card?.name||pack.name}</b>
        <span>{pack.card?.first_mes?.slice(0,68)||'How do I look?'}</span>
        <select aria-label="Preview expression" value={face} onChange={e=>show(e.target.value)}>
          {['Idle','Blink','Smile','Sad','Blush','Talk','Wide','Round'].map(v=><option key={v}>{v}</option>)}
        </select>
      </div>
    </div>
    <nav>{['Look','Layers','Face','Motion','Details'].map(v=><button key={v} aria-pressed={tab===v} onClick={()=>select(v)}>{v}</button>)}</nav>
    <fieldset disabled={busy}>
      {tab==='Packs' && <PackLibrary active={activeId} selected={source}
        preview={id=>void run(async()=>preview(await getPack(id),id))}/>}
      {tab==='Look' && <>
        <div className="studio-row">{Object.entries(palettes).map(([name,colors])=>
          <button key={name} style={{background:colors.panel,color:colors.accent}} onClick={()=>change({skin:colors})}>{name}</button>)}</div>
        <div className="studio-row">{(Object.keys(skin) as (keyof Pack['skin'])[]).map(k=>
          <label key={k}>{k}<input type="color" value={skin[k]} onChange={e=>change({skin:{...skin,[k]:e.target.value}})}/></label>)}</div>
        {asset('background','Room background')}
        <small>Room art uses a PNG up to 2048 × 2048. The palette also applies to chat and desktop bubbles.</small>
      </>}
      {tab==='Layers' && <>
        <small>Start with a transparent full-body PNG. Add same-size overlays positioned over the base. Include skin behind closed eyes and mouths to cover the original. Removing the base clears all overlays.</small>
        <div className="studio-layers">{layers.map(k=>asset(k,k[0].toUpperCase()+k.slice(1)))}</div>
        <small>Custom artwork uses layered motion. The jointed walk and fitted outfits use the built-in art.</small>
      </>}
      {tab==='Face' && <>
        {(['smile','blush','mouth'] as const).map(k=><label key={k}>{k==='mouth'?'Mouth opening':k} · {pack.expression[k]}×
          <input type="range" min={k==='mouth'?.4:0} max={art.base && k!=='mouth'?1:1.6} step=".1" value={pack.expression[k]}
            onChange={e=>{show(k==='mouth'?'Talk':k==='blush'?'Blush':'Smile');change({expression:{...pack.expression,[k]:Number(e.target.value)}});}}/></label>)}
        <button onClick={()=>change({expression:defaultPack(avatar).expression})}>Reset expressions</button>
      </>}
      {tab==='Motion' && <>
        {(Object.keys(motion) as (keyof Pack['motion'])[]).map(k=><label key={k}>{k==='blink'?'Blink interval':k} · {motion[k]}{k==='blink'?' s':'×'}
          <input type="range" min={k==='blink'?.5:0} max={k==='blink'?12:2} step=".1" value={motion[k]}
            onChange={e=>change({motion:{...motion,[k]:Number(e.target.value)}})}/></label>)}
        <button onClick={()=>change({motion:defaultPack(avatar).motion})}>Reset movement</button>
      </>}
      {tab==='Details' && <>
        <label>Pack name<input type="text" maxLength={48} value={pack.name} onChange={e=>change({name:e.target.value})}/></label>
        <div className="studio-row">
          <label>Bundled voice<select value={pack.voice} onChange={e=>change({voice:e.target.value as Pack['voice']})}><option value="F4">F4</option><option value="M4">M4</option></select></label>
          <label>Favorite<select value={pack.favorite} onChange={e=>change({favorite:e.target.value as Pack['favorite']})}>
            {['tea','coffee','cake','berry'].map(k=><option key={k}>{k}</option>)}</select></label>
        </div>
        {asset('sound','Reaction sound · WAV up to 5 s')}
        <small>{pack.card?'Includes the full character card for '+pack.card.name+'. Export shares its greetings, examples and notes.':'Uses the built-in '+pack.avatar+' personality. Select a custom card in Character to include it.'}</small>
        {pack.card && <button onClick={()=>change({card:undefined})}>Detach card</button>}
      </>}
    </fieldset>
    <div className="studio-footer">
      {error || !readable ? <span role="alert">{error||'Increase text or accent contrast in Look.'}</span> :
        <small>{pack.card?'Card included · '+pack.card.name:'Built-in personality'}<br/>Local pack · 12 MiB max</small>}
      {previous && <button disabled={busy} onClick={()=>preview(previous.pack,previous.source,previous.dirty)}>Undo load</button>}
      <button className="primary" disabled={busy||!readable} onClick={()=>void run(apply)}>{pending?'Saving…':'Apply & save'}</button>
    </div>
    <dialog ref={exit} className="studio-exit" aria-label="Unsaved pack" onCancel={e=>e.stopPropagation()}>
      <strong>Discard your changes?</strong>
      <span>These edits only exist in the studio. Your saved packs will stay as they are.</span>
      <div>
        <button onClick={()=>exit.current?.close()}>Keep editing</button>
        <button onClick={close}>Discard edits</button>
      </div>
    </dialog>
  </dialog>;
}
