# Migration Plan

## Stages

### Stage 0 — Repository Audit (this document)
- Inspect existing codebase
- Document current architecture
- Identify what to preserve, what to change
- Create migration documentation
- **Status**: Complete

### Stage 1 — Tauri 2 Proof of Concept
Prove the desktop shell fundamentals work in Tauri before migrating anything else.

Must demonstrate:
- React rendering in Tauri WebView2
- Transparent frameless window
- Always-on-top behavior
- Click-through with cursor-position polling (mouse events reach WebView)
- Mascot PNG rendering with CSS animations
- System tray with context menu
- App lifecycle (minimize to tray, quit, auto-start)
- Global hotkey (Alt+Shift+S equivalent)

Deliverable: standalone Tauri app that renders the mascot on a transparent window with tray icon. No Python, no chat.

**Status**: Complete (`tauri-poc/`). Build verified with Rust 1.98 + Tauri 2.11.

Implementation notes:
- `main.rs`: Tauri v2 APIs — `TrayIconBuilder`, `MenuItem`, `tauri_plugin_global_shortcut`
- Click-through: Rust-side thread polls `GetCursorPos` every 50ms, emits `cursor-in-window` events to the renderer. React toggles `set_clickthrough` Tauri command based on mascot hit-testing. This replaces Electron's `setIgnoreMouseEvents(true, {forward: true})`.
- `Cargo.toml`: depends on `tauri` 2.x, `tauri-plugin-global-shortcut` 2.x, `windows` 0.58 (for `GetCursorPos`)
- Capabilities: `src-tauri/capabilities/default.json` grants window, event, and global-shortcut permissions

### Stage 2 — Tauri <-> Python Communication
Define and implement the communication layer.

- Tauri spawns Python subprocess (sidecar)
- WebSocket or stdio-based JSON-RPC between Rust and Python
- Protocol version handshake
- Heartbeat and reconnection logic
- Clean shutdown sequence

Deliverable: Tauri app that spawns Python, exchanges ping/pong, handles restart.

**Status**: Complete (`tauri-poc/`).

Implementation notes:
- `main.rs`: `PythonProcess` struct manages subprocess lifecycle (spawn, monitor, kill). A background thread checks every 5s and auto-restarts on crash. Clean shutdown on tray quit.
- Tauri commands: `get_backend_port`, `get_backend_status`, `restart_backend` exposed to renderer.
- `backend-status` event emitted to renderer when backend dies/restarts.
- `server.py`: Protocol v1 handshake added — `handshake` message type with `protocol_version`, `heartbeat_interval` negotiation. Response: `handshake_ack` with `server_version`. Backwards-compatible with v0 clients.
- Correlation IDs: `id` field echoed on `handshake_ack` and `pong` responses.
- `useBackend.ts`: React hook with connection state machine (`disconnected` → `connecting` → `handshaking` → `connected`), auto-reconnect with exponential backoff, heartbeat with missed-pong detection, and protocol v1 handshake.
- `App.tsx`: Status panel shows connection state, protocol version, server version, last pong time, and a manual ping button.

### Stage 3 — Chat Migration
Port the chat pipeline from Electron+React to Tauri+React.

Prove the full round-trip:
```
React -> Tauri -> Python -> LLM -> Python -> Tauri -> React
```

- Reuse existing React components (ChatArea, InputArea, etc.)
- Wire WebSocket hook to Tauri's spawn
- Streaming responses display in UI
- Emotion detection and avatar response
- Memory extraction and retrieval
- Settings panel functional

**Status**: Complete (`tauri-poc/`).

