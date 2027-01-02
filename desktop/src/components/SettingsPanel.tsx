import { PackStudio } from './PackStudio';
import { CharacterCards } from './CharacterCards';
import type { Library } from '../utils/cards';
import {DesktopSettings} from './DesktopSettings';
import React, { useEffect, useState } from 'react';
import { EnhancedVoiceSettings, InputTools, SpeakerPicker, VoicePreview } from './VoiceSettings';
import { Settings, SettingsPatch } from '../types';

import { MemoryPanel, type MemoryData, type MemorySend } from './MemoryPanel';
import type { Usage } from '../types';
import {TinyPreview} from './TinyPreview';
import maleTiny from '../assets/mascots/male/tiny.png';
import femaleTiny from '../assets/mascots/female/tiny.png';
import './settingsPanel.css';

const sectionIcons = {
  Models: 'M12 3 2 8l10 5 10-5-10-5ZM2 12l10 5 10-5M2 16l10 5 10-5',
  Character: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 6 0 0 1 16 0',
  Voice: 'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 11v1a7 7 0 0 0 14 0v-1M12 19v3',
  Memory: 'M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-5-7 5ZM9 8h6',
  Desktop: 'M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM12 18v3m-4 0h8',
};

function SectionHeading({title, jump, target}: {title: string; jump: string; target: string}) {
  return <div className="preferences-heading">
    <h2>{title}</h2>
    <button type="button" className="settings-link" onClick={() => {
      const heading = document.getElementById(target);
      heading?.focus({preventScroll:true});
      heading?.scrollIntoView({block:'start'});
    }}>{jump} <span aria-hidden="true">↓</span></button>
  </div>;
}

