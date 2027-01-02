# Current Architecture

**Version**: 0.3.1 | **Audited**: 2026-08-28

## High-Level Overview

```
┌─────────────────────────────────────────────────────┐
│                    Electron v31                     │
│  ┌──────────────┐  ┌───────────────────────────┐   │
│  │ Main Process │  │     Renderer (React 18)    │   │
│  │  main.ts     │  │  ┌─────────────────────┐   │   │
│  │  - Tray icon │  │  │ Compact mode        │   │   │
│  │  - Window    │  │  │  Mascot (PNG sprite) │   │   │
│  │  - Backend   │  │  │  SpeechBubble        │   │   │
│  │    lifecycle  │  │  │  CompactInput        │   │   │
│  │  - IPC bridge│  │  │ Expanded mode       │   │   │
│  │  - Global    │  │  │  ChatArea, InputArea │   │   │
│  │    shortcut   │  │  │  VoiceCall           │   │   │
│  │  - Feature   │  │  │  SettingsPanel        │   │   │
│  │    installer  │  │  └─────────────────────┘   │   │
│  └──────┬───────┘  └───────────┬─────────────────┘   │
│         │                      │                     │
│         │   IPC (context       │  WebSocket           │
│         │   bridge)            │  ws://localhost:9876 │
│         └──────────────────────┘                     │
│                      │                               │
│  ┌───────────────────┴───────────────────────────┐   │
│  │         Python Backend (subprocess)           │   │
│  │                  server.py                    │   │
│  │  ┌─────────┐ ┌──────────┐ ┌───────────────┐  │   │
│  │  │ LLM     │ │ Memory   │ │ Personality   │  │   │
│  │  │ llm.py  │ │memory.py │ │personality.py │  │   │
│  │  │ Ollama/ │ │ SQLite + │ │ 2 characters  │  │   │
│  │  │ OpenAI  │ │ vectors  │ │ emotion detect│  │   │
│  │  ├─────────┤ ├──────────┤ ├───────────────┤  │   │
│  │  │ TTS     │ │ Settings │ │ Reminders     │  │   │
│  │  │ tts.py  │ │settings. │ │ tools/        │  │   │
│  │  │ONNX TTS │ │   py     │ │reminders.py   │  │   │
│  │  ├─────────┤ └──────────┘ └───────────────┘  │   │
│  │  │ STT     │                                  │   │
│  │  │ stt.py  │  faster-whisper + pyaudio        │   │
│  │  └─────────┘                                  │   │
│  └───────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────┘
```

## Data Flow — Chat Message

```
User types message
  → React App.tsx → sendMessage({type:'chat', content:...})
    → WebSocket → Python server.py handler()
      → parse_reminder_intent() — if match, short-circuit
      → memory.extract_facts(content) — persist user facts
      → memory.search(content) — retrieve relevant memories
      → memory.get_recent_context() — last 10 exchanges
      → personality.build_messages() — system prompt + context + memories + user msg
      → llm.chat_stream(messages) — streamed tokens
        ← chat_stream frames → React appends to bubble/chat
      ← stream_end
      → personality.detect_emotion(full_response)
      ← chat_response {content, emotion}
      → memory.store_conversation()
      → tts.generate(response) — with 30s timeout
        ← tts_audio {base64}
      ← tts_done
```

## Electron Main Process (main.ts)

- Window: 380x520, frameless, transparent, always-on-top, skip-taskbar
- Click-through: `setIgnoreMouseEvents(true, {forward: true})` — renderer toggles off for interactive zones
- Tray: icon with Show/Hide/VoiceCall/Quit context menu
- Global shortcut: `Alt+Shift+S` toggle visibility
- Backend lifecycle: spawns Python as child process; auto-restarts on crash (2s delay)
- Python resolution: dev → venv/Scripts/python.exe (prefers `venv` over `.venv`); packaged → `resources/backend/python/python.exe`
- IPC handlers: get-backend-port, resize-window, set-click-through, toggle-always-on-top, minimize/hide, list-features, install-feature, restart-backend
- Feature installer: `pip install --target py_modules/` then restarts backend

## React Frontend (src/renderer/)

- Two modes: Compact (mascot + speech bubble + slim input) and Expanded (full chat panel)
- Component tree: App → {Mascot, SpeechBubble, CompactInput} | {TitleBar, ChatArea, Mascot(small), InputArea} | {VoiceCall} | {SettingsPanel}
- WebSocket hook: `useWebSocket.ts` — auto-reconnect every 2s, StrictMode-safe
- Audio playback: base64 → `new Audio(data:audio/wav;base64,...)` — browser-native
- Drag: `-webkit-app-region: drag` on title bar
- State: all in App.tsx via useState (no external state management)