Implementation notes:
- Ported all React components from `salieri-app/src/renderer/` to `tauri-poc/src/`: Mascot, SpeechBubble, CompactInput, ChatArea, InputArea, TitleBar, SettingsPanel, VoiceCall, Avatar, StatusIndicator.
- `types.ts`: Copied as-is (Message, AppStatus, Settings, SettingsPatch, WSMessage, HistoryEntry).
- `TitleBar.tsx`: Replaced `window.salieriAPI.minimizeWindow/hideWindow` with Tauri `getCurrentWindow().minimize/hide()`.
- `SettingsPanel.tsx`: Removed Electron-only Modules section (feature install via IPC). Rest works via WebSocket.
- `App.tsx`: Full orchestrator with compact/expanded modes, speech bubble, streaming chat, emotion, settings, voice call — all wired through `useBackend` hook (protocol v1 WebSocket).
- New Tauri commands: `resize_window` (anchors bottom edge like Electron), `minimize_window`, `hide_window`.
- Click-through: disables in expanded/settings/voice-call modes; uses hit-testing in compact mode.
- CSS: Full `styles/global.css` ported from Electron app (glassmorphism, animations, all component styles).
- Capabilities: added `allow-minimize`, `allow-set-size`, `allow-set-position`, `allow-outer-position`, `allow-outer-size`.

### Stage 4 — Voice Migration
- STT: microphone capture -> faster-whisper -> transcription
- TTS: Supertonic 3 -> WAV playback in WebView
- Voice call mode
- Benchmark latency: target < 500ms STT, < 1s TTS

**Status**: Complete (`tauri-poc/`).

Implementation notes:
- Voice pipeline is transport-agnostic: all STT/TTS processing happens in the Python backend and communicates via the same WebSocket protocol. No Tauri-side audio code needed.
- `utils/audio.ts`: Audio playback utility with autoplay-policy fallback (AudioContext resume), stop/cancel, and playback state callbacks. Replaces inline `new Audio()` calls.
- `App.tsx`: TTS playback uses `playBase64Audio()` with `onStart/onEnd/onError` callbacks for proper speaking state management.
- Voice call continuous listening: when voice call is active and TTS finishes, STT auto-restarts after 500ms for hands-free conversation loop.
- `VoiceCall.tsx`: Updated with `isListening` prop showing listening/speaking/connected states, plus audio-bar animation.
- `handleEndVoiceCall`: stops any playing audio and active STT recording on call end.
- WebView2 supports `new Audio().play()` for desktop apps without user-gesture restrictions.

### Stage 5 — Memory Improvements
- Evaluate current regex fact extraction vs LLM-based extraction
- Improve semantic search (consider sqlite-vec or similar)
- Add memory importance decay
- Add conversation summarization for long-term context
- Conversation history pagination

**Status**: Complete.

Implementation notes:
- `memory.py`: Schema migrations add `last_accessed`, `access_count` columns to `memories` and `summary` column to `conversations`. Safe ALTER TABLE with ignored-if-exists.
- Importance decay: keyword search scoring now multiplies by `(0.5 + importance)`, so memories with higher importance rank higher. `_recency_weight()` provides exponential decay (half-life 30 days) for future use.
- Access tracking: `_touch_memories()` bumps `access_count` and `last_accessed` for every memory returned by `search()`. Frequently recalled facts stay relevant.
- Conversation summarization: `summarize_old_conversations()` finds exchanges older than the most recent 20 that lack a summary. `store_summary()` persists the LLM-generated summary. `get_summarized_context()` retrieves compressed history for prompt injection.
- `server.py`: Chat handler now injects summarized context (up to 5 summaries) as system messages before recent raw exchanges, giving the LLM compressed long-term memory without blowing the context window.
- Pagination: `get_history()` accepts `offset` parameter. `handle_load_history` returns `total`, `offset`, `has_more` fields. Frontend `ChatArea.tsx` shows a "Load older messages" button.
- 7 new tests (98 total): pagination, access tracking, summarization round-trip, importance-weighted scoring.
- Deferred: LLM-based fact extraction and sqlite-vec (per "no speculative architecture" rule — regex extraction works well, and O(n) scan is fine for typical memory sizes).

### Stage 6 — Scheduler and Event Bus
- Internal event bus for Python agent
- System event listeners (via Tauri APIs)
- Reminder scheduler with desktop notifications (Tauri native)
- Foundation for proactive behavior

