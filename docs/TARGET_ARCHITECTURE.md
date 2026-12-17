# Target Architecture

## Overview

```
                         SALIERI
                            |
              +-------------+-------------+
              |                           |
        Desktop Shell                 Agent Core
              |                           |
          Tauri 2                      Python
              |                           |
           React                +---------+---------+
              |                 |         |         |
           Avatar             Memory    Tools      LLM
           Chat UI              |         |         |
           Settings           SQLite     OS/Web   Providers
                                |
                           Retrieval
```

## Desktop Shell: Electron → Tauri 2

Tauri 2 replaces Electron as the desktop shell. Tauri provides:

- Native window management (transparent, always-on-top, frameless)
- Click-through behavior via platform APIs
- System tray with context menu
- Global hotkeys
- Desktop notifications
- Secure IPC (Tauri commands)
- Smaller binary (~5-10 MB vs ~150 MB Electron)
- Lower idle memory (~30 MB vs ~150 MB)
- No bundled Chromium (uses system WebView2 on Windows)

## Agent Core: Python (preserved)

Python remains the AI/backend runtime. NOT rewritten in Rust.

Tauri/Rust responsibilities are limited to:
- Native OS integration
- Process lifecycle management
- Spawning and communicating with the Python process
- Security boundaries and permission enforcement

Python responsibilities (unchanged):
- LLM interaction
- Memory/retrieval
- Personality/emotion
- STT/TTS
- Tools and reminders
- Scheduling

## Communication: WebSocket → Defined Protocol

The current raw WebSocket JSON messages become a documented, versioned protocol.
See PROTOCOL.md for the full specification.

Key changes:
- Protocol version negotiation on connect
- Typed message schemas
- Request/response correlation IDs
- Error codes instead of free-text error strings
- Heartbeat/keepalive
- Graceful reconnection with state recovery

## Event Architecture

```
Events
  ├── User
  │   ├── Chat message
  │   ├── Voice input
  │   └── UI interaction
  ├── System
  │   ├── App focus/blur
  │   ├── Display change
  │   ├── Network change
  │   └── Clipboard (opt-in)
  ├── Scheduled
  │   ├── Reminders
  │   ├── Periodic checks
  │   └── Cron-style tasks
  └── Agent-initiated
      ├── Observe
      ├── Think
      ├── Notify
      ├── Speak
      └── Act
```

Not all events implemented in Stage 1. Architecture must support adding them without rewriting the core.

## Agent State Model

```
Personality    — static character definition (female/male variant)
Relationship   — accumulated knowledge about the user
Emotional State — transient mood influenced by conversation
Agent State    — current activity mode
```

Agent states the avatar should reflect:

```
IDLE | LISTENING | THINKING | SPEAKING | WORKING | CONFUSED | EXCITED | ANNOYED | SLEEPING
```

First milestone: clean state enum consumed by the UI. Animation system comes later.

## Replaceability Boundaries

Every major AI subsystem must be replaceable via explicit interfaces:

| Subsystem | Current Implementation | Interface |
|-----------|----------------------|-----------|
| LLM | Ollama / OpenAI | chat(), chat_stream(), list_models() |
| STT | faster-whisper | start_listening(), stop_and_transcribe() |
| TTS | Supertonic 3 | generate(text) → audio bytes |
| Embeddings | sentence-transformers | encode(text) → vector |
| Vector search | in-memory cosine | search(query, limit) → results |
| Memory storage | SQLite | store/retrieve/search conversations and facts |

## Security Model

When Salieri gains tool-use and OS control capabilities:

- All tool calls require explicit permission boundaries
- Shell execution sandboxed with allowlists
- Filesystem access scoped to user-approved directories
- Network access logged and constrainable
- Credentials never passed through LLM context
- LLM-generated tool calls require user confirmation for destructive actions
- API keys stored encrypted at rest (Tauri's secure storage)
