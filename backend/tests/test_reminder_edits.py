"""Regression tests for local reminder follow-up resolution."""

from datetime import datetime, timedelta
import time

import pytest

from conftest import FakeWebSocket


@pytest.fixture
def local_backend(backend):
    """Use the real local command dispatcher without any model calls."""

    class Offline:
        def __getattr__(self, method):
            pytest.fail(f"Unexpected provider access: {method}")

    backend.llm = Offline()
    backend.memory.search = lambda *args, **kwargs: pytest.fail(
        "Unexpected semantic retrieval"
    )
    backend.tts.enabled = False
    return backend


async def _chat(backend, ws, text):
    await backend.handle_chat(ws, text)
    assert not ws.frames("error")


def _only_reminder(backend):
    rows = backend.reminders.list_reminders()
    assert len(rows) == 1, rows
    return rows[0]


def _tomorrow_at(hour, minute=0):
    tomorrow = datetime.now().date() + timedelta(days=1)
    return datetime(tomorrow.year, tomorrow.month, tomorrow.day, hour, minute)


@pytest.mark.parametrize(
    "follow_up",
    [
        "make it 4 pm instead",
        "no, at 4 pm",
        "actually, at 4 pm",
        "at 4 instead",
        "actually, 4",
        "make that 4 pm",
    ],
)
async def test_time_only_follow_up_keeps_tomorrow(local_backend, follow_up):
    ws = FakeWebSocket()
    await _chat(local_backend, ws, "remind me tomorrow at 3 pm to send the file")
    original = _only_reminder(local_backend)
    original_id = original["id"]

    await _chat(local_backend, ws, follow_up)

    edited = _only_reminder(local_backend)
    assert edited["id"] == original_id
    assert edited["message"] == original["message"]
    expected = _tomorrow_at(16).timestamp()
    assert abs(edited["fire_at"] - expected) < 2


@pytest.mark.parametrize("edit,hour", [
    ("move it to tomorrow at 9 am", 9), ("make it 04:00", 4),
    ("make that 12 pm", 12), ("make it 12 am", 0),
])
async def test_explicit_clock_wins(local_backend, edit, hour):
    ws = FakeWebSocket()
    await _chat(local_backend, ws, "remind me tomorrow at 3 pm to check in at the hotel")
    await _chat(local_backend, ws, edit)
    saved = _only_reminder(local_backend)
    assert saved["message"] == "check in at the hotel"
    assert saved["fire_at"] == _tomorrow_at(hour).timestamp()


async def test_list_selection_is_not_clock_edit(local_backend):
    ws = FakeWebSocket()
    for name in ("one", "two"):
        await _chat(local_backend, ws, f"remind me tomorrow at 3 pm to call {name}")
    await _chat(local_backend, ws, "list reminders")
    before = local_backend.reminders.list_reminders()
    await _chat(local_backend, ws, "move it to tomorrow at 5 pm")
    await _chat(local_backend, ws, str(before[1]["id"]))
    after = {r["id"]: r["fire_at"] for r in local_backend.reminders.list_reminders()}
    assert after == {before[0]["id"]: before[0]["fire_at"], before[1]["id"]: _tomorrow_at(17).timestamp()}


@pytest.mark.parametrize("prompt,hour,minute,days", [
    ("ingatkan aku besok jam 9 pagi untuk Hubungi Ibu", 9, 0, 1),
    ("ingatkan aku untuk Hubungi Ibu besok jam 9 pagi", 9, 0, 1),
    ("tolong ingetin saya lusa pukul 14.30 buat Hubungi Ibu", 14, 30, 2),
    ("ingatkan besok jam 12 malam untuk Hubungi Ibu", 0, 0, 1),
    ("ingatkan saya besok pukul 12 siang untuk Hubungi Ibu", 12, 0, 1),
    ("ingetin aku besok jam 4 sore buat Hubungi Ibu", 16, 0, 1),
])
async def test_indonesian_time_and_case(local_backend, prompt, hour, minute, days):
    await _chat(local_backend, FakeWebSocket(), prompt)
    saved = _only_reminder(local_backend)
    assert saved["message"] == "Hubungi Ibu"
    expected = _tomorrow_at(hour, minute) + timedelta(days=days-1)
    assert saved["fire_at"] == expected.timestamp()


async def test_indonesian_relative(local_backend):
    # Read the same clock as the scheduler without rounding to microseconds.
    now = time.time()
    await _chat(local_backend, FakeWebSocket(), "ingatkan aku dalam 30 menit untuk minum air")
    saved = _only_reminder(local_backend)
    assert saved["message"] == "minum air"
    assert now+1800 <= saved["fire_at"] < now+1803


@pytest.mark.parametrize("text", [
    "jangan ingatkan aku besok jam 9 pagi untuk minum air",
    "ingatkan aku besok jam 25:90 untuk minum air",
    "ingatkan aku besok jam 17 pagi untuk minum air",
    "if I tell you tomorrow at 9 am to call me",
])
def test_unsafe_edits_do_not_mutate(local_backend, text):
    from tools.local_commands import dispatch
    store, memory = local_backend.reminders, local_backend.memory
    dispatch("remind me tomorrow at 3 pm to call Sam", store, memory)
    before = store.list_reminders()
    dispatch(text, store, memory)
    assert before == store.list_reminders()