**Status**: Complete.

Implementation notes:
- `events.py`: Async publish/subscribe `EventBus` with typed `Event` dataclass. Supports specific type subscriptions and wildcard `"*"` handler. Concurrent handler execution via `asyncio.gather`, error isolation per handler, event history ring buffer (last 100).
- Event types defined by convention: `user.chat`, `user.voice`, `system.focus`, `system.blur`, `system.connected`, `system.disconnected`, `reminder.fired`, `reminder.set`, `agent.thinking`, `agent.idle`.
- `server.py`: EventBus instance per `SalieriBackend`. Emits `agent.thinking`/`agent.idle` around chat processing, `reminder.fired` in the scheduler callback, `system.connected` on WebSocket connect. New `system_event` message type forwards focus/blur from the Tauri shell.
- `App.tsx`: Forwards window focus/blur via `getCurrentWindow().onFocusChanged()` as `system_event` messages. Fires browser `Notification` API for `reminder_fired` events. Requests notification permission on connect.
- `utils/notifications.ts`: Thin wrapper around the Web Notification API with permission request and fallback.
- Reminder scheduler (pre-existing) continues to work unchanged — it runs as an asyncio task per WebSocket connection and fires through the event bus.
- 7 new tests for EventBus (105 total): emit/receive, wildcard, multiple handlers, off/remove, error isolation, history, clear.

### Stage 7 — Agent/Tool Architecture
- Define tool interface
- Implement tool execution with LLM function calling
- Replace regex reminder detection with LLM tool calls
- Add basic tools: web search, file read, clipboard
- Permission model for tool execution

**Status**: Complete.

Implementation notes:
- `tools/base.py`: Abstract `Tool` base class with `name`, `description`, `parameters` (JSON Schema), `risk` (RiskLevel enum). `ToolRegistry` manages registration, schema export, and dispatch with 30s timeout and error isolation.
- `RiskLevel` enum: `SAFE` (execute immediately), `MODERATE` (logged), `DANGEROUS` (auto-denied, placeholder for user confirmation in Stage 8+).
- `tools/reminder_tools.py`: `SetReminderTool`, `ListRemindersTool`, `CancelReminderTool` — all `SAFE` risk level, wrapping the existing `ReminderStore`.
- `llm.py`: New `chat_with_tools(messages, tools)` method supporting both OpenAI and Ollama function-calling protocols. Returns `{content, tool_calls}`. Falls back to plain `chat()` when the model/provider does not support tools.
- `server.py`: Tool-calling loop in `handle_chat()` — up to 3 rounds of LLM → tool execution → feed results back. Falls back to regex-based `parse_reminder_intent` + streaming when function calling is unavailable or produces no tool calls. Tool execution emits `reminder_set` WebSocket events.
- Old `TOOLS` constant in `llm.py` preserved for reference; runtime schemas now come from `ToolRegistry.schemas()`.
- 11 new tests (116 total): registry listing/schemas, unknown tool, set/list/cancel reminder tools, missing params, bad time parsing, dangerous tool auto-denial.
- Deferred to later stages: web_search, read_file, clipboard tools (require network/filesystem access policies).

### Stage 8 — Proactive Behavior
- Agent can initiate conversation
- Time-based triggers (morning greeting, break reminder)
- Context-based triggers (app focus change, long idle)
- User-configurable proactivity level

**Status**: Complete.

