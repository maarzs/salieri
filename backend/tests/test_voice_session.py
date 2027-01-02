"""Voice turns through the websocket protocol, with no devices or network."""
import asyncio

import pytest

from conftest import FakeLLM, FakeTTS, FakeWebSocket
from tts import spoken_text


class Mic:
    level = .41
    reason = "speech"
    text = "Tell me a story."

    def __init__(self):
        self.decoding = asyncio.Event()
        self.block = False
        self.active = False

    def start_listening(self):
        self.active = True

    async def wait_for_utterance(self, *, hands_free):
        self.auto = hands_free
        if not hands_free:
            await asyncio.Event().wait()
        return self.reason

    async def stop_and_transcribe(self):
        self.active = False
        self.decoding.set()
        if self.block:
            await asyncio.Event().wait()
        return self.text

    def cleanup(self):
        self.active = False


@pytest.fixture
def voice(backend):
    backend.memory._embedder_loaded = True
    backend.memory.embedder = None
    backend.stt = Mic()
    backend.llm = FakeLLM()
    backend.tts = FakeTTS(audio="YWJj")
    return backend


async def start(voice, call=True):
    ws = FakeWebSocket()
    if call:
        await voice.handle_message(ws, {"type": "voice_call_start"})
        assert not voice.stt.active
    await voice.handle_message(ws, {"type": "stt_start", "hands_free": True, "voice_turn": "a"})
    return ws


@pytest.mark.parametrize("handled", [True, False])
async def test_desktop_first_voice_commands(voice, handled):
    ws = FakeWebSocket()
    voice.stt.text = "drink coffee" if handled else "timer 30 seconds"
    await voice.handle_message(ws, {"type":"voice_call_start"})
    await voice.handle_message(ws, {"type":"stt_start", "hands_free":True,
                                    "desktop_first":True, "voice_turn":"v1"})
    async def ready():
        while not ws.frames("stt_result"):
            await asyncio.sleep(.005)
    await asyncio.wait_for(ready(), 3)
    assert ws.frames("stt_result")[0]["desktop_first"] is True
    packet = {"type":"desktop_result", "handled":handled, "content":"Coffee!"}
    await voice.route(ws, dict(packet, voice_turn="older"))
    assert not ws.frames("chat_response")
    await voice.route(ws, dict(packet, voice_turn="v1"))
    await asyncio.wait_for(voice._voice_task, 3)
    assert voice._desktop_reply is None and not voice.llm.messages_seen
    response, = ws.frames("chat_response")
    assert response["source"] == "local"
    if handled:
        assert response["content"] == "Coffee!" and not ws.frames("reminder_set")
    else:
        assert len(ws.frames("reminder_set")) == 1
    assert len(ws.frames("tts_done")) == 1


async def test_no_provider_on_missing_desktop_ack(voice, monkeypatch):
    ws = FakeWebSocket()
    async def timeout(future, timeout):
        future.cancel()
        raise asyncio.TimeoutError
    await voice.handle_message(ws, {"type":"voice_call_start"})
    with monkeypatch.context() as patch:
        patch.setattr(asyncio, "wait_for", timeout)
        await voice.handle_message(ws, {"type":"stt_start", "hands_free":True,
                                        "desktop_first":True, "voice_turn":"v2"})
        await voice._voice_task
    assert ws.frames("voice_paused") and not ws.frames("chat_response")
    assert not voice.llm.messages_seen and voice._desktop_reply is None


async def test_puff_voice_turn_keeps_turn_id_and_ends_once(voice):
    from tts import TTSEngine
    voice.tts = TTSEngine()
    voice.tts.engine = "puff"
    voice.tts.set_enabled(True)
    voice.tts.set_voice("M4")
    ws = await start(voice)
    await asyncio.wait_for(voice._voice_task, 3)
    assert ws.frames("tts_audio") == [{
        "type": "tts_audio", "voice_turn":"a", "segment":True,
        "puff":{"male":True, "text":"Hello there!"},
    }]
    assert ws.frames("tts_done") == [{"type":"tts_done", "voice_turn":"a"}]


async def test_spoken_turn(voice):
    ws = await start(voice)
    await asyncio.wait_for(voice._voice_task, 3)
    assert voice.stt.auto and not voice.stt.active
    assert [f["status"] for f in ws.frames("status")] == ["connected", "listening", "transcribing"]
    assert ws.frames("stt_result")[0]["content"] == voice.stt.text
    assert ws.frames("chat_response")[0]["content"] == "Hello there!"
    assert ws.frames("tts_audio")[0]["audio"] == "YWJj"
    assert ws.frames("tts_done") == [{"type": "tts_done", "voice_turn": "a"}]
    assert all(f.get("voice_turn") == "a" for f in ws.sent[1:] if f["type"] != "agent_state")
    assert "spoken conversation" in voice.llm.messages_seen[1]["content"]
    assert voice.memory.get_history()[0]["user_message"] == voice.stt.text


@pytest.mark.parametrize("reason", ["timeout", "speech"])
async def test_empty_mic_pauses_without_provider(voice, reason):
    voice.stt.reason = reason
    voice.stt.text = None
    ws = await start(voice)
    await asyncio.wait_for(voice._voice_task, 2)
    assert ws.frames("voice_paused")[0]["voice_turn"] == "a"
    assert not voice.stt.active
    assert voice.llm.messages_seen is None


async def test_hangup_during_transcription(voice):
    voice.stt.block = True
    ws = await start(voice)
    await asyncio.wait_for(voice.stt.decoding.wait(), 2)
    await voice.handle_message(ws, {"type": "voice_call_end"})
    assert not voice.voice_busy and not voice.active_voice_call
    assert not ws.frames("stt_result") and not ws.frames("error")
    assert voice.llm.messages_seen is None


