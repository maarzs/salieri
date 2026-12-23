"""Offline checks for the desktop 0.5 features."""
import base64
import json
import os
import time

import pytest

from conftest import FakeLLM, FakeTTS, FakeWebSocket
from settings import SettingsStore
from presence import Presence
from usage import Meter, measured, measured_stream, tokens


def test_profile_roundtrip(tmp_settings):
    store = tmp_settings
    store.update(dict(provider="openai", model="m1", base_url="https://one.test/v1",
                      api_key="private-one", price_input=1.25, theme="twilight"))
    second = dict(profile_name="Work", model="m2", base_url="https://two.test/v1",
                  api_key="private-two", price_input=7, theme="paper")
    assert not store.preview({"profile_name":"new"}).get("api_key")
    store.update(second)
    if os.name == "nt":
        assert "private-" not in store.path.read_text()
    store = SettingsStore(store.path)
    assert "private-" not in json.dumps(store.public())
    assert store.preview({"switch_profile":"Default"}).get("api_key") == "private-one"
    assert store.get("api_key") == "private-two"
    store.update({"switch_profile":"Default"})
    assert store.get("api_key") == "private-one"
    assert store.get("price_input") == 1.25
    assert store.get("theme") == "paper"
    assert store.get("base_url") == "https://one.test/v1"
    with pytest.raises(ValueError):
        store.update({"profile_name":"Work"})
    store.update({"remove_profile":"Work"})
    assert len(SettingsStore(store.path).public()["profiles"]) == 1
    with pytest.raises(ValueError):
        store.update({"switch_profile":"Work"})


def test_nonsensical_settings(tmp_settings):
    for key, value in (("price_input", -2), ("price_output", "inf"), ("tts_rate","-90%"),
                       ("profile_name"," ")):
        with pytest.raises(ValueError):
            tmp_settings.preview({key:value})
    with pytest.raises(ValueError):
        tmp_settings.preview({"provider":"openai","monthly_budget":1})
    out = tmp_settings.update({"context_turns": 99,"mascot_size":900,"motion":"bad","theme":"bad"})
    assert (out["context_turns"], out["mascot_size"], out["motion"], out["theme"]) == (50,300,"full","forest")


def test_persisted_mood_is_per_character_and_fades(memory_store, monkeypatch):
    now = time.time()
    monkeypatch.setattr("presence.time.time",lambda: now)
    Presence(memory_store.conn).remember("female", "sad")
    again = Presence(memory_store.conn)
    assert again.mood("male") == "neutral"
    assert again.mood("female") == "sad"
    assert "How are things" in again.greeting("female","Alex")
    now += 3*86400
    assert again.mood("female") == "neutral"
    assert "Welcome back, Alex" in again.greeting("female","Alex")
    assert "few days" in again.cue("female")


def test_fact_changes_refresh_profile(memory_store):
    memory_store.extract_facts("My name is Grace")
    fact = memory_store.facts()[0]
    memory_store.change_fact(fact["id"],"My name is Ada")
    assert memory_store.get_user_profile()["name"] == "Ada"
    memory_store.change_fact(fact["id"])
    assert "name" not in memory_store.get_user_profile()
    assert memory_store.facts() == []
    with pytest.raises(ValueError):
        memory_store.change_fact(None,"  ")


async def test_usage_and_budget(tmp_settings,memory_store):
    config = tmp_settings.preview(dict(provider="openai",price_input=5,price_output=25)).effective()
    class Client:
        meter = Meter(memory_store.conn,config)
        @measured
        async def chat(self, messages):
            return "hello"
        @measured_stream
        async def stream(self, messages):
            yield "hel"
            yield "lo"
    api = Client()
    await api.chat(["hey"])
    assert [chunk async for chunk in api.stream(["hey"])] == ["hel","lo"]
    stats = api.meter.public()
    assert stats["requests"] == 2 and stats["output"] == 2 * tokens("hello") and stats["cost"] > 0
    assert tokens({"images":["x"*100000]}) < 2000
    api.meter.limit = .00001
    with pytest.raises(ValueError, match="budget"):
        await api.chat(["hey"])
    assert Meter(memory_store.conn,dict(config,profile_name="other")).public()["requests"] == 0


