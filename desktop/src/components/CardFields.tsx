import type { Card, Moment, Trait } from '../utils/cards';

const TRAITS: Trait[] = ['warmth', 'wit', 'playfulness', 'curiosity'];
const MOMENTS: Moment[] = ['pat', 'poke', 'feed', 'play'];

type TextKey = { [K in keyof Card]: Card[K] extends string ? K : never }[keyof Card];
type Props = { card: Card; change: (card: Card) => void };

function lines(list: string[]): string {
  return list.join('\n');
}

function toList(value: string): string[] {
  return value === '' ? [] : value.split('\n');
}

export function CardFields({ card, change }: Props) {
  const set = <K extends keyof Card>(key: K, value: Card[K]) => change({ ...card, [key]: value });
  const text = (id: TextKey, label: string, max?: number, hint?: string) => {
    const value = card[id];
    return (
      <label className="settings-field" htmlFor={id}>
        {label}
        <input id={id} className="settings-field__input" value={value} maxLength={max}
          onChange={(e) => set(id, e.target.value)} />
        {hint && <span className="settings-field__hint">{hint}</span>}
      </label>
    );
  };
  const area = (id: TextKey, label: string, max?: number, hint?: string) => {
    const value = card[id];
    return (
      <label className="settings-field" htmlFor={id}>
        {label}
        <textarea id={id} className="settings-field__input settings-field__textarea" value={value}
          maxLength={max} onChange={(e) => set(id, e.target.value)} />
        {hint && <span className="settings-field__hint">{hint}</span>}
      </label>
    );
  };
  const list = (id: 'alternate_greetings' | 'tags', label: string, hint: string) => (
    <label className="settings-field" htmlFor={id}>
      {label}
      <textarea id={id} className="settings-field__input settings-field__textarea"
        value={lines(card[id])} onChange={(e) => set(id, toList(e.target.value))} />
      <span className="settings-field__hint">{hint}</span>
    </label>
  );
  const reactions = (m: Moment) => {
    const id = `reaction-${m}`;
    return (
      <label className="settings-field" htmlFor={id} key={m}>
        {m[0].toUpperCase() + m.slice(1)}
        <textarea id={id} className="settings-field__input settings-field__textarea"
          value={lines(card.reactions[m])}
          onChange={(e) => set('reactions', { ...card.reactions, [m]: toList(e.target.value) })} />
      </label>
    );
  };
  return (
    <div className="card-fields">
      {text('name', 'Name', 48)}
      {area('personality', 'Personality', 8000, 'Put key traits first. Preview the excerpt used in chat and voice.')}
      {area('first_mes', 'First message', 1000)}
      <details>
        <summary>Personality sliders</summary>
        {TRAITS.map((t) => {
          const id = `trait-${t}`;
          return (
            <label className="settings-field" htmlFor={id} key={t}>
              {t[0].toUpperCase() + t.slice(1)}: {card.traits[t]} (50 = neutral)
              <input id={id} className="settings-field__input" type="range" min={0} max={100} step={1}
                value={card.traits[t]}
                onChange={(e) => set('traits', { ...card.traits, [t]: Number(e.target.value) })} />
            </label>
          );
        })}
      </details>
      <details>
        <summary>Alternate greetings and reactions</summary>
        <span className="settings-field__hint">Up to 8 lines each. Reactions stay local, up to 180 characters per line.</span>
        {list('alternate_greetings', 'Alternate greetings', 'One per line.')}
        {MOMENTS.map(reactions)}
      </details>
      <details>
        <summary>Background and example dialogue</summary>
        {area('description', 'Description',8000)}
        {area('scenario', 'Scenario',8000)}
        {area('mes_example', 'Example messages',8000,'Short samples can fit in the chat prompt.')}
      </details>
      <details>
        <summary>Creator and tags</summary>
        {area('creator_notes', 'Creator notes',8000)}
        {list('tags', 'Tags', 'One per line.')}
        {text('creator', 'Creator',128)}
        {text('character_version', 'Character version',128)}
      </details>
    </div>
  );
}
