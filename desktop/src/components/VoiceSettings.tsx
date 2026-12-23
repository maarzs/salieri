import React, { useEffect, useRef, useState } from 'react';
import type { SettingsPatch } from '../types';
import { playBase64Audio, prepareAudio, stopCurrentAudio } from '../utils/audio';

type Send = (message: Record<string, unknown>) => void;
interface Notice {
  request?:string;
  speakers?:{id:number;name:string}[];
  action: string;
  content: string;
  error?: string;
  models: Record<string, number>;
  model: string;
  done: number;
  total: number;
  level: number;
  peak: number;
  audio?: string;
}

function useVoiceNotice(handler: (event: Notice) => void) {
  const listener = useRef(handler);
  listener.current = handler;
  useEffect(() => {
    const receive = (event: Event) => listener.current((event as CustomEvent<Notice>).detail);
    window.addEventListener('voice-tools', receive);
    return () => window.removeEventListener('voice-tools', receive);
  }, []);
}

export function usePartialTranscript(phase: string) {
  const [partial, setPartial] = useState('');
  useEffect(() => setPartial(''), [phase]);
  useVoiceNotice(msg => {
    if ((msg.action === 'partial' && phase === 'listening') ||
        (msg.action === 'loading' && phase === 'transcribing')) setPartial(msg.content);
  });
  return partial;
}

const mb = (n: number) => Math.round(n / 1e6) + ' MB';

export function InputTools({ send, values, change }: {
  send: Send; values: SettingsPatch; change: (value: SettingsPatch) => void;
}) {
  const [cache, setCache] = useState<Record<string, number>>();
  const [download, setDownload] = useState<Pick<Notice, 'model'|'done'|'total'>>();
  const [storageError, setStorageError] = useState('');
  const [testing, setTesting] = useState(false);
  const testingNow = useRef(false);
  const [signal, setSignal] = useState(0);
  const [message, setMessage] = useState('');
  const model = values.stt_model ?? 'small';
  const installed = Object.entries(cache ?? {}).filter(([,bytes]) => bytes);
  const stopTest = () => {
    if (testingNow.current) send({type:'voice_tools', action:'stop_test'});
    testingNow.current = false;
    setTesting(false);
  };
  useEffect(() => {
    send({ type:'voice_tools', action:'inventory' });
    return () => {
      if (testingNow.current) send({type:'voice_tools', action:'stop_test'});
    };
  }, [send]);
  useEffect(() => {
    stopTest();
    setMessage('');
  }, [values.mic_input, values.stt_sensitivity, values.stt_denoise]);
  useVoiceNotice(msg => {
    if (msg.action === 'meter' && testingNow.current) setSignal(msg.level);
    if (msg.action === 'test' && testingNow.current) {
      testingNow.current = false;
      setTesting(false);
      setMessage(msg.error || (msg.peak < .02 ? 'Very quiet. Check your input or microphone volume.'
        : 'Signal detected · peak ' + Math.round(msg.peak*100) + '%'));
    }
    if (msg.action === 'inventory') {
      setCache(msg.models);
      setStorageError(msg.error || '');
      setDownload(undefined);
    }
    if (msg.action === 'download') {
      setDownload(msg.error ? undefined : msg);
      setStorageError(msg.error || '');
    }
  });
  const toggleTest = () => {
    if (testing) return stopTest();
    setSignal(0);
    setMessage('');
    testingNow.current = true;
    setTesting(true);
    send({ type:'voice_tools', action:'test', mic_input:values.mic_input,
      stt_sensitivity:values.stt_sensitivity, stt_denoise:values.stt_denoise });
  };
  return <>
    <div className="settings-field">
      <button type="button" className="settings-btn" disabled={!!download || !cache || !!cache[model]}
        onClick={() => {
          setDownload({model, done:0, total:0});
          send({ type:'voice_tools', action:'download', stt_model:model });
        }}>{download ? 'Downloading ' + download.model : cache?.[model] ? model + ' installed' : 'Download ' + model}</button>
      {download && <>
        <progress aria-label="Whisper download" value={download.total ? download.done : undefined}
          max={download.total || 1} style={{width:'100%'}} />
        <span className="settings-field__hint">{mb(download.done)}{download.total ? ' of ' + mb(download.total) : ' received'}</span>
      </>}
      <span className="settings-field__hint" role="status">{storageError || (!cache ? 'Checking local models…'
        : installed.length ? 'Installed · ' + installed.map(([name, bytes]) => name + ' (' + mb(bytes) + ')').join(', ')
        : 'No Whisper models installed yet.')}</span>
    </div>
    <label className="settings-field settings-field--row">
      <input type="checkbox" checked={values.stt_review ?? true} onChange={e=>change({...values, stt_review:e.target.checked})}/>
      Review dictation before sending
    </label>
    <span className="settings-field__hint">Calls send directly. Live captions show recent speech with an installed model.</span>
    <label className="settings-field settings-field--row">
      <input type="checkbox" checked={values.stt_denoise ?? true} onChange={e=>change({...values, stt_denoise:e.target.checked})}/>
      Reduce noise between words
    </label>
    <label className="settings-field">Mic sensitivity · {values.stt_sensitivity ?? 50}%
      <input type="range" min="0" max="100" value={values.stt_sensitivity ?? 50}
        onChange={e=>change({...values, stt_sensitivity:e.target.valueAsNumber})}/>
    </label>
    <label className="settings-field">Hands-free pause · {((values.stt_silence ?? 900)/1000).toFixed(1)}s
      <input type="range" min="400" max="2500" step="100" value={values.stt_silence ?? 900}
        onChange={e=>change({...values, stt_silence:e.target.valueAsNumber})}/>
    </label>
    <div className="settings-field">
      <button className="settings-btn" type="button" onClick={toggleTest}>{testing ? 'Stop mic test' : 'Test microphone · 6s'}</button>
      {testing && <meter aria-label="Microphone level" value={signal} style={{width:'100%'}}/>}
      <span className="settings-field__hint" role="status">{testing ? 'Mic on · speak normally' : message || 'Local level check only. Audio is discarded.'}</span>
    </div>
  </>;
}

