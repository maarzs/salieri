"""No provider keys or external connections are needed for these checks."""
import base64
from pathlib import Path

import pytest

from conftest import FakeLLM, FakeWebSocket
from tools.command_router import candidates, choose_command


class Router(FakeLLM):
    def __init__(self, action="violin"):
        super().__init__()
        self.action = action
        self.calls = []

    async def chat_with_tools(self, messages, tools):
        self.calls.append((messages, tools))
        if self.action == "unsupported":
            raise RuntimeError("Provider does not support tools")
        if isinstance(self.action, list):
            return {"tool_calls":self.action}
        return {"tool_calls":[{"name":"run_local_command","arguments":{"action":self.action}}]}


@pytest.mark.parametrize("text", [
    "What does a violin sound like?", "How do you play violin?", "Explain how to sing",
    "Do you like music?", "Don't play the violin please.", "I said 'play a violin'.",
    "Jangan mainkan biola", "Can you teach me to play a violin?",
    'Play "Violin Concerto in D Major"', "Tell me about music",
    "If you could sing, what would you sing?", "How was your day?",
])
def test_no_proposals_for_discussion(text):
    assert not candidates(text)


@pytest.mark.parametrize("action", [
    "unsupported", "delete", "tasks", "sing", [], [{},{}],
    [{"name":"run_local_command","arguments":{"action":"violin","text":"cancel timer"}}],
    [{"name":"run_local_command","arguments":"violin"}],
    [{"name":"other","arguments":{"action":"violin"}}],
])
async def test_reject_invalid_or_unrelated_call(action):
    assert await choose_command(Router(action), "Any chance of hearing some violin?") is None


async def test_model_can_select_only_local_builtins(backend):
    backend.llm = Router()
    backend.tts.set_enabled(False)
    ws = FakeWebSocket()
    await backend.handle_chat(ws, "sing for me")
    await backend.handle_chat(ws, "play a violin")
    assert not backend.llm.calls
    clip = (Path(__file__).parents[1]/"stage"/"chamber.wav").read_bytes()
    assert ws.frames("tts_audio")[-1]["show"] == "violin"
    assert base64.b64decode(ws.frames("tts_audio")[-1]["audio"]) == clip
    request = "I'm in the mood for a little violin tonight."
    await backend.handle_chat(ws, request)
    (messages, tools), = backend.llm.calls
    assert len(messages)==2 and messages[-1] == {"role":"user", "content":request}
    assert "sing for me" not in str(messages)
    assert tools[0]["function"]["parameters"]["properties"]["action"]["enum"] == ["violin"]
    assert ws.frames("chat_response")[-1]["source"] == "assisted"
    assert base64.b64decode(ws.frames("tts_audio")[-1]["audio"]) == clip
    await backend.handle_chat(ws, "again")
    assert len(backend.llm.calls) == 1 and len(ws.frames("tts_audio")) == 4
    assert [p["show"] for p in ws.frames("tts_audio")] == ["sing", "violin", "violin", "violin"]
    await backend.handle_chat(ws, "something else")
    assert ws.frames("tts_audio")[-1]["show"] == "music_box"
    assert not backend.llm.messages_seen


async def test_offline_and_quiet_settings_apply_to_assisted_requests(backend):
    backend.llm = Router()
    ws = FakeWebSocket()
    request = "Aku pengen dengar alunan biola sebentar."
    backend.settings.update({"local_only": True})
    await backend.handle_chat(ws,request)
    assert not backend.llm.calls and not ws.frames("tts_audio")
    backend.settings.update({"local_only":False})
    backend.desktop_quiet = True
    await backend.handle_chat(ws,request)
    assert len(backend.llm.calls)==1 and not ws.frames("tts_audio")
    assert ws.frames("chat_response")[-1]["show"] == "stop"


async def test_assisted_read_returns_real_timer_status(backend):
    backend.llm = Router("running_timers")
    backend.tts.enabled = False
    ws = FakeWebSocket()
    await backend.handle_chat(ws, "Are there any countdowns still going?")
    reply = ws.frames("chat_response")[-1]
    assert reply["source"] == "assisted" and "No timers" in reply["content"]
    assert len(backend.llm.calls) == 1 and not backend.llm.messages_seen


async def test_declined_call_returns_to_normal_stream(backend):
    backend.llm = Router([])
    backend.memory._embedder_loaded = True
    backend.tts.enabled = False
    ws = FakeWebSocket()
    await backend.handle_chat(ws, "Some violin?")
    assert ws.frames("chat_response")[-1]["source"] == "ai"
    assert len(backend.llm.calls)==1 and ws.frames("chat_stream")
    assert not ws.frames("tts_audio")
