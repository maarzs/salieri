import React, { useEffect, useState } from 'react';
import type { Message } from '../types';
import type { Board } from './Organizer';
import { Icon } from './Icon';
import './chatChoices.css';

type Choice = (text: string, token: string) => void;

export function ChatChoices({offer, onChoice, disabled}: {
  offer: NonNullable<Message['followup']>; onChoice: Choice; disabled: boolean;
}) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setHidden(true), Math.max(0, offer.expires - Date.now()));
    return () => window.clearTimeout(id);
  }, [offer.expires]);
  if (hidden || Date.now() >= offer.expires) return null;
  return <div className="chat-choices" role="group" aria-label="Suggested replies">
    {offer.items.map(item => <button type="button" key={item.reply} disabled={disabled}
      title={item.label} onClick={() => {
        setHidden(true);
        if (Date.now() < offer.expires) onChoice(item.reply, offer.token);
      }}>
      <span>{item.label}</span>
    </button>)}
  </div>;
}

export function AlertActions({alert, missed, disabled, send}: {
  alert: Board['alerts'][number]; missed?: boolean; disabled: boolean;
  send: (packet: Record<string, unknown>) => void;
}) {
  const [sent, setSent] = useState(false);
  const act = (action: string) => {
    setSent(true);
    send({type:'organizer', action, item_id:alert.id, seconds:600});
  };
  useEffect(() => {
    if (!sent) return;
    const id = window.setTimeout(() => setSent(false), 3000);
    return () => window.clearTimeout(id);
  }, [sent]);
  return <div className={missed ? 'chat-alert' : 'chat-alert-inline'}>
    {missed && <div className="chat-alert-heading"><Icon name="timer" size={17}/>
      <strong>Recent reminder</strong>
      <time>{new Date(alert.fired_at * 1000).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}</time>
    </div>}
    {missed && <p title={alert.message}>{alert.message}</p>}
    <div className="chat-choices" role="group" aria-label="Reminder actions">
      <button type="button" disabled={disabled || sent} onClick={() => act('snooze_alert')}>Snooze 10 min</button>
      <button type="button" disabled={disabled || sent} onClick={() => act('dismiss')}>Dismiss</button>
    </div>
  </div>;
}
