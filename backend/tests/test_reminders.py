"""Tests for reminders.py — store CRUD, time parsing, and scheduler."""

import asyncio
from datetime import datetime, timedelta
from types import SimpleNamespace

import pytest


@pytest.fixture
def reminder_store(tmp_path):
    """An isolated ReminderStore backed by temp DB."""
    from tools.reminders import ReminderStore

    db_path = str(tmp_path / "reminders.db")
    store = ReminderStore(db_path)
    yield store
    store.close()


def test_add_and_list_reminders(reminder_store):
    import time
    now = int(time.time())

    id1 = reminder_store.add_reminder("Buy milk", now + 300)
    id2 = reminder_store.add_reminder("Call mom", now + 600, "daily")

    reminders = reminder_store.list_reminders()
    assert len(reminders) == 2

    first = next(r for r in reminders if r["id"] == id1)
    assert first["message"] == "Buy milk"
    assert first["fire_at"] == now + 300
    assert first["recurring"] is None

    second = next(r for r in reminders if r["id"] == id2)
    assert second["message"] == "Call mom"
    assert second["recurring"] == "daily"


def test_cancel_reminder_by_id(reminder_store):
    now = int(__import__("time").time())
    id_ = reminder_store.add_reminder("Test", now + 100)

    removed = reminder_store.cancel_reminder(str(id_))
    assert removed == 1
    assert reminder_store.list_reminders() == []


def test_cancel_reminder_by_message(reminder_store):
    now = int(__import__("time").time())
    reminder_store.add_reminder("Test this", now + 100)
    reminder_store.add_reminder("Test this", now + 200)

    removed = reminder_store.cancel_reminder("Test this")
    assert removed == 2


def test_get_due_reminders(reminder_store):
    import time
    now = int(time.time())

    reminder_store.add_reminder("Past", now - 100)
    reminder_store.add_reminder("Future", now + 3600)

    due = reminder_store.get_due_reminders()
    assert len(due) == 1
    assert due[0]["message"] == "Past"


def test_time_parser_relative(reminder_store):
    from tools.reminders import parse_time

    future = parse_time("in 5 minutes")
    now = int(__import__("time").time())
    assert future is not None
    assert 290 < (future - now) < 310

    future = parse_time("in 2 hours")
    assert future is not None
    assert 7100 < (future - now) < 7300

    future = parse_time("in 1 day")
    assert future is not None
    assert 86300 < (future - now) < 86500


def test_time_parser_at_24h(reminder_store):
    from tools.reminders import parse_time
    future = parse_time("at 18:30")

    assert future is not None
    fire_dt = datetime.fromtimestamp(future)
    assert fire_dt.hour == 18
    assert fire_dt.minute == 30


def test_time_parser_at_am_pm(reminder_store):
    from tools.reminders import parse_time

    future_am = parse_time("at 9am")
    future_pm = parse_time("at 3pm")

    assert future_am is not None
    assert future_pm is not None

    fire_am = datetime.fromtimestamp(future_am)
    fire_pm = datetime.fromtimestamp(future_pm)
    assert fire_am.hour == 9
    assert fire_pm.hour == 15


def test_time_parser_tomorrow(reminder_store):
    from tools.reminders import parse_time

    now = datetime.now()
    future = parse_time("tomorrow at 08:00")

    assert future is not None
    fire_dt = datetime.fromtimestamp(future)
    expected = now + timedelta(days=1)
    assert fire_dt.hour == 8
    assert fire_dt.day == expected.day


def test_time_parser_iso(reminder_store):
    from tools.reminders import parse_time

    future = parse_time("2025-12-31T23:59:00")
    assert future is not None
    # local-time parse — compare against locally-computed ts, not a hardcoded tz value
    assert future == int(datetime(2025, 12, 31, 23, 59).timestamp())


def test_reminder_intent_parser_basic(reminder_store):
    from tools.reminders import parse_reminder_intent

    intent = parse_reminder_intent("remind me in 10 minutes to call john")
    assert intent is not None
    assert intent["message"] == "call john"
    assert intent["fire_at"] == "in 10 minutes"
    assert intent["recurring"] is None


def test_reminder_intent_parser_at_time(reminder_store):
    from tools.reminders import parse_reminder_intent

    intent = parse_reminder_intent("remind me at 18:00 to turn off the oven")
    assert intent is not None
    assert intent["message"] == "turn off the oven"
    assert intent["fire_at"] == "at 18:00"