interface SettingsPanelProps {
  packError?:string; jumpStudio?:boolean;
  settings: Settings | null;
  memory: MemoryData;
  sendMemory: MemorySend;
  usage?: Usage;
  onTheme: (theme: Settings['theme']) => void;
  connection: string;
  inputs?: string[];
  send: (message: Record<string,unknown>) => void;
  models: string[];
  testResult: { ok: boolean; message: string } | null;
  isSaving: boolean;
  onSave: (patch: SettingsPatch) => void;
  onRefreshModels: (patch: SettingsPatch) => void;
  onTest: (patch: SettingsPatch) => void;
  selectedCharacter: 'male' | 'female';
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  packError, jumpStudio, settings, memory, sendMemory, usage, onTheme,
  models, inputs, send, connection,
  testResult,
  isSaving,
  onSave,
  onRefreshModels,
  onTest,
  selectedCharacter,
}) => {
  const [studio,openStudio]=useState(false);
  const [tab, setTab] = useState(jumpStudio?'Character':'Models');
  useEffect(()=>{if(jumpStudio) openStudio(true);},[jumpStudio]);
  useEffect(() => {
    if (tab === 'Voice') send({ type: 'list_microphones' });
  }, [tab, send]);
  const [extra, setExtra] = useState<SettingsPatch>({});
  const [newProfile, setNewProfile] = useState(false);
  const [provider, setProvider] = useState('ollama');
  const [model, setModel] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [ollamaHost, setOllamaHost] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [ttsRate, setTtsRate] = useState('');
  const [clearKey, setClearKey] = useState(false);
  const localSpeakers = React.useRef<Record<string,number>>({aivis:888753760, voicevox:1});
  const [elevenKey, setElevenKey] = useState('');
  const [clearElevenKey, setClearElevenKey] = useState(false);
  const [personalityStyle, setPersonalityStyle] = useState('');
  const [responseLength, setResponseLength] = useState('normal');
  const [library,setLibrary] = useState<Library>({active:-1,cards:[]});
  const [character, setCharacter] = useState<'male' | 'female'>(selectedCharacter);
  const [proactivityLevel, setProactivityLevel] = useState<Settings['proactivity_level']>('off');

  useEffect(() => {
    if (!settings) return;
    setNewProfile(false);
    setExtra({ quiet_start:settings.quiet_start, quiet_end:settings.quiet_end, profile_name: settings.profile_name, memory_model: settings.memory_model, utility_model:settings.utility_model,
      tts_engine:settings.tts_engine, tts_speaker:settings.tts_speaker,
      eleven_female:settings.eleven_female, eleven_male:settings.eleven_male,
      eleven_model:settings.eleven_model, stt_vocabulary:settings.stt_vocabulary,
      local_only:settings.local_only,
      context_turns: settings.context_turns, monthly_budget: settings.monthly_budget,
      price_input: settings.price_input, price_output: settings.price_output,
      stt_review: settings.stt_review, stt_denoise: settings.stt_denoise,
      stt_sensitivity: settings.stt_sensitivity, stt_silence: settings.stt_silence,
      mic_input: settings.mic_input, stt_model: settings.stt_model, stt_language: settings.stt_language,
      tts_language: settings.tts_language,
      mascot_size: settings.mascot_size, motion: settings.motion, theme: settings.theme, desktop_awareness: settings.desktop_awareness });
    setProvider(settings.first_run ? 'openai' : settings.provider);
    setModel(settings.first_run ? '' : settings.model);
    setBaseUrl(settings.base_url ?? '');
    setOllamaHost(settings.ollama_host ?? '');
    setTtsEnabled(settings.tts_enabled);
    setTtsRate(settings.tts_rate ?? '');
    setClearKey(false);
    if (settings.tts_engine==='voicevox' || settings.tts_engine==='aivis')
      localSpeakers.current[settings.tts_engine]=settings.tts_speaker??1;
    setElevenKey('');
    setClearElevenKey(false);
    setLibrary(settings.card_library || {active:-1,cards:[]});
    setPersonalityStyle(settings.personality_style ?? '');
    setResponseLength(settings.response_length || 'normal');
    setApiKey('');
    if (settings.mascot_character) setCharacter(settings.mascot_character);
    if (settings.proactivity_level) setProactivityLevel(settings.proactivity_level);
  }, [settings]);

  const isOpenAI = provider === 'openai';

  const endpointChanged = baseUrl.trim().replace(/\/+$/, '') !== (settings?.base_url ?? '').replace(/\/+$/, '');
  const invalidName = !extra.profile_name?.trim() ||
    (newProfile && settings?.profiles.some(p => p.name === extra.profile_name?.trim()));
  const formValues = () => {
    const patch: SettingsPatch = {
      ...extra,
      provider,
      model: model.trim(),
      base_url: baseUrl.trim(),
      ollama_host: ollamaHost.trim(),
      tts_enabled: ttsEnabled,
      tts_rate: ttsRate.trim(),
      personality_style: personalityStyle.trim(),
      response_length: responseLength,
      mascot_character: character,
      card_library: library,
      proactivity_level: proactivityLevel,
    };
    if (character !== settings?.mascot_character) {
      if (ttsRate === settings?.tts_rate) delete patch.tts_rate;
    }
    if (!model.trim() && tab !== 'Models') {
      // Local preferences can be saved before a chat provider has been set up.
      for (const key of ['profile_name','provider','model','base_url','ollama_host','memory_model','utility_model',
        'price_input','price_output','monthly_budget','context_turns'] as const) delete patch[key];
      return patch;
    }
    if (clearKey || (newProfile && !apiKey.trim())) patch.api_key = null;
    else if (apiKey.trim()) patch.api_key = apiKey.trim();
    return patch;
  };

  if (!settings) return <p className="settings-panel__loading">Connecting to Salieri...</p>;

  const chooseTab = (name: string) => {
    setTab(name);
    document.getElementById('preferences')?.scrollTo(0, 0);
    if (name === 'Memory') sendMemory('get_memories');
  };
  const fields = (key: 'price_input' | 'price_output' | 'monthly_budget', label: string) =>
    <label className="settings-field"><span className="settings-field__label">{label}</span>
      <input type="number" min="0" step="any" onFocus={e=>e.target.select()} className="settings-field__input" value={extra[key] ?? 0}
        onChange={e => setExtra({ ...extra, [key]: Number(e.target.value) })} />
    </label>;
  const changeCharacter = (next: 'female' | 'male') => {
    if(next===character) return;
    setCharacter(next);
    setTtsRate(next === settings.mascot_character ? settings.tts_rate : next === 'male' ? '-10%' : '-5%');
  };
  const chooseAvatar = (next: 'female'|'male') => {
    changeCharacter(next);
    if(library.active>=0) setLibrary({...library,cards:library.cards.map((c,i)=>i===library.active?{...c,avatar:next}:c)});
  };
  return (
    <div className="settings-panel">
      {settings.local_only && <p className="local-banner">Local Only · Model calls and downloads are off.</p>}
      <nav className="preferences-tabs" aria-label="Settings sections">
        {Object.entries(sectionIcons).map(([name, path]) =>
          <button key={name} type="button" aria-pressed={name === tab}
            onClick={() => chooseTab(name)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={path}/>
            </svg>
            {name}
          </button>)}
      </nav>
      {tab === 'Memory' && <MemoryPanel data={memory} send={sendMemory} model={settings.memory_model || settings.model} />}
      <form hidden={tab === 'Memory'} id="preferences" className="settings-form" onSubmit={event => {
        event.preventDefault();
        const patch = formValues();
        if (clearElevenKey) patch.eleven_key = null;
        else if (elevenKey.trim()) patch.eleven_key = elevenKey.trim();
        onSave(patch);
      }}>
        {tab === 'Desktop' && <DesktopSettings values={extra} change={setExtra} connection={connection}/>}
        {tab === 'Models' && <>
        <div className="settings-section">
          {settings.first_run ? <div className="intro">
            <img alt="" src={character==='male'?maleTiny:femaleTiny}/>
            <div><h2>Connect a model</h2><p>Bring your own key or use Ollama on this PC.</p></div>
          </div> : <div className="preferences-heading">
            <h2>Connections</h2>
            {!newProfile && <button type="button" className="settings-link" onClick={() => {
              setNewProfile(true); setApiKey(''); setBaseUrl(''); setProvider('openai'); setModel('');
              setClearKey(false); setExtra({...extra, profile_name: '', memory_model: '', utility_model: '', price_input: 0, price_output: 0, monthly_budget: 0});
            }}>+ New connection</button>}
          </div>}
          {!settings.first_run && <div className="profiles">
            {settings.profiles.map(({name,model: savedModel}) => <div key={name}>
              <button type="button" disabled={isSaving || (name === settings.profile_name && !newProfile)}
                onClick={() => onSave(name === settings.profile_name ? {} : {switch_profile: name})}>
                <span>{name}<small>{savedModel}</small></span>
                <strong>{name === settings.profile_name ? newProfile ? 'Return' : 'Active' : 'Switch'}</strong>
              </button>
              {name !== settings.profile_name && <button type="button" className="forget" disabled={isSaving}
                onClick={() => { if (window.confirm('Remove ' + name + ' and its saved key?')) onSave({remove_profile: name}); }}
                aria-label={'Remove profile ' + name}>×</button>}
            </div>)}
          </div>}
          {!settings.first_run && <p className="connection-note">Profiles share conversation history and memories.</p>}
          <fieldset className="connection-fields" aria-label="Connection details">
          {(newProfile || settings.first_run) && <label className="settings-field">
            <span className="settings-field__label">Profile name</span>
            <input className="settings-field__input" maxLength={40} value={extra.profile_name ?? ''} placeholder="Personal"
              onChange={e => setExtra({...extra, profile_name:e.target.value})} /></label>}
          {newProfile && invalidName && <p className="connection-note">Choose a unique name for the new profile.</p>}
          <label className="settings-field">
            <span className="settings-field__label">Provider</span>
            <select
              className="settings-field__input"
              value={provider}
              onChange={(e) => {
                setProvider(e.target.value);
                setApiKey('');
                setClearKey(false);
                const defaults = settings.model_defaults || {};
                setModel(defaults[e.target.value] || '');
              }}
            >
              <option value="ollama">Ollama (local)</option>
              <option value="openai">OpenAI-compatible API</option>
            </select>
          </label>

          {!isOpenAI && (
            <label className="settings-field">
              <span className="settings-field__label">Ollama host</span>
              <input
                className="settings-field__input"
                value={ollamaHost}
                placeholder="http://localhost:11434"
                onChange={(e) => setOllamaHost(e.target.value)}
                spellCheck={false}
              />
            </label>
          )}

          {isOpenAI && (
            <>
              <label className="settings-field">
                <span className="settings-field__label">Base URL (include /v1 if required)</span>
                <input
                  className="settings-field__input"
                  value={baseUrl}
                  placeholder="https://api.openai.com/v1"
                  onChange={(e) => setBaseUrl(e.target.value)}
                  spellCheck={false}
                />
              </label>
              <label className="settings-field">
                <span className="settings-field__label">
                  API Key
                  {!newProfile && settings.api_key_set && !endpointChanged && (
                    <span className="settings-field__hint">
                      (saved {settings.api_key_hint})
                    </span>
                  )}
                </span>
                <input
                  className="settings-field__input"
                  type="password"
                  value={apiKey}
                  disabled={clearKey}
                  placeholder={!newProfile && settings.api_key_set && !endpointChanged ? 'Leave blank to keep' : 'Paste your API key'}
                  onChange={(e) => setApiKey(e.target.value)}
                  autoComplete="off"
                />
              </label>
              {!newProfile && settings.api_key_set && (endpointChanged
                ? <p className="connection-note">Enter a new key for this endpoint. Saving replaces the old key.</p>
                : <label className="settings-field--row"><input type="checkbox" checked={clearKey}
                    onChange={e => setClearKey(e.target.checked)} /> Remove saved key on save</label>)}
            </>
          )}

          <div className="settings-field">
            <div className="model-heading">
              <label className="settings-field__label" htmlFor="model-id">Model ID</label>
              <button type="button" className="settings-link" onClick={() => onRefreshModels(formValues())}>
                Load models
              </button>
            </div>
            <input id="model-id" className="settings-field__input" list="model-list" required
              value={model} placeholder="Type or choose a model ID" spellCheck={false}
              onChange={e => setModel(e.target.value)} />
            <datalist id="model-list">
              {models.map(m => <option key={m} value={m} />)}
            </datalist>
          </div>
          </fieldset>
        </div>
        <div className="settings-section">
          <h2>Conversation context</h2>
          <label className="settings-field">Clipboard model · optional
            <input className="settings-field__input" value={extra.utility_model || ''} list="model-list"
              placeholder="Use chat model" onChange={e=>setExtra({...extra,utility_model:e.target.value})}/>
            <span className="settings-field__hint">Translation, summaries and explanations use this model on the same connection.</span>
          </label>
          <label className="settings-field"><span className="settings-field__label">Memory model · optional</span>
            <input className="settings-field__input" value={extra.memory_model || ''} list="model-list"
              placeholder="Use chat model for memory drafts" onChange={e=>setExtra({...extra,memory_model:e.target.value})}/></label>
          <label className="settings-field"><span className="settings-field__label">Recent exchanges · {extra.context_turns}</span>
            <input type="range" min="0" max="50" value={extra.context_turns ?? 10}
              onChange={e=>setExtra({...extra,context_turns:Number(e.target.value)})}/>
            <small className="settings-field__hint">Up to ~800 history tokens in chat or ~400 on calls. Relevant memories use up to ~150 more.</small></label>
        </div>
        <div className="settings-section">
          <h2>Usage this month</h2>
          {usage && !newProfile && <div className="usage">
            <strong>{usage.requests} requests · {usage.reported===usage.requests ? "" : "~"}{(usage.input+usage.output).toLocaleString()} tokens</strong>
            <span>{usage.reported || 0} provider-reported · {usage.requests-(usage.reported || 0)} estimated</span>
            <span>{usage.input} in · {usage.output} out{usage.latency != null ? ' · Last reply ' + (usage.latency/1000).toFixed(1) + 's' : ''}</span>
            {usage.last && <span>Last request · {usage.last.input} in · {usage.last.output} out · {usage.last.reported ? 'provider count' : 'estimated'}</span>}
            {usage.last?.parts && <details><summary>Estimated prompt breakdown</summary>
              {Object.entries(usage.last.parts).map(([part,count])=>
                <div key={part}>{part[0].toUpperCase()+part.slice(1)} · ~{count}</div>)}
              <small>Includes approximate formatting. Provider counts may differ.</small>
            </details>}
            {!!(settings.price_input || settings.price_output) && <span>Estimated spend ${usage.cost.toFixed(5)}</span>}
          </div>}
          {isOpenAI && <>
            <p className="connection-note">Enter USD rates per million tokens. Missing counts use text length plus 1,500 tokens per image and apply to future requests. Use your provider for exact billing.</p>
            <div className="two-fields">{fields('price_input','Input rate')}{fields('price_output','Output rate')}</div>
            {fields('monthly_budget','Estimated monthly limit in USD · 0 disables')}
            <p className="connection-note">A request can be paused if the estimated prompt and 1,024 reply tokens would exceed the limit. Requires rates. This is a local estimate per profile.</p>
          </>}
        </div></>}
        {tab === 'Voice' && <div className="settings-section">
          <SectionHeading title="Voice input" jump="Speaking voice" target="speaking-voice"/>
          <div className="settings-field">
            <div className="model-heading">
              <label className="settings-field__label" htmlFor="mic-input">Microphone</label>
              <button className="settings-link" type="button" onClick={() => send({ type: 'list_microphones' })}>Refresh microphones</button>
            </div>
            <select id="mic-input" className="settings-field__input" value={extra.mic_input ?? ''}
              onChange={e => setExtra({...extra, mic_input: e.target.value})}>
              <option value="">Windows default input</option>
              {extra.mic_input && !inputs?.includes(extra.mic_input) &&
                <option value={extra.mic_input}>{extra.mic_input}{inputs ? ' (unavailable)' : ''}</option>}
              {inputs?.map(name => <option key={name}>{name}</option>)}
            </select>
          </div>
          {inputs?.length === 0 && <p className="connection-note">No microphones found. Check your Windows sound settings and refresh.</p>}
          <label className="settings-field">
            <span className="settings-field__label">Spoken language</span>
            <select className="settings-field__input" value={extra.stt_language ?? 'auto'}
              onChange={e => setExtra({...extra, stt_language: e.target.value})}>
              {Object.entries({auto:'Detect automatically', en:'English', id:'Bahasa Indonesia', ja:'Japanese', zh:'Chinese',
                ko:'Korean', es:'Spanish', fr:'French', de:'German', pt:'Portuguese'}).map(([code, name]) =>
                <option key={code} value={code}>{name}</option>)}
            </select>
            <span className="settings-field__hint">For short commands, choose the language you speak most often.</span>
          </label>
          <label className="settings-field">
            <span className="settings-field__label">Whisper model</span>
            <select className="settings-field__input" value={extra.stt_model ?? 'small'}
              onChange={e => setExtra({...extra, stt_model: e.target.value})}>
              <option value="base">Lightweight · base</option>
              <option value="small">Balanced · small</option>
              <option value="medium">Medium</option>
              <option value="large-v3-turbo">Accurate · large-v3-turbo</option>
              <option value="large-v3">Large v3 · slowest on CPU</option>
            </select>
            <span className="settings-field__hint">Each model downloads on first use. Larger models can improve accuracy but use more memory.</span>
          </label>
          <label className="settings-field">Custom vocabulary
            <textarea className="settings-field__input settings-field__textarea" maxLength={320} rows={2}
              value={extra.stt_vocabulary ?? ''} onChange={e=>setExtra({...extra,stt_vocabulary:e.target.value})}/>
            <span className="settings-field__hint">Names and terms to help recognition · up to 320 characters.</span>
          </label>
          <InputTools values={extra} change={setExtra} send={send} />
          <h2 id="speaking-voice" tabIndex={-1}>Speaking voice</h2>
          <label className="settings-field settings-field--row">
            <input
              type="checkbox"
              checked={ttsEnabled}
              onChange={(e) => setTtsEnabled(e.target.checked)}
            />
            <span className="settings-field__label">Voice output</span>
          </label>

          <label className="settings-field">Speech engine
            <select className="settings-field__input" value={extra.tts_engine || 'puff'}
              onChange={e=>{
                if(extra.tts_engine==='voicevox'||extra.tts_engine==='aivis')
                  localSpeakers.current[extra.tts_engine]=extra.tts_speaker??1;
                setExtra({...extra,tts_engine:e.target.value as Settings['tts_engine'],
                  tts_speaker:localSpeakers.current[e.target.value]??extra.tts_speaker});
              }}>
              <option value="puff">Puff · character chatter</option>
              <option value="bundled">Supertonic · spoken replies</option>
              <option value="qwen">Qwen3 · enhanced offline</option>
              <option value="elevenlabs">ElevenLabs · cloud, opt in</option>
              <option value="voicevox">VOICEVOX · local</option>
              <option value="aivis">AivisSpeech · local</option>
            </select>
          </label>
          {(extra.tts_engine==='voicevox' || extra.tts_engine==='aivis') && <SpeakerPicker
            key={extra.tts_engine} engine={extra.tts_engine} selected={extra.tts_speaker??1}
            send={send} choose={tts_speaker=>setExtra(v=>({...v,tts_speaker}))}/>}
          <EnhancedVoiceSettings send={send} values={extra} change={setExtra}
            localOnly={!!settings.local_only || !!extra.local_only} keySet={!!settings.eleven_key_set}
            elevenKey={elevenKey} setElevenKey={setElevenKey} clearKey={clearElevenKey} setClearKey={setClearElevenKey}/>
          <VoicePreview key={extra.tts_engine} send={send} character={settings.pack_id && settings.pack_voice && settings.mascot_character===character ? settings.pack_voice==='F4'?'female':'male' : character} values={{...extra,tts_rate:ttsRate,local_only:!!settings.local_only || !!extra.local_only,
            eleven_key_set:settings.eleven_key_set,eleven_key:clearElevenKey?null:elevenKey.trim()||undefined}}/>
          {extra.tts_engine==='puff' && <p className="connection-note">Use Read aloud on a message to hear the words.</p>}
          {(extra.tts_engine!=='voicevox' && extra.tts_engine!=='aivis') && <label className="settings-field">
            <span className="settings-field__label">{extra.tts_engine==='puff'?'Read aloud language':'Spoken language'}</span>
            <select className="settings-field__input" value={extra.tts_language ?? 'en'}
              onChange={e=>setExtra({...extra,tts_language:e.target.value as Settings['tts_language']})}>
              <option value="en">English</option>
              <option value="id">Bahasa Indonesia</option>
            </select>
          </label>}
          <label className="settings-field">{extra.tts_engine==='puff'?'Read aloud speed':'Speed'} · {ttsRate}
            <input type="range" value={parseInt(ttsRate) || 0} min="-30" max="75" step="5"
              onChange={e=>setTtsRate((Number(e.target.value)>=0?'+':'')+e.target.value+'%')}/></label>
          <p className="connection-note">Your mic stays local. {settings.local_only?'Local Only is on.':'Only requests that need a chat model go to your chat provider.'}</p>
        </div>}

        {tab === 'Character' && <>
        <div className="settings-section">
          <SectionHeading title="Character" jump="Appearance" target="character-appearance"/>
          <div className="character-selector">
            <button type="button"
              className={'character-option' + (character === 'male' ? ' character-option--selected' : '')}
              aria-pressed={character === 'male'}
              onClick={() => chooseAvatar('male')}
            >
              <img src={maleTiny} alt="Male mascot" className="character-option__image" />
              <span className="character-option__label">Male</span>
            </button>
            <button type="button"
              className={'character-option' + (character === 'female' ? ' character-option--selected' : '')}
              aria-pressed={character === 'female'}
              onClick={() => chooseAvatar('female')}
            >
              <img src={femaleTiny} alt="Female mascot" className="character-option__image" />
              <span className="character-option__label">Female</span>
            </button>
          </div>
          <span className="settings-field__hint">
            {library.active>=0 ? 'The character sets this card’s default voice.'
              : character==='female' ? 'Quietly caring, curious and dry-witted.' : 'Precise, reserved and deadpan.'}
          </span>
        </div>

        <div className="settings-section">
          <CharacterCards value={library} avatar={character} base={settings.builtin_cards?.[character]}
            change={(value,avatar)=>{setLibrary(value);changeCharacter(avatar);}}
            send={send} length={responseLength} style={personalityStyle}/>
        </div>
        <div className="settings-section">
          <h2>Character pack</h2>
          <span className="settings-field__hint">{packError || 'Pack artwork and reactions stay on this device.'}</span>
          <div className="studio-launch">
            <button type="button" disabled={isSaving} className="pack-launch" onClick={()=>openStudio(true)}>Character studio</button>
            {settings.pack_id && <button type="button" disabled={isSaving} className="pack-launch" onClick={()=>onSave({...formValues(),pack_id:'',pack_voice:''})}>Restore built-in art and voice</button>}
          </div>
        </div>
        <div className="settings-section">
          <h2 id="character-appearance"  tabIndex={-1}>Appearance</h2>
          <label className="settings-field">Desktop size · {extra.mascot_size} px
            <input type="range" min="120" max="300" step="4" value={extra.mascot_size ?? 184}
              onChange={e=>setExtra({...extra,mascot_size:Number(e.target.value)})}/></label>
          <TinyPreview key={character} character={character} motion={extra.motion}/>
          <label className="settings-field">Movement
            <select className="settings-field__input" value={extra.motion}
              onChange={e=>setExtra({...extra,motion:e.target.value as Settings['motion']})}>
              <option value="full">Expressive · follows your cursor</option>
              <option value="calm">Idle poses · no cursor tracking</option>
              <option value="still">Still · expressions only</option>
            </select>
          </label>
          {settings.pack_id && <span className="settings-field__hint">Your active pack overrides these colors.</span>}
          <div className="swatches">{(['forest','paper','twilight','character'] as const).map(t =>
            <button key={t} type="button" data-palette={t} aria-pressed={t===extra.theme}
              onClick={()=>{setExtra({...extra,theme:t});onTheme(t);}}>{t==='character'?'Match':t[0].toUpperCase()+t.slice(1)}</button>)}</div>
        </div>
        <div className="settings-section">
          <h2>Personality</h2>
          <label className="settings-field">
            <span className="settings-field__label">Response length</span>
            <select
              className="settings-field__input"
              value={responseLength}
              onChange={(e) => setResponseLength(e.target.value)}
            >
              <option value="concise">Concise</option>
              <option value="normal">Normal</option>
              <option value="detailed">Detailed</option>
            </select>
          </label>

          <label className="settings-field">
            <span className="settings-field__label">Style notes</span>
            <textarea
              className="settings-field__input settings-field__textarea"
              value={personalityStyle}
              placeholder="Optional tone tweaks, topics to favor, quirks..."
              onChange={(e) => setPersonalityStyle(e.target.value)}
              rows={3}
            />
          </label>
        </div>

        <div className="settings-section">
          <h2>Behavior</h2>
          <label className="settings-field">
            <span className="settings-field__label">Proactivity</span>
            <select
              className="settings-field__input"
              value={proactivityLevel}
              onChange={(e) => setProactivityLevel(e.target.value as Settings['proactivity_level'])}
            >
              <option value="off">Off (never initiate)</option>
              <option value="low">Low (greetings only)</option>
              <option value="medium">Medium (greetings + break reminders)</option>
              <option value="high">High (all + context reactions)</option>
            </select>
            <span className="settings-field__hint">
              Controls whether Salieri initiates conversation on its own
            </span>
          </label>
          <label className="settings-field settings-field--row"><input type="checkbox" checked={!!extra.desktop_awareness}
            onChange={e => setExtra({...extra,desktop_awareness:e.target.checked})} /> Desktop awareness</label>
          <p className="settings-field__hint">Use app category, idle time, presentation and playback state locally to adjust reactions and quiet check-ins. No screenshots or window titles.</p>
        </div></>}
        </form>
        {tab !== 'Memory' && <footer className="settings-footer">
        {testResult && (
          <p role="status" className={'settings-result ' + (testResult.ok ? 'settings-result--ok' : 'settings-result--fail')}>
            {testResult.message}
          </p>
        )}

        {tab === 'Models' && <p className="connection-note" id="test-connection-note">Test sends a short prompt to the selected provider. API charges may apply.</p>}
        <div className="settings-actions">
          {tab === 'Models' && <button type="button" aria-describedby="test-connection-note" className="settings-btn" onClick={() => onTest(formValues())} disabled={isSaving || !model.trim() || invalidName}>
            Test
          </button>}
          <button form="preferences" type="submit" className="settings-btn settings-btn--primary" disabled={isSaving || (tab === 'Models' && !model.trim()) || invalidName}>
            {isSaving ? 'Saving...' : 'Save'}
          </button>
        </div>
        </footer>}
        {studio && <PackStudio activeId={settings.pack_id} saving={isSaving} result={testResult} avatar={character} library={library} close={()=>openStudio(false)}
          save={patch=>onSave({...formValues(),...patch})}/>}
    </div>
  );
};
