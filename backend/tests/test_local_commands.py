"""Local chat must work with neither a provider nor an embedding model."""
import asyncio
import time

import pytest
from conftest import FakeWebSocket
from tools.reminders import ReminderStore, reminder_scheduler, parse_time
from tools.local_commands import duration


@pytest.fixture
def offline(backend):
    class Offline:
        def __getattr__(self, method):
            pytest.fail(f"Unexpected provider access: {method}")

    backend.llm = Offline()
    backend.memory.search = lambda *a, **kw: pytest.fail("Unexpected retrieval")
    backend.tts.enabled = False
    return backend


@pytest.mark.parametrize("question, seconds", [
    ("run a 30 second timer", 30),
    ("Can you start a thirty-second timer please?", 30),
    ("Salieri, set a timer for 45 seconds.", 45),
    ("timer 1m30s", 90),
    ("Set a one minute and fifteen second timer", 75),
    ("start a timer for 1.5 minutes", 90),
    ("Tolong pasang timer 30 detik", 30),
    ("pasang timer satu setengah jam", 5400),
    ("timer satu jam setengah", 5400),
    ("timer seperempat jam", 900),
    ("set timer setengah jam", 1800),
    ("timer satu menit tiga puluh detik", 90),
    ("timer selama dua puluh lima menit", 1500),
    ("timer lima belas detik", 15),
    ("timer sejam dan lima menit", 3900),
    ("remind me in 3 seconds to look up", 3),
    ("remind me to call Kai in ten minutes", 600),
    ("ingatkan aku 30 detik lagi untuk berdiri", 30),
])
async def test_local_schedule(offline, question, seconds):
    ws = FakeWebSocket()
    start = time.time()
    await offline.handle_message(ws, {"type":"chat","content":question})
    row, = offline.reminders.list_reminders()
    assert start + seconds <= row["fire_at"] <= time.time()+seconds
    assert ws.frames("reminder_set")[0]["id"] == row["id"]
    assert ws.frames("chat_response")[0]["local"]
    assert ws.frames("tts_done")
    assert not ws.frames("error")


@pytest.mark.parametrize("question",["set a timer", "timer 0s", "run a -30 second timer",
    "start a 30 minute timer and another for 5", "remind me at 25:72 to work", "timer 3 elephants"])
async def test_ambiguous_never_fakes_success(offline, question):
    ws = FakeWebSocket()
    await offline.handle_chat(ws,question)
    assert ws.frames("chat_response") and not offline.reminders.list_reminders()
    assert not ws.frames("reminder_set")


async def test_list_and_disambiguate(offline):
    ws = FakeWebSocket()
    for request in ["timer 5s","run a 30 second timer","remind me in 1 hour to call Ray",
                    "cancel timer", "how much time is left?"]:
        await offline.handle_chat(ws, request)
    assert len(offline.reminders.list_reminders()) == 3
    assert "Which timer" in ws.frames("chat_response")[-2]["content"]
    assert "#1" in ws.frames("chat_response")[-1]["content"]
    for request in ["cancel timer #1","stop my timer","list reminders"]:
        await offline.handle_chat(ws,request)
    assert len(ws.frames("reminder_cancelled")) == 2
    assert "call Ray" in ws.frames("chat_response")[-1]["content"]
    assert len(offline.reminders.list_reminders()) == 1


async def test_timer_wakes_idle_scheduler(offline):
    fired = asyncio.Queue()
    task = asyncio.create_task(reminder_scheduler(offline.reminders, fired.put, interval=60))
    try:
        await asyncio.sleep(.01)
        start = time.time()
        await offline.handle_chat(FakeWebSocket(), "start a 1 second timer")
        row = await asyncio.wait_for(fired.get(), 2.5)
        assert time.time() >= row["fire_at"] >= start + 1
        assert row["kind"] == "timer"
        assert offline.reminders.list_reminders() == []
    finally:
        task.cancel()
        await asyncio.gather(task,return_exceptions=True)


