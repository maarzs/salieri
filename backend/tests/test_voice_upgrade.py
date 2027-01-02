"""Voice routing and cleanup without microphones, external requests or paid keys."""
import asyncio
import base64
import io
import json
import os
import sys
import wave
from types import SimpleNamespace

import pytest
from conftest import FakeWebSocket
from settings import SettingsStore
import eleven_voice
import enhanced_voice
import stt
import tts
import voice_models


@pytest.mark.parametrize("size,owner", [("small", "Systran"), ("large-v3-turbo", "mobiuslabsgmbh")])
def test_whisper_inventory_only_counts_complete_current_snapshot(tmp_path, size, owner):
    repo = tmp_path / f"models--{owner}--faster-whisper-{size}"
    ref = repo / "refs" / "main"
    ref.parent.mkdir(parents=True)
    revision = "a" * 40
    ref.write_text(revision)
    folder = repo / "snapshots" / revision
    folder.mkdir(parents=True)
    for name in ("model.bin", "config.json", "tokenizer.json"):
        (folder / name).write_bytes(b"x")
    assert voice_models._cached_bytes(tmp_path, size) == 0
    (folder / "vocabulary.txt").write_bytes(b"words")
    assert voice_models._cached_bytes(tmp_path, size) == 8
    ref.write_text("../other")
    assert voice_models._cached_bytes(tmp_path, size) == 0


def test_voice_key_separate_masked_and_removable(tmp_path):
    store = SettingsStore(tmp_path / "settings.json")
    store.update({"api_key": "chat-fixture"})
    secret = "voice-fixture-123"
    config = dict(tts_engine="elevenlabs", eleven_key=secret, eleven_female="female1",
                  eleven_male="male123", eleven_model="eleven_v3", stt_vocabulary="Salieri\nMaestro")
    draft = store.preview(config)
    assert secret not in json.dumps(draft.public())
    assert not store.public()["eleven_key_set"]
    if os.name != "nt":
        with pytest.raises(ValueError):
            draft.save()
        return
    draft.save()
    assert secret not in draft.path.read_text()
    saved = SettingsStore(draft.path)
    assert saved.get("api_key") == "chat-fixture"
    assert saved.get("eleven_key") == secret
    assert saved.get("stt_vocabulary") == "Salieri Maestro"
    assert saved.public()["eleven_key_set"]
    assert saved.get("eleven_model") == "eleven_v3"
    saved.update({"eleven_key": None})
    assert SettingsStore(draft.path).get("api_key") == "chat-fixture"
    assert not SettingsStore(draft.path).public()["eleven_key_set"]


def test_fast_default_preserves_configured_pause():
    for setting, count in ((900, 35), (1000, 50)):
        activity = stt._Activity(silence=setting)
        for _ in range(9):
            activity.feed(b"\xff\x09" * stt.BLOCK)
        for _ in range(count - 1):
            assert activity.feed(bytes(2*stt.BLOCK)) is None
        assert activity.feed(bytes(2*stt.BLOCK)) == "speech"


async def test_no_network_from_local_settings(backend, monkeypatch):
    ws = FakeWebSocket()
    backend.settings.update({"local_only":True, "tts_engine":"elevenlabs"})
    def blocked(*args, **kwargs):
        pytest.fail("Local Only reached a network path")
    monkeypatch.setattr(eleven_voice,"stream_speech",blocked)
    monkeypatch.setattr(enhanced_voice,"install",blocked)
    for action in ("preview", "enhanced_install"):
        await backend.handle_message(ws, {"type":"voice_tools", "action":action,
                                          "confirmed":True, "tts_engine":"elevenlabs", "local_only":False})
        if action in backend.voice_tools.tasks:
            await backend.voice_tools.tasks[action]
        assert "Local Only" in ws.frames("voice_tools")[-1]["error"]
    monkeypatch.setattr(tts, "_render", lambda *args:(bytes(320),16000))
    engine=tts.TTSEngine()
    engine.set_enabled(True)
    engine.engine="elevenlabs"
    engine.configure_output(backend.settings.effective())
    assert (await engine.generate("hello")).startswith("UklG")
    engine.engine="qwen"
    engine.language="id"
    monkeypatch.setattr(enhanced_voice,"synthesize",blocked)
    assert (await engine.generate("Selamat pagi")).startswith("UklG")


