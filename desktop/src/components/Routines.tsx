import './routines.css';
import { useEffect, useState } from 'react';

export type Routine = {
  id: number;
  title: string;
  cadence: 'daily' | 'weekdays';
  due: boolean;
  done: boolean;
  streak: number;
  week: (boolean | null)[];
};

const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export function Routines({ items, send, today }: { items: Routine[]; send: (data: Record<string, unknown>) => void; today: string }) {
  const [editing, setEditing] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [cadence, setCadence] = useState<'daily' | 'weekdays'>('daily');
  const [confirm, setConfirm] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);

  const startAdd = () => { setConfirm(null); setAdding(true); setEditing(null); setTitle(''); setCadence('daily'); };
  const startEdit = (r: Routine) => { setConfirm(null); setAdding(false); setEditing(r.id); setTitle(r.title); setCadence(r.cadence); };
  const cancel = () => { setAdding(false); setEditing(null); setTitle(''); };
  const [pending,setPending] = useState(false);
  useEffect(()=>{
    if (pending && items.some(r=>r.title===title.trim() && r.cadence===cadence && (adding || r.id===editing))) cancel();
    setPending(false);
  },[items]);
  const submit = () => {
    const t = title.trim();
    if (!t) return;
    send({ type: 'organizer', action: adding ? 'routine_add' : 'routine_edit', ...(editing !== null ? { item_id: editing } : {}), title: t, cadence });
    setPending(true);
  };

  const dateOf = (i:number) => {
    const d = new Date(today+'T12:00:00');
    return d.setDate(d.getDate()+i-6);
  };
  const form = (
    <form className="routine-form" onSubmit={e => { e.preventDefault(); submit(); }}>
      <input autoFocus required aria-label="Routine title" maxLength={80} value={title} onChange={e => setTitle(e.target.value)} placeholder="Routine title" />
      <select aria-label="Cadence" value={cadence} onChange={e => setCadence(e.target.value as 'daily' | 'weekdays')}>
        <option value="daily">Daily</option>
        <option value="weekdays">Weekdays</option>
      </select>
      <button type="submit" disabled={pending || !title.trim()}>{adding ? 'Add' : 'Save'}</button>
      <button type="button" onClick={cancel}>Cancel</button>
    </form>
  );

  return (
    <section className="routines" aria-label="Routines">
      <div className="routine-head"><h3>Routines</h3><button type="button" className="routine-add" onClick={startAdd}>+ Routine</button></div>
      {!items.length && !adding && <p>Add a daily or weekday habit. Check it off here or in chat.</p>}
      {adding && form}
      <ul className="routine-list">
        {items.map(r => (
          <li key={r.id} className="routine-item">
            {editing === r.id ? form : (
              <>
                <label className="routine-check">
                  <input type="checkbox" checked={r.done} disabled={!r.due && !r.done}
                    onChange={e => send({ type: 'organizer', action: 'routine_check', item_id: r.id, done: e.target.checked })} />
                  <span className="routine-title">{r.title}</span>
                </label>
                <span className="routine-cadence">{r.cadence === 'daily' ? 'Daily' : 'Weekdays'}</span>
                <span className="routine-streak" aria-label={`${r.streak} day streak`}>{r.streak} {r.streak===1?'day':'days'}</span>
                <span className="routine-week" role="img" aria-label={`Last 7 days: ${r.week.map((d, i) => DAYS[new Date(dateOf(i)).getDay()] + (d === null ? ' not scheduled' : d ? ' done' : i===6 ? ' pending' : ' missed')).join(', ')}`}>
                  {r.week.map((d, i) => <i key={i} className={d === null ? 'off' : d ? 'on' : 'miss'} aria-hidden="true" />)}
                </span>
                <button type="button" aria-label={`Edit ${r.title}`} onClick={() => startEdit(r)}>Edit</button>
                {confirm === r.id ? (
                  <span className="routine-confirm">
                    Delete? <button type="button" onClick={() => { send({ type: 'organizer', action: 'routine_delete', item_id: r.id }); setConfirm(null); }}>Yes</button>
                    <button type="button" onClick={() => setConfirm(null)}>No</button>
                  </span>
                ) : <button type="button" aria-label={`Delete ${r.title}`} onClick={() => setConfirm(r.id)}>Delete</button>}
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
