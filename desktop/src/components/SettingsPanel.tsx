import { CharacterCards } from './CharacterCards';
import type { Library } from '../utils/cards';
import {DesktopSettings} from './DesktopSettings';
import React, { useEffect, useState } from 'react';
import { InputTools, VoicePreview } from './VoiceSettings';
import { Settings, SettingsPatch } from '../types';

import { MemoryPanel, type MemoryData, type MemorySend } from './MemoryPanel';
import type { Usage } from '../types';
import maleNeutral from '../assets/mascots/male/neutral.png';
import femaleNeutral from '../assets/mascots/female/neutral.png';

const VOICE_OPTIONS: { id: string; label: string }[] = [
  { id: 'id-ID-GadisNeural', label: 'Gadis — Indonesian female' },
  { id: 'id-ID-ArdiNeural', label: 'Ardi — Indonesian male' },
  { id: 'en-US-AriaNeural', label: 'Aria \u2014 US female (default)' },
  { id: 'en-US-AvaNeural', label: 'Ava \u2014 US female' },
  { id: 'en-US-JennyNeural', label: 'Jenny \u2014 US female' },
  { id: 'en-US-MichelleNeural', label: 'Michelle \u2014 US female' },
  { id: 'en-US-GuyNeural', label: 'Guy \u2014 US male' },
  { id: 'en-US-ChristopherNeural', label: 'Christopher \u2014 US male' },
  { id: 'en-US-EricNeural', label: 'Eric \u2014 US male' },
  { id: 'en-GB-SoniaNeural', label: 'Sonia \u2014 British female' },
  { id: 'en-GB-RyanNeural', label: 'Ryan \u2014 British male' },
  { id: 'en-AU-NatashaNeural', label: 'Natasha \u2014 Australian female' },
  { id: 'en-AU-WilliamNeural', label: 'William \u2014 Australian male' },
  { id: 'en-CA-ClaraNeural', label: 'Clara \u2014 Canadian female' },
  { id: 'en-IN-NeerjaNeural', label: 'Neerja \u2014 Indian female' },
];

