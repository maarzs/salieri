"""Planner and command tests, no provider or network."""
import asyncio
from datetime import date, datetime, timedelta
import time
import pytest

from tools.local_commands import dispatch
from tools.organizer import organize, next_task
from tools.reminders import ReminderStore, reminder_scheduler


@pytest.fixture
def store(tmp_path):
    database = ReminderStore(tmp_path / "planner.db")
    yield database
    database.close()


@pytest.fixture
def ask(store, memory_store):
    def receive(text):
        reply = dispatch(text, store, memory_store)
        assert reply is not None, text
        memory_store.store_conversation(text, reply.text)
        return reply
    return receive


def test_followups_and_named_timer(ask, store):
    assert "How long" in ask("set a timer").text
    ask("30 seconds")
    ask("timer 2 minutes named tea")
    assert "Which timer" in ask("pause that timer").text
    ask("#2")
    first, second = store.list_reminders()
    assert first["paused"] is None and second["paused"] == pytest.approx(120, abs=1)
    ask("add another five minutes to the tea timer")
    assert store.list_reminders()[1]["paused"] == pytest.approx(420, abs=1)
    ask("resume tea timer")
    assert store.list_reminders()[1]["fire_at"] == pytest.approx(time.time()+420, abs=1)
    ask("cancel timer tea")
    ask("add another five minutes")
    assert store.list_reminders()[0]["fire_at"] == pytest.approx(time.time()+330, abs=1)


def test_task_and_note(ask, store):
    ask("add a task")
    ask("buy milk")
    ask("add task buy apples tomorrow")
    assert next_task(store) == "buy milk"
    result = ask("show my tasks for today").text
    assert "milk" in result and "apples" not in result
    assert ask("complete task #1").event["completed"] == "buy milk"
    assert not next_task(store)
    ask("take a note")
    ask("train to Rome")
    assert "Rome" in ask("search notes for train").text
    assert "Rome" in ask("what was I doing earlier?").text


def test_contextual_reminders(ask, store):
    ask("take a note: call Kai")
    ask("remind me about that tomorrow")
    row, = store.list_reminders()
    assert row["message"] == "call Kai"
    assert datetime.fromtimestamp(row["fire_at"]).date() == date.today()+timedelta(days=1)
    ask("snooze reminder #1 for 10 minutes")
    assert store.list_reminders()[0]["fire_at"] == row["fire_at"]+600
    ask("edit reminder 1 to call Kim")
    assert store.list_reminders()[0]["message"] == "call Kim"
    ask("remind me to get groceries")
    ask("in 10 minutes")
    assert store.list_reminders()[0]["message"] == "get groceries"


def test_device_intents(ask):
    assert ask("mute yourself").event == {"type":"voice_toggle", "enabled":False}
    assert ask("go to sleep for an hour").event == {"type":"sleep_toggle", "seconds":3600}
    assert ask("wake up").event["seconds"] == 0


@pytest.mark.parametrize("text,answer", [
    ("calculate 15% of 350,000", "52,500"),
    ("calculate (24+3) / 9", "3"),
    ("convert 75 Fahrenheit to Celsius", "23.888"),
    ("convert 3 feet to meters", "0.9144"),
    ("1 / 0", "undefined"),
])
def test_arithmetic(ask, text, answer):
    assert answer in ask(text).text


async def test_paused_and_fired_alerts(store, memory_store):
    timer = store.add_reminder("timer", time.time()+30, kind="timer")
    organize({"action":"pause","id":timer}, store, memory_store)
    store.conn.execute("UPDATE reminders SET fire_at=0 WHERE id=?", (timer,))
    store.add_reminder("tea", time.time()-1)
    fired = asyncio.Queue()
    job = asyncio.create_task(reminder_scheduler(store, fired.put))
    try:
        assert (await asyncio.wait_for(fired.get(),2))["message"] == "tea"
        assert not store.get_due_reminders()
        board = organize({},store,memory_store)["board"]
        alert, = board["alerts"]
        snoozed = organize({"action":"snooze_alert","id":alert["id"]},store,memory_store)["board"]
        assert not snoozed["alerts"]
        assert snoozed["reminders"][0]["fire_at"] == pytest.approx(time.time()+600,abs=1)
        assert snoozed["reminders"][1]["paused"] is not None
    finally:
        job.cancel()
        await asyncio.gather(job, return_exceptions=True)


