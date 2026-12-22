import './clipboardTools.css';
import React, { useEffect, useRef, useState } from 'react';

type Action = 'translate' | 'summarize' | 'explain';

const LANGUAGES = [
  'English',
  'Indonesian',
  'Japanese',
  'Chinese',
  'Spanish',
  'French',
  'German',
  'Korean',
  'Arabic',
  'Portuguese',
];

const ACTION_LABELS: Record<Action, string> = {
  translate: 'Translate',
  summarize: 'Summarize',
  explain: 'Explain',
};

const LANGUAGE_KEY = 'salieri.clipboard.language.v1';

function loadLanguage(): string {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    if (saved && LANGUAGES.includes(saved)) return saved;
  } catch {
    // Storage may be unavailable; fall back to English without saving text.
  }
  return 'English';
}



export function ClipboardTools({initial,close,localOnly,model,ask,read}: {
  initial: string;
  close: () => void;
  localOnly: boolean;
  model: string;
  ask: (action: 'translate' | 'summarize' | 'explain', text: string, language: string) => Promise<string>;
  read: (text: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const requestId = useRef(0);
  const mounted = useRef(true);
  const [text, setText] = useState(initial);
  const [language, setLanguage] = useState(loadLanguage);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState('');
  const [confirming, setConfirming] = useState<Action | null>(null);
  const [pasteError, setPasteError] = useState('');

  useEffect(() => {
    mounted.current = true;
    const node = dialog.current;
    if (node && !node.open) {
      try {
        node.showModal();
      } catch {
        node.setAttribute('open', '');
      }
    }
    return () => {
      mounted.current = false;
      requestId.current += 1;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(LANGUAGE_KEY, language);
    } catch {
      // Persisting the language preference is best effort only.
    }
  }, [language]);

  const dismiss = () => {
    requestId.current += 1;
    const node = dialog.current;
    if (node?.open) {
      try {
        node.close();
      } catch {
        node.removeAttribute('open');
      }
    }
    close();
  };

  const onDialogClose = () => {
    requestId.current += 1;
    close();
  };

  const paste = async () => {
    const id=++requestId.current;
    setPasteError('');
    try {
      if (!navigator.clipboard?.readText) throw new Error('Clipboard access is unavailable.');
      const value = await navigator.clipboard.readText();
      if(!mounted.current || id!==requestId.current) return;
      setText(value);
      requestId.current++;
      setBusy(false);
      setResult('');
      setError('');
      setConfirming(null);
    } catch {
      setPasteError('Could not read the clipboard. Paste manually with Ctrl+V.');
    }
  };

  const requestAction = (action: Action) => {
    if (localOnly || busy || !text.trim()) return;
    setError('');
    setConfirming(action);
  };

  const runAction = async (action: Action) => {
    if (localOnly || busy || !text.trim()) return;
    const id = ++requestId.current;
    setConfirming(null);
    setBusy(true);
    setError('');
    setCopied('');
    try {
      const answer = await ask(action, text, language);
      if (!mounted.current || id !== requestId.current) return;
      setResult(answer);
    } catch (err) {
      if (!mounted.current || id !== requestId.current) return;
      setResult('');
      setError(err instanceof Error && err.message ? err.message : 'The request failed.');
    } finally {
      if (mounted.current && id === requestId.current) setBusy(false);
    }
  };

  const copyResult = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result);
      setCopied('Copied');
    } catch {
      setCopied('Select the text and press Ctrl+C');
    }
  };

  const readAloud = (value: string) => {
    if (!value.trim()) return;
    try {
      read(value);
      setError('');
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Read aloud failed.');
    }
  };

  const canRun = !localOnly && !busy && text.length <= 12000 && text.trim().length > 0;

  return (
    <dialog
      ref={dialog}
      className="clipboard-tools"
      aria-labelledby="clipboard-tools-title"
      onClose={onDialogClose}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
    >
      <div className="clipboard-tools__panel">
        <header className="clipboard-tools__header">
          <div>
            <h2 id="clipboard-tools-title">Clipboard tools</h2>
            <p className="clipboard-tools__hint">Works on the text below. Nothing is sent until you confirm.</p>
          </div>
          <button type="button" className="clipboard-tools__close" aria-label="Close clipboard tools" onClick={dismiss}>
            ×
          </button>
        </header>

        <div className="clipboard-tools__body">
          <label className="clipboard-tools__field" htmlFor="clipboard-tools-input">
            <span>Clipboard text</span>
            <textarea
              id="clipboard-tools-input"
              className="clipboard-tools__textarea"
              value={text}
              disabled={busy}
              rows={4}
              spellCheck={false}
              placeholder="Paste text here, or use Paste."
              onChange={(event) => {
                requestId.current++;
                setBusy(false);
                setResult('');
                setError('');
                setText(event.target.value);
                setCopied('');
                setConfirming(null);
              }}
            />
          </label>

          <div className="clipboard-tools__row">
            <button type="button" className="clipboard-tools__button" disabled={busy} onClick={() => void paste()}>
              Paste
            </button>
            <button
              type="button"
              className="clipboard-tools__button"
              disabled={busy || !text.trim() || text.length>12000}
              onClick={() => readAloud(text)}
            >
              Read aloud
            </button>
            <span className="clipboard-tools__count">{text.length.toLocaleString()} / 12,000</span>
          </div>
          {pasteError && (
            <p className="clipboard-tools__error" role="alert">
              {pasteError}
            </p>
          )}

          <label className="clipboard-tools__field" htmlFor="clipboard-tools-language">
            <span>Answer language</span>
            <select
              id="clipboard-tools-language"
              className="clipboard-tools__select"
              value={language}
              disabled={busy} onChange={(event) => {setConfirming(null);setLanguage(event.target.value);}}
            >
              {LANGUAGES.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>

          <div className="clipboard-tools__actions" role="group" aria-label="Text actions">
            {(Object.keys(ACTION_LABELS) as Action[]).map((action) => (
              <button
                key={action}
                type="button"
                className="clipboard-tools__button clipboard-tools__button--primary"
                disabled={!canRun}
                onClick={() => requestAction(action)}
              >
                {ACTION_LABELS[action]}
              </button>
            ))}
          </div>

          {localOnly && (
            <p className="clipboard-tools__note" role="status">
              Local Only is on. Model actions are disabled until you turn it off.
            </p>
          )}
          {!localOnly && (
            <p className="clipboard-tools__note">
              Model actions send the text to {model || 'the configured model'}. API charges may apply.
            </p>
          )}

          {confirming && (
            <div className="clipboard-tools__confirm" role="alertdialog" aria-label="Confirm model request">
              <p>
                Ask <strong>{model || 'the configured model'}</strong> to {ACTION_LABELS[confirming].toLowerCase()} this text in {language}?
              </p>
              <div className="clipboard-tools__row">
                <button type="button" className="clipboard-tools__button" onClick={() => setConfirming(null)} disabled={busy}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="clipboard-tools__button clipboard-tools__button--primary"
                  onClick={() => void runAction(confirming)}
                  disabled={busy || localOnly}
                >
                  Send to {model || 'model'}
                </button>
              </div>
            </div>
          )}

          {busy && (
            <p className="clipboard-tools__note" role="status">
              Waiting for {model || 'the model'}…
            </p>
          )}
          {error && (
            <p className="clipboard-tools__error" role="alert">
              {error}
            </p>
          )}

          {result && (
            <section className="clipboard-tools__result" aria-label="Result">
              <div className="clipboard-tools__row">
                <h3>Result</h3>
                <div className="clipboard-tools__row">
                  <button type="button" className="clipboard-tools__button" onClick={() => void copyResult()}>
                    {copied || 'Copy'}
                  </button>
                  <button type="button" className="clipboard-tools__button" onClick={() => readAloud(result)}>
                    Read aloud
                  </button>
                </div>
              </div>
              <pre className="clipboard-tools__output">{result}</pre>
            </section>
          )}
        </div>
      </div>
    </dialog>
  );
}