interface SettingsPanelProps {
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
  settings, memory, sendMemory, usage, onTheme,
  models, inputs, send, connection,
  testResult,
  isSaving,
  onSave,
  onRefreshModels,
  onTest,
  selectedCharacter,
}) => {
  const [tab, setTab] = useState('Models');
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
  const [ttsVoice, setTtsVoice] = useState('');
  const [ttsRate, setTtsRate] = useState('');
  const [clearKey, setClearKey] = useState(false);
  const [personalityStyle, setPersonalityStyle] = useState('');
  const [responseLength, setResponseLength] = useState('normal');
  const [library,setLibrary] = useState<Library>({active:-1,cards:[]});
  const [character, setCharacter] = useState<'male' | 'female'>(selectedCharacter);
  const [proactivityLevel, setProactivityLevel] = useState<Settings['proactivity_level']>('off');

  useEffect(() => {
    if (!settings) return;
    setNewProfile(false);
    setExtra({ quiet_start:settings.quiet_start, quiet_end:settings.quiet_end, profile_name: settings.profile_name, memory_model: settings.memory_model,
      context_turns: settings.context_turns, monthly_budget: settings.monthly_budget,
      price_input: settings.price_input, price_output: settings.price_output,
      stt_review: settings.stt_review, stt_denoise: settings.stt_denoise,
      stt_sensitivity: settings.stt_sensitivity, stt_silence: settings.stt_silence,
      mic_input: settings.mic_input, stt_model: settings.stt_model, stt_language: settings.stt_language,
      tts_pitch: settings.tts_pitch, tts_engine: settings.tts_engine,
      mascot_size: settings.mascot_size, motion: settings.motion, theme: settings.theme, desktop_awareness: settings.desktop_awareness });
    setProvider(settings.first_run ? 'openai' : settings.provider);
    setModel(settings.first_run ? '' : settings.model);
    setBaseUrl(settings.base_url ?? '');
    setOllamaHost(settings.ollama_host ?? '');
    setTtsEnabled(settings.tts_enabled);
    setTtsVoice(settings.tts_voice ?? '');
    setTtsRate(settings.tts_rate ?? '');
    setClearKey(false);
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
      tts_voice: ttsVoice.trim(),
      tts_rate: ttsRate.trim(),
      personality_style: personalityStyle.trim(),
      response_length: responseLength,
      mascot_character: character,
      card_library: library,
      proactivity_level: proactivityLevel,
    };
    if (character !== settings?.mascot_character) {
      if (ttsVoice === settings?.tts_voice) delete patch.tts_voice;
      if (ttsRate === settings?.tts_rate) delete patch.tts_rate;
    }
    if (!model.trim() && tab !== 'Models') {
      // Local preferences can be saved before a chat provider has been set up.
      for (const key of ['profile_name','provider','model','base_url','ollama_host','memory_model',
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
  const languages = [...new Set(VOICE_OPTIONS.map(v=>v.id.slice(0,5)))];
  const fields = (key: 'price_input' | 'price_output' | 'monthly_budget', label: string) =>
    <label className="settings-field"><span className="settings-field__label">{label}</span>
      <input type="number" min="0" step="any" onFocus={e=>e.target.select()} className="settings-field__input" value={extra[key] ?? 0}
        onChange={e => setExtra({ ...extra, [key]: Number(e.target.value) })} />
    </label>;
  const changeCharacter = (next: 'female' | 'male') => {
    if(next===character) return;
    setCharacter(next);
    setTtsRate(next === settings.mascot_character ? settings.tts_rate : next === 'male' ? '-10%' : '-5%');
    if (next !== settings.mascot_character) {
      setTtsVoice(next === 'male' ? 'en-US-GuyNeural' : 'en-US-AriaNeural');
    } else setTtsVoice(settings.tts_voice);
  };
  const chooseAvatar = (next: 'female'|'male') => {
    changeCharacter(next);
    if(library.active>=0) setLibrary({...library,cards:library.cards.map((c,i)=>i===library.active?{...c,avatar:next}:c)});
  };
  return (
    <div className="settings-panel">
      {settings.local_only && <p className="local-banner">Local Only · model calls and downloads are off. Speech uses an installed voice. Change this in Actions.</p>}
      <nav className="preferences-tabs" aria-label="Settings sections">
        {['Models', 'Character', 'Voice', 'Memory', 'Desktop'].map(name =>
          <button key={name} type="button" aria-pressed={name === tab}
            onClick={() => chooseTab(name)}>{name}</button>)}
      </nav>
      {tab === 'Memory' && <MemoryPanel data={memory} send={sendMemory} model={settings.memory_model || settings.model} />}
      <form hidden={tab === 'Memory'} id="preferences" className="settings-form" onSubmit={(event) => { event.preventDefault(); onSave(formValues()); }}>
        {tab === 'Desktop' && <DesktopSettings values={extra} change={setExtra} connection={connection}/>}
        {tab === 'Models' && <>
        <div className="settings-section">
          {settings.first_run && <div className="intro"><img alt="" src={character==='male'?maleNeutral:femaleNeutral}/><div><strong>Salieri</strong><p>Bring your own key or use Ollama on this PC.</p></div></div>}
          <h2>{settings.first_run ? 'Connect a model' : 'Connections'}</h2>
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
          {!settings.first_run && !newProfile && <button type="button" className="settings-link" onClick={() => {
            setNewProfile(true); setApiKey(''); setBaseUrl(''); setProvider('openai'); setModel('');
            setClearKey(false); setExtra({...extra, profile_name: '', memory_model: '', price_input: 0, price_output: 0, monthly_budget: 0});
          }}>+ New connection</button>}
          {(newProfile || settings.first_run) && <label className="settings-field">
            <span className="settings-field__label">Profile name</span>
            <input className="settings-field__input" maxLength={40} value={extra.profile_name ?? ''} placeholder="Personal"
              onChange={e => setExtra({...extra, profile_name:e.target.value})} /></label>}
          {newProfile && invalidName && <p className="connection-note">Choose a unique name for the new profile.</p>}
          <p className="connection-note">Profiles share conversation history and memories. Test sends a short prompt to the selected provider. API charges may apply.</p>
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
          <h2>Voice input</h2>
          <label className="settings-field">
            <span className="settings-field__label">Microphone</span>
            <select className="settings-field__input" value={extra.mic_input ?? ''}
              onChange={e => setExtra({...extra, mic_input: e.target.value})}>
              <option value="">Windows default input</option>
              {extra.mic_input && !inputs?.includes(extra.mic_input) &&
                <option value={extra.mic_input}>{extra.mic_input}{inputs ? ' (unavailable)' : ''}</option>}
              {inputs?.map(name => <option key={name}>{name}</option>)}
            </select>
          </label>
          <button className="settings-link" type="button" onClick={() => send({ type: 'list_microphones' })}>Refresh microphones</button>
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
              <option value="base">Base · lightweight</option>
              <option value="small">Small · default</option>
              <option value="medium">Medium</option>
              <option value="large-v3-turbo">Large v3 Turbo</option>
              <option value="large-v3">Large v3 · slowest on CPU</option>
            </select>
            <span className="settings-field__hint">Each model downloads on first use. Larger models can improve accuracy but use more memory.</span>
          </label>
          <InputTools values={extra} change={setExtra} send={send} />
          <h2>Speaking voice</h2>
          <label className="settings-field settings-field--row">
            <input
              type="checkbox"
              checked={ttsEnabled}
              onChange={(e) => setTtsEnabled(e.target.checked)}
            />
            <span className="settings-field__label">Voice output (TTS)</span>
          </label>

          <label className="settings-field"><span className="settings-field__label">Speech engine</span>
            <select className="settings-field__input" value={extra.tts_engine}
              onChange={e=>setExtra({...extra,tts_engine:e.target.value as Settings['tts_engine']})}>
              <option value="edge">Microsoft Edge · online</option>
              <option value="local">Installed voice · offline</option>
            </select></label>
          <label className="settings-field">
            <span className="settings-field__label">{extra.tts_engine === 'local' ? 'Installed voice language' : 'Voice'}</span>
            {extra.tts_engine === 'local' ? <select className="settings-field__input" value={ttsVoice.slice(0,5)}
              onChange={e=>setTtsVoice(VOICE_OPTIONS.find(v=>v.id.startsWith(e.target.value))!.id)}>
              {languages.map(lang=><option key={lang} value={lang}>{lang}</option>)}
            </select> : <select className="settings-field__input" value={ttsVoice} onChange={e=>setTtsVoice(e.target.value)}>
              {VOICE_OPTIONS.map(v=><option key={v.id} value={v.id}>{v.label}</option>)}
            </select>}
            <span className="settings-field__hint">{extra.tts_engine === 'local'
              ? 'Uses an installed voice for this language. If unavailable, the reply stays in text.'
              : 'Spoken reply text is sent to Microsoft Edge TTS.'}</span></label>
          <label className="settings-field">Speed · {ttsRate}
            <input type="range" value={parseInt(ttsRate) || 0} min="-50" max="75" step="5"
              onChange={e=>setTtsRate((Number(e.target.value)>=0?'+':'')+e.target.value+'%')}/></label>
          <label className="settings-field">Pitch · {extra.tts_pitch}
            <input type="range" value={parseInt(extra.tts_pitch || '0')} min="-50" max="50" step="5"
              onChange={e=>setExtra({...extra,tts_pitch:(Number(e.target.value)>=0?'+':'')+e.target.value+'Hz'})}/></label>
          <VoicePreview send={send} values={{...extra,tts_voice:ttsVoice,tts_rate:ttsRate}}/>
          <p className="connection-note">Hold Ctrl + Space in Salieri to talk. Release to transcribe locally. Chat transcripts go to your provider.</p>
        </div>}

        {tab === 'Character' && <>
        <div className="settings-section">
          <span className="settings-section__title">Character</span>
          <div className="character-selector">
            <button type="button"
              className={'character-option' + (character === 'male' ? ' character-option--selected' : '')}
              onClick={() => chooseAvatar('male')}
            >
              <img src={maleNeutral} alt="Male mascot" className="character-option__image" />
              <span className="character-option__label">Male</span>
            </button>
            <button type="button"
              className={'character-option' + (character === 'female' ? ' character-option--selected' : '')}
              onClick={() => chooseAvatar('female')}
            >
              <img src={femaleNeutral} alt="Female mascot" className="character-option__image" />
              <span className="character-option__label">Female</span>
            </button>
          </div>
          <span className="settings-field__hint">
            {library.active>=0 ? 'Choose the animated mascot and default voice for this card.'
              : character==='female' ? 'Quietly caring, curious and dry-witted.' : 'Precise, reserved and deadpan.'}
          </span>
        </div>

        <div className="settings-section">
          <CharacterCards value={library} avatar={character} base={settings.builtin_cards?.[character]}
            change={(value,avatar)=>{setLibrary(value);changeCharacter(avatar);}}
            send={send} length={responseLength} style={personalityStyle}/>
        </div>
        <div className="settings-section">
          <h2>Appearance</h2>
          <label className="settings-field">Desktop size · {extra.mascot_size} px
            <input type="range" min="120" max="300" step="4" value={extra.mascot_size ?? 184}
              onChange={e=>setExtra({...extra,mascot_size:Number(e.target.value)})}/></label>
          <label className="settings-field">Movement
            <select className="settings-field__input" value={extra.motion}
              onChange={e=>setExtra({...extra,motion:e.target.value as Settings['motion']})}>
              <option value="full">Expressive · follows your cursor</option>
              <option value="calm">Idle poses · no cursor tracking</option>
              <option value="still">Still · expressions only</option>
            </select>
          </label>
          <div className="swatches">{(['forest','paper','twilight','character'] as const).map(t =>
            <button key={t} type="button" data-palette={t} aria-pressed={t===extra.theme}
              onClick={()=>{setExtra({...extra,theme:t});onTheme(t);}}>{t==='character'?'Match':t[0].toUpperCase()+t.slice(1)}</button>)}</div>
        </div>
        <div className="settings-section">
          <span className="settings-section__title">Personality</span>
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
          <span className="settings-section__title">Behavior</span>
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
          <p className={'settings-result ' + (testResult.ok ? 'settings-result--ok' : 'settings-result--fail')}>
            {testResult.message}
          </p>
        )}

        <div className="settings-actions">
          {tab === 'Models' && <button type="button" className="settings-btn" onClick={() => onTest(formValues())} disabled={isSaving || !model.trim() || invalidName}>
            Test
          </button>}
          <button form="preferences" type="submit" className="settings-btn settings-btn--primary" disabled={isSaving || (tab === 'Models' && !model.trim()) || invalidName}>
            {isSaving ? 'Saving...' : 'Save'}
          </button>
        </div>
        </footer>}
    </div>
  );
};
