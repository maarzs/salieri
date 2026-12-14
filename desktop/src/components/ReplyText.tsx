import React from 'react';

// Only render simple text styles. Model output cannot inject HTML or load resources.
export const ReplyText = React.memo(({ text }: { text: string }) => {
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
