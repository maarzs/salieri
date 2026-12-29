import './clipboardTools.css';
import {cleanText,unwrapText,wordCount} from '../utils/clipboardText';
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

import {extractText} from '../utils/extractText';

function loadLanguage(): string {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    if (saved && LANGUAGES.includes(saved)) return saved;
  } catch {
    // Storage may be unavailable; fall back to English without saving text.
  }
  return 'English';
}



export function ClipboardTools({initial,close,localOnly,model,ask,read,cancel,reading,stopReading,readError}: {
  initial:string; close:()=>void; localOnly:boolean; model:string;
  ask:(action:Action,text:string,language:string)=>Promise<string>;
  read:(text:string)=>void; cancel:()=>void; reading:boolean; stopReading:()=>void;
  readError?:string;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const request=useRef(0);
  const [text,setText]=useState(initial);
  const [before,setBefore]=useState<string>();
  const [language,setLanguage]=useState(loadLanguage);
  const [result,setResult]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [copied,setCopied]=useState('');
  const [confirming,confirm]=useState<Action>();
  const length=text.length;
  const hasText=!!text.trim();
  const valid=hasText && length<=12000;
  const words=React.useMemo(()=>valid ? wordCount(text) : 0,[text,valid]);

  useEffect(()=>{
    dialog.current?.showModal();
    return ()=>{request.current++;};
  },[]);
  useEffect(()=>{
    try{localStorage.setItem(LANGUAGE_KEY,language);}catch{/* Language preference is optional. */}
  },[language]);
  useEffect(()=>{
    if(result || error || confirming || busy)
      dialog.current?.lastElementChild?.scrollIntoView({block:'nearest'});
  },[result,error,confirming,busy]);

  function edit(value:string,remember=false){
    request.current++;
    setBefore(remember && value!==text?text:undefined);
    setText(value);setResult('');setCopied('');setError('');confirm(undefined);
  }
  function extract(kind:'links'|'emails'){
    const value=extractText(text,kind);
    if(!value){setError('No '+kind+' found.');return;}
    edit(value,true);
  }
  function dismiss(){
    request.current++;
    close();
  }
  async function paste(){
    const id=++request.current;
    try{
      const value=await navigator.clipboard.readText();
      if(id===request.current) edit(value);
    }catch{
      if(id===request.current) setError('Clipboard unavailable. Paste with Ctrl+V.');
    }
  }
  async function copy(value:string,which:string){
    const id=request.current;
    try{
      await navigator.clipboard.writeText(value);
      if(id===request.current) setCopied(which);
    }catch{
      if(id===request.current) setError('Select the text and press Ctrl+C.');
    }
  }
  async function run(action:Action){
    if(!valid || localOnly || busy || reading) return;
    const id=++request.current;
    confirm(undefined);setBusy(true);setError('');setCopied('');setResult('');
    try{
      const answer=await ask(action,text,language);
      if(id===request.current)setResult(answer);
    }catch(err){
      if(id===request.current)setError(err instanceof Error ? err.message : 'Request failed.');
    }finally{
      if(id===request.current)setBusy(false);
    }
  }
  function say(value:string){
    try{read(value);setError('');}
    catch(err){setError(err instanceof Error?err.message:'Read aloud failed.');}
  }
  return <dialog className="clipboard-tools" ref={dialog} aria-labelledby="clipboard-title"
      onCancel={e=>{e.preventDefault();if(confirming)confirm(undefined);else dismiss();}}>
    <div className="clipboard-tools__panel">
      <header className="clipboard-tools__header">
        <div>
          <h2 id="clipboard-title">Clipboard tools</h2>
          <p className="clipboard-tools__hint">Clean up a copy here. Your clipboard changes only when you press Copy.</p>
        </div>
        <button type="button" aria-label="Close clipboard tools" onClick={dismiss}>×</button>
      </header>
      <div className="clipboard-tools__body">
        <label className="clipboard-tools__field">
          <span className="clipboard-tools__row">Clipboard text
            <small className="clipboard-tools__count">{valid && (words.toLocaleString()+' words · ')}{length.toLocaleString()} / 12,000</small>
          </span>
          <textarea id="clipboard-tools-input" aria-label="Clipboard text" value={text} disabled={busy} rows={4}
            spellCheck={false} placeholder="Paste text here with Ctrl+V" onChange={e=>edit(e.target.value)}/>
        </label>
        <div className="clipboard-tools__row">
          <button disabled={busy} onClick={()=>void paste()}>Paste</button>
          <button disabled={busy||!valid} aria-description="Trims trailing spaces and extra blank lines" onClick={()=>edit(cleanText(text),true)}>Clean up</button>
          <button disabled={busy||!valid} aria-description="Joins lines wrapped by a PDF" onClick={()=>edit(unwrapText(text),true)}>Join lines</button>
          <button disabled={busy||!valid} onClick={()=>extract('links')}>Links</button>
          <button disabled={busy||!valid} onClick={()=>extract('emails')}>Emails</button>
          {before!==undefined && <button disabled={busy} onClick={()=>edit(before)}>Undo</button>}
        </div>
        <div className="clipboard-tools__actions">
          <button disabled={!hasText || busy} onClick={()=>void copy(text,'text')}>{copied==='text'?'Copied':'Copy text'}</button>
          {reading?<button onClick={stopReading}>Stop reading</button>:
            <button disabled={!valid || busy} onClick={()=>say(text)}>Read aloud</button>}
        </div>
        {length>12000 && <small role="alert">Shorten this to 12,000 characters to use the tools.</small>}
        {readError && <small role="alert">{readError}</small>}
        {!localOnly && <label className="clipboard-tools__field">Answer language
          <select className="clipboard-tools__select" value={language} disabled={busy}
            onChange={e=>{confirm(undefined);setLanguage(e.target.value);}}>
            {LANGUAGES.map(l=><option key={l}>{l}</option>)}
          </select>
        </label>}
        <div className="clipboard-tools__actions" role="group" aria-label="Text actions">
          {(Object.keys(ACTION_LABELS) as Action[]).map(action=>
            <button key={action} className="clipboard-tools__button--primary"
              disabled={!valid||localOnly||busy||reading} onClick={()=>{request.current++;setError('');confirm(action);}}>
              {ACTION_LABELS[action]}
            </button>)}
        </div>
        {localOnly ? <p className="clipboard-tools__note" role="status">Local Only is on. You can edit, copy and listen without a model.</p>
          :!busy && !confirming && <p className="clipboard-tools__note">Model actions ask before sending text to {model||'your model'}. API charges may apply.</p>}
        {confirming && !localOnly && <div className="clipboard-tools__confirm" role="alertdialog" aria-label="Confirm model request">
          <p>Ask <strong>{model || 'your model'}</strong> to {ACTION_LABELS[confirming].toLowerCase()} this text in {language}?</p>
          <div className="clipboard-tools__row">
            <button onClick={()=>confirm(undefined)}>Cancel</button>
            <button className="clipboard-tools__button--primary" disabled={reading} onClick={()=>void run(confirming)}>Send to {model||'model'}</button>
          </div>
        </div>}
        {busy && <div className="clipboard-tools__row" role="status">
          <small>Waiting for {model||'your model'}…</small>
          <button onClick={()=>{request.current++;cancel();setBusy(false);}}>Stop request</button>
        </div>}
        {error && <p className="clipboard-tools__error" role="alert">{error}</p>}
        {result && !confirming && <section className="clipboard-tools__result" aria-label="Result">
          <div className="clipboard-tools__row"><strong>Result</strong>
            <button onClick={()=>void copy(result,'result')}>{copied==='result'?'Copied':'Copy'}</button>
            <button disabled={reading || result.length>12000} onClick={()=>say(result)}>Read result</button>
          </div>
          <pre className="clipboard-tools__output">{result}</pre>
        </section>}
      </div>
    </div>
  </dialog>;
}
