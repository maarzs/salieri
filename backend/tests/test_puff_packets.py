"""Puff packets describe local chatter without synthesizing audio."""
import asyncio
import json

import pytest

from tts import SpeechQueue, TTSEngine, tts_packet
from settings import SettingsStore
from conftest import FakeWebSocket


def test_puff_migration_preserves_mute_and_explicit_engine_choices(tmp_path):
    path = tmp_path / 'settings.json'
    path.write_text(json.dumps({"tts_engine":"bundled", "tts_enabled":False}))
    store = SettingsStore(path)
    assert store.get("tts_engine") == "puff"
    assert not store.get("tts_enabled")
    store.update({"tts_engine":"bundled"})
    assert SettingsStore(path).get("tts_engine") == "bundled"
    path.write_text(json.dumps({"tts_engine":"voicevox"}))
    assert SettingsStore(path).get("tts_engine") == "voicevox"


@pytest.mark.asyncio
@pytest.mark.parametrize("character", ["female", "male"])
async def test_puff_local_question_and_preview(backend, character, monkeypatch):
    backend.settings.update({"mascot_character":character, "local_only":True, "tts_enabled":True})
    backend._apply_user_settings()
    assert backend.tts.engine == "puff"
    monkeypatch.setattr(backend.tts, "generate", lambda *_: pytest.fail("unexpected TTS"))
    ws = FakeWebSocket()
    await backend.handle_chat(ws, "what time is it now")
    packet, = ws.frames("tts_audio")
    assert packet["puff"]["male"] is (character == "male")
    assert packet["puff"]["text"] and "audio" not in packet
    assert len(ws.frames("tts_done")) == 1
    await backend.voice_tools.run(ws, "preview", dict(tts_voice=backend.tts.voice, tts_engine="puff"))
    preview, = ws.frames("voice_tools")
    assert preview["puff"]["male"] == packet["puff"]["male"]
    backend.tts.set_enabled(False)
    await backend.handle_chat(ws, "what time is it now")
    assert len(ws.frames("tts_audio")) == 1


@pytest.fixture
def puff(monkeypatch):
    engine = TTSEngine()
    engine.engine = "puff"
    engine.set_enabled(True)

    def unexpected_generate(*args, **kwargs):
        pytest.fail("puff must not call TTSEngine.generate")

    monkeypatch.setattr(engine, "generate", unexpected_generate)
    return engine


@pytest.mark.asyncio
@pytest.mark.parametrize("voice,male", [("F4", False), ("M4", True)])
async def test_puff_packet_normalizes_before_truncating(puff, voice, male):
    puff.set_voice(voice)
    text = "## **Hi**\n\n" + "x" * 250
    assert await tts_packet(puff, text) == {
        "type": "tts_audio",
        "puff": {"text": "Hi " + "x" * 237, "male": male},
    }


@pytest.mark.asyncio
@pytest.mark.parametrize("enabled,reply", [(True, " \n\t"), (False, "Hello! Next sentence.")])
async def test_puff_skips_empty_or_disabled(puff, enabled, reply):
    puff.set_enabled(enabled)
    sent = []

    async def send(packet):
        sent.append(packet)

    queue = SpeechQueue(puff, send, "turn-1")
    try:
        assert await tts_packet(puff, reply) is None
        queue.feed(reply)
        await queue.finish(reply)
        assert sent == []
    finally:
        await queue.close()


@pytest.mark.asyncio
@pytest.mark.parametrize("voice,male,turn", [("F4", False, None), ("M4", True, "turn-1")])
async def test_puff_queue_sends_one_packet_at_completion(puff, voice, male, turn):
    puff.set_voice(voice)
    sent = []

    async def send(packet):
        sent.append(packet)

    queue = SpeechQueue(puff, send, turn)
    prefix = "**Hello!** A second sentence."
    reply = prefix + " And the final words"
    expected = {
        "type": "tts_audio",
        "puff": {"text": "Hello! A second sentence. And the final words", "male": male},
    }
    if turn:
        expected.update(segment=True, voice_turn=turn)

    try:
        queue.feed(prefix)
        queue.feed(reply)
        await asyncio.sleep(0)
        assert sent == []
        await queue.finish(reply)
        await queue.finish(reply)
        assert sent == [expected]
    finally:
        await queue.close()
