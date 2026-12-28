/// <reference types="vite/client" />
import { restoreGarden, tendGarden, type Gardening } from '../utils/garden';
import { restoreHome, secrets, type Home } from '../utils/home';
import { remember, restoreJournal, type Moment } from '../utils/moments';
import type { RareKind } from '../components/rareArt';
import type { Pack } from '../utils/companionPack';
import { playCue, playReaction, stopReaction } from '../utils/sfx';
import { renderLine, type Card } from '../utils/cards';
import { useCallback, useEffect, useRef, useState } from 'react';
import { act, restorePet, type Action, type Activity } from '../utils/pet';
import type { Board } from '../components/Organizer';

const clips = import.meta.glob<string>('../assets/reactions/*.wav', {eager:true, query:'?url', import:'default'});
function read(key:string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
const gardenKey='salieri.garden.v1';
const homeKey = 'salieri.home.v1', journalKey = 'salieri.journal.v1';
const key = 'salieri.pet.v1';
export type Reaction = { activity: Activity; start: number; idle?: boolean };

export function usePet(male: boolean, board: Board | null | undefined, allowIdle: boolean, card?:Card, pack?:Pack, lastFocus=0) {
  const [open, setOpen] = useState(false);
  const [pet, setPet] = useState(() => {
    try { return restorePet(localStorage.getItem(key), Date.now()); }
    catch { return restorePet(null, Date.now()); }
  });
  const [reaction, setReaction] = useState<Reaction>();
  const [line, setLine] = useState('');
  const [unsaved, setUnsaved] = useState(false);
  const [home,setHome]=useState(()=>restoreHome(read(homeKey)));
  const [garden,setGarden]=useState(()=>restoreGarden(read(gardenKey),lastFocus));
  const tend=useCallback((action:Gardening)=>setGarden(g=>tendGarden(g,action)),[]);
  useEffect(()=>{if(lastFocus)tend({type:'focus',end:lastFocus});},[lastFocus,tend]);
  const [journal,setJournal]=useState(()=>restoreJournal(read(journalKey)));
  const [rare,setRare]=useState<{kind:RareKind;start:number}>();
  const sequence=useRef(secrets());
  const record=useCallback((kind:Moment)=>{
    const now=Date.now();
    setJournal(j=>remember(j,kind,now,male));
  },[male]);
  const configure=useCallback((change:Partial<Home>)=>{
    if (change.voices===false) stopReaction();
    setHome(h=>({...h,...change}));
  },[]);
  const discover=useCallback((kind:RareKind)=>{
    setRare({kind,start:performance.now()});
    record(kind);
  },[record]);
  const secret=useCallback((kind:RareKind)=>{
    if (!sequence.current(kind,performance.now())) return;
    discover(kind);
    playCue('reward');
  },[discover]);
  useEffect(()=>{
    if (!rare) return;
    const timer=setTimeout(()=>setRare(undefined),4000);
    return ()=>clearTimeout(timer);
  },[rare]);
  const current = useRef(pet);
  const dispatch = useCallback((action: Action) => {
    const result = act(current.current, action, Date.now(), male, pack?.favorite);
    if (card && result.activity) {
      const moment = action.type==='feed' ? 'feed' : result.activity==='pat' || result.activity==='poke' ? result.activity : 'play';
      const lines=card.reactions[moment];
      if(lines.length) result.message=renderLine(lines[Math.floor(Math.random()*lines.length)],card.name);
    }
    const before = current.current;
    const next = result.pet;
    // Trigger once per accepted action, independent of the number of visible mascots.
    if (result.activity) {
      const a = result.activity;
      const kind = action.type==='feed' ? 'feed' : a==='poke' || a==='pat' ? a : 'play';
      record(kind);
      if (a==='poke') secret('sneeze');
      if (home.voices && a!=='nap' && a!=='read' && a!=='music') {
        const clip=a==='poke'||a==='wave'?a:kind==='play'?'happy':'pat';
        void playReaction(pack?.sound || clips['../assets/reactions/'+(male?'m':'f')+'-'+clip+'.wav']);
      }
      playCue(a === 'tea' || a === 'coffee' ? 'sip' : a === 'cake' || a === 'berry' ? 'bite' : a);
    } else if (action.type === 'buy' && next.stars < before.stars) {
      playCue('buy');
    } else if (action.type === 'reward' && next.stars > before.stars) {
      record(action.id.startsWith('focus-')?'focus':action.id.startsWith('routine-')?'routine':'task');
      playCue('reward');
    } else if (['wear','remove','clear','loadLook'].includes(action.type) &&
        (next.outfit.head !== before.outfit.head || next.outfit.face !== before.outfit.face || next.outfit.pin !== before.outfit.pin)) {
      record('dress');
      playCue('equip');
    }
    current.current = next;
    setPet(result.pet);
    if (action.type !== 'tick' && action.type !== 'reward') {
      setLine(result.message);
      setReaction(result.activity ? {activity:result.activity, start:performance.now()} : undefined);
    }
    return result.message;
  }, [male,card,pack,record,secret,home.voices]);

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(pet));
      localStorage.setItem(gardenKey,JSON.stringify(garden));
      localStorage.setItem(homeKey,JSON.stringify(home));
      localStorage.setItem(journalKey,JSON.stringify(journal));
      setUnsaved(false);
    }
    catch { setUnsaved(true); }
  }, [pet,home,journal,garden]);
  useEffect(() => {
    const timer = setInterval(() => dispatch({type:'tick'}), 60000);
    return () => clearInterval(timer);
  }, [dispatch]);

  // The first board is a snapshot, never a batch of new completions.
  const previous = useRef<Board | null>(null);
  useEffect(() => {
    if (!board || board.error) return;
    const before = previous.current;
    previous.current = board;
    if (!before || before === board) return;
    const pending = new Set(before.tasks.filter(t=>!t.done).map(t=>t.id));
    for (const t of board.tasks) {
      if (t.done && pending.has(t.id)) dispatch({type:'reward',id:'task-'+t.id,stars:5});
    }
    if (board.today !== before.today) return;
    for (const r of board.routines || []) {
      if (r.done && before.routines?.some(old=>old.id===r.id && !old.done))
        dispatch({type:'reward',id:'routine-'+r.id+'-'+board.today,stars:10});
    }
  }, [board, dispatch]);

  useEffect(() => {
    if (!reaction) return;
    const timer = setTimeout(() => setReaction(undefined), 4000);
    return () => clearTimeout(timer);
  }, [reaction]);
  useEffect(() => {
    if (!line) return;
    const timer = setTimeout(() => setLine(''), 6000);
    return () => clearTimeout(timer);
  }, [line, reaction]);

  // Ambient moments are visual only. They never consume items or earn rewards.
  useEffect(() => {
    if (!allowIdle || open || pet.mode === 'assistant' || reaction || line) return;
    const timer = setInterval(() => {
      if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      if (Math.random()<.06) {
        const hour=new Date().getHours();
        discover(hour>=18 || hour<6?'comet':'butterfly');
        return;
      }
      const activities: Activity[] = current.current.energy < 25 ? ['nap'] :
        current.current.mode === 'pet' ? ['music','read','ball','wave','nap'] : ['read','music','nap'];
      setReaction({activity:activities[Math.floor(Math.random()*activities.length)], start:performance.now(), idle:true});
    }, pet.mode === 'pet' ? 30000 : 100000);
    return () => clearInterval(timer);
  }, [allowIdle, open, pet.mode, reaction, line, discover]);

  const favorite=pack?.favorite ?? (male?'coffee':'tea');
  return {favorite,garden,tend,home,configure,journal,record,secret,rare,open, setOpen, pet, dispatch, line, unsaved,
    reaction: reaction?.idle && (!allowIdle || open) ? undefined : reaction};
}
