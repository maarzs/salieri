import { createContext, useEffect, useState } from 'react';
import { parsePack, serializePack, type Pack, type Layer } from './companionPack';

type Art=Partial<Record<Layer,HTMLImageElement>>;
export type CompanionPack = Pack & {art:Art};
export const PackContext=createContext<CompanionPack | undefined>(undefined);

async function image(url:string,layer:string) {
  const img=new Image();
  img.src=url;
  try { await img.decode(); } catch { throw Error('Cannot decode '+layer+' PNG.'); }
  if(layer!=='background'){
    const c=document.createElement('canvas');
    c.width=Math.min(512,img.width);
    c.height=Math.min(512,img.height);
    const ctx=c.getContext('2d')!;
    ctx.drawImage(img,0,0,c.width,c.height);
    const pixels=ctx.getImageData(0,0,c.width,c.height).data;
    let clear=false, visible=false;
    for(let i=3;i<pixels.length && !(visible && clear);i+=4){
      clear ||= pixels[i]<16;
      visible ||= pixels[i]>16;
    }
    if(!clear || !visible) throw Error('Use a transparent PNG with visible artwork for '+layer+'.');
  }
  return img;
}

export async function preparePack(pack:Pack):Promise<CompanionPack>{
  const art:Art={};
  for(const key of Object.keys(pack.layers) as Layer[]){
    art[key]=await image(pack.layers[key]!,key);
  }
  if(pack.background) await image(pack.background,'background');
  if(pack.sound){
    const audio=new Audio(pack.sound);
    await new Promise<void>((resolve,reject)=>{
      audio.onloadedmetadata=()=>audio.duration>0 && audio.duration<=5 ? resolve() : reject(Error('Pick a WAV up to 5 seconds long.'));
      audio.onerror=()=>reject(Error('Cannot decode this WAV.'));
    });
  }
  return {...pack,art};
}

// Store the media here. Only the reference, preferences and optional card enter settings.
function transaction<T>(mode:IDBTransactionMode,run:(store:IDBObjectStore)=>IDBRequest<T>){
  return new Promise<T>((resolve,reject)=>{
    const open=indexedDB.open('salieri-packs',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('packs');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction('packs',mode);
      tx.onabort=()=>reject(tx.error || Error('Cannot access pack storage.'));
      try {
        const req=run(tx.objectStore('packs'));
        tx.oncomplete=()=>resolve(req.result);
      } catch(e){reject(e);}
      finally { db.close(); }
    };
  });
}

// A saved design is immutable. Changing avatars or restoring defaults only
// detaches it. The small index keeps artwork out of the list query.
export type PackEntry = {
  id:string; name:string; avatar:Pack['avatar']; accent:string; saved:number; card?:string; bytes:number;
};

function describe(pack:Pack,id:string,raw:string,saved=Date.now()):PackEntry{
  return {id,name:pack.name,avatar:pack.avatar,accent:pack.skin.accent,
    card:pack.card?.name,saved,bytes:new Blob([raw]).size};
}
const meta=(id:string)=>'index:'+id;

export async function storePack(pack:Pack,sourceId?:string){
  const data=serializePack(pack);
  if(sourceId && await transaction('readonly',s=>s.get(sourceId))===data) return sourceId;
  const id=crypto.randomUUID();
  const row=describe(pack,id,data);
  await transaction('readwrite',s=>{
    s.add(data,id);
    return s.add(row,meta(id));
  });
  return id;
}

export async function getPack(id:string){
  return preparePack(parsePack(await transaction('readonly',s=>s.get(id))));
}

export async function savedPacks():Promise<PackEntry[]>{
  const rows:PackEntry[]=await transaction('readonly',s=>s.getAll(IDBKeyRange.bound('index:','index;')));
  const keys=await transaction('readonly',s=>s.getAllKeys());
  const known=new Set(rows.map(r=>r.id));
  // Index designs saved with 0.7.0 without rewriting the originals.
  for(const key of keys){
    if(typeof key!=='string' || !/^[0-9a-f-]{36}$/.test(key) || known.has(key)) continue;
    const raw=await transaction('readonly',s=>s.get(key));
    let pack:Pack;
    try { pack=parsePack(raw); } catch { continue; }
    const row=describe(pack,key,raw,0);
    await transaction('readwrite',s=>s.put(row,meta(key)));
    rows.push(row);
  }
  return rows.sort((a,b)=>b.saved-a.saved);
}

export async function forgetPack(id:string,active?:string){
  if(id===active || !/^[0-9a-f-]{36}$/.test(id)) throw Error('Switch to another pack before deleting this one.');
  await transaction('readwrite',s=>{
    s.delete(id);
    return s.delete(meta(id));
  });
}

export function useActivePack(id=''){
  const [loaded,set]=useState<{id:string;pack?:CompanionPack;error?:string}>();
  useEffect(()=>{
    let alive=true;
    async function load(){
      const pack=id ? await getPack(id) : undefined;
      if(!alive) return;
      set({id,pack});
    }
    void load().catch(()=>{if(alive) set({id,error:'Pack unavailable on this device. Import it again or restore the built-in character.'});});
    return ()=>{alive=false;};
  },[id]);
  return loaded?.id===id ? loaded : undefined;
}

export function usePackSkin(pack?:CompanionPack){
  useEffect(()=>{
    if(!pack) return;
    const root=document.documentElement;
    const {accent,panel,ink,bubble}=pack.skin;
    const props:Record<string,string>={
      '--surface':panel,'--ink':ink,'--mint':accent,'--pack-bubble':bubble,
      '--lift':'color-mix(in srgb,var(--surface),var(--ink) 8%)',
      '--line':'color-mix(in srgb,var(--surface),var(--ink) 24%)',
      '--muted':'color-mix(in srgb,var(--surface),var(--ink) 72%)',
      '--user':'color-mix(in srgb,var(--surface),var(--mint) 22%)',
      '--on-accent':contrast(accent,'#ffffff')>=4.5?'#ffffff':'#000000'
    };
    if(pack.background) props['--pack-room']='url("'+pack.background+'")';
    for(const [k,v] of Object.entries(props)) root.style.setProperty(k,v);
    return ()=>{for(const k of Object.keys(props)) root.style.removeProperty(k);};
  },[pack]);
}

export function contrast(a:string,b:string){
  function light(hex:string){
    const [r,g,blue]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
      .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    return .2126*r+.7152*g+.0722*blue+.05;
  }
  const ratio=light(a)/light(b);
  return Math.max(ratio,1/ratio);
}
