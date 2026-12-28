import {useRef,useState} from 'react';
import {Mascot} from './Mascot';
import {playCue,type Cue} from '../utils/sfx';
import type {Reaction} from '../hooks/usePet';

type Study='idle'|'signature'|'walk'|'wave'|'pat'|'lift'|'nap';
const cues:Partial<Record<Study,Cue>>={wave:'wave',pat:'pat',lift:'lift',nap:'nap'};

export function TinyPreview({character,motion}:{character:'male'|'female';motion?:'full'|'calm'|'still'}){
  const [action,setAction]=useState<Study>('idle');
  const [angle,turn]=useState(0);
  const [reaction,setReaction]=useState<Reaction>();
  const origin=useRef(0);
  const scientist=character==='female';
  function choose(next:Study){
    const cue=next==='signature'?(scientist?'sip':'music'):cues[next];
    if(cue)playCue(cue);
    else if(action==='lift')playCue('land');
    const activity=next==='signature'?(scientist?'coffee':'music'):
      next==='wave'||next==='pat'||next==='nap'?next:undefined;
    setReaction(activity?{activity,start:performance.now()}:undefined);
    setAction(next);
  }
  return <div className="tiny-study">
    <div className="tiny-turn" onPointerDown={e=>{
      origin.current=angle-e.clientX*2;e.currentTarget.setPointerCapture(e.pointerId);
    }} onPointerMove={e=>{
      if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
      const deg=Math.round(origin.current+e.clientX*2);
      turn(((deg+180)%360+360)%360-180);
    }}>
      <Mascot character={character} size="call" isSpeaking={false} emotion="neutral"
        motionMode={motion} reaction={reaction} gait={action==='walk'?'walk':undefined}
        study={{angle,lift:action==='lift'}}/>
    </div>
    <div className="tiny-picks">
      <label className="settings-field">Try an action
        <select className="settings-field__input" value={action} onChange={e=>choose(e.target.value as Study)}>
          <option value="idle">Idle</option><option value="signature">{scientist?'Coffee':'Conduct'}</option>
          <option value="walk">Walk</option><option value="wave">Wave</option>
          <option value="pat">Head pats</option><option value="lift">Lift</option><option value="nap">Doze</option>
        </select>
      </label>
      <label className="settings-field">Turn · {angle}°
        <input type="range" min="-180" max="180" value={angle} onChange={e=>turn(Number(e.target.value))}/>
      </label>
      <button type="button" onClick={()=>turn(0)}>Front view</button>
    </div>
    <span className="settings-field__hint tiny-fallback">3D is unavailable here. Showing the illustrated character.</span>
  </div>;
}