async def test_qwen_install_is_explicit(backend, monkeypatch):
    monkeypatch.setattr(enhanced_voice,"installed",lambda:False)
    monkeypatch.setattr(enhanced_voice,"install",lambda report:pytest.fail("unconfirmed download"))
    ws=FakeWebSocket()
    await backend.voice_tools.run(ws,"enhanced_install",{})
    assert "Confirm" in ws.frames("voice_tools")[-1]["error"]


async def test_partial_setup_preserves_bundled_speech_and_labels_preview(backend, monkeypatch):
    monkeypatch.setattr(enhanced_voice, "installed", lambda: False)
    monkeypatch.setattr(tts, "_render", lambda *args: (bytes(320), 16000))
    engine = tts.TTSEngine()
    engine.set_enabled(True)
    engine.configure_output(dict(local_only=False, eleven_key="fixture", eleven_female="female1"))
    engine.set_voice("M4")
    backend.settings.update({"local_only": False})
    for selected, notice in [("qwen", "Install"), ("elevenlabs", "voice ID")]:
        engine.engine = selected
        assert not engine.cloud
        assert (await engine.generate("Hello")).startswith("UklG")
        ws = FakeWebSocket()
        await backend.voice_tools.run(ws, "preview", {"tts_engine": selected, "tts_voice": "M4"})
        assert notice in ws.frames("voice_tools")[-1]["error"]


async def test_time_aligned_stream_uses_only_voice_key(monkeypatch):
    opts = []
    async def lines():
        for _ in range(2):
            yield json.dumps({"audio_base64":base64.b64encode(bytes(24000)).decode(),
                "alignment":{"characters":["o","i","m"],"character_start_times_seconds":[0,.1,.2],
                             "character_end_times_seconds":[.1,.2,.3]}}).encode()
    class Context:
        async def __aenter__(self): return self
        async def __aexit__(self,*args): pass
        def post(self,url,**kwargs):
            opts.append((url,kwargs))
            self.status=200
            self.content=lines()
            return self
    monkeypatch.setitem(sys.modules, "aiohttp", SimpleNamespace(
        ClientTimeout=lambda **kwargs:None, ClientSession=lambda **kwargs:Context()))
    engine = tts.TTSEngine()
    engine.set_enabled(True)
    engine.engine="elevenlabs"
    engine.configure_output(dict(local_only=False,eleven_female="voiceFemale",eleven_male="voiceMale",
                            eleven_key="fixture",api_key="unrelated"))
    sent=[]
    async def send(packet): sent.append(packet)
    speech=tts.SpeechQueue(engine,send,"turn")
    assert await speech.finish("Oh!")
    assert len(sent)==2 and len(opts)==1
    for p in sent:
        assert p["voice_turn"]=="turn" and p["segment"]
        assert p["timings"]==[(0,100,"round"),(100,200,"wide"),(200,300,"closed")]
        with wave.open(io.BytesIO(base64.b64decode(p["audio"]))) as w:
            assert w.getframerate()==24000 and w.getnframes()==12000
    url,args=opts[0]
    assert url.startswith("https://api.elevenlabs.io/v1/text-to-speech/voiceFemale/")
    assert not args["allow_redirects"] and args["headers"]=={"xi-api-key":"fixture"}
    assert "unrelated" not in str(opts)
    engine.set_voice("M4")
    assert (await engine.generate("Hello")).startswith("UklG")
    assert "/voiceMale/" in opts[-1][0]


async def test_qwen_cancellation_closes_worker(monkeypatch):
    started=asyncio.Event()
    closed=asyncio.Event()
    async def hang(req):
        started.set()
        await asyncio.Event().wait()
    async def close():
        closed.set()
    monkeypatch.setattr(enhanced_voice,"_exchange",hang)
    monkeypatch.setattr(enhanced_voice,"close",close)
    task=asyncio.create_task(enhanced_voice.synthesize("hi","F4",1))
    await asyncio.wait_for(started.wait(),1)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert closed.is_set()


def test_night_delivery_keeps_character_but_softens_volume():
    for voice in ("F4","M4"):
        assert tts._expression("Ready?", voice, 12)[1]>1
        assert tts._expression("Ready?", voice, 23)[2]<1
