"""Tests for server.py — WebSocket handler routing and the chat pipeline.

All heavy dependencies are stubbed via conftest fakes:
- FakeSTT (patched into the server module by the server_globals fixture)
- FakeLLM / FakeTTS swapped onto the backend instance per test
- MemoryStore forced onto the keyword path (no embedding model download)
"""

import json

import pytest


@pytest.fixture
def chat_backend(backend):
    """Backend with fake LLM/TTS and the offline keyword-search memory path."""
    backend.memory._embedder_loaded = True
    backend.memory.embedder = None
    return backend


def _ws(incoming=None):
    from conftest import FakeWebSocket

    return FakeWebSocket(incoming)


# ---------------------------------------------------------------------------
# Routing basics
# ---------------------------------------------------------------------------

async def test_ping_pong(chat_backend):
    ws = _ws()
    await chat_backend.handle_message(ws, {"type": "ping"})
    assert ws.sent == [{"type": "pong"}]


async def test_unknown_message_type_returns_error(chat_backend):
    ws = _ws()
    await chat_backend.handle_message(ws, {"type": "teleport"})
    errors = ws.frames("error")
    assert len(errors) == 1
    assert "teleport" in errors[0]["message"]


async def test_voice_call_start_and_end(chat_backend):
    ws = _ws()
    await chat_backend.handle_message(ws, {"type": "voice_call_start"})
    assert chat_backend.active_voice_call is True
    await chat_backend.handle_message(ws, {"type": "voice_call_end"})
    assert chat_backend.active_voice_call is False
    assert [f["status"] for f in ws.frames("status")] == ["connected", "idle"]


# ---------------------------------------------------------------------------
# Chat pipeline
# ---------------------------------------------------------------------------

async def test_chat_full_pipeline(chat_backend):
    from conftest import FakeLLM, FakeTTS

    chat_backend.llm = FakeLLM(chunks=("That's wonderful, ", "I'm glad!"))
    chat_backend.tts = FakeTTS(audio="QkFTRTY0")

    ws = _ws()
    await chat_backend.handle_message(ws, {"type": "chat", "content": "My name is Alice"})

    # Streamed chunks in order, then stream_end.
    streams = ws.frames("chat_stream")
    assert [c["content"] for c in streams] == ["That's wonderful, ", "I'm glad!"]
    assert all(c["streamId"] == "current" for c in streams)
    assert len(ws.frames("stream_end")) == 1

    # Final response carries the detected emotion.
    final = ws.frames("chat_response")
    assert len(final) == 1
    assert final[0]["content"] == "That's wonderful, I'm glad!"
    assert final[0]["emotion"] == "happy"

    # TTS audio delivered, then the deterministic end-of-turn marker.
    audio = ws.frames("tts_audio")
    assert len(audio) == 1 and audio[0]["audio"] == "QkFTRTY0"
    assert len(ws.frames("tts_done")) == 1

    # Conversation persisted; fact extracted from THIS message.
    history = chat_backend.memory.get_history()
    assert len(history) == 1
    assert history[0]["user_message"] == "My name is Alice"
    assert chat_backend.memory.get_user_profile()["name"] == "Alice"

    # The LLM received a personality-shaped message array.
    sent = chat_backend.llm.messages_seen
    assert sent[0]["role"] == "system"
    assert "Salieri" in sent[0]["content"]
    assert "Device clock:" in sent[0]["content"]
    assert "timers, reminders, tasks and notes" in sent[0]["content"]
    assert "cannot perform actions" in sent[0]["content"]
    assert sent[-1] == {"role": "user", "content": "My name is Alice"}


async def test_chat_without_audio_still_sends_tts_done(chat_backend):
    from conftest import FakeLLM, FakeTTS

    chat_backend.llm = FakeLLM(chunks=("Plain reply",))
    chat_backend.tts = FakeTTS(audio=None)  # TTS yields nothing

    ws = _ws()
    await chat_backend.handle_message(ws, {"type": "chat", "content": "hi"})

    assert ws.frames("tts_audio") == []
    assert len(ws.frames("tts_done")) == 1  # end-of-turn marker always sent


async def test_chat_llm_failure_reports_error(chat_backend):
    from conftest import FakeLLM

    class FailingLLM(FakeLLM):
        async def chat_stream(self, messages):
            raise RuntimeError("model offline")
            yield  # pragma: no cover

    chat_backend.llm = FailingLLM()
    ws = _ws()
    await chat_backend.handle_message(ws, {"type": "chat", "content": "hi"})

    errors = ws.frames("error")
    assert len(errors) == 1
    assert "model offline" in errors[0]["message"]


# ---------------------------------------------------------------------------
# Settings handlers
# ---------------------------------------------------------------------------

async def test_get_settings_masks_api_key(chat_backend):
    ws = _ws()
    await chat_backend.handle_message(ws, {"type": "get_settings"})
    frames = ws.frames("settings")
    assert len(frames) == 1
    settings = frames[0]["settings"]
    assert "api_key" not in settings
    assert settings["api_key_set"] is False
    assert settings["provider"] == "ollama"  # built-in default