def test_validation(ask, store, memory_store):
    ask("add task do homework")
    result = organize({"action":"edit_task", "id":1, "title":"", "day":"invalid"},store,memory_store)
    assert result["error"] and result["board"]["tasks"][0]["title"] == "do homework"
    ask("start timer")
    store.pending = time.monotonic()-1,"timer"
    assert dispatch("30 seconds", store, memory_store) is None
    assert dispatch("Explain how a timer works",store,memory_store) is None


def test_protocol_envelope(store, memory_store):
    added = organize(dict(id="msg-1", action="add_task", title="tea"), store, memory_store)
    task, = added["board"]["tasks"]
    packet = dict(id="msg-2", item_id=task["id"], action="toggle_task")
    assert organize(packet, store, memory_store)["completed"] == "tea"


def test_workday_chat(ask, store):
    ask("add a task to finish the slides today")
    ask("take a note")
    ask("Use the blue cover for the slides")
    assert "blue cover" in ask("what was my note about the slides?").text
    ask("remind me to stretch in 10 minutes")
    for question in ("what do I have to do today?", "what’s on my plate today?"):
        agenda = ask(question).text
        assert "Task #1 · finish the slides" in agenda
        if datetime.fromtimestamp(store.list_reminders()[0]["fire_at"]).date() == date.today():
            assert "Reminder #1 · stretch" in agenda
    ask("timer 30 seconds")
    assert "left" in ask("how much longer?").text
    assert "paused" in ask("pause it").text
    assert "resumed" in ask("resume it").text
    assert "Cancelled timer" in ask("cancel it").text
    assert "No timers" in ask("what timers do I have?").text
    assert "stretch" in ask("what reminders do I have?").text


def test_timer_reference_must_be_current(ask, store, memory_store):
    ask("timer 5 minutes named tea")
    ask("timer 10 minutes named coffee")
    ask("pause it")
    tea, coffee = store.list_reminders()
    assert not tea["paused"] and coffee["paused"]
    store.cancel_reminder(str(coffee["id"]))
    assert "no longer" in ask("cancel it").text
    ask("show my timers")
    ask("what time is it now?")
    assert dispatch("cancel it", store, memory_store) is None
    ask("show my timers")
    store.pending = time.monotonic() - 1, store.pending[1]
    assert dispatch("pause it", store, memory_store) is None
    assert store.list_reminders() == [tea]


def test_clock_calculation_crosses_midnight(ask, monkeypatch):
    stamp = datetime(2026, 12, 31, 23, 50).timestamp()
    monkeypatch.setattr(time, "time", lambda: stamp)
    for question in ("And what time will it be 25 minutes from now?", "what time is it in 25 minutes?"):
        reply = ask(question).text
        assert "00:15" in reply and "2027" in reply

def test_planner_repeat_edits_persist_and_clear(store, memory_store):
    monday = datetime.now().replace(hour=9, minute=0, second=0, microsecond=0)
    monday += timedelta(days=7-monday.weekday())
    fields = dict(title="Water plants", when=monday.timestamp())

    def submit(action, **options):
        return organize({**fields, "action":action, **options}, store, memory_store)

    result = submit("add_reminder", recurring="weekdays")
    row, = result["board"]["reminders"]
    assert row["recurring"] == "weekdays"
    ident = row["id"]
    for invalid in ("", False, "monthly", ["weekly"]):
        result = submit("edit_reminder", item_id=ident, title="Bad", recurring=invalid)
        assert result["error"] and result["board"]["reminders"] == [row]
    saturday = (monday+timedelta(days=5)).timestamp()
    assert "error" in submit("add_reminder", when=saturday, recurring="weekdays")
    assert "error" in submit("edit_reminder", item_id=ident, when=saturday, recurring="weekdays")
    result = submit("edit_reminder", item_id=ident, title="Plants")
    assert result["board"]["reminders"][0]["recurring"] == "weekdays"
    for repeat in ("weekly", "daily", None):
        result = submit("edit_reminder", item_id=ident, recurring=repeat)
        saved, = store.list_reminders()
        assert "error" not in result and saved["recurring"] == repeat

