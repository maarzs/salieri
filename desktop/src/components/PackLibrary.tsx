import {useEffect, useState} from 'react';
import {forgetPack, savedPacks, type PackEntry} from '../utils/packStore';

import female from '../assets/mascots/female/preview.png';
import male from '../assets/mascots/male/preview.png';

type Props={
  active?:string;
  selected?:string;
  preview:(id:string)=>void;
};

export function PackLibrary({active,selected,preview}:Props){
  const [list,setList]=useState<PackEntry[]>();
  const [filter,setFilter]=useState('');
  const query=filter.trim().toLowerCase();
  const visible=list?.filter(row=>!query || row.name.toLowerCase().includes(query) ||
    row.card?.toLowerCase().includes(query));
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
    {list && (list.length>=5 || filter) && <input type="search" value={filter}
      onChange={event=>{setFilter(event.target.value);confirm('');}}
      placeholder="Filter by name or card" aria-label="Filter saved packs by name or card"/>}
    {query && visible?.length===0 && <small>No matching packs.</small>}
    {visible?.map(row=><div className="studio-entry" key={row.id}>
      <button onClick={()=>preview(row.id)} aria-pressed={selected===row.id}>
        <span className="studio-portrait" data-character={row.avatar} style={{borderColor:row.accent}}>
          <img src={row.avatar==='male'?male:female} alt=""/>
        </span>
        <span className="studio-copy"><b title={row.name}>{active===row.id && 'Active · '}{row.name}</b>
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
