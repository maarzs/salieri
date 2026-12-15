import React, { useEffect, useState } from 'react';
import type { Fact } from '../types';
import { Icon } from './Icon';

export type MemoryData = { facts: Fact[]; draft?: string; error?: string; busy?: boolean };
export type MemorySend = (type: string, id?: number, content?: string) => void;

export function MemoryPanel({ data, send, model }: { data: MemoryData; send: MemorySend; model: string }) {
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [text, setText] = useState('');
  useEffect(() => {
    if (data.draft) { setText(data.draft); setEditing(0); }
    else if (!data.busy && !data.error) { setEditing(null); setText(''); }
  }, [data]);
  const results = data.facts.filter(f => (f.category + ' ' + f.content).toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="settings-form memories">
    <section className="settings-section">
      <h2>What I remember</h2>
      <p className="connection-note">Facts and notes live on this PC and may be included in future prompts. Edits leave the original chat history intact.</p>
      {data.error && <p role="alert" className="settings-result--fail">{data.error}</p>}
      {editing !== null ? <>
        <label className="settings-field">
          {editing ? 'Edit memory' : 'New note'}
          <textarea value={text} maxLength={500} autoFocus rows={4} onChange={e => setText(e.target.value)}
            className="settings-field__input settings-field__textarea" placeholder="I prefer examples in Python." />
        </label>
        <div className="settings-actions">
          <button className="settings-btn" type="button" onClick={() => {setEditing(null); setText('');}}>Cancel</button>
          <button className="settings-btn settings-btn--primary" type="button" disabled={!text.trim() || data.busy}
            onClick={() => send('save_memory', editing || undefined, text.trim())}>Save memory</button>
        </div>
      </> : <>
        <div className="settings-actions">
          <button className="settings-btn settings-btn--primary" type="button" disabled={data.busy}
            onClick={() => {setEditing(0); setText('');}}>Add a note</button>
          <button className="settings-btn" type="button" disabled={data.busy}
            onClick={() => send('suggest_memory')}>Draft from chat</button>
        </div>
        <p className="connection-note">Draft sends up to five recent exchanges to {model} for review. You choose what to keep. API charges may apply.</p>
      </>}
      {data.busy && <p role="status">Working…</p>}
      <input type="search" className="settings-field__input" aria-label="Search memories" value={query}
        onChange={e => setQuery(e.target.value)} placeholder={'Search memories (' + data.facts.length + ')'} />
    </section>
    {results.map(f => <div key={f.id} className="fact">
      <div><small>{f.category}</small><p>{f.content}</p></div>
      <button type="button" disabled={data.busy} onClick={() => {
        setText(f.content); setEditing(f.id); document.querySelector('.memories')?.scrollTo(0,0);
      }}>Edit</button>
      <button type="button" disabled={data.busy} aria-label={'Forget ' + f.content} title="Forget" onClick={() => {
        if (window.confirm('Forget this memory? The original conversation stays in chat.')) send('delete_memory', f.id);
      }}><Icon name="clear" size={16}/></button>
    </div>)}
    {!results.length && !data.busy && <p className="empty-note">{query ? 'No matches.' : 'Try saying “My favorite food is nasi goreng.”'}</p>}
  </div>;
}