async def test_update_settings_persists_and_applies(chat_backend):
    from conftest import FakeTTS

    chat_backend.tts = FakeTTS()
    ws = _ws()
    await chat_backend.handle_message(ws, {
        "type": "update_settings",
        "settings": {
            "mascot_character": "male",
            "tts_voice": "en-GB-RyanNeural",
            "tts_rate": "-5%",
            "personality_name": "Mozart",
            "personality_style": "Extra dramatic.",
            "response_length": "concise",
            "not_a_real_key": "ignored",
        },
    })

    frames = ws.frames("settings")
    assert len(frames) == 1
    assert frames[0]["saved"] is True
    assert frames[0]["settings"]["tts_voice"] == "en-GB-RyanNeural"
    assert "not_a_real_key" not in frames[0]["settings"]

    # Persisted to the isolated settings file.
    on_disk = json.loads(chat_backend.settings.path.read_text(encoding="utf-8"))
    assert on_disk["personality_name"] == "Mozart"
    assert "not_a_real_key" not in on_disk

    # Applied to the engines immediately, no restart needed. The selected
    # persona owns its name. Explicit voice choices must agree with the saved
    # profile immediately, including a character change in the same update.
    assert chat_backend.personality.character["name"] == "Salieri"
    assert chat_backend.personality.character["variant"] == "male"
    assert chat_backend.personality.character["style_notes"] == "Extra dramatic."
    assert chat_backend.personality.character["response_length"] == "concise"
    assert chat_backend.tts.voice == frames[0]["settings"]["tts_voice"] == "en-GB-RyanNeural"
    assert chat_backend.tts.rate == frames[0]["settings"]["tts_rate"] == "-5%"
    chat_backend._apply_user_settings()
    assert chat_backend.tts.voice == "en-GB-RyanNeural"


async def test_character_selector_switches_persona_and_voice_immediately(chat_backend):
    from conftest import FakeTTS

    chat_backend.tts = FakeTTS()
    ws = _ws()
    await chat_backend.handle_message(ws, {
        "type": "update_settings",
        "settings": {"mascot_character": "female"},
    })
    assert "sharp and prickly" in chat_backend.personality.system_prompt
    assert chat_backend.tts.voice == "en-US-AriaNeural"
    assert chat_backend.tts.rate == "-5%"

    await chat_backend.handle_message(ws, {
        "type": "update_settings",
        "settings": {"mascot_character": "male"},
    })
    assert "Machine-like" in chat_backend.personality.system_prompt
    assert "Master" in chat_backend.personality.system_prompt
    assert chat_backend.tts.voice == "en-US-GuyNeural"
    assert chat_backend.tts.rate == "-10%"


async def test_update_settings_invalid_enum_falls_back(chat_backend):
    ws = _ws()
    await chat_backend.handle_message(ws, {
        "type": "update_settings",
        "settings": {"response_length": "essay"},
    })
    assert chat_backend.settings.get("response_length") == "normal"


async def test_update_settings_empty_api_key_keeps_existing(chat_backend):
    ws = _ws()
    await chat_backend.handle_message(ws, {
        "type": "update_settings",
        "settings": {"api_key": "sk-test-1234"},
    })
    await chat_backend.handle_message(ws, {
        "type": "update_settings",
        "settings": {"api_key": ""},  # UI re-submits form without the secret
    })
    assert chat_backend.settings.get("api_key") == "sk-test-1234"


async def test_list_models(chat_backend):
    from conftest import FakeLLM

    chat_backend.llm = FakeLLM()
    ws = _ws()
    await chat_backend.handle_message(ws, {"type": "list_models"})
    frames = ws.frames("models")
    assert frames == [{"type": "models", "models": ["fake-model-1", "fake-model-2"]}]


async def test_preview_uses_unsaved_credentials_without_saving(chat_backend, monkeypatch):
    from conftest import FakeLLM

    active = chat_backend.llm
    form = {
        "provider": "openai",
        "base_url": "https://draft.example/v1",
        "model": "draft-model",
        "api_key": "draft-key",
    }
    clients = []

    def make_client(settings):
        clients.append(settings)
        return FakeLLM()

    monkeypatch.setattr("server.LLMEngine", make_client)
    ws = _ws()
    for kind in ("list_models", "test_connection"):
        await chat_backend.handle_message(ws, {"type": kind, "settings": form})

    assert ws.frames("models")[0]["models"] == ["fake-model-1", "fake-model-2"]
    assert ws.frames("test_result")[0]["ok"] is True
    assert len(clients) == 2
    for settings in clients:
        assert {key: settings[key] for key in form} == form
    assert form["api_key"] not in json.dumps(ws.sent)
    assert chat_backend.llm is active
    assert not chat_backend.settings.path.exists()
    assert not chat_backend.settings.public()["api_key_set"]


async def test_test_connection_success_and_failure(chat_backend):
    from conftest import FakeLLM

    ws = _ws()
    chat_backend.llm = FakeLLM(reply="OK")
    await chat_backend.handle_message(ws, {"type": "test_connection"})
    ok = ws.frames("test_result")
    assert ok[0]["ok"] is True
    assert "fake/fake-model replied: OK" in ok[0]["message"]

    ws = _ws()
    chat_backend.llm = FakeLLM(fail_chat=RuntimeError("endpoint unreachable"))
    await chat_backend.handle_message(ws, {"type": "test_connection"})
    bad = ws.frames("test_result")
    assert bad[0]["ok"] is False
    assert "endpoint unreachable" in bad[0]["message"]