def test_reminder_intent_parser_recurring(reminder_store):
    from tools.reminders import parse_reminder_intent

    intent = parse_reminder_intent("remind me every day at 09:00 to water the plants")
    assert intent is not None
    assert intent["message"] == "water the plants"
    assert intent["recurring"] == "daily"

    intent = parse_reminder_intent("remind me every weekday at 08:00 to check emails")
    assert intent["recurring"] == "weekdays"

    intent = parse_reminder_intent("remind me every week at 10:00 to review notes")
    assert intent["recurring"] == "weekly"


async def _collect_due(store, count=1):
    from tools.reminders import reminder_scheduler

    fired = asyncio.Queue()
    task = asyncio.create_task(reminder_scheduler(store, fired.put))
    try:
        events = [await asyncio.wait_for(fired.get(), 1) for _ in range(count)]
        assert fired.empty()
        assert not store.get_due_reminders()
        return events
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


@pytest.mark.parametrize("recurrence,now,expected", [
    ("daily", datetime(2026, 1, 15, 8), datetime(2026, 1, 15, 9, 30)),
    ("daily", datetime(2026, 1, 15, 9, 30), datetime(2026, 1, 16, 9, 30)),
    ("weekdays", datetime(2026, 1, 16, 10), datetime(2026, 1, 19, 9, 30)),
    ("weekdays", datetime(2026, 1, 17, 8), datetime(2026, 1, 19, 9, 30)),
    ("weekly", datetime(2026, 1, 19, 8), datetime(2026, 1, 19, 9, 30)),
    ("weekly", datetime(2026, 1, 20, 8), datetime(2026, 1, 26, 9, 30)),
])
async def test_missed_occurrences_fire_once(reminder_store, monkeypatch, recurrence, now, expected):
    monkeypatch.setattr("tools.reminders.time", SimpleNamespace(time=now.timestamp))
    deadline = datetime(2026, 1, 5, 9, 30).timestamp()  # Monday
    reminder_id = reminder_store.add_reminder("Stretch", deadline, recurrence)

    event, = await _collect_due(reminder_store)
    assert event["id"] == reminder_id
    assert event["fire_at"] == deadline
    pending, = reminder_store.list_reminders()
    assert pending["id"] == reminder_id
    assert pending["recurring"] == recurrence
    assert pending["fire_at"] == expected.timestamp()
    assert reminder_store.conn.execute("SELECT id, message FROM recent_alerts").fetchall() == [
        (event["alert_id"], "Stretch")
    ]


async def test_equal_messages_get_distinct_alerts_and_timer_gets_none(reminder_store):
    # Offset alert IDs from reminder IDs, even when the message is identical.
    reminder_store.conn.execute("INSERT INTO recent_alerts (message, fired_at) VALUES ('Tea', 1)")
    first = reminder_store.add_reminder("Tea", 2)
    second = reminder_store.add_reminder("Tea", 2)
    timer = reminder_store.add_reminder("Tea", 2, kind="timer", label="Tea")

    events = await _collect_due(reminder_store, 3)
    assert {event["id"] for event in events} == {first, second, timer}
    assert all(event["message"] == "Tea" for event in events)
    assert "alert_id" not in next(event for event in events if event["id"] == timer)
    alerts = reminder_store.conn.execute("SELECT id FROM recent_alerts ORDER BY id").fetchall()
    assert len(alerts) == 3
    assert [event["alert_id"] for event in events if event["id"] != timer] == [
        alerts[1][0], alerts[2][0]
    ]
    assert reminder_store.list_reminders() == []


async def test_stale_recurring_deadline_cannot_create_another_alert(reminder_store, monkeypatch):
    from tools.reminders import ReminderStore

    now = datetime(2026, 1, 12, 10)
    monkeypatch.setattr("tools.reminders.time", SimpleNamespace(time=now.timestamp))
    reminder_store.add_reminder("Stretch", now.timestamp(), "daily")
    stale = reminder_store.get_due_reminders()
    other = ReminderStore(reminder_store.db_path)
    try:
        claimed, = await _collect_due(other)
    finally:
        other.close()

    # Replay the losing client's earlier read alongside a due timer.
    timer = reminder_store.add_reminder("Tea", now.timestamp(), kind="timer")
    get_due = reminder_store.get_due_reminders

    def read_due():
        return [stale.pop(), *get_due()] if stale else get_due()

    monkeypatch.setattr(reminder_store, "get_due_reminders", read_due)
    event, = await _collect_due(reminder_store)
    assert event["id"] == timer
    assert reminder_store.conn.execute("SELECT id FROM recent_alerts").fetchall() == [
        (claimed["alert_id"],)
    ]
