import { useEffect, useRef, useState } from 'react';
import { parseCard, serializeCard, type Card, type Library } from '../utils/cards';
import { readCardPng, writeCardPng } from '../utils/cardPng';
import { CardFields } from './CardFields';
import {useCharacterStyle} from '../utils/characterStyle';
import tinyMale from '../assets/mascots/male/tiny.png';
import tinyFemale from '../assets/mascots/female/tiny.png';
import male from '../assets/mascots/male/preview.png';
import female from '../assets/mascots/female/preview.png';
import './cards.css';

type Preview = { request:string; error?:string; prompt:string; voice:string; chat_tokens:number; voice_tokens:number };
interface Props {
  value:Library;
  base?:Card;
  avatar:Card['avatar'];
  change:(value:Library,avatar:Card['avatar'])=>void;
  send:(packet:Record<string,unknown>)=>void;
  length:string;
  style:string;
}

export function CharacterCards({value,base,avatar,change,send,length,style}:Props) {
  const {active,cards}=value;
  const current=cards[active] || base;
  const file=useRef<HTMLInputElement>(null);
  const tiny=useCharacterStyle()==='3d';
  const [error,setError]=useState('');
  const [preview,setPreview]=useState<Preview>();
  const [busy,setBusy]=useState(false);
  const [confirm,setConfirm]=useState(false);
  const request=useRef('');
  useEffect(()=>{
    const receive=(event:Event)=>{
      const result=(event as CustomEvent<Preview>).detail;
      if(result.request===request.current) setPreview(result);
    };
    window.addEventListener('card-preview',receive);
    return ()=>window.removeEventListener('card-preview',receive);
  },[]);
  useEffect(()=>{request.current='';setPreview(undefined);setConfirm(false);},[current,length,style]);

  function select(index:number,list=cards){
    setError('');
    change({active:index,cards:list},list[index]?.avatar || avatar);
  }
  function add(card:Card){
    if(cards.length>=12) return setError('Your library holds up to 12 cards.');
    select(cards.length,[...cards,card]);
  }
  async function importFile(f:File){
    setBusy(true);
    try {
      const png=f.name.toLowerCase().endsWith('.png');
      if(f.size>(png ? 8*1024*1024 : 128*1024)) throw Error('Choose a PNG under 8 MB or JSON under 128 KB.');
      const json=png ? readCardPng(new Uint8Array(await f.arrayBuffer())) : await f.text();
      add(parseCard(json,avatar));
    } catch(e){setError((e as Error).message);}
    finally {setBusy(false);}
  }
  async function download(format:'png'|'json'){
    if(!current) return;
    setError('');
    try {
      const json=serializeCard(current);
      parseCard(json,avatar);
      const blob=format==='json' ? new Blob([json],{type:'application/json'}) :
        new Blob([writeCardPng(new Uint8Array(await (await fetch(avatar==='male'?(tiny?tinyMale:male):(tiny?tinyFemale:female))).arrayBuffer()),json)],{type:'image/png'});
      const link=document.createElement('a');
      link.href=URL.createObjectURL(blob);
      link.download='Salieri-'+current.name.replace(/[^\p{L}\p{N}_-]/gu,'_')+'.'+format;
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    } catch(e){setError((e as Error).message);}
  }

  return <section className="card-library">
    <label className="settings-field">
      <strong>Character card</strong>
      <select aria-label="Character card" className="settings-field__input" disabled={busy}
        value={active} onChange={e=>select(Number(e.target.value))}>
        <option value={-1}>Salieri · built-in</option>
        {cards.map((c,i)=><option key={i} value={i}>{c.name || 'Untitled'} · {i+1}</option>)}
      </select>
    </label>
    <div className="card-controls">
      <button type="button" disabled={busy || cards.length>=12} onClick={()=>add({
        ...parseCard('{"name":"New character","personality":"Calm and curious."}',avatar),first_mes:'Hello, {{user}}.'
      })}>New card</button>
      <button type="button" disabled={!current || busy || cards.length>=12}
        onClick={()=>current && add({...current,name:current.name.slice(0,41)+' copy'})}>{active<0?'Edit a copy':'Duplicate'}</button>
      <button type="button" disabled={busy || cards.length>=12} onClick={()=>file.current?.click()}>Import</button>
      <input ref={file} type="file" hidden accept=".json,.png" aria-label="Import character file"
        onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f) void importFile(f);}}/>
    </div>
    <span className="settings-field__hint">V2 JSON or PNG · Uses the selected mascot. Review imported text before saving. Cards share chats and memories.</span>
    {error && <span role="alert">{error}</span>}
    {active>=0 && current && <CardFields card={current} change={next=>select(active,cards.map((c,i)=>i===active?next:c))}/>}
    {current && <div className="card-controls">
      {active>=0 && <button type="button" onClick={()=>{
        request.current=crypto.randomUUID();
        send({type:'preview_card',request:request.current,card:current,length,style});
      }}>Preview prompt</button>}
      <button type="button" onClick={()=>void download('json')}>Export JSON</button>
      <button type="button" onClick={()=>void download('png')}>Export PNG</button>
    </div>}
    {preview && (preview.error ? <span role="alert">{preview.error}</span> :
      <div className="card-preview" role="status">
        <b>Character only · estimated tokens</b>
        <p>Chat ~{preview.chat_tokens} · Voice ~{preview.voice_tokens} · Local preview</p>
        <pre>{preview.prompt}</pre>
        <details><summary>Voice prompt</summary><pre>{preview.voice}</pre></details>
      </div>)}
    {active>=0 && <div className="card-controls">
      {confirm ? <>
        <button type="button" onClick={()=>select(-1,cards.filter((_,i)=>i!==active))}>Confirm removal</button>
        <button type="button" onClick={()=>setConfirm(false)}>Keep card</button>
      </> : <button type="button" onClick={()=>setConfirm(true)}>Remove card</button>}
    </div>}
  </section>;
}
