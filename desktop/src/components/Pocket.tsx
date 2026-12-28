import {useEffect,useRef,useState} from 'react';
import {Icon} from './Icon';
import {Mascot} from './Mascot';
import type {JobProp} from './pocketArt';
import type {Outfit} from '../utils/pet';
import {shrinkPicture,validatePocket} from '../utils/pocketFiles';
import Packer from '../utils/pack.worker?worker';
import {playCue} from '../utils/sfx';
import './pocket.css';

const size=(n:number)=>n<1024?n+' B':n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(1)+' MB';
const picture=(f?:File)=>!!f && ['image/png','image/jpeg','image/webp'].includes(f.type);
type Result={blob:Blob;name:string};

async function zipFiles(files:File[],signal:AbortSignal){
  const worker=new Packer();
  try{
    return await new Promise<Blob>((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
      worker.onmessage=({data})=>data instanceof Blob?resolve(data):reject(new Error(String(data)));
      worker.onerror=worker.onmessageerror=()=>reject(new Error('Unable to pack these files.'));
      worker.postMessage(files);
    });
  }finally{
    worker.terminate();
  }
}

export function Pocket({files,change,close,character,motion,outfit,error,setError}:{
  files:File[];change:(files:File[])=>void;close:()=>void;
  character:'male'|'female';motion?:'full'|'calm'|'still';outfit:Outfit;
  error:string;setError:(s:string)=>void;
}){
  const pick=useRef<HTMLInputElement>(null);
  const abort=useRef<AbortController>();
  const [over,setOver]=useState(false);
  const [busy,setBusy]=useState('');
  const [result,setResult]=useState<Result>();
  const [selected,setSelected]=useState(0);
  const [link,setLink]=useState('');
  const file=files[selected];
  const total=files.reduce((n,f)=>n+f.size,0);
  const visible=!!files.length;
  const job:JobProp|undefined=error?'oops':result?'packed':busy==='Packing'?'parcel':!file?undefined:
    picture(file)?'picture':files.length>1?'parcel':'paper';
  useEffect(()=>()=>abort.current?.abort(),[]);
  useEffect(()=>{if(result)playCue('pack');},[result]);
  useEffect(()=>{
    if(!result){setLink('');return;}
    const url=URL.createObjectURL(result.blob);
    setLink(url);
    return ()=>URL.revokeObjectURL(url);
  },[result]);
  const update=(next:File[],index:number)=>{
    if(busy)return;
    const issue=validatePocket(next);
    setError(issue);
    if(!issue){setResult(undefined);change(next);setSelected(Math.max(0,Math.min(index,next.length-1)));}
  };
  const add=(chosen:FileList|null)=>{
    if(chosen?.length)update([...files,...Array.from(chosen)],files.length);
  };
  async function process(zip:boolean){
    if(abort.current||!file)return;
    const controller=new AbortController();
    abort.current=controller;
    setBusy(zip?'Packing':'Resizing');
    setError('');setResult(undefined);
    try{
      const blob=zip ? await zipFiles(files,controller.signal) : await shrinkPicture(file,controller.signal);
      if(controller.signal.aborted)return;
      setResult({blob,name:zip?'Salieri-pocket.zip':file.name.replace(/\.[^.]*$/,'')+'-small.jpg'});
    }catch(e){
      if(controller.signal.aborted)return;
      setError(e instanceof Error?e.message:'Could not prepare a copy.');
    }finally{
      if(abort.current===controller)abort.current=undefined;
      if(!controller.signal.aborted)setBusy('');
    }
  }
  return <div className="app-container app-container--expanded pocket" data-over={over}
    onDragOver={e=>{e.preventDefault();if(!busy && e.dataTransfer.types.includes('Files'))setOver(true);}}
    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setOver(false);}}
    onDrop={e=>{e.preventDefault();setOver(false);if(!busy)add(e.dataTransfer.files);}}>
    <header data-tauri-drag-region><strong>Pocket</strong>
      <span>{files.length} / 12 · {size(total)}</span>
      <button onClick={()=>{abort.current?.abort();close();}} title="Close pocket" aria-label="Close pocket"><Icon name="close"/></button></header>
    <section className="pocket-scene">
      <Mascot character={character} motionMode={motion} size="call" outfit={outfit}
        isSpeaking={false} emotion={result?'happy':error?'concerned':over?'surprised':'neutral'} job={job}/>
      <div role="status">{over?'I’ll catch it!':busy?busy+'…':result?(result.name.endsWith('.zip')?'All packed!':'Picture ready!'):error?'That one won’t fit.':visible?'I’ve got it.':'Drop files here.'}</div>
    </section>
    <div className="pocket-tray">
      <div className="pocket-add"><input ref={pick} type="file" hidden multiple
        onChange={e=>{add(e.target.files);e.target.value='';}}/>
        <button type="button" onClick={()=>pick.current?.click()} disabled={!!busy}>＋ Add files</button>
        {visible && <button onClick={()=>update([],0)} disabled={!!busy}>Clear all</button>}
      </div>
      {!visible && <p>Gather files from different folders, save them together as a ZIP or resize a picture. Up to 32 MiB total.</p>}
      <div className="pocket-list">
        {files.map((f,i)=><div key={i} data-picked={selected===i}>
          <button disabled={!!busy} aria-pressed={selected===i} onClick={()=>{setSelected(i);setResult(undefined);setError('');}}>
            <Icon name={picture(f)?'photo':'bookmark'} size={16}/><span dir="auto" title={f.name}>{f.name}</span><small>{size(f.size)}</small>
          </button>
          <button aria-label={'Remove '+f.name} disabled={!!busy} onClick={()=>update(files.filter((_,j)=>i!==j),selected-Number(i<selected))}><Icon name="close" size={15}/></button>
        </div>)}
      </div>
      {error && <p role="alert">{error}</p>}
      {visible && !result && <>
        {picture(file)&&<small>JPEG copy · 1600 px max · white background</small>}
        <div className="pocket-actions">
          {picture(file)&&<button disabled={!!busy} onClick={()=>void process(false)}>Resize JPEG</button>}
          <button disabled={!!busy} onClick={()=>void process(true)}>Pack ZIP</button>
        </div></>}
      {result && <div className="pocket-actions">
        <button onClick={()=>setResult(undefined)}>Back</button>
        {link&&<a download={result.name} href={link}>Save {result.name.endsWith('.zip')?'ZIP':'JPEG'} · {size(result.blob.size)}</a>}
      </div>}
      <small>On this device only. Originals stay in place.<br/>Pocket clears when you quit.</small>
    </div>
  </div>;
}
