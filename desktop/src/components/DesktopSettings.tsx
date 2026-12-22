import React, {useEffect, useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import { SoundControl } from './SoundControl';
import type {SettingsPatch} from '../types';

function shortcuts() {
  return {clipboard:localStorage.getItem('clipboardKey') ?? '',toggle:localStorage.getItem('toggleKey') ?? 'Alt+Shift+S', talk:localStorage.getItem('talkKey') ?? ''};
}
export const enableShortcuts = () => invoke('desktop_shortcuts', shortcuts());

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
    <p className="connection-note">Windows changes apply immediately. Hold the talk shortcut in another app to show Salieri and dictate. Release to finish. Clipboard tools preview copied text only when you press the shortcut.</p>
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
    <p className="connection-note">Save to apply quiet hours. Automatic speech and check-ins pause. Timers and reminders still appear. Say “go to sleep for an hour” or “wake up” for a temporary break.</p>
    <h2>Diagnostics</h2>
    <p className="connection-note" role="status">{connection}<br/>{service}</p>
    <button type="button" className="settings-link" onClick={()=>void inspect()}>Check local service</button>
    <p className="connection-note">Timers, planning, notes, calculations and cached Whisper run locally. Chat needs your selected model. Character voices work offline.</p>
    <p className="connection-note">Use Test connection under Models to check your provider. Under Voice, test your microphone and check downloaded models.</p>
  </div>;
}