## Python Backend (backend/)

### server.py
- `websockets` async server on port 9876
- One `SalieriBackend` instance per WebSocket connection
- Module-level `SettingsStore` shared across connections
- Message routing: chat, stt_start/stop, voice_call, get_settings, update_settings, load_history, clear_history, set_reminder, list_reminders, cancel_reminder, list_models, test_connection, ping

### llm.py
- Two providers: `ollama` (via `ollama` package AsyncClient) and `openai` (via `openai` package AsyncOpenAI)
- HTTP fallback for Ollama when package missing (aiohttp)
- Streaming (`chat_stream`) and non-streaming (`chat`)
- After local commands, eligible chat streams include one tool defined in `tools/action_schema.py`. OpenAI-compatible and Ollama adapters collect structured calls separately from prose. Only one complete, validated action can reach the stage, a local lookup, an allowlisted desktop control or a pending proposal. Local Only bypasses this path.
- The tool advertises all action IDs as one space-separated list generated from `RULES`. The backend checks the exact ID, permitted arguments and bounds in `read_action`. Keep these checks in place even when a provider supports constrained decoding. Local token estimates omit provider-specific formatting, so compare reported prompt counts on identical inputs when changing the schema.
- `tools/assisted.py` resolves targets against local data. A confirmation is tied to the active conversation and the original record. The renderer decodes a desktop action through `utils/desktopAction.ts` before invoking the same controls used by direct commands.
- Tool definitions for reminders (TOOLS constant defined but not passed to LLM; reminder detection is regex-based in parse_reminder_intent)
- `list_models()` queries the provider endpoint
- Graceful degradation: `init_error` string instead of crash

### memory.py
- SQLite tables: conversations, memories, user_profile
- Fact extraction: regex-based patterns for name, age, occupation, location, preferences, interests
- Deduplication: case-insensitive content match before inserting
- Semantic search: all-MiniLM-L6-v2 via sentence-transformers (lazy-loaded), cosine similarity, threshold 0.3
- Keyword fallback: word overlap scoring when embedder unavailable
- Profile summary: one-liner for system prompt injection
- History: ordered by ID desc, reversed for chronological

### personality.py
- Salieri is an unflappable scientist with a dry sense of humor. Maestro is a proud conductor with a theatrical streak.
- Emotion detection: keyword-based per-character emotion maps
- System prompt builder: personality + voice style + response length + style notes
- build_messages(): system prompt, user profile, memories, recent context, current user message
- apply_settings(): runtime switch between variants, style notes, response length

### tts.py
- Supertonic 3 runs locally on CPU and returns base64 WAV audio.
- Avatar-linked F4 and M4 voices share one model and support English and Indonesian output.

### stt.py
- faster-whisper + pyaudio
- Records on background thread at 16kHz mono
- Transcribes via run_in_executor
- CUDA auto-detection with CPU/int8 fallback
- cleanup() releases PyAudio resources

### tools/reminders.py
- SQLite reminders table (same DB file as memory)
- parse_time(): "in N minutes/hours/days", "at HH:MM", "tomorrow at", ISO formats
- parse_reminder_intent(): regex for "remind me ... to ..."
- reminder_scheduler(): async loop every 5s, fires due reminders, reschedules recurring

### settings.py
- JSON file + env var + defaults precedence chain
- Atomic writes (write .tmp then os.replace)
- API key never sent to UI (only api_key_set + api_key_hint)
- Enum validation for response_length and mascot_character

## Packaging

- electron-builder → win zip target (no installer, no NSIS)
- Backend sidecar: setup_embedded_python.py downloads embeddable Python, installs core pip deps into backend/dist/python/
- Backend source files copied as loose files to backend/dist/
- Heavy optional deps installed on-demand via Settings → Modules panel
- Runtime modules go to backend/py_modules/ (prepended to sys.path)
- App data (settings.json, salieri.db) stored in %APPDATA%/Salieri/ when packaged

## Testing

- 82 tests via pytest (pytest-asyncio, auto mode)
- Fakes: FakeWebSocket, FakeSTT, FakeLLM, FakeTTS in conftest.py
- Coverage: server routing, chat pipeline, memory extraction, personality prompts, settings store, reminders, keyword search
- No frontend tests
- CI: GitHub Actions — frontend tsc+vite build, backend pytest (Python 3.11, Node 22)

## Configuration

- In-app Settings panel persists to settings.json
- Environment variables via backend/.env (loaded by python-dotenv)
- Settings precedence: settings.json > env vars > defaults
- Per-provider model defaults: ollama→llama3.2:3b, openai→gpt-4o-mini
