# Architecture Decisions

## AD-001: Migrate Electron to Tauri 2

**Decision**: Replace Electron with Tauri 2 as the desktop shell.

**Rationale**:
- Electron bundles Chromium (~150 MB) + Node.js runtime; Tauri uses system WebView2 (~5 MB incremental)
- Idle memory: Electron ~150 MB vs Tauri ~30 MB. Salieri runs continuously, so this matters.
- Tauri 2 has mature transparent window, always-on-top, click-through, system tray, and global hotkey support on Windows
- Tauri's Rust backend provides native OS integration without Node.js overhead
- Tauri's security model (allowlist-based IPC) better suited for an app that will eventually control the OS

**Risk**: WebView2 rendering differences from Chromium. Click-through behavior may differ. Need Stage 1 proof of concept.

**What must be preserved**: transparent frameless window, always-on-top, click-through with forward, system tray, global shortcut, drag behavior, CSS animations on mascot.

## AD-002: Keep Python as Agent Core

**Decision**: Python remains the AI/backend runtime. Do not rewrite in Rust.

**Rationale**:
- Direct access to ML libraries (transformers, whisper, torch)
- Existing backend is functional and well-tested (82 tests)
- LLM provider SDKs (ollama, openai) are Python-first
- Rewriting in Rust would delay all feature work for months with no user-visible benefit

## AD-003: Keep React for UI

**Decision**: React stays as the UI framework, compiled by Vite.

**Rationale**:
- All existing components are React; rewriting to Svelte/Solid gains nothing
- Vite build works unchanged in Tauri
- No routing needed (single-page, mode-switching app)

## AD-004: WebSocket for Tauri ↔ Python

**Decision**: Continue using WebSocket for Tauri-Python communication (evaluate sidecar stdio as alternative in Stage 2).

**Rationale**:
- WebSocket is already implemented and tested
- Bidirectional streaming (needed for chat_stream, TTS audio)
- Language-agnostic; works whether Python is a subprocess or a separate process
- Tauri sidecar stdio is simpler but doesn't natively support concurrent streams

**Alternative considered**: Tauri sidecar with line-delimited JSON over stdio. Simpler process management but awkward for binary audio data and concurrent requests. Evaluate in Stage 2.

## AD-005: Regex Reminders → LLM Tool Calling

**Decision**: Replace regex-based reminder detection with LLM function calling (Stage 7).

**Rationale**:
- TOOLS schemas already defined in llm.py but unused
- Regex patterns fragile and limited to specific phrasings
- Function calling handles natural language variations ("can you let me know at 3pm to call mom")
- Same infrastructure supports future tools (web search, file operations)

**Preserve until ready**: regex detection stays as fallback until function calling is proven reliable.

## AD-006: No State Management Library

**Decision**: Keep useState in App.tsx. No Redux, Zustand, etc.

**Rationale**:
- App state is simple: messages array, connection status, current emotion, settings
- Single component tree with ~10 state variables
- Adding a state library would be premature complexity
- Revisit only if component tree deepens significantly

## AD-007: Optional Heavy Dependencies

**Decision**: Keep heavy ML dependencies (torch, faster-whisper, sentence-transformers) as optional, installable on demand.

**Rationale**:
- torch alone is ~2 GB; including it in the installer would make the download prohibitive
- The app degrades gracefully without them (keyword search, no STT)
- On-demand install via Settings panel is already implemented and working
- Users who only want cloud LLM + text chat shouldn't pay the download cost
