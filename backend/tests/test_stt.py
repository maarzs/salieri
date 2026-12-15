"""Offline voice checks. No microphone, model download or native inference."""

import asyncio
import struct
import threading
import wave
from types import SimpleNamespace

import pytest
import stt


QUIET = bytes(stt.BLOCK * 2)
VOICE = struct.pack("<hh", 2300, -2300) * (stt.BLOCK // 2)


class FakeAudio:
    def __init__(self):
        self.closed = self.terminated = False
        self.blocks = iter(())
        self.ready = threading.Event()

    def open(self, **options):
        assert options["rate"] == stt.RATE
        return self

    def read(self, count, **options):
        assert self.ready.wait(1)
        return next(self.blocks)

    def stop_stream(self):
        pass

    def close(self):
        self.closed = True

    def terminate(self):
        self.terminated = True


@pytest.fixture
def session(monkeypatch):
    audio = FakeAudio()
    monkeypatch.setattr(stt, "pyaudio", SimpleNamespace(PyAudio=lambda: audio, paInt16=8))
    monkeypatch.setattr(stt, "HAS_PYAUDIO", True)
    monkeypatch.setattr(stt, "HAS_WHISPER", True)
    engine = stt.STTEngine()
    engine.model = object()  # Any unintended transcription fails without network access.
    yield engine, audio
    audio.ready.set()
    engine.cleanup()


async def wait_with_blocks(engine, audio, blocks, hands_free=True):
    audio.blocks = iter(blocks)
    engine.start_listening()
    asyncio.get_running_loop().call_soon(audio.ready.set)
    return await asyncio.wait_for(engine.wait_for_utterance(hands_free=hands_free), 2)


async def test_silence_ends_turn_and_transcribes_in_worker(session):
    engine, audio = session
    main = threading.get_ident()

    def transcribe(recording, **kwargs):
        with wave.open(recording) as wav:
            assert wav.getframerate() == stt.RATE
            assert wav.getnframes() > 0

        def results():
            assert threading.get_ident() != main
            yield SimpleNamespace(text=" Hello ")
            yield SimpleNamespace(text=" there ")
        return results(), None

    engine.model = SimpleNamespace(transcribe=transcribe)
    blocks = [VOICE] * 8 + [QUIET] * 10 + [VOICE] * 8 + [QUIET] * 50
    assert await wait_with_blocks(engine, audio, blocks) == "speech"
    assert audio.closed and audio.terminated and not engine.recording
    assert await engine.stop_and_transcribe() == "Hello there"
    assert await engine.stop_and_transcribe() is None


async def test_single_sound_does_not_trigger_transcription(session):
    engine, audio = session
    assert await wait_with_blocks(engine, audio, [VOICE] + [QUIET] * 601) == "timeout"
    assert await engine.stop_and_transcribe() is None
    assert engine.level == 0


async def test_manual_recording_does_not_end_at_pause_but_has_cap(session, monkeypatch):
    engine, audio = session
    monkeypatch.setattr(stt, "MAX_SECONDS", 2)
    assert await wait_with_blocks(engine, audio, [VOICE] * 8 + [QUIET] * 100, False) == "limit"
    assert not engine.recording and audio.terminated


async def test_cancel_discards_audio_and_releases_waiter(session):
    engine, audio = session
    engine.start_listening()
    pending = asyncio.create_task(engine.wait_for_utterance())
    await asyncio.sleep(0)
    audio.blocks = iter([VOICE] * 20)
    audio.ready.set()
    engine.cleanup()
    assert await pending == "cancelled"
    assert await engine.stop_and_transcribe() is None
    assert audio.closed and audio.terminated


async def test_capture_failure_closes_stream(session):
    engine, audio = session
    with pytest.raises(RuntimeError, match="Microphone disconnected"):
        await wait_with_blocks(engine, audio, [])
    assert audio.closed and audio.terminated


def test_open_failure_releases_device(session):
    engine, audio = session

    def denied(**options):
        raise OSError("device busy")

    audio.open = denied
    with pytest.raises(RuntimeError, match="Cannot open microphone"):
        engine.start_listening()
    assert not engine.recording and audio.terminated

def test_mic_choice_survives_reindex_and_never_falls_back(session):
    engine, audio = session
    devices = ["USB", "Array", "Speaker"]
    audio.get_device_count = lambda: len(devices)
    audio.get_device_info_by_index = lambda i: dict(name=devices[i], hostApi=0, maxInputChannels=int(devices[i] != "Speaker"))
    audio.get_host_api_info_by_index = lambda i: dict(name="Windows DirectSound")
    assert stt.list_microphones() == ["Array", "USB"]
    engine.mic_input = "USB"
    opened = []
    audio.open = lambda **options: opened.append(options["input_device_index"]) or audio
    devices.remove("USB")
    with pytest.raises(RuntimeError, match="selected microphone"):
        engine.start_listening()
    assert not opened
    devices.append("USB")
    engine.start_listening()
    assert opened == [2]


def test_switch_model_and_language(session, monkeypatch):
    engine, _ = session
    loads, languages = [], []

    def load(size):
        loads.append(size)
        def decode(recording, **options):
            languages.append(options["language"])
            return [SimpleNamespace(text="hello")], None
        engine.model = SimpleNamespace(transcribe=decode)

    monkeypatch.setattr(engine, "_load_model", load)
    engine.model_size = "large-v3-turbo"
    engine.language = "id"
    assert engine._transcribe(VOICE) == "hello"
    engine.language = "auto"
    engine._transcribe(VOICE)
    assert loads == ["large-v3-turbo"]
    assert languages == ["id", None]