export function SpeakerPicker({engine,selected,choose,send}:{
  engine:'voicevox'|'aivis'; selected:number; choose:(id:number)=>void; send:Send;
}){
  const [rows,setRows]=useState<{id:number;name:string}[]>([]);
  const [request,setRequest]=useState('');
  const [notice,setNotice]=useState('');
  useEffect(()=>{
    if(!request) return;
    const timer=setTimeout(()=>{
      setRequest('');
      setNotice('No response. Start the local engine or enter the style ID manually.');
    },7000);
    return ()=>clearTimeout(timer);
  },[request]);
  useVoiceNotice(msg=>{
    if(msg.action!=='speakers' || !request || msg.request!==request) return;
    setRequest('');
    setRows(msg.speakers || []);
    setNotice(msg.error || (msg.speakers?.length ? '' : 'No speaking styles found. Enter a style ID below.'));
  });
  function load(){
    const id=crypto.randomUUID();
    setRequest(id);
    setNotice('');
    send({type:'voice_tools',action:'speakers',tts_engine:engine,request:id});
  }
  return <div className="settings-field">
    <button type="button" className="settings-btn" disabled={!!request} onClick={load}>
      {request?'Checking local engine…':rows.length?'Refresh voices':'Find installed voices'}
    </button>
    {notice && <span className="settings-field__hint" role="status">{notice}</span>}
    {rows.length>0 && <label>Installed speaker
      <select className="settings-field__input" value={rows.some(r=>r.id===selected)?String(selected):''}
        onChange={e=>choose(Number(e.target.value))}>
        <option value="" disabled>Choose a speaking style</option>
        {rows.map(r=><option value={r.id} key={r.id}>{r.name} ({r.id})</option>)}
      </select>
    </label>}
    <label>Speaker style ID
      <input className="settings-field__input" type="number" min={0} max={2147483647}
        value={selected} onChange={e=>choose(Number(e.target.value))}/>
    </label>
    <span className="settings-field__hint">Start {engine==='aivis'?'AivisSpeech on port 10101':'VOICEVOX on port 50021'} on this PC. Find voices reads the local speaker list. Preview sends a Japanese sample to that engine.</span>
  </div>;
}

export function VoicePreview({ send, values, character }: {
  send:Send; values:SettingsPatch; character:'female'|'male';
}) {
  const [status,setStatus] = useState('');
  const pending = useRef(false);
  useEffect(() => () => {
    if (pending.current) stopCurrentAudio();
    pending.current = false;
  }, []);
  useVoiceNotice(msg => {
    if (msg.action !== 'preview' || !pending.current) return;
    const finish = (reason='') => { pending.current = false; setStatus(reason); };
    const callbacks = {
      onStart: () => setStatus('Playing…'), onLevel: () => {},
      onEnd: () => finish(), onError: () => finish('Voice unavailable. Try another voice.')
    };
    if (msg.audio) playBase64Audio(msg.audio, callbacks);
    else finish(msg.error || 'No audio returned.');
  });
  const preview = (voice: 'F4'|'M4') => {
    if (pending.current) return;
    prepareAudio();
    pending.current = true;
    setStatus('Preparing voice…');
    send({type:'voice_tools', action:'preview', tts_voice:voice,
      tts_rate:values.tts_rate, tts_language:values.tts_language, tts_engine:values.tts_engine, tts_speaker:values.tts_speaker});
  };
  if(values.tts_engine && values.tts_engine!=='bundled') return <div className="settings-field">
    <button type="button" className="settings-btn" disabled={pending.current} onClick={()=>preview('F4')}>Preview local engine</button>
    {status && <span role="status">{status}</span>}
  </div>;
  return <div className="settings-field">
    <span className="settings-field__hint">Both chibi voices work offline. Preview either voice without changing characters.</span>
    <div className="character-voices">
      {(['female','male'] as const).map(gender=>{
        const female = gender === 'female';
        const id = female ? 'F4' : 'M4';
        return <button key={id} type="button" disabled={pending.current}
          aria-label={'Preview '+gender+' voice'} aria-current={gender===character}
          onClick={()=>preview(id)}>
          <strong>{female ? 'Female' : 'Male'} · Chibi</strong>
          <span>{female ? 'Bright and playful' : 'Soft and earnest'}</span>
          <span className="voice-sample">▶ Preview{gender===character?' · Active':''}</span>
        </button>;
      })}
    </div>
    <span className="settings-field__hint">Supertonic 3 · Open RAIL-M license and use restrictions apply. See VOICE.md.</span>
    {status && <span role="status" className="settings-field__hint">{status}</span>}
  </div>;
}
