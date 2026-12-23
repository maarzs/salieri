import { useState } from 'react';

type Kind = 'Tasks' | 'Notes' | 'Reminders';

export type Capture = (kind:Kind,title:string)=>void;

type Props = {
  text: string;
  onPick: Capture;
};

const kinds: Kind[] = ['Tasks', 'Notes', 'Reminders'];
const imagePrefix = '▧ Image shared';

function planTitle(text: string): string {
  const normalized = text.replace(/\r\n?/g, '\n');
  if (normalized.startsWith(imagePrefix) && (normalized.length === imagePrefix.length || normalized[imagePrefix.length] === '\n')) {
    const rest = normalized.slice(imagePrefix.length).replace(/^\n/, '');
    return rest.trim();
  }
  return normalized.trim();
}

export function PlanMessage({ text, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const title = planTitle(text);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} disabled={!title}>
        Plan
      </button>
    );
  }

  return (
    <>
      {kinds.map((kind) => (
        <button
          key={kind}
          type="button"
          aria-label={`Plan ${kind}`}
          disabled={!title}
          onClick={() => {
            setOpen(false);
            onPick(kind, title);
          }}
        >
          {kind==='Notes'?'Note':kind==='Tasks'?'Task':'Reminder'}
        </button>
      ))}
      <button
        type="button"
        onClick={() => setOpen(false)}
      >
        Back
      </button>
    </>
  );
}
