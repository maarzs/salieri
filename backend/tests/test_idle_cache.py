"""No microphone, network or native models required."""
import threading
from types import SimpleNamespace

import pytest

import idle_cache
import llm
import stt
import tts


def test_busy_shares_one_timer_and_renews_after_inference(monkeypatch):
    clock = SimpleNamespace(now=0)
    monkeypatch.setattr(idle_cache, "time", SimpleNamespace(monotonic=lambda: clock.now))
    pending, released = [], []
    cache = idle_cache.IdleCache(threading.Lock(), lambda: released.append(clock.now))
    monkeypatch.setattr(cache, "_arm", pending.append)
    for _ in range(100):
        with cache.use():
            assert cache.lock.locked()
    assert pending == [120]
    started = threading.Event()

    def expire():
        started.set()
        cache._expire()

    with cache.use():
        clock.now = 120
        thread = threading.Thread(target=expire)
        thread.start()
        assert started.wait(2)
        clock.now = 128
    thread.join(2)
    assert not thread.is_alive()
    assert not released and pending == [120, 120]
    clock.now = 248
    cache._expire()
    assert released == [248]
    assert cache.deadline is None


def test_decoder_releases_after_failure(monkeypatch):
    engine = stt.STTEngine()
    engine.model = object()
    pending = []
    monkeypatch.setattr(engine._cache, "_arm", pending.append)
    with pytest.raises(ValueError), engine._cache.use():
        raise ValueError("decode interrupted")
    assert pending == [120]
    engine._cache.deadline = 0
    engine._cache._expire()
    assert engine.model is None


def test_tts_drops_styles_and_synth(monkeypatch):
    released = []
    for name in ("_style", "_load_synth"):
        monkeypatch.setattr(tts, name, SimpleNamespace(cache_clear=lambda key=name: released.append(key)))
    tts._release_voice()
    assert released == ["_style", "_load_synth"]


def test_client_is_created_only_once_on_demand(monkeypatch):
    calls = []
    monkeypatch.setattr(llm.LLMEngine, "_init_client", lambda self: calls.append(self))
    client = llm.LLMEngine({"provider": "openai", "local_only": True})
    assert not calls
    client._guard_ready()
    client._guard_ready()
    assert calls == [client]


def test_broken_whisper_never_opens_mic(monkeypatch):
    monkeypatch.setattr(stt, "_get_pyaudio", lambda: object())
    monkeypatch.setattr(stt, "HAS_WHISPER", True)
    monkeypatch.setattr(stt, "_get_whisper", lambda: None)
    monkeypatch.setattr(stt, "_open_input", lambda *_: pytest.fail("unexpected capture"))
    with pytest.raises(RuntimeError, match="Speech recognition is unavailable"):
        stt.STTEngine().start_listening()
