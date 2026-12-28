import {useState,type ReactNode} from 'react';
import type {usePet} from '../hooks/usePet';
import {flowers,gardenDay,type Flower} from '../utils/garden';
import {playCue} from '../utils/sfx';
import {GardenFlower} from './GardenFlower';
import './windowGarden.css';

const names:Record<Flower,string>={sunflower:'Sunflower',tulip:'Tulip',daisy:'Daisy'};
const phases=['Sprout','First leaves','Little bud','In bloom'];

export function WindowGarden({companion:c,children,back,postcard}:{
  companion:ReturnType<typeof usePet>; children:ReactNode; back:()=>void; postcard:()=>void;
}){
  const {seed,growth,blooms,watered}=c.garden;
  const today=gardenDay(Date.now());
  const ready=growth===3;
  const [picked,setPicked]=useState<Flower>();
  const count=flowers.reduce((n,f)=>n+blooms[f],0);
  const hint=ready?'It’s open! Pick the flower to keep it for postcards.':growth===0 && picked?
    names[picked]+' saved. Choose the next seed below.':
    today===watered?'Watered today. A focus session will help it grow.':
    'Water once a day or finish a focus session. It never wilts.';
  return <section className="window-garden home-room">
    <div className="garden-view">
      <div className="garden-friend">{children}</div>
      <div className="garden-pot" key={seed+growth}><GardenFlower seed={seed} growth={growth}/></div>
    </div>
    <div className="home-heading"><h2>Window garden</h2><button onClick={back}>Back to room</button></div>
    <div className="garden-stage">
      <div><strong>{names[seed]}</strong> · {phases[growth]}
        <progress value={growth} max={3} aria-label="Flower growth"/>
      </div>
      {ready?<button onClick={()=>{
        c.tend({type:'pick'});setPicked(seed);playCue('reward');
      }}>Pick flower</button>:<button disabled={today===watered} onClick={()=>{
        c.tend({type:'water',day:gardenDay(Date.now())});setPicked(undefined);playCue('sip');
      }}>{today===watered?'Watered':'Water'}</button>}
    </div>
    <p className="home-hint" role="status">{c.unsaved?'Garden changes will only last until you quit.':hint}</p>
    <div className="garden-seeds" role="group" aria-label="Flower seeds">
      {flowers.map(f=><button key={f} aria-label={'Plant '+names[f]} aria-pressed={f===seed}
        disabled={growth!==0} onClick={()=>{c.tend({type:'plant',seed:f});setPicked(undefined);playCue('equip');}}>
        <GardenFlower seed={f} growth={3}/><span>{names[f]}</span><small>{blooms[f]} picked</small>
      </button>)}
    </div>
    <div className="garden-foot">
      <small>{growth===0?'Choose a seed':count+' picked · '+flowers.filter(f=>blooms[f]).length+' of 3 varieties'}</small>
      <button onClick={postcard}>Make a postcard</button>
    </div>
  </section>;
}