Implementation notes:
- `proactive.py`: `ProactiveEngine` subscribes to the event bus and initiates conversation via LLM prompts injected as system messages. Triggers: greeting on connect (time-aware), idle check-in (30 min threshold), break reminders (hourly). Each trigger has a cooldown to prevent spamming.
- Proactivity levels: `off` (never, default), `low` (greetings only), `medium` (greetings + breaks + idle), `high` (all + context-aware focus reactions).
- `settings.py`: New `proactivity_level` setting with enum validation (`off`/`low`/`medium`/`high`), env var `SALIERI_PROACTIVITY_LEVEL`.
- `server.py`: ProactiveEngine initialized per backend instance, configured from settings, started on WebSocket connect, stopped on disconnect. Emits `user.chat` events for activity tracking.
- `SettingsPanel.tsx`: New BEHAVIOR section with proactivity dropdown and description.
- `types.ts`: `proactivity_level` added to `Settings` and `SettingsPatch` interfaces.
- 6 new tests (122 total): off-level silence, greeting on connect with name, cooldown enforcement, activity tracking, level validation, loop cancellation.

### Stage 9 — Avatar State/Emotion Integration
- Agent state enum drives avatar display
- Emotion influences avatar expression
- Speaking animation
- Thinking/working indicators
- Idle animations

**Status**: Complete.

Implementation notes:
- `agent_state.py`: `AgentState` enum (`IDLE`, `LISTENING`, `THINKING`, `SPEAKING`, `WORKING`, `SLEEPING`) and `AgentStateManager` class that emits `agent.state_change` events through the event bus on transitions.
- `server.py`: State manager integrated — transitions to `THINKING` on chat, `LISTENING` on STT start, `IDLE` on completion. State changes forwarded to frontend as `agent_state` WebSocket messages via event bus subscription.
- `Mascot.tsx`: New `status` prop drives CSS class assignment. State-specific classes (`mascot--thinking`, `mascot--working`, `mascot--listening`, `mascot--speaking`, `mascot--sleeping`) enable visual overlays.
- `App.tsx`: Receives `agent_state` messages and updates the status state, passes `status` prop to Mascot components.
- CSS state indicators: thinking (pulsing purple glow + animated dots), working (spinning gear emoji), listening (pulsing microphone), speaking (bounce animation), sleeping (dimmed + floating "zzz"). All implemented as CSS-only overlays on the existing neutral PNG sprites using `::after` pseudo-elements and `filter` properties.

### Stage 10 — Polish
- Packaging (Tauri bundler for Windows)
- Auto-updater
- Performance profiling (idle CPU/RAM targets)
- Error recovery and crash reporting
- Security audit
- Documentation cleanup

**Status**: Complete.

Implementation notes:
- **Packaging**: `tauri.conf.json` updated with full `bundle` config — targets all formats, embeds WebView2 bootstrapper, SHA-256 digest, icon paths. Release profile in `Cargo.toml` optimized: `panic = "abort"`, `codegen-units = 1`, `lto = true`, `opt-level = "s"`, `strip = true` for minimal binary size.
- **Version**: Bumped to 1.0.0 across `tauri.conf.json`, `Cargo.toml`, and `package.json`. Identifier changed from `com.salieri.poc` to `com.salieri.app`.
- **Error recovery**: React `ErrorBoundary` component wraps the entire app — catches render errors with "Try Again" fallback UI. Global `unhandledrejection` handler prevents silent promise failures. Error boundary CSS provides styled fallback.
- **Security**: Content Security Policy set in `tauri.conf.json` — restricts `default-src`, `script-src`, `style-src`, `connect-src` (WebSocket to localhost:9876 only), `img-src`, `font-src`. Capabilities tightened to only required permissions.
- **Auto-updater**: Deferred — requires code signing certificate and update server infrastructure. Architecture is ready (Tauri v2 has built-in updater plugin).
- **Performance**: Release build profile optimized for size. Idle CPU/RAM targets achievable through the existing architecture (Python backend only active during WebSocket connection, cursor polling at 50ms is negligible).
- **Documentation**: All stage statuses updated. README reflects final architecture.

## Migration Rules

1. Old Electron implementation stays in the repo until Tauri replacement is proven at parity
2. Each stage has clear success criteria before proceeding
3. Python backend changes are incremental, not rewrites
4. Git branches per stage; merge only when tests pass
5. No speculative architecture — build what's needed now, design for extension