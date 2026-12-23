import { useState } from 'react';
import {items, type Pet, type Action, type Outfit} from '../utils/pet';
import {PetIcon} from './PetIcon';
import './savedLooks.css';

const pieces=(outfit:Outfit)=>Object.values(outfit).map(id=>items[id].name).join(' · ') || 'No accessories';

export function SavedLooks({pet,dispatch}:{pet:Pet;dispatch:(action:Action)=>string}){
  const [edit,setEdit]=useState<{slot:number; name:string; forget?:boolean}>();
  const slots=pet.looks;
  const free=slots.indexOf(null);
  const label=pieces(pet.outfit);
  const save=()=>{
    if(!edit?.name.trim())return;
    if(edit.forget) dispatch({type:'forgetLook',slot:edit.slot});
    else dispatch({type:'saveLook',slot:edit.slot,name:edit.name});
    setEdit(undefined);
  };
  return <section className="saved-looks" aria-label="Saved looks" onKeyDown={event=>{
    if(edit && event.key==='Escape'){event.preventDefault(); event.stopPropagation(); setEdit(undefined);}
  }}>
    <div><strong>Saved looks</strong>
      {!edit && free>=0 && <button onClick={()=>setEdit({slot:free,name:''})}>+ Save outfit</button>}
    </div>
    {edit ? <>
      <small>{edit.forget?'Remove “'+edit.name+'” from your saved looks?':label}</small>
      <div>
        {!edit.forget && <input autoFocus placeholder="Name this look" aria-label="Name this look" maxLength={24}
          value={edit.name} onChange={e=>setEdit({...edit,name:e.target.value})}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();save();}}}/>}
        <button onClick={()=>setEdit(undefined)}>Cancel</button>
        <button className="save-look" disabled={!edit.name.trim()} onClick={save}>
          {edit.forget?'Delete look':slots[edit.slot]?'Replace':'Save'}</button>
      </div>
    </> : slots.map((look,slot)=>look && <div key={slot}>
      <button className="look" title={pieces(look.outfit)} aria-label={'Wear '+look.name}
        onClick={()=>dispatch({type:'loadLook',slot})}>
        {Object.values(look.outfit).map(w=><PetIcon key={w} name={w} size={24}/>)}
        <span>{look.name}</span>
      </button>
      <button aria-label={'Update '+look.name} onClick={()=>setEdit({slot,name:look.name})}>Update</button>
      <button aria-label={'Remove '+look.name} onClick={()=>setEdit({slot,forget:true,name:look.name})}>Remove</button>
    </div>)}
  </section>;
}