@pytest.mark.parametrize("text,topic,cadence,weekday,hour,minute", [
    ("remind me every Monday at 9 am to Pay Bills", "Pay Bills", "weekly", 0, 9, 0),
    ("remind me to Stretch every weekday at 7:45 pm", "Stretch", "weekdays", None, 19, 45),
    ("remind me at 3 pm every Friday to walk", "walk", "weekly", 4, 15, 0),
    ("remind me to Eat at 12 pm every day", "Eat", "daily", None, 12, 0),
    ("remind me every week at 10:12 to call Sam", "call Sam", "weekly", None, 10, 12),
    ("ingetin aku setiap Senin jam 8 pagi buat Olahraga", "Olahraga", "weekly", 0, 8, 0),
    ("ingatkan saya untuk Minum setiap hari jam 7 malam", "Minum", "daily", None, 19, 0),
    ("tolong ingetin aku tiap hari kerja jam 7.15 pagi buat Sarapan", "Sarapan", "weekdays", None, 7, 15),
    ("ingatkan aku setiap hari Minggu jam 12 malam untuk Tidur", "Tidur", "weekly", 6, 0, 0),
    ("remind me to Check in at the hotel every Tuesday at 4 pm", "Check in at the hotel", "weekly", 1, 16, 0),
    ("remind me at 7:15 am on weekdays to open the windows", "open the windows", "weekdays", None, 7, 15),
])
def test_recurring_chat(ask, store, text, topic, cadence, weekday, hour, minute):
    before = time.time()
    reply = ask(text)
    row, = store.list_reminders()
    assert (row["message"], row["recurring"]) == (topic, cadence)
    when = datetime.fromtimestamp(row["fire_at"])
    assert before < row["fire_at"] < before + 8 * 86400
    assert (when.hour, when.minute) == (hour, minute)
    if weekday is not None:
        assert when.weekday() == weekday
    if cadence == "weekdays":
        assert when.weekday() < 5
    assert topic in reply.text


def test_recurring_followup(ask, store):
    ask("remind me to Get Coffee")
    ask("every Friday at 4:30pm")
    row, = store.list_reminders()
    assert row["message"] == "Get Coffee"
    assert row["recurring"] == "weekly"
    assert datetime.fromtimestamp(row["fire_at"]).weekday() == 4


def test_skip_first_weekend_of_recurring_reminders():
    from tools.local_commands import _first_occurrence
    friday = datetime(2026, 12, 25, 19, 15)
    for offset, expected in enumerate([0, 3, 3, 3]):
        first = (friday + timedelta(days=offset)).timestamp()
        assert _first_occurrence(first, "weekdays", None) == (friday + timedelta(days=expected)).timestamp()
        assert _first_occurrence(first, "daily", None) == first
        assert _first_occurrence(first, "weekly", 0) == (friday + timedelta(days=3)).timestamp()


@pytest.mark.parametrize("text", [
    "remind me every Monday at 28:30 to call",
    "remind me to Stretch every weekday at 7:75 pm",
    "don't remind me every week at 10 to call Sam",
    "Can you explain how to remind me every Friday at noon?",
    "jangan ingetin aku tiap Senin jam 9 pagi buat sekolah",
    "ingatkan saya setiap hari jam 18 pagi untuk berjalan",
])
def test_no_invalid_or_quoted_repeat(store, memory_store, text):
    dispatch(text, store, memory_store)
    assert store.list_reminders() == []

def test_change_repeat_inline_without_duplicating(ask, store):
    ask("remind me tomorrow at 2 pm to Read")
    original, = store.list_reminders()
    ask("make it every weekday")
    changed, = store.list_reminders()
    assert changed["id"] == original["id"] and changed["recurring"] == "weekdays"
    assert changed["fire_at"] >= original["fire_at"]
    assert datetime.fromtimestamp(changed["fire_at"]).hour == 14
    ask("actually every Tuesday at 2:45 pm")
    revised, = store.list_reminders()
    assert revised["id"] == original["id"] and revised["recurring"] == "weekly"
    assert datetime.fromtimestamp(revised["fire_at"]).strftime("%w %H:%M") == "2 14:45"
    ask("make it just once")
    final, = store.list_reminders()
    assert final["id"] == original["id"] and final["recurring"] is None
    assert final["fire_at"] == revised["fire_at"]


def test_incomplete_repeat_never_downgrades_to_one_off(ask, store):
    ask("remind me to run every Monday and Friday at 9 am")
    assert store.list_reminders() == []

def test_repeat_waits_for_valid_clock_and_preserves_context(ask, store):
    assert "What time" in ask("remind me to water plants every Friday").text
    ask("what time is it now")
    ask("25:83")
    assert not store.list_reminders()
    ask("jam 7.15 malam")
    row, = store.list_reminders()
    assert row["message"] == "water plants"
    assert datetime.fromtimestamp(row["fire_at"]).strftime("%w %H:%M") == "5 19:15"


def test_repeat_prompt_cancel_and_replace(ask, store):
    ask("ingatkan saya setiap hari untuk olahraga")
    ask("batal")
    ask("remind me every Monday to shop")
    ask("remind me to buy daily vitamins tomorrow at 9 am")
    row, = store.list_reminders()
    assert row["message"] == "buy daily vitamins"
    assert row["recurring"] is None
