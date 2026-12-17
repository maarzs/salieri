"""A button must refer to exactly one local conversation turn."""
import time
from datetime import date

import pytest
from conftest import FakeWebSocket
from tools.organizer import tasks
from tools.proposals import Draft


@pytest.fixture
def send(backend):
    backend.tts.enabled = False
    ws = FakeWebSocket()

    async def chat(text, offer=None):
        packet = {"type": "chat", "content": text}
        if offer:
            packet["choice"] = offer["token"]
        await backend.handle_message(ws, packet)
        reply = ws.frames("chat_response")[-1]
        assert reply["local"]
        return reply

    return chat


async def test_reminder_button_cannot_replay_or_cross_prompts(backend, send):
    first = (await send("remind me to call Sam"))["followup"]
    answer = first["items"][0]["reply"]
    assert "call Sam" in (await send(answer, first))["content"]
    assert "out of date" in (await send(answer, first))["content"]
    await send("remind me to buy milk")
    stale = await send(answer, first)
    assert "out of date" in stale["content"]
    assert len(backend.reminders.list_reminders()) == 1
    assert "buy milk" in (await send(answer, stale["followup"]))["content"]


async def test_pick_task_then_undo(backend, send):
    await send("add a task to finish the slides today")
    await send("add a task to check the links today")
    await send("Which tasks are due today?")
    pick = (await send("mark that as done"))["followup"]
    item = next(i for i in pick["items"] if "check the links" in i["label"])
    done = await send(item["reply"], pick)
    assert [t["title"] for t in tasks(backend.reminders) if t["done"]] == ["check the links"]
    undo, = done["followup"]["items"]
    await send(undo["reply"], done["followup"])
    assert not any(t["done"] for t in tasks(backend.reminders))


@pytest.mark.parametrize("index,saved", [(0, True), (1, False)])
async def test_draft_buttons(backend, send, index, saved):
    store = backend.reminders
    store.pending = time.monotonic() + 120, Draft("task", "Buy milk", date.today().isoformat())
    offer = backend.quick_replies.offer(store, backend.memory)["followup"]
    await send(offer["items"][index]["reply"], offer)
    assert bool(tasks(store)) == saved


async def test_reject_unoffered_reply_and_expired_prompt(backend, send, monkeypatch):
    first = (await send("set a timer"))["followup"]
    stale = await send("60 minutes", first)
    assert "out of date" in stale["content"]
    expiry, _ = backend.reminders.pending
    with monkeypatch.context() as patch:
        patch.setattr(time, "monotonic", lambda: expiry + 1)
        assert not backend.quick_replies.accept(
            backend.reminders, backend.memory, stale["followup"]["token"], "30 seconds")
    assert not backend.reminders.list_reminders()
