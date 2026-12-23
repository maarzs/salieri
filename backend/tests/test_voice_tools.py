"""Voice settings previews never call the chat provider or use real inputs."""
import asyncio
import time
from types import SimpleNamespace

import pytest
import stt
import voice_tools


@pytest.mark.parametrize("style,rate,pitch", [("F4", .95, 1.35), ("M4", .9, 1.48)])
def test_chibi_pitch_and_pacing(style, rate, pitch):
    import tts

    assert tts._chibi_delivery(style, rate)[1] == pytest.approx(pitch)
    previous = 0
    for percent in range(70, 176, 5):
        speed, ratio = tts._chibi_delivery(style, percent / 100)
        assert .7 <= speed <= 2 and ratio > 1
        assert speed * ratio > previous
        previous = speed * ratio


def test_chibi_resampling_raises_fundamental():
    import tts
    np = pytest.importorskip("numpy")
    signal = np.sin(2 * np.pi * 200 * np.arange(44100) / 44100)
    raised = tts._raise_pitch(signal.reshape(1, -1), 1.35)
    assert len(raised) == pytest.approx(len(signal) / 1.35, abs=1)
    peak = np.abs(np.fft.rfft(raised)).argmax() * 44100 / len(raised)
    assert peak == pytest.approx(270, abs=1)


@pytest.fixture
def tools():
    packets = []

    async def send(ws, data):
        packets.append(data)

    backend = SimpleNamespace(send_json=send, stt=stt.STTEngine(), voice_busy=False)
    return voice_tools.VoiceTools(backend), packets


@pytest.mark.parametrize("style,language,words", [
    ("F4","en","I saved you a seat"), ("M4","id","Siap, Master"), ("../../other","en","You're back"),
])
async def test_local_preview_uses_only_bundled_voices(tools, monkeypatch, style, language, words):
    import base64
    import tts
    client, packets = tools
    calls = []

    def render(text, voice, speed, lang):
        calls.append((text,voice,speed,lang))
        return bytes(640), 16000

    monkeypatch.setattr(tts, "_render", render)
    await client.run(None, "preview", dict(tts_voice=style, tts_rate="+20%", tts_language=language))
    frame, = packets
    text, voice, speed, lang = calls[0]
    assert words in text and speed == 1.2 and language == lang
    assert voice == ("M4" if style == "M4" else "F4")
    assert frame["action"] == "preview" and "local_speech" not in frame
    assert base64.b64decode(frame["audio"])[8:12] == b"WAVE"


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


async def test_mic_check_does_not_report_frozen_signal_as_success(tools, monkeypatch):
    client, packets = tools
    engine = stt.STTEngine()
    capture = stt._Capture()
    capture.activity.level = .75
    capture.last_read = time.monotonic() - 4

    def close():
        capture.done.set()
        stt.STTEngine.cleanup(engine)

    monkeypatch.setattr(voice_tools, "STTEngine", lambda: engine)
    monkeypatch.setattr(engine, "start_listening", lambda: setattr(engine, "_capture", capture))
    monkeypatch.setattr(engine, "cleanup", close)
    await asyncio.wait_for(client.run(None, "test", {}), 2)
    packet, = packets
    assert packet["action"] == "test"
    assert "stopped responding" in packet["error"] and "peak" not in packet
    assert capture.stop.is_set() and not engine.recording


async def test_mic_check_reports_invalid_timing_instead_of_a_good_peak(tools, monkeypatch):
    client, packets = tools
    engine = stt.STTEngine()
    capture = stt._Capture()
    capture.activity.level = 1.0
    capture.error = stt.MicrophoneError("Invalid microphone timing.")
    capture.done.set()
    monkeypatch.setattr(engine, "start_listening", lambda: setattr(engine, "_capture", capture))
    monkeypatch.setattr(voice_tools, "STTEngine", lambda: engine)
    await client.run(None, "test", {})
    packet, = packets
    assert packet["error"] == "Invalid microphone timing." and "peak" not in packet
    assert engine._capture is None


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

async def test_speaker_list_is_correlated_with_the_request(tools, monkeypatch):
    client, packets = tools

    async def speakers(engine):
        assert engine == "voicevox"
        return [{"id":3,"name":"Mika"}]

    monkeypatch.setattr(voice_tools, "list_speakers", speakers)
    await client.handle(None, {"action":"speakers", "tts_engine":"voicevox", "request":"lookup"})
    await client.tasks["speakers"]
    assert packets == [{"type":"voice_tools","action":"speakers","request":"lookup",
                        "speakers":[{"id":3,"name":"Mika"}]}]