async def test_cancel_during_capture_and_retry(voice):
    ws = await start(voice, call=False)
    await voice.handle_message(ws, {"type": "stt_cancel", "voice_turn": "old"})
    assert voice.stt.active
    await voice.handle_message(ws, {"type": "stt_cancel", "voice_turn": "a"})
    assert not voice.stt.active and not voice.voice_busy
    assert not ws.frames("stt_result")
    ws = await start(voice, call=False)
    await voice.handle_message(ws, {"type": "stt_stop", "voice_turn": "a"})
    await asyncio.wait_for(voice._voice_task, 3)
    assert not voice.stt.auto
    assert ws.frames("stt_draft")[0]["content"] == voice.stt.text
    assert voice.llm.messages_seen is None

async def test_immediate_dictation_opt_in(voice):
    voice.settings.update({"stt_review": False})
    ws = await start(voice, call=False)
    await voice.handle_message(ws, {"type": "stt_stop", "voice_turn": "a"})
    await asyncio.wait_for(voice._voice_task, 3)
    assert ws.frames("stt_result")
    assert not any("spoken conversation" in m["content"] for m in voice.llm.messages_seen)


@pytest.mark.parametrize("enabled", [True, False])
async def test_missing_audio_vs_intentional_text_only(voice, enabled):
    voice.tts.audio = None
    voice.tts.enabled = enabled
    ws = await start(voice)
    await asyncio.wait_for(voice._voice_task, 3)
    assert ws.frames("chat_response")
    assert ws.frames("tts_done")[0].get("audio_unavailable", False) is enabled


def test_readable_speech():
    text = "## **Hello** [there](https://example.org)\n" + chr(96)*3 + "js\nalert(1)" + chr(96)*3
    assert spoken_text(text) == "Hello there See the code in chat."


async def test_first_sentence_plays_before_last_token(voice):
    audio_ready = asyncio.Event()
    allow_tail = asyncio.Event()

    class LiveLLM:
        async def chat_with_tools(self, messages, tools):
            pytest.fail("ordinary calls should stream directly")

        async def chat_stream(self, messages):
            yield "Good "
            yield "morning!"
            await allow_tail.wait()
            yield " It is "
            yield "sunny. Enjoy the day"

    voice.llm = LiveLLM()
    ws = await start(voice)
    send = ws.send

    async def capture(frame):
        await send(frame)
        if ws.frames("tts_audio"):
            audio_ready.set()

    ws.send = capture
    try:
        await asyncio.wait_for(audio_ready.wait(), 2)
        assert not ws.frames("chat_response")
        assert voice.tts.generate_calls == ["Good morning!"]
    finally:
        allow_tail.set()
        await asyncio.wait_for(voice._voice_task, 2)
    assert voice.tts.generate_calls == ["Good morning!", "It is sunny.", "Enjoy the day"]
    assert len(ws.frames("tts_audio")) == 3
    assert all(frame["voice_turn"] == "a" and frame["segment"] for frame in ws.frames("tts_audio"))
    assert len(ws.frames("tts_done")) == 1
    assert ws.frames("chat_response")[0]["content"] == "Good morning! It is sunny. Enjoy the day"


async def test_hangup_releases_pending_synthesis(voice):
    entered = asyncio.Event()
    stopped = asyncio.Event()

    async def never_respond(text):
        entered.set()
        try:
            await asyncio.Event().wait()
        finally:
            stopped.set()

    voice.tts.generate = never_respond
    ws = await start(voice)
    await asyncio.wait_for(entered.wait(), 2)
    await asyncio.wait_for(voice.handle_message(ws, {"type": "voice_call_end"}), 2)
    assert stopped.is_set()
    assert not ws.frames("tts_audio")
    assert not voice.voice_busy


async def test_voice_call_uses_bundled_wav(voice, monkeypatch):
    import base64
    import tts
    voice.tts = tts.TTSEngine()
    voice.tts.set_enabled(True)
    voice.tts.set_voice("M4", "-10%")
    seen = []

    def render(text, style, speed, language):
        seen.append((text, style, speed, language))
        return bytes(640), 16000

    monkeypatch.setattr(tts, "_render", render)
    ws = await start(voice)
    await asyncio.wait_for(voice._voice_task, 2)
    packet = ws.frames("tts_audio")[0]
    assert seen == [("Hello there!", "M4", .9, "en")]
    assert base64.b64decode(packet["audio"])[:4] == b"RIFF"
    assert "local_speech" not in packet


async def test_code_is_not_spoken_midstream(voice):
    ticks = chr(96) * 3
    voice.llm = FakeLLM(chunks=("Ask Dr. ", "Martin. ", ticks + "js\\nrun(). ", "secret. ", ticks))
    ws = await start(voice)
    await asyncio.wait_for(voice._voice_task, 2)
    assert voice.tts.generate_calls[0] == "Ask Dr. Martin."
    assert spoken_text(voice.tts.generate_calls[1]) == "See the code in chat."
    assert len(ws.frames("tts_done")) == 1


async def test_spoken_timer_bypasses_model(voice):
    voice.stt.text = "Run a thirty second timer."
    ws = await start(voice)
    await asyncio.wait_for(voice._voice_task, 2)
    assert voice.llm.messages_seen is None
    assert ws.frames("reminder_set")[0]["kind"] == "timer"
    assert ws.frames("chat_response")[0]["voice_turn"] == "a"
    assert ws.frames("tts_done")
