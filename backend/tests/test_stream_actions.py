"""Native tool calls in normal conversation, including tool-only streams."""
from types import SimpleNamespace as Obj

import pytest

from conftest import FakeWebSocket
from llm import LLMEngine


def packet(args=None, name="", finish=None, index=0, text=""):
    calls = [] if args is None else [Obj(index=index, function=Obj(name=name, arguments=args))]
    return Obj(choices=[Obj(delta=Obj(content=text, tool_calls=calls), finish_reason=finish)])


def play(action):
    return [packet('{"act', "run_local_"), packet('ion":"' + action + '"}', "command"),
            packet(finish="tool_calls"), Obj(choices=[])]


def provider(backend, chunks):
    requests = []

    async def create(**kw):
        requests.append(kw)

        async def stream():
            for chunk in chunks:
                yield chunk
        return stream()

    backend.memory._embedder_loaded = True
    backend.tts.enabled = False
    engine = LLMEngine({"provider": "openai"})
    engine._initialized = True
    engine._client = Obj(chat=Obj(completions=Obj(create=create)))
    engine.meter = getattr(backend.llm, "meter", None)
    backend.llm = engine
    return requests


@pytest.mark.parametrize("text,action", [
    ("play an instrument", "violin"), ("try that", "violin"),
    ("the latter sounds great", "music_box"), ("you choose", "hum"),
])
async def test_single_request_with_conversation(backend, text, action):
    requests = provider(backend, play(action))
    ws = FakeWebSocket()
    offer = "Want a violin or a music box?"
    backend.memory.store_conversation("What could you play?", offer, source="ai")
    await backend.handle_chat(ws, text)
    call, = requests
    assert call["messages"][-2]["content"] == offer
    assert call["messages"][-1]["content"] == text
    action_field = call["tools"][0]["function"]["parameters"]["properties"]["action"]
    assert action in action_field["description"].split()
    assert "Performances include" not in call["messages"][0]["content"]
    response, = ws.frames("chat_response")
    assert response["source"] == "assisted"
    assert not ws.frames("chat_stream")
    clip, = ws.frames("tts_audio")
    assert clip["show"] == action
    assert len(ws.frames("tts_done")) == 1
    assert backend.memory.get_recent_context(1)[1]["content"] == response["content"]
    if backend.llm.meter:
        assert backend.llm.meter.last["output"] > 0


@pytest.mark.parametrize("chunks", [
    play("delete"), play("violin")[:2],
    play("violin")[:2] + [packet(finish="length")],
    [packet('{"action":"violin","path":"file"}', "run_local_command", "tool_calls")],
    [packet('{', "run_local_command", "tool_calls")],
    [packet('{"action":[]}', "run_local_command", "tool_calls")],
    play("violin")[:2] + [packet('{}', "other", "tool_calls", 1)],
])
async def test_invalid_calls_never_play(backend, chunks):
    provider(backend, chunks)
    ws = FakeWebSocket()
    await backend.handle_chat(ws, "try that")
    assert not ws.frames("tts_audio") and not ws.frames("chat_response")
    assert not backend.stage.previous


async def test_second_selection_uses_the_same_clip_and_an_encore_line(backend):
    calls = provider(backend, play("violin"))
    ws = FakeWebSocket()
    await backend.handle_chat(ws, "play an instrument")
    await backend.handle_chat(ws, "try that")
    first, encore = ws.frames("chat_response")
    assert len(calls) == 2 and first["content"] != encore["content"]
    assert calls[1]["messages"][-2]["content"] == first["content"]
    a, b = ws.frames("tts_audio")
    assert a["audio"] == b["audio"] and a["show"] == b["show"] == "violin"


async def test_quiet_and_local_only(backend):
    requests = provider(backend, play("violin"))
    ws = FakeWebSocket()
    backend.desktop_quiet = True
    await backend.handle_chat(ws, "play an instrument")
    assert ws.frames("chat_response")[-1]["show"] == "stop"
    backend.settings.update({"local_only": True})
    await backend.handle_chat(ws, "try that")
    assert len(requests) == 1 and not ws.frames("tts_audio")


async def test_text_stays_text(backend):
    requests = provider(backend, [packet(text="I'll "), packet(text="pass.", finish="stop")])
    ws = FakeWebSocket()
    await backend.handle_chat(ws, "Don't play anything.")
    assert "tools" not in requests[0]
    assert ws.frames("chat_response")[-1]["content"] == "I'll pass."
    assert len(ws.frames("chat_stream")) == 2 and not ws.frames("tts_audio")


async def test_incompatible_provider_retries_only_before_first_packet(backend):
    provider(backend, [])
    calls = []

    async def create(**kw):
        calls.append(set(kw))
        if "stream_options" in kw:
            raise TypeError("unexpected keyword argument 'stream_options'")

        async def stream():
            if "tools" in kw:
                raise TypeError("unexpected keyword argument 'tools'")
            yield packet(text="Which one?", finish="stop")
        return stream()

    backend.llm._client.chat.completions.create = create
    ws = FakeWebSocket()
    await backend.handle_chat(ws, "try that")
    assert len(calls) == 3 and not backend.llm.stream_tools
    assert ws.frames("chat_response")[-1]["content"] == "Which one?"
    assert not ws.frames("tts_audio")


async def test_ollama_structured_call(backend):
    provider(backend, [])

    async def chat(**kw):
        assert kw["tools"]

        async def stream():
            fn = {"name": "run_local_command", "arguments": {"action": "violin"}}
            yield {"message": {"tool_calls": [{"function": fn}]}, "done": False}
            yield {"message": {}, "done": True}
        return stream()

    backend.llm.provider = "ollama"
    backend.llm._client = Obj(chat=chat)
    ws = FakeWebSocket()
    await backend.handle_chat(ws, "play an instrument")
    assert [f["show"] for f in ws.frames("tts_audio")] == ["violin"]


async def test_no_playback_on_interrupted_stream(backend):
    provider(backend, [])
    count = 0

    async def create(**kw):
        nonlocal count
        count += 1

        async def stream():
            yield packet('{"action":"violin"}', "run_local_command")
            raise TypeError("tools unsupported")
        return stream()

    backend.llm._client.chat.completions.create = create
    ws = FakeWebSocket()
    await backend.handle_chat(ws, "try that")
    assert count == 1 and ws.frames("error") and not ws.frames("tts_audio")
