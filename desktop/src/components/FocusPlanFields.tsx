import {presets, planMinutes, type FocusPlan} from '../utils/focusPlan';
import './focusPlanFields.css';

export function FocusPlanFields({value,onChange}:{value:FocusPlan;onChange:(p:FocusPlan)=>void}){
  const {work,rest,rounds}=value;
  return <div className="focus-fields">
    <div role="group" aria-label="Focus presets">
      {Object.entries(presets).map(([name,p])=><button key={name} type="button"
        aria-pressed={work===p.work && rest===p.rest && rounds===p.rounds}
        onClick={()=>onChange(p)}>
        <b>{name}</b><span>({p.work} + {p.rest}) × {p.rounds}</span>
      </button>)}
    </div>
    <label>Break <input type="range" min="1" max="60" aria-label="Break minutes" value={rest}
      onChange={e=>onChange({...value,rest:e.target.valueAsNumber})}/><output>{rest} min</output></label>
    <label>Rounds <input type="range" min="1" max="8" aria-label="Rounds" value={rounds}
      onChange={e=>onChange({...value,rounds:e.target.valueAsNumber})}/><output>{rounds}</output></label>
    <small aria-live="polite">{work>0 && work<=180 ? work*rounds+' min focus · '+planMinutes(value)+' min including breaks.' : 'Choose 1 to 180 minutes.'}
      {rounds>1 && ' Tap play to start each new round.'}</small>
  </div>;
}
