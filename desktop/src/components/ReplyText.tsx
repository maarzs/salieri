import React from 'react';

// Only render simple text styles. Model output cannot inject HTML or load resources.
export const ReplyText = React.memo(({ text, local }: { text: string; local?: boolean }) => {
  // Local list snapshots keep their original dates even when opened from history.
  if (local && /^(?:Task|Reminder) #/.test(text)) {
    const rows = text.split('\n').map(line => /^(Task #\d+|Reminder #\d+) · (.+?)(?: · (\d{4}-\d{2}-\d{2}|[A-Za-z]{3} \d{2} [A-Za-z]{3}, \d{2}:\d{2}:\d{2}(?: · .+)?))?$/.exec(line));
    if (rows.every(Boolean)) return <div className="agenda-reply">{rows.map((row,i) =>
      <div key={i}><span>{row![1]}</span>{' '}{row![2]}{row![3] && <small>{row![3]}</small>}</div>
    )}</div>;
  }
  const parts = text.split(/(\x60\x60\x60[\s\S]*?\x60\x60\x60|\x60[^\x60\n]+\x60|\*\*[^*\n]+\*\*|\*[^*\n]+\*|^#{1,6} [^\n]+)/gm);
  return <>{parts.map((part, index) => {
    if (index % 2 === 0) return part.replace(/^[*-] /gm, '• ');
    if (part.startsWith('```')) {
      return <code key={index} className="code-block">{part.slice(3, -3).replace(/^\w*\n/, '')}</code>;
    }
    if (part.startsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
    if (part.startsWith('#')) return <strong key={index}>{part.replace(/^#+ /, '')}</strong>;
    if (part.startsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>;
    return <em key={index}>{part.slice(1, -1)}</em>;
  })}</>;
});
