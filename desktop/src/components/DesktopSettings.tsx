import React, {useEffect, useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import { SoundControl } from './SoundControl';
import type {SettingsPatch} from '../types';

function shortcuts() {
  return {clipboard:localStorage.getItem('clipboardKey') ?? '',toggle:localStorage.getItem('toggleKey') ?? 'Alt+Shift+S', talk:localStorage.getItem('talkKey') ?? ''};
}
export const enableShortcuts = () => invoke('desktop_shortcuts', shortcuts());

function Controls(){
  return <details className="control-guide">
    <summary>Controls</summary>
    <h3>On the desktop</h3>
    <dl>
      <dt>Open chat</dt><dd>Click the character</dd>
      <dt>Move</dt><dd>Drag the character</dd>
      <dt>Resize</dt><dd>Scroll over the character</dd>
      <dt>Shortcuts</dt><dd>Right-click or <kbd>Alt + M</kbd></dd>
      <dt>Pocket</dt><dd>Drop files on the character</dd>
    </dl>
    <h3>Gestures</h3>
    <dl>
      <dt>Pat</dt><dd>Stroke the hair or Shift-click the head</dd>
      <dt>Feed</dt><dd>Drag a treat to the character in Care</dd>
      <dt>Poke</dt><dd>Shift-click the face</dd>
      <dt>Tug</dt><dd>Shift-drag a cheek</dd>
      <dt>Wave</dt><dd>Shift-click a hand</dd>
    </dl>
    <h3>With the character focused</h3>
    <dl>
      <dt>Toggle chat</dt><dd><kbd>Enter</kbd> or <kbd>Space</kbd></dd>
      <dt>Companion</dt><dd><kbd>Shift + F10</kbd></dd>
      <dt>Poke</dt><dd><kbd>Shift + Enter</kbd></dd>
    </dl>
    <h3>In Salieri</h3>
    <dl>
      <dt>Actions</dt><dd><kbd>Ctrl + K</kbd></dd>
      <dt>Talk</dt><dd>Hold <kbd>Ctrl + Space</kbd></dd>
      <dt>Send</dt><dd><kbd>Enter</kbd></dd>
      <dt>New line</dt><dd><kbd>Shift + Enter</kbd></dd>
      <dt>Menus</dt><dd>Arrow keys, then <kbd>Enter</kbd></dd>
      <dt>Close or cancel</dt><dd><kbd>Esc</kbd></dd>
    </dl>
  </details>;
}

export function DesktopSettings({values, change, connection}: {
  values:SettingsPatch; change:(next:SettingsPatch)=>void; connection:string;
}) {
  const [service,setService] = useState('');
  const inspect = () => invoke<{running:boolean;port:number}>('get_backend_status')
    .then(info=>setService('Python service '+(info.running?'running':'stopped')+' · localhost:'+info.port))
    .catch(()=>setService('Could not query the Windows service status.'));
  useEffect(()=>{void inspect();},[]);
  const [keys, setKeys] = useState(shortcuts);
  const [launch,setLaunch] = useState<boolean>();
  const [notice,setNotice] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(()=>{
    invoke<boolean>('launch_at_login').then(setLaunch).catch(e=>setNotice(String(e)));
  },[]);
  async function update(key:'toggle'|'talk'|'clipboard',value:string) {
    const next = {...keys,[key]:value};
    setBusy(true);
    try {
      await invoke('desktop_shortcuts', next);
      localStorage.setItem(key+'Key',value);
      setKeys(next);
      setNotice('Shortcuts updated.');
    } catch(e) {
      setNotice(String(e));
      await enableShortcuts().catch(e=>setNotice(String(e)));
    } finally { setBusy(false); }
  }
  return <div className="settings-section">
    <Controls/>
    <h2>Windows</h2>
    <label className="settings-field settings-field--row">
      <input type="checkbox" checked={!!launch} disabled={launch===undefined || busy}
        onChange={async e=>{
          setBusy(true);
          try {
            setLaunch(await invoke<boolean>('launch_at_login',{enabled:e.target.checked}));
            setNotice('Startup preference updated.');
          } catch(err){setNotice(String(err));} finally {setBusy(false);}
        }}/>Start Salieri when I sign in
    </label>
    {(['toggle','talk','clipboard'] as const).map(key=><label className="settings-field" key={key}>
      {key==='toggle'?'Show or hide Salieri':key==='talk'?'Global push-to-talk':'Clipboard tools'}
      <select className="settings-field__input" disabled={busy} value={keys[key]} onChange={e=>void update(key,e.target.value)}>
        <option value="">Off</option>
        {['Alt+Shift+S','Alt+Shift+V','Alt+Shift+Space','Ctrl+Shift+Space','Ctrl+Shift+M','Ctrl+Shift+Y'].map(k=><option key={k}>{k}</option>)}
      </select>
    </label>)}
    <p className="connection-note">Windows changes apply immediately.
      {keys.talk && ' Hold the talk shortcut to dictate. Release to finish.'}
      {keys.clipboard && ' Clipboard preview opens only when you use the shortcut.'}
    </p>
    {notice && <p role="status">{notice}</p>}
    <SoundControl/>
    <h2>Do not disturb</h2>
    <div className="two-fields">
      {(['quiet_start','quiet_end'] as const).map(k=><label className="settings-field" key={k}>
        {k==='quiet_start'?'From':'Until'}
        <input type="time" className="settings-field__input" value={values[k] || ''}
          onChange={e=>change({...values,[k]:e.target.value})}/></label>)}
    </div>
    <button type="button" className="settings-link" onClick={()=>change({...values,quiet_start:'',quiet_end:''})}>Clear schedule</button>
    <p className="connection-note">Save to pause automatic speech and check-ins during quiet hours. Timers and reminders stay on.</p>
    <details className="desktop-diagnostics">
      <summary>Diagnostics</summary>
      <p className="connection-note" role="status">{connection}<br/>{service}</p>
      <button type="button" className="settings-link" onClick={()=>void inspect()}>Check local service</button>
    </details>
  </div>;
}