async def test_local_utility_commands(offline):
    ws = FakeWebSocket()
    for request in ["remember that I play bass","what do you remember about me?",
                    "what time is it?", "what day is it?", "/help"]:
        await offline.handle_chat(ws,request)
    assert "play bass" in ws.frames("chat_response")[1]["content"]
    assert len(ws.frames("chat_response")) == 5


@pytest.mark.parametrize("question", [
    "what time is it now", "can you tell me the time", "sekarang jam berapa",
    "What's the time right now?", "What’s the current time?", "jam berapa?",
])
async def test_local_clock(offline, question):
    ws = FakeWebSocket()
    before = time.strftime("%H:%M")
    await offline.handle_chat(ws, question)
    after = time.strftime("%H:%M")
    reply, = ws.frames("chat_response")
    assert reply["source"] == "local"
    assert before in reply["content"] or after in reply["content"]


@pytest.mark.parametrize("question", [
    "what day is it today", "what's the date today", "hari ini tanggal berapa",
    "hari ini hari apa?", "what about the date?",
])
async def test_local_date(offline, question):
    ws = FakeWebSocket()
    before = time.strftime("%Y")
    await offline.handle_chat(ws, question)
    reply, = ws.frames("chat_response")
    assert reply["source"] == "local"
    assert before in reply["content"] or time.strftime("%Y") in reply["content"]


@pytest.mark.parametrize("text", [
    "what time is it in Tokyo", "what time is my meeting", "what time is it in the story",
    "how do I ask what time is it now", "how much time is left in the movie",
])
def test_local_clock_not_matched_for_non_clock_queries(offline, text):
    from tools.local_commands import dispatch
    assert dispatch(text, offline.reminders, offline.memory) is None


def test_time_validation():
    assert parse_time("in 30 seconds") == pytest.approx(time.time()+30,abs=.2)
    assert parse_time("at 25:00") is None
    assert parse_time("at 15pm") is None
    assert duration("3 minutes and") is None
    assert duration("0s") is None


def test_migrate_existing_reminders(tmp_path):
    import sqlite3
    path = tmp_path / "existing.db"
    conn = sqlite3.connect(path)
    conn.execute("CREATE TABLE reminders (id INTEGER PRIMARY KEY, message TEXT, fire_at INTEGER, recurring TEXT, created_at INTEGER)")
    conn.execute("INSERT INTO reminders VALUES(1,'Existing',10,NULL,0)")
    conn.commit()
    conn.close()
    store = ReminderStore(path)
    assert store.list_reminders()[0]["kind"] == "reminder"
    store.close()

async def test_local_routine_flow_and_daily_briefing(offline):
    ws = FakeWebSocket()
    await offline.handle_chat(ws, "add routine Read")
    routine = ws.frames("organizer")[-1]["board"]["routines"][-1]
    assert routine["title"].lower() == "read" and routine["done"] is False

    await offline.handle_chat(ws, "check routine Read")
    checked = next(r for r in ws.frames("organizer")[-1]["board"]["routines"] if r["id"] == routine["id"])
    assert checked["done"] is True and checked["streak"] >= 1

    await offline.handle_chat(ws, "undo routine #1")
    undone = next(r for r in ws.frames("organizer")[-1]["board"]["routines"] if r["id"] == routine["id"])
    assert undone["done"] is False

    await offline.handle_chat(ws, "Brief me")
    brief = ws.frames("chat_response")[-1]
    assert brief["source"] == "local" and "read" in brief["content"].lower()


async def test_local_routine_flow_indonesian(offline):
    ws = FakeWebSocket()
    await offline.handle_chat(ws, "tambah rutinitas Minum air")
    routine = ws.frames("organizer")[-1]["board"]["routines"][-1]
    assert routine["title"].lower() == "minum air" and routine["done"] is False

    await offline.handle_chat(ws, "selesai rutinitas Minum air")
    assert any(r["title"].lower() == "minum air" and r["done"] for r in ws.frames("organizer")[-1]["board"]["routines"])

    await offline.handle_chat(ws, "batalkan rutinitas Minum air")
    undone = next(r for r in ws.frames("organizer")[-1]["board"]["routines"] if r["title"].lower() == "minum air")
    assert undone["done"] is False
    assert ws.frames("chat_response")[-1]["source"] == "local"
