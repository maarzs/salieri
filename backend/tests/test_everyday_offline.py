"""Everyday requests through the offline dispatcher and temporary stores."""
import time

import pytest
from conftest import FakeWebSocket

from tools.local_commands import dispatch
from tools.reminders import ReminderStore


@pytest.fixture
def store(tmp_path):
    db = ReminderStore(tmp_path / "everyday.db")
    yield db
    db.close()


@pytest.fixture
def ask(store, memory_store):
    def chat(text):
        reply = dispatch(text, store, memory_store)
        assert reply is not None and reply.text, text
        memory_store.store_conversation(text, reply.text, source="local")
        return reply.text

    return chat


@pytest.mark.parametrize("start, remaining, cancel, label", [
    ("Start a 30 second timer for the eggs", "how much longer?", "cancel it", "eggs"),
    ("tolong pasang timer 30 detik untuk teh", "berapa lama lagi?", "batalkan timer", "teh"),
])
def test_everyday_timer(ask, store, start, remaining, cancel, label):
    before = time.time()
    ask(start)
    after = time.time()
    timer, = store.list_reminders()
    assert timer["kind"] == "timer"
    assert label in timer["label"].casefold()
    assert timer["paused"] is None
    assert before + 29 <= timer["fire_at"] <= after + 31

    assert label in ask(remaining).casefold()
    assert store.list_reminders() == [timer]

    if label == "eggs":
        ask("give it another ten seconds")
        extended, = store.list_reminders()
        assert extended["id"] == timer["id"]
        assert extended["label"] == timer["label"]
        assert extended["paused"] is None
        assert extended["fire_at"] == pytest.approx(timer["fire_at"] + 10, abs=2)

        before_pause = time.time()
        ask("pause it")
        after_pause = time.time()
        paused, = store.list_reminders()
        assert paused["id"] == timer["id"]
        assert paused["paused"] is not None
        assert max(0, extended["fire_at"] - after_pause - 2) <= paused["paused"]
        assert paused["paused"] <= max(0, extended["fire_at"] - before_pause + 2)

    ask(cancel)
    assert store.list_reminders() == []


def test_everyday_agenda_filters_by_day(ask):
    ask("add task pears today")
    ask("add task oranges tomorrow")
    assert "oranges" in ask("Do I have anything planned for tomorrow?").casefold()
    today = ask("What do I have going on today?").casefold()
    assert "oranges" not in today and "pears" in today


def test_lookup_does_not_change_reminder(ask, store):
    ask("Remind me in an hour to check the oven")
    before = store.list_reminders()
    assert "oven" in ask("What did I just ask you to remind me about?")
    assert before == store.list_reminders()
    ask("actually make it in 45 minutes instead")
    after, = store.list_reminders()
    assert after["id"] == before[0]["id"]
    assert after["fire_at"] == pytest.approx(time.time()+2700, abs=2)


async def test_social_replies_stay_offline_and_do_not_swallow_conversation(backend):
    backend.tts.enabled=False
    backend.settings.update({"local_only":True})
    ws=FakeWebSocket()
    for i,text in enumerate(["Hey, Salieri!", "Thank you.", "Maestro, apa kabar?", "kamu bisa apa?"],1):
        await backend.handle_chat(ws,text)
        assert len(ws.frames("chat_response"))==i
        assert ws.frames("chat_response")[-1]["source"]=="local"
    await backend.handle_chat(ws,"How are you making the music?")
    assert ws.frames("error")[-1]["local_miss"]
    assert not backend.reminders.list_reminders()


@pytest.mark.parametrize("text,confirmation",[("I'm tired","yes"),("aku capek","boleh")])
async def test_break_needs_confirmation(backend,text,confirmation):
    ws=FakeWebSocket()
    backend.settings.update({"local_only":True})
    backend.tts.enabled=False
    await backend.handle_chat(ws,text)
    offer=ws.frames("chat_response")[-1]["followup"]
    assert not backend.reminders.list_reminders()
    await backend.handle_chat(ws,"no thanks")
    await backend.handle_chat(ws,"go ahead",choice=offer["token"])
    assert not backend.reminders.list_reminders()
    await backend.handle_chat(ws,text)
    await backend.handle_chat(ws,confirmation)
    timer,=backend.reminders.list_reminders()
    assert timer["kind"]=="timer" and timer["label"]=="Break"
    assert timer["fire_at"]==pytest.approx(time.time()+300,abs=2)
