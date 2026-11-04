# Communication Protocol

## Current Protocol (v0 — undocumented)

Transport: WebSocket on `ws://localhost:9876`
Format: JSON objects, one per WebSocket frame
Direction: bidirectional, no correlation IDs

### Client → Server Messages

| type | fields | description |
|------|--------|-------------|
| chat | content: string | Send a chat message |
| stt_start | — | Start microphone recording |
| stt_stop | — | Stop recording and transcribe |
| voice_call_start | — | Enter voice call mode |
| voice_call_end | — | Exit voice call mode |
| get_settings | — | Request current settings |
| update_settings | settings: object | Partial settings update |
| load_history | limit?: number | Load conversation history |
| clear_history | — | Delete all conversations |
| set_reminder | message, fire_at, recurring? | Create a reminder |
| list_reminders | — | List pending reminders |
| cancel_reminder | query: string | Cancel by ID or message text |
| list_models | — | Fetch available LLM models |
| test_connection | — | Validate LLM connectivity |
| ping | — | Heartbeat |

### Server → Client Messages

| type | fields | description |
|------|--------|-------------|
| chat_stream | content, streamId | Streaming token chunk |
| stream_end | — | End of streaming response |
| chat_response | content, emotion | Final complete response |
| tts_audio | audio: base64 | Generated speech audio |
| tts_done | — | End-of-turn marker (always sent) |
| stt_result | content | Transcribed speech text |
| status | status: string | Backend state change |
| settings | settings: object | Current settings (masked API key) |
| settings_saved | saved: boolean, settings | Confirmation after update |
| models | models: string[] | Available model list |
| test_result | ok, message | Connection test result |
| history | history: HistoryEntry[] | Loaded conversation history |
| history_cleared | removed: number | Confirmation of clear |
| reminder_set | id, message, fire_at, recurring | Confirmation of new reminder |
| reminder_fired | reminder: object | A reminder that is now due |
| reminders | reminders: object[] | List of pending reminders |
| reminder_cancelled | removed: number | Count of cancelled reminders |
| error | message: string | Error description |
| pong | — | Heartbeat response |

## Protocol v1 (implemented in Stage 2)

Backwards-compatible with v0 — clients that skip the handshake still work.

### Handshake

Client sends immediately after WebSocket open:

```json
{
  "type": "handshake",
  "protocol_version": 1,
  "heartbeat_interval": 30,
  "id": "hs-1"
}
```

Server responds:

```json
{
  "type": "handshake_ack",
  "protocol_version": 1,
  "heartbeat_interval": 30,
  "server_version": "0.3.1",
  "id": "hs-1"
}
```

- `protocol_version`: negotiated as `min(client, server_max)`. Currently max 1.
- `heartbeat_interval`: clamped to 5–120 seconds.
- `server_version`: backend version string.

### Correlation IDs

All requests may include an `id` field (string). Responses echo it back when present. This enables request/response matching on the client side.

### Heartbeat

After handshake, the client sends `ping` at the negotiated interval:

```json
{ "type": "ping", "id": "ping-42" }
```

Server responds:

```json
{ "type": "pong", "id": "ping-42" }
```

Client tracks missed pongs — after 3 consecutive misses, it reconnects.

### Still planned (future stages)

- Add numeric `error_code` alongside `message`
- Add `reconnect_token` for session resumption
- Consider msgpack as optional binary encoding for audio frames