@pytest.fixture
def companion(backend):
    backend.memory._embedder_loaded = True
    backend.memory.embedder = None
    backend.llm = FakeLLM()
    backend.tts = FakeTTS()
    backend._apply_user_settings()
    return backend


def test_local_voice_and_pack_persist(tmp_settings):
    patch = dict(tts_engine="aivis", tts_speaker=888753760, pack_id="1"*36,
                 pack_voice="M4", mascot_character="female", utility_model="tiny")
    tmp_settings.update(patch)
    store = SettingsStore(tmp_settings.path)
    assert all(store.get(k) == v for k, v in patch.items())
    assert store.public()["tts_voice"] == "M4"
    store.update({"mascot_character":"male"})
    assert not store.get("pack_id") and not store.get("pack_voice")


async def test_clipboard_utility_isolated(companion, monkeypatch):
    ws = FakeWebSocket()
    model = FakeLLM(reply="Short result")
    seen = []

    def create(config):
        seen.append(config["model"])
        return model

    monkeypatch.setattr("server.LLMEngine", create)
    companion.settings.update({"utility_model":"small", "local_only":False})
    data = dict(type="clipboard_tool", id="job", action="summarize", language="English",
                content="Sample text")
    await companion.handle_message(ws, data)
    assert ws.frames("clipboard_result")[-1]["content"] == "Short result"
    assert len(model.messages_seen) == 2
    assert model.messages_seen[1] == {"role":"user", "content":"Sample text"}
    assert model.meter is companion.llm.meter and companion.llm.messages_seen is None
    for patch in ({"content":" "}, {"action":"other"}, {"language":"bad"}, {"content":"a"*12001}):
        await companion.handle_message(ws, {**data, **patch})
        assert ws.frames("clipboard_result")[-1]["error"]
    companion.settings.update({"local_only":True})
    await companion.handle_message(ws, data)
    assert "Local Only" in ws.frames("clipboard_result")[-1]["error"]
    assert seen == ["small"]
    assert all(f["type"] == "clipboard_result" for f in ws.sent)


async def test_memory_editor_and_draft(companion,monkeypatch):
    ws = FakeWebSocket()
    await companion.handle_message(ws,{"type":"save_memory","content":"Prefers short replies"})
    facts = ws.frames("memories")[-1]["memories"]
    assert facts[0]["content"] == "Prefers short replies"
    await companion.handle_chat(ws,"Hello")
    assert "Prefers short replies" not in companion.llm.messages_seen[0]["content"]
    await companion.handle_chat(ws,"What length of replies do I like?")
    assert companion.llm.messages_seen[0]["content"].count("Prefers short replies") == 1
    companion.settings.update({"memory_model":"draft-model"})
    seen = []
    def model(cfg):
        seen.append(cfg["model"])
        return FakeLLM(reply="A possible note")
    monkeypatch.setattr("server.LLMEngine", model)
    await companion.handle_message(ws,{"type":"suggest_memory"})
    assert seen == ["draft-model"] and ws.frames("memory_draft")[0]["content"] == "A possible note"
    assert companion.memory.facts() == facts
    await companion.handle_message(ws,{"type":"delete_memory","id_memory":facts[0]["id"]})
    assert ws.frames("memories")[-1]["memories"] == []


@pytest.mark.parametrize("provider",["openai","ollama"])
async def test_one_turn_image_only(companion,provider):
    ws = FakeWebSocket()
    jpeg = base64.b64encode(bytes([255,216,255,200,100,255,217])).decode()
    image = "data:image/jpeg;base64," + jpeg
    companion.llm.provider = provider
    await companion.handle_message(ws, {"type":"chat","content":"What is this?","image":image})
    last = companion.llm.messages_seen[-1]
    if provider == "openai":
        assert last["content"][1]["image_url"]["url"] == image
    else:
        assert last["images"] == [jpeg]
    assert jpeg not in json.dumps(companion.memory.get_history())
    assert jpeg not in json.dumps(ws.sent)
    await companion.handle_chat(ws,"again")
    assert jpeg not in json.dumps(companion.llm.messages_seen)


