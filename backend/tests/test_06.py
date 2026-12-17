"""Local Only and planner integration. No network or device needed."""
import pytest

from conftest import FakeWebSocket
from tools.organizer import organize


async def test_local_only_rejects_fallback_and_network_features(backend, monkeypatch):
    ws = FakeWebSocket()
    await backend.handle_message(ws, {"type":"update_settings","settings":{"local_only":True}})
    assert ws.frames("settings")[-1]["settings"]["local_only"]
    assert backend.stt.local_only and backend.tts.voice == "F4"

    class Block:
        def __getattr__(self, name):
            raise AssertionError(name)
    backend.llm = Block()
    await backend.handle_chat(ws, "Write a story")
    assert "Nothing was sent" in ws.frames("error")[-1]["message"]
    assert backend.memory.get_history() == []
    for kind, expected in [("list_models","models"), ("test_connection","test_result"), ("suggest_memory","memory_error")]:
        await backend.handle_message(ws, {"type":kind})
        assert "Local Only" in ws.frames(expected)[-1]["message"]
    await backend.handle_message(ws, {"type":"voice_tools","action":"download"})
    assert "Local Only" in ws.frames("voice_tools")[-1]["error"]
    monkeypatch.setattr("tts._render", lambda *args: (bytes(640), 16000))
    await backend.handle_message(ws, {"type":"voice_tools","action":"preview","tts_voice":"M4"})
    await backend.voice_tools.tasks["preview"]
    assert ws.frames("voice_tools")[-1]["audio"].startswith("UklG")
    await backend.handle_chat(ws, "add task Review slides")
    await backend.handle_chat(ws, "Brief me.")
    assert "Review slides" in ws.frames("chat_response")[-1]["content"]
    assert ws.frames("chat_response")[-1]["source"] == "local"
    await backend.handle_message(ws, {"type":"update_settings","settings":{"local_only":False}})
    assert not backend.stt.local_only and backend.tts.voice == "F4"


def test_actions_create_timer_and_explicit_finish_is_idempotent(backend):
    def act(action,**fields):
        return organize(dict(action=action,id="msg-1",**fields),backend.reminders,backend.memory)
    assert act("add_timer",seconds=0).get("error")
    assert act("add_timer",seconds=30,title="Tea")["board"]["reminders"][0]["label"] == "Tea"
    task, = act("add_task",title="Tea")["board"]["tasks"]
    assert act("finish_task",item_id=task["id"])["completed"] == "Tea"
    assert act("finish_task",item_id=task["id"])["board"]["tasks"][0]["done"]


def test_missing_whisper_model_never_downloads_in_local_only(monkeypatch):
    from stt import STTEngine
    engine = STTEngine()
    engine.local_only = True
    def load(size, local_only=False):
        if not local_only:
            pytest.fail("Attempted online download")
        raise FileNotFoundError()
    monkeypatch.setattr(engine,"_load_model",load)
    with pytest.raises(RuntimeError,match="Local Only"):
        engine._transcribe(bytes(32000))
