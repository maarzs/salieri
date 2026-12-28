import React, { useEffect, useRef, useState } from 'react';
import './codeBlock.css';

/**
 * Conventional fence info strings: c++, c#, tsx, shell, hyphens, etc.
 * Only a bare language identifier on the first line is treated as a header.
 */
function splitFence(raw: string) {
  // ReplyText passes the complete matched fence. An empty first line
  // means the next line is code, even when it looks like a language.
  const body=raw.slice(3,-3).replace(/\r\n?/g,'\n');
  const header=body.match(/^[ \t]*([a-zA-Z][a-zA-Z0-9_+#.-]{0,29})?[ \t]*\n/);
  return {language:header?.[1] ?? '',code:body.slice(header?.[0].length ?? 0).replace(/\n$/,'')};
}

export function CodeBlock({ raw }: { raw: string }) {
  const { language, code } = React.useMemo(() => splitFence(raw), [raw]);
  const [copied, setCopied] = useState<'idle' | 'ok' | 'error'>('idle');
  const [wrap, setWrap] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(code);
      setCopied('ok');
    } catch {
      setCopied('error');
    }
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied('idle'), 2000);
  };

  const label = copied === 'ok' ? 'Copied' : copied === 'error' ? 'Copy failed' : 'Copy code';

  return (
    <div className={`code-wrap${wrap ? ' code-wrap--wrap' : ''}`}>
      <div className="code-bar">
        {language && <span className="code-lang">{language}</span>}
        <button type="button" className="code-btn" onClick={() => setWrap(v => !v)}
          aria-pressed={wrap} title="Toggle line wrapping">
          {wrap ? 'No wrap' : 'Wrap lines'}
        </button>
        <button type="button" className="code-btn" onClick={copy} title="Copy code">
          {label}
        </button>
      </div>
      <pre className="code-pre" tabIndex={0} aria-label={language ? `${language} code` : 'Code'}>
        <code>{code}</code>
      </pre>
      <span className="code-status" role="status" aria-live="polite">
        {copied === 'ok' ? 'Copied' : copied === 'error' ? 'Copy failed' : ''}
      </span>
    </div>
  );
}
