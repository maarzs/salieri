import {useEffect, useState} from 'react';
import {forgetPack, savedPacks, type PackEntry} from '../utils/packStore';

type Props={
  active?:string;
  selected?:string;
  preview:(id:string)=>void;
};

export function PackLibrary({active,selected,preview}:Props){
  const [list,setList]=useState<PackEntry[]>();
  const [remove,confirm]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    let alive=true;
    savedPacks().then(rows=>{if(alive)setList(rows);})
      .catch(()=>{if(alive)setError('Could not open saved packs on this device.');});
    return ()=>{alive=false;};
  },[]);
  async function discard(id:string){
    try{
      await forgetPack(id,active);
      setList(rows=>rows?.filter(row=>row.id!==id));
      confirm('');
    }catch{setError('Could not remove this copy. Please try again.');}
  }
  return <div className="studio-library">
    {error && <span role="alert">{error}</span>}
    {!list && !error && <small>Loading packs…</small>}
    {list && <small>{list.length
      ? 'Preview a saved design, then apply it when ready. Changes save as a new copy.'
      : 'Design a character or import a pack, then apply it to save your first copy here.'}</small>}
    {list?.map(row=><div className="studio-entry" key={row.id}>
      <button onClick={()=>preview(row.id)} aria-pressed={selected===row.id}>
        <span style={{backgroundColor:row.accent}}/>
        <span><b>{row.name}</b>{active===row.id && ' · Active'}
          <small>{row.card || row.avatar} · {row.saved?new Date(row.saved).toLocaleString(undefined,{dateStyle:'short',timeStyle:'short'}):'Earlier version'}</small>
        </span>
      </button>
      {row.id!==active && row.id!==selected && (remove===row.id
        ? <div><button onClick={()=>confirm('')}>Keep</button>
            <button onClick={()=>void discard(row.id)}>Delete copy</button></div>
        : <button aria-label={'Remove saved pack '+row.name} onClick={()=>confirm(row.id)}>Remove</button>)}
    </div>)}
  </div>;
}