async def test_no_accidental_attachment_or_context(companion):
    ws = FakeWebSocket()
    await companion.handle_message(ws, {"type":"chat","content":"Hi","image":"https://external.test"})
    assert ws.frames("error")
    assert companion.llm.messages_seen is None
    companion.settings.update({"context_turns":0})
    companion.memory.store_conversation("old text","old reply")
    await companion.handle_chat(ws,"Hi")
    assert "old text" not in json.dumps(companion.llm.messages_seen)


async def test_quiet_settings(companion):
    ws = FakeWebSocket()
    await companion.handle_message(ws,{"type":"desktop_quiet","quiet":True})
    assert not companion.desktop_quiet
    companion.settings.update({"desktop_awareness":True})
    await companion.handle_message(ws,{"type":"desktop_quiet","quiet":True})
    assert companion.desktop_quiet
    await companion.handle_message(ws,{"type":"focus_mode","active":True})
    assert companion.focus_mode

async def test_clipboard_cancel_only_matching_request(companion,monkeypatch):
    import asyncio
    started = asyncio.Event()
    finished = asyncio.Event()

    class SlowModel:
        async def chat(self, messages):
            started.set()
            try:
                await asyncio.Event().wait()
            finally:
                finished.set()

    monkeypatch.setattr("server.LLMEngine", lambda cfg:SlowModel())
    companion.settings.update({"local_only":False})
    ws = FakeWebSocket()
    await companion.route(ws, dict(type="clipboard_tool", action="translate", language="English", id="a",content="Hello"))
    await asyncio.wait_for(started.wait(),1)
    await companion.route(ws, dict(type="cancel_clipboard",id="b"))
    assert not finished.is_set()
    await companion.route(ws, dict(type="cancel_clipboard",id="a"))
    assert finished.is_set()
    assert companion.request_task is None and not ws.sent
    companion.request_task=asyncio.create_task(asyncio.sleep(10))
    await companion.route(ws, dict(type="cancel_clipboard",id="a"))
    assert not companion.request_task.done()
    await companion.stop_request()


async def test_long_read_aloud_sends_ordered_local_parts(companion,monkeypatch):
    from tts import spoken_text
    seen = []
    async def packet(engine,text):
        seen.append(text)
        return {"type":"tts_audio","audio":"sample"}
    monkeypatch.setattr("server.tts_packet",packet)
    text = "First paragraph. " + ("This is **local** text. " * 215) + "Last sentence."
    ws = FakeWebSocket()
    await companion.handle_message(ws,dict(type="read_aloud",read_id="sample",content=text))
    assert len(seen)>5 and all(0<len(x)<=440 for x in seen)
    assert " ".join(seen) == spoken_text(text)
    assert len(ws.frames("tts_audio"))==len(seen) and all(p["read_id"]=="sample" for p in ws.sent)
    assert ws.sent[-1]["type"]=="tts_done" and not ws.sent[-1]["audio_unavailable"]
    assert companion.llm.messages_seen is None


async def test_read_cancel_stops_only_matching_narration(companion, monkeypatch):
    import asyncio
    pending = asyncio.Event()
    calls = 0

    async def packet(engine, text):
        nonlocal calls
        calls += 1
        if calls == 2:
            pending.set()
            await asyncio.Event().wait()
        return {"type": "tts_audio", "audio": "sample"}

    monkeypatch.setattr("server.tts_packet", packet)
    ws = FakeWebSocket()
    await companion.route(ws, dict(type="read_aloud", read_id="a", content="Once upon a time. " * 150))
    await asyncio.wait_for(pending.wait(), 2)
    await companion.route(ws, dict(type="cancel_read", read_id="older"))
    assert not companion.request_task.done()
    await companion.route(ws, dict(type="cancel_read", read_id="a"))
    assert companion.request_task is None
    assert len(ws.frames("tts_audio")) == 1
    await companion.route(ws, dict(type="read_aloud", read_id="b", content="A new story."))
    await companion.route(ws, dict(type="cancel_read", read_id="a"))
    await asyncio.wait_for(companion.request_task, 2)
    assert [p["read_id"] for p in ws.frames("tts_audio")] == ["a", "b"]
    assert calls == 3