# ---------------------------------------------------------------------------
# History handlers
# ---------------------------------------------------------------------------

async def test_load_history_roundtrip(chat_backend):
    chat_backend.memory.store_conversation("q1", "a1", emotion="happy")
    chat_backend.memory.store_conversation("q2", "a2")

    ws = _ws()
    await chat_backend.handle_message(ws, {"type": "load_history", "limit": 10})
    frames = ws.frames("history")
    assert len(frames) == 1
    assert [h["user_message"] for h in frames[0]["history"]] == ["q1", "q2"]
    assert frames[0]["history"][0]["emotion"] == "happy"


async def test_load_history_bad_limit_falls_back(chat_backend):
    chat_backend.memory.store_conversation("q", "a")
    ws = _ws()
    await chat_backend.handle_message(ws, {"type": "load_history", "limit": "garbage"})
    assert len(ws.frames("history")) == 1  # defaulted to 100, no error frame


async def test_clear_history(chat_backend):
    chat_backend.memory.store_conversation("q1", "a1")
    chat_backend.memory.store_conversation("q2", "a2")

    ws = _ws()
    await chat_backend.handle_message(ws, {"type": "clear_history"})
    frames = ws.frames("history_cleared")
    assert frames == [{"type": "history_cleared", "removed": 2}]
    assert chat_backend.memory.get_history() == []


# ---------------------------------------------------------------------------
# STT handlers (FakeSTT: no microphone available)
# ---------------------------------------------------------------------------

async def test_stt_start_failure_reports_error(chat_backend):
    ws = _ws()
    await chat_backend.handle_message(ws, {"type": "stt_start"})
    errors = ws.frames("error")
    assert len(errors) == 1
    assert "microphone" in errors[0]["message"]


async def test_stt_stop_without_text_is_quiet(chat_backend):
    ws = _ws()
    await chat_backend.handle_message(ws, {"type": "stt_stop"})
    assert ws.sent == []  # nothing transcribed -> nothing sent


# ---------------------------------------------------------------------------
# handler() — top-level connection entrypoint
# ---------------------------------------------------------------------------

async def test_handler_routes_frames_and_cleans_up(server_globals):
    ws = _ws(incoming=[
        json.dumps({"type": "ping"}),
        json.dumps({"type": "get_settings"}),
    ])
    await server_globals.handler(ws)

    assert ws.frames("pong") == [{"type": "pong"}]
    assert len(ws.frames("settings")) == 1


async def test_handler_invalid_json_reports_error(server_globals):
    ws = _ws(incoming=["this is not json"])
    await server_globals.handler(ws)
    errors = ws.frames("error")
    assert len(errors) == 1
    assert errors[0]["message"] == "Invalid JSON"


async def test_reminder_confirmation_preserves_names_and_relative_time(chat_backend):
    from conftest import FakeLLM, FakeTTS

    chat_backend.llm = FakeLLM()
    chat_backend.tts = FakeTTS()
    ws = _ws()
    await chat_backend.handle_chat(ws, "Remind me in 1 minute to check the Juniper sketch")
    assert ws.frames("chat_response")[0]["content"] == "I'll remind you in 1 minute to check the Juniper sketch."
    assert chat_backend.reminders.list_reminders()[0]["message"] == "check the Juniper sketch"
    assert chat_backend.llm.messages_seen is None


async def test_stop_stream_then_reuse_connection(chat_backend):
    import asyncio
    from conftest import FakeLLM, FakeTTS
    began = asyncio.Event()

    class Slow(FakeLLM):
        async def chat_stream(self, messages):
            yield "Partial"
            began.set()
            await asyncio.Event().wait()

    ws = _ws()
    chat_backend.llm = Slow()
    chat_backend.tts = FakeTTS()
    await chat_backend.route(ws, {"type":"chat","content":"Write a story"})
    await asyncio.wait_for(began.wait(), 3)
    await chat_backend.route(ws, {"type":"stop_generation"})
    assert ws.frames("generation_stopped")
    assert not chat_backend.memory.get_history()
    await chat_backend.route(ws, {"type":"chat","content":"timer 30s"})
    await asyncio.wait_for(chat_backend.request_task, 3)
    assert ws.frames("chat_response")[-1]["source"] == "local"


async def test_quiet_and_wake_commands(chat_backend):
    from conftest import FakeTTS
    chat_backend.tts = FakeTTS()
    ws = _ws()
    await chat_backend.handle_chat(ws, "go to sleep for an hour")
    assert chat_backend.quiet()
    await chat_backend.handle_chat(ws, "wake up")
    assert not chat_backend.quiet()
    await chat_backend.handle_chat(ws, "mute yourself")
    assert not chat_backend.settings.get("tts_enabled") and not chat_backend.tts.enabled
    assert not ws.frames("error")
