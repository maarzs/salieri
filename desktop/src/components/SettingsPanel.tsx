import React, { useEffect, useState } from 'react';
import { Settings, SettingsPatch } from '../types';

import maleNeutral from '../assets/mascots/male/neutral.png';
import femaleNeutral from '../assets/mascots/female/neutral.png';

const VOICE_OPTIONS: { id: string; label: string }[] = [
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
  models: string[];
  testResult: { ok: boolean; message: string } | null;
  isSaving: boolean;
  onSave: (patch: SettingsPatch) => void;
  onRefreshModels: (patch: SettingsPatch) => void;
  onTest: (patch: SettingsPatch) => void;
  selectedCharacter: 'male' | 'female';
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  models,
  testResult,
  isSaving,
  onSave,
  onRefreshModels,
  onTest,
  selectedCharacter,
}) => {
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
  const [character, setCharacter] = useState<'male' | 'female'>(selectedCharacter);
  const [proactivityLevel, setProactivityLevel] = useState<Settings['proactivity_level']>('off');

  useEffect(() => {
    if (!settings) return;
    setProvider(settings.first_run ? 'openai' : settings.provider);
    setModel(settings.first_run ? '' : settings.model);
    setBaseUrl(settings.base_url ?? '');
    setOllamaHost(settings.ollama_host ?? '');
    setTtsEnabled(settings.tts_enabled);
    setTtsVoice(settings.tts_voice ?? '');
    setTtsRate(settings.tts_rate ?? '');
    setClearKey(false);
    setPersonalityStyle(settings.personality_style ?? '');
    setResponseLength(settings.response_length || 'normal');
    setApiKey('');
    if (settings.mascot_character) setCharacter(settings.mascot_character);
    if (settings.proactivity_level) setProactivityLevel(settings.proactivity_level);
  }, [settings]);

  const isOpenAI = provider === 'openai';

  const endpointChanged = baseUrl.trim().replace(/\/+$/, '') !== (settings?.base_url ?? '').replace(/\/+$/, '');
  const formValues = () => {
    const patch: SettingsPatch = {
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
      proactivity_level: proactivityLevel,
    };
    if (character !== settings?.mascot_character) {
      delete patch.tts_voice;
      delete patch.tts_rate;
    }
    if (clearKey) patch.api_key = null;
    else if (apiKey.trim()) patch.api_key = apiKey.trim();
    return patch;
  };

  if (!settings) return <p className="settings-panel__loading">Connecting to Salieri...</p>;

  return (
    <div className="settings-panel">
      <form id="preferences" className="settings-form" onSubmit={(event) => { event.preventDefault(); onSave(formValues()); }}>
        <div className="settings-section">
          <h2 className="connection-title">Connect a model</h2>
          <p className="connection-note">Use an API key or connect to Ollama. Test sends a short prompt using these settings.</p>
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
                  {settings.api_key_set && !endpointChanged && (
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
                  placeholder={settings.api_key_set && !endpointChanged ? 'Leave blank to keep' : 'Paste your API key'}
                  onChange={(e) => setApiKey(e.target.value)}
                  autoComplete="off"
                />
              </label>
              {settings.api_key_set && (endpointChanged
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
        </div>

        <div className="settings-section">
          <span className="settings-section__title">Voice</span>
          <label className="settings-field settings-field--row">
            <input
              type="checkbox"
              checked={ttsEnabled}
              onChange={(e) => setTtsEnabled(e.target.checked)}
            />
            <span className="settings-field__label">Voice output (TTS)</span>
          </label>

          <label className="settings-field">
            <span className="settings-field__label">Voice</span>
            <select
              className="settings-field__input"
              value={ttsVoice}
              onChange={(e) => setTtsVoice(e.target.value)}
              disabled={!ttsEnabled}
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>{v.label}</option>
              ))}
            </select>
            <span className="settings-field__hint">
              Voice output sends reply text to Microsoft Edge TTS.
            </span>
          </label>

          <label className="settings-field">
            <span className="settings-field__label">Rate</span>
            <input
              className="settings-field__input"
              value={ttsRate}
              placeholder="+10%"
              onChange={(e) => setTtsRate(e.target.value)}
              disabled={!ttsEnabled}
              spellCheck={false}
            />
          </label>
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
        </div>

        <div className="settings-section">
          <span className="settings-section__title">Character</span>
          <div className="character-selector">
            <button type="button"
              className={'character-option' + (character === 'male' ? ' character-option--selected' : '')}
              onClick={() => setCharacter('male')}
            >
              <img src={maleNeutral} alt="Male mascot" className="character-option__image" />
              <span className="character-option__label">Male</span>
            </button>
            <button type="button"
              className={'character-option' + (character === 'female' ? ' character-option--selected' : '')}
              onClick={() => setCharacter('female')}
            >
              <img src={femaleNeutral} alt="Female mascot" className="character-option__image" />
              <span className="character-option__label">Female</span>
            </button>
          </div>
          <span className="settings-field__hint">
            {character === 'female'
              ? 'Gloomy, sharp-tongued assistant \u2014 hides concern behind criticism. Softer neural voice.'
              : 'Machine-like anti-hero \u2014 cold, clipped, mechanical. Addresses you as Master. Low, flat neural voice.'}
            {' '}Switching character also changes personality, voice, and emotion style.
          </span>
        </div>

        </form>
        <footer className="settings-footer">
        {testResult && (
          <p className={'settings-result ' + (testResult.ok ? 'settings-result--ok' : 'settings-result--fail')}>
            {testResult.message}
          </p>
        )}

        <div className="settings-actions">
          <button type="button" className="settings-btn" onClick={() => onTest(formValues())} disabled={isSaving || !model.trim()}>
            Test
          </button>
          <button form="preferences" type="submit" className="settings-btn settings-btn--primary" disabled={isSaving || !model.trim()}>
            {isSaving ? 'Saving...' : 'Save'}
          </button>
        </div>
        </footer>
    </div>
  );
};
