import type { Card, Library } from './utils/cards';
export type FollowUp = { token: string; ttl: number; items: {label: string; reply: string}[] };

export interface Message {
  localMiss?: boolean;
  alertId?: number;
  followup?: FollowUp & {expires: number};
  source?: 'ai' | 'local' | 'assisted';
  image?: string;
  failed?: boolean;
  id: string;
  role: 'user' | 'salieri' | 'system';
  content: string;
  timestamp: number;
}

export type AppStatus =
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'idle'
  | 'thinking'
  | 'speaking'
  | 'working'
  | 'transcribing'
  | 'sleeping'
  | 'listening'
  | 'error';

export type PerformanceKind = 'sing'|'hum'|'dance'|'music'|'violin'|'music_box'|'joke'|'tired'|'bow'|'spin';
export interface WSMessage {
  local_miss?: boolean;
  show?: PerformanceKind|'stop'|'closer'|'away';
  followup?: FollowUp;
  source?: 'ai' | 'local' | 'assisted';
  failed?: boolean;
  type: string;
  content?: string;
  emotion?: string;
  streamId?: string;
  audio?: string;
  puff?: {text:string;male:boolean};
  segment?: boolean;
  timings?: [number, number, 'closed'|'wide'|'round'|'open'][];
  memories?: Fact[];
  mood?: string;
  usage?: Usage;
  audio_unavailable?: boolean;
  voice_turn?: string;
  level?: number;
  message?: string;
  status?: string;
  // Inbound `settings` frames carry the full resolved config; outbound
  // `update_settings` frames carry only the fields being changed.
  settings?: Settings | SettingsPatch;
  models?: string[];
  inputs?: string[];
  saved?: boolean;
  ok?: boolean;
  history?: HistoryEntry[];
  removed?: number;
  limit?: number;
  reminder?: { alert_id?: number; kind?: string; id: number; message: string; time: number };
}

/** One persisted exchange, as returned by the `load_history` endpoint. */
export interface HistoryEntry {
  source?: 'ai' | 'local' | 'assisted';
  id: number;
  user_message: string;
  response: string;
  emotion: string;
  timestamp: number;
}

/** One installable backend capability, as reported by the main process. */
export interface FeatureModule {
  id: string;
  label: string;
  description: string;
  packages: string[];
  core?: boolean;
  installed: boolean;
}

/** LLM configuration as returned by the backend. The API key is never sent
 *  back to the renderer — only whether one is set, plus a last-4 hint. */
export interface Settings {
  first_run: boolean;
  profile_name: string;
  profiles: { name: string; model: string }[];
  mascot_size: number;
  motion: 'full' | 'calm' | 'still';
  theme: 'forest' | 'paper' | 'twilight' | 'character';
  local_only: boolean;
  quiet_start: string;
  quiet_end: string;
  sleep_until: number;
  stt_review: boolean;
  stt_denoise: boolean;
  stt_sensitivity: number;
  stt_silence: number;
  mic_input: string;
  stt_model: string;
  stt_language: string;
  tts_language: 'en' | 'id';
  memory_model: string;
  utility_model?: string;
  pack_id?: string;
  pack_voice?: string;
  tts_engine?: 'puff'|'bundled'|'qwen'|'elevenlabs'|'voicevox'|'aivis';
  eleven_key_set?: boolean;
  eleven_female?: string;
  eleven_male?: string;
  eleven_model?: 'eleven_flash_v2_5'|'eleven_v3';
  stt_vocabulary?: string;
  tts_speaker?: number;
  context_turns: number;
  price_input: number;
  price_output: number;
  monthly_budget: number;
  desktop_awareness: boolean;
  usage?: Usage;
  provider: 'ollama' | 'openai';
  model: string;
  base_url: string;
  ollama_host: string;
  tts_enabled: boolean;
  tts_voice: string;
  tts_rate: string;
  personality_name: string;
  card_library?: Library;
  builtin_cards?: Record<'male'|'female',Card>;
  personality_style: string;
  response_length: 'concise' | 'normal' | 'detailed' | string;
  api_key_set: boolean;
  api_key_hint: string;
  model_defaults: Record<string, string>;
  settings_path: string;
  mascot_character: 'male' | 'female';
  proactivity_level: 'off' | 'low' | 'medium' | 'high';
}

/** Partial update sent to the backend. Omit api_key to keep the stored one. */
export type Fact = { id: number; content: string; category: string };
export type Usage = { month: string; input: number; output: number; cost: number; requests: number; latency?: number; reported?:number; last?: { input:number; output:number; reported:boolean; parts?: Record<"character"|"history"|"memory"|"message"|"other",number> } | null };
export type SettingsPatch = Partial<Omit<Settings, 'provider'> & {
  provider: string;
  switch_profile: string;
  remove_profile: string;
  api_key: string | null;
  eleven_key: string | null;
  mascot_character: 'male' | 'female';
  proactivity_level: 'off' | 'low' | 'medium' | 'high';
}>;
