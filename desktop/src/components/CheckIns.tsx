import {useCallback,useEffect,useState} from 'react';
import {milestone,parseCheckIn,readCheckIns,type CheckIn} from '../utils/checkIns';
import {Icon} from './Icon';
import './checkIns.css';

const key='salieri.check-ins.v1';
const date=(due:number)=>new Date(due).toLocaleString(undefined,{weekday:'short',hour:'numeric',minute:'2-digit'});
const question=(topic:string)=>'How did things go with '+topic.replace(/^my /i,'your ')+'?';

export function useCheckIns(now:number){
  const [automatic,enable]=useState(()=>{
    try{return localStorage.getItem('salieri.milestones')==='on';}catch{return false;}
  });
  const [items,setItems]=useState(()=>{
    try{return readCheckIns(localStorage.getItem(key),Date.now());}catch{return [];}
  });
  const [error,fail]=useState('');
  const toggle=(yes:boolean)=>{
    try{
      if(yes)localStorage.setItem('salieri.milestones','on');
      else localStorage.removeItem('salieri.milestones');
      enable(yes);fail('');
    }catch{fail('Couldn’t save this setting.');}
  };
  const store=useCallback((next:CheckIn[])=>{
    try{
      if(next.length)localStorage.setItem(key,JSON.stringify(next));
      else localStorage.removeItem(key);
      setItems(next);fail('');return true;
    }catch{fail('Couldn’t change local storage. Try again.');return false;}
  },[]);
  useEffect(()=>{
    if(items.some(i=>i.due<=now-7*86400000))store(items.filter(i=>i.due>now-7*86400000));
  },[items,now,store]);
  const schedule=useCallback((content:string)=>{
    const topic=automatic && milestone(content);
    const item=parseCheckIn(topic?'ask me tomorrow about '+topic:content,Date.now());
    if(!item)return null;
    const remaining=items.filter(i=>i.topic.toLowerCase()!==item.topic.toLowerCase());
    if(remaining.length>=8)return {saved:false,message:'Check-ins are full. Remove one first.'};
    const saved=store([...remaining,item].sort((a,b)=>a.due-b.due));
    return {saved,message:saved
      ? 'I’ll ask about '+item.topic.replace(/^my /i,'your ')+' on '+date(item.due)+'. Saved on this device.'
      : 'I couldn’t save that check-in on this device.'};
  },[automatic,items,store]);
  const change=(entry:CheckIn,later=false)=>{
    const next=items.filter(i=>i!==entry);
    if(later)next.push({...entry,due:Date.now()+3600000});
    return store(next.sort((a,b)=>a.due-b.due));
  };
  return {items,error,schedule,change,automatic,toggle,due:items.find(i=>i.due<=now && now-i.due<7*86400000)};
}

type Checks=ReturnType<typeof useCheckIns>;

export function CheckBubble({entry,checks,answer}:{entry:CheckIn;checks:Checks;answer:(positive:boolean)=>void}){
  const done=(yes:boolean)=>{if(checks.change(entry))answer(yes);};
  return <section className="check-bubble" aria-label="Local check-in">
    <p>{question(entry.topic)}</p>
    <div>
      <button onClick={()=>done(true)}>Went well</button>
      <button onClick={()=>done(false)}>Tough day</button>
      <button onClick={()=>checks.change(entry,true)}>In 1 hr</button>
      <button aria-label="Dismiss check-in" onClick={()=>checks.change(entry)}><Icon name="close" size={15}/></button>
    </div>
    {checks.error&&<small role="alert">{checks.error}</small>}
  </section>;
}

export function CheckIns({checks,close}:{checks:Checks;close:()=>void}){
  const [topic,setTopic]=useState('');
  const [when,setWhen]=useState('tomorrow');
  const [message,tell]=useState('');
  return <div className="app-container app-container--expanded checks">
    <header data-tauri-drag-region><strong>Check-ins</strong>
      <button onClick={close} aria-label="Close check-ins"><Icon name="close"/></button>
    </header>
    <p>Choose something you’d like me to ask about when I’m on your desktop. I’ll wait until you’re free.</p>
    <form onSubmit={e=>{
      e.preventDefault();
      const result=checks.schedule('ask me '+when+' about '+topic.trim());
      tell(result?.message||'Choose a topic and time.');
      if(result?.saved)setTopic('');
    }}>
      <label>Ask me about<input value={topic} maxLength={140} onChange={e=>setTopic(e.target.value)} placeholder="my interview" required/></label>
      <div>
        <select aria-label="When to check in" value={when} onChange={e=>setWhen(e.target.value)}>
          <option value="in 5 minutes">In 5 minutes</option>
          <option value="in 1 hour">In an hour</option>
          <option value="tomorrow">Tomorrow at 5 pm</option>
        </select>
        <button disabled={!topic.trim()}>Add</button>
      </div>
      <small role="status">{checks.error||message}</small>
    </form>
    <section>{checks.items.map(i=><article key={i.id}>
      <div>{question(i.topic)}<small>{date(i.due)}</small></div>
      <button onClick={()=>{tell('');checks.change(i);}} aria-label={'Remove '+i.topic}><Icon name="close" size={17}/></button>
    </article>)}</section>
    <label className="checks-auto"><input type="checkbox" checked={checks.automatic}
      onChange={e=>checks.toggle(e.target.checked)}/>Notice plans for tomorrow</label>
    <small>Turn “I have a job interview tomorrow” and similar typed plans into a 5 pm check-in here. This keeps matching messages out of chat.</small>
    <p>Or type “ask me tomorrow at 6 pm about my exam”. Topics stay in plain text on this device until answered, dismissed or a week overdue.</p>
  </div>;
}
