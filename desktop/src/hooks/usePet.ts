import { renderLine, type Card } from '../utils/cards';
import { useCallback, useEffect, useRef, useState } from 'react';
import { act, restorePet, type Action, type Activity } from '../utils/pet';
import type { Board } from '../components/Organizer';

const key = 'salieri.pet.v1';
export type Reaction = { activity: Activity; start: number; idle?: boolean };

export function usePet(male: boolean, board: Board | null | undefined, allowIdle: boolean, card?:Card) {
  const [open, setOpen] = useState(false);
  const [pet, setPet] = useState(() => {
    try { return restorePet(localStorage.getItem(key), Date.now()); }
    catch { return restorePet(null, Date.now()); }
  });
  const [reaction, setReaction] = useState<Reaction>();
  const [line, setLine] = useState('');
  const [unsaved, setUnsaved] = useState(false);
  const current = useRef(pet);
  const dispatch = useCallback((action: Action) => {
    const result = act(current.current, action, Date.now(), male);
    if (card && result.activity) {
      const moment = action.type==='feed' ? 'feed' : result.activity==='pat' || result.activity==='poke' ? result.activity : 'play';
      const lines=card.reactions[moment];
      if(lines.length) result.message=renderLine(lines[Math.floor(Math.random()*lines.length)],card.name);
    }
    current.current = result.pet;
    setPet(result.pet);
    if (action.type !== 'tick' && action.type !== 'reward') {
      setLine(result.message);
      setReaction(result.activity ? {activity:result.activity, start:performance.now()} : undefined);
    }
    return result.message;
  }, [male,card]);

  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(pet)); setUnsaved(false); }
    catch { setUnsaved(true); }
  }, [pet]);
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
      const activities: Activity[] = current.current.energy < 25 ? ['nap'] :
        current.current.mode === 'pet' ? ['music','read','ball','wave','nap'] : ['read','music','nap'];
      setReaction({activity:activities[Math.floor(Math.random()*activities.length)], start:performance.now(), idle:true});
    }, pet.mode === 'pet' ? 30000 : 100000);
    return () => clearInterval(timer);
  }, [allowIdle, open, pet.mode, reaction, line]);

  return {open, setOpen, pet, dispatch, line, unsaved,
    reaction: reaction?.idle && (!allowIdle || open) ? undefined : reaction};
}
