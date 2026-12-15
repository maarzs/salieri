"""Voice settings previews never call the chat provider or use real inputs."""
import asyncio
from types import SimpleNamespace

import pytest
import stt
import voice_tools


@pytest.fixture
def tools():
    packets = []

    async def send(ws, data):
        packets.append(data)

    backend = SimpleNamespace(send_json=send, stt=stt.STTEngine(), voice_busy=False)
    return voice_tools.VoiceTools(backend), packets


async def test_local_preview_uses_draft_without_chat(tools):
    client, packets = tools
    await client.run(None, "preview", dict(tts_voice="id-ID-ArdiNeural", tts_rate="+20%",
                                            tts_engine="local", tts_pitch="-10Hz"))
    frame, = packets
    assert frame["type"] == "voice_tools"
    assert frame["action"] == "preview"
    assert frame["local_speech"]["lang"] == "id-ID"
    assert frame["local_speech"]["rate"] == pytest.approx(1.2)
    assert frame["local_speech"]["pitch"] == pytest.approx(.9)


async def test_cancel_mic_check_releases_input_and_discards_audio(tools, monkeypatch):
    client, packets = tools
    closed = []
    seen = []

    class Mic:
        level = .5
        recording = True

        def configure(self, settings):
            pass

        def start_listening(self):
            seen.append(self.mic_input)

        def cleanup(self):
            closed.append(True)

    monkeypatch.setattr(voice_tools, "STTEngine", Mic)
    await client.handle(None, {"action": "test", "mic_input": "USB"})
    for _ in range(100):
        if packets:
            break
        await asyncio.sleep(.01)
    await client.handle(None, {"action": "stop_test"})
    assert closed and seen == ["USB"]
    assert packets[0] == {"type": "voice_tools", "action": "meter", "level": .5}
    await client.close()


async def test_download_allowlist_and_inventory(tools, monkeypatch):
    client, packets = tools
    requested = []
    monkeypatch.setattr(voice_tools, "ensure_model", requested.append)
    monkeypatch.setattr(voice_tools, "inventory", lambda: {"base": 125})
    await client.run(None, "download", dict(stt_model="unknown"))
    assert "error" in packets[-1] and not requested
    await client.run(None, "download", dict(stt_model="base"))
    assert requested == ["base"]
    assert packets[-1]["models"] == {"base": 125}


def test_sensitivity_and_silence():
    quiet = bytes(2 * stt.BLOCK)
    soft = (150).to_bytes(2, "little") * stt.BLOCK
    low = stt._Activity(0, 400)
    high = stt._Activity(100, 400)
    for _ in range(10):
        low.feed(soft)
        high.feed(soft)
    assert high.heard_voice and not low.heard_voice
    for _ in range(19):
        assert high.feed(quiet) is None
    assert high.feed(quiet) == "speech"


def test_gate_preserves_onset_and_reduces_pause_noise():
    import struct
    noise = struct.pack("<h", 50) * stt.BLOCK
    speech = struct.pack("<h", 700) * stt.BLOCK
    frames = iter([noise] * 20 + [speech])
    capture = stt._Capture()
    capture.read(None, SimpleNamespace(read=lambda *a, **kw: next(frames)))
    assert capture.frames[-len(speech):] == speech
    assert struct.unpack_from("<h", capture.frames, 19 * len(noise))[0] < 10
