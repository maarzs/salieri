# Voice System

## Text-to-Speech (TTS)

### Current: edge-tts
- Free Microsoft Edge TTS service (requires internet)
- Async streaming: text → audio chunks → base64 concatenation
- Configurable voice (default: en-US-AriaNeural) and rate (default: +10%)
- Character-specific defaults: female → AriaNeural/-5%, male → GuyNeural/+0%
- Runtime toggle via Settings panel
- Graceful degradation: if edge-tts not installed, TTS silently disabled
- 30-second timeout on generation to prevent blocking chat

### SAPI Fallback
- Mentioned in docstrings but not implemented
- Would provide offline TTS via Windows Speech API

### Audio Delivery
- Generated audio sent as base64 in WebSocket frame (`tts_audio`)
- Frontend plays via `new Audio('data:audio/wav;base64,...')`
- `tts_done` frame always sent as end-of-turn marker regardless of TTS success/failure

## Speech-to-Text (STT)

### Current: faster-whisper
- Local offline transcription via CTranslate2 Whisper implementation
- Model sizes: configurable via SALIERI_STT_MODEL (default: small)
- CUDA auto-detection with CPU/int8 fallback
- Lazy model loading at startup (if faster-whisper installed)

### Audio Capture
- pyaudio: opens mic at 16kHz, 16-bit, mono
- Recording on background daemon thread
- Frames buffered in memory (list of byte chunks)
- On stop: write to temp WAV file, transcribe, delete temp file

### Flow
```
User clicks mic → stt_start → PyAudio opens mic → recording thread starts
User clicks mic again → stt_stop → thread joins → WAV written → whisper transcribes
  → stt_result sent to frontend
  → auto-triggers handle_chat() with transcribed text
```

## Voice Call Mode
- Frontend sends voice_call_start/end
- Backend sets active_voice_call flag
- UI switches to full-screen VoiceCall component (Avatar + End button)
- No special audio handling — same STT/TTS pipeline

## Risks for Migration

- edge-tts requires internet; no offline fallback currently
- pyaudio has notoriously difficult Windows installation (C extension)
- Audio device changes while recording not handled
- No echo cancellation or noise suppression
- Voice call mode is UI-only; no continuous listening loop
- Base64 audio encoding doubles bandwidth; consider binary WebSocket frames
- WebView2 audio playback requires user gesture in some configurations
