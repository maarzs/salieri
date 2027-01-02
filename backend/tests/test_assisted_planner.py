"""Exercise assisted proposals without a model or network."""
import time

import pytest

from tools.assisted import propose
from tools.local_commands import Result, dispatch
from tools.organizer import organize, tasks


@pytest.fixture
def planner(backend):
    return backend.reminders, backend.memory


def add_task(planner, title):
    result = organize({"action": "add_task", "title": title}, *planner)
    assert not result.get("error")
    return max(row["id"] for row in result["board"]["tasks"])


def submit(planner, **args):
    result = propose(args, *planner)
    assert isinstance(result, Result)
    assert isinstance(result.text, str) and result.text.strip()


@pytest.mark.parametrize("action, by_title, changes", [
    ("finish_task", False, {"done": True}),
    ("delete_task", True, None),
    ("rename_task", False, {"title": "Revised draft"}),
])
def test_task_proposal_applies_only_on_confirmation(planner, action, by_title, changes):
    store, _ = planner
    task_id = add_task(planner, "Review draft")
    add_task(planner, "Review draft appendix")
    before = tasks(store)
    args = {"action": action, "target": "Review draft" if by_title else f"#{task_id}"}
    if action == "rename_task":
        args["text"] = changes["title"]

    submit(planner, **args)
    assert store.pending is not None
    assert tasks(store) == before

    dispatch("go ahead", *planner)
    expected = {row["id"]: row for row in before}
    if changes is None:
        del expected[task_id]
    else:
        expected[task_id] = {**expected[task_id], **changes}
    assert {row["id"]: row for row in tasks(store)} == expected
    assert store.pending is None


def test_add_timer_starts_at_confirmation(planner):
    store, _ = planner
    submit(planner, action="add_timer", seconds=60, text="Tea break")
    assert store.pending is not None
    assert not store.list_reminders()

    start = time.time()
    dispatch("go ahead", *planner)
    end = time.time()
    timer, = store.list_reminders()
    assert timer["kind"] == "timer"
    assert timer["label"] == "Tea break"
    assert start + 60 <= timer["fire_at"] <= end + 60
    assert store.pending[1] == f"timer-ref:{timer['id']}"


def test_pause_timer_only_on_confirmation(planner):
    store, _ = planner
    timer_id = store.add_reminder("Tea break", time.time() + 60, kind="timer")
    other_id = store.add_reminder("Stretch break", time.time() + 120, kind="timer")
    before = store.list_reminders()
    assert all(row["paused"] is None for row in before)

    submit(planner, action="pause_timer", target=f"#{timer_id}")
    assert store.pending is not None
    assert store.list_reminders() == before

    dispatch("go ahead", *planner)
    after = {row["id"]: row for row in store.list_reminders()}
    assert set(after) == {timer_id, other_id}
    assert 0 < after[timer_id]["paused"] <= 60
    assert after[other_id] == next(row for row in before if row["id"] == other_id)
    assert store.pending is None


@pytest.mark.parametrize("target", ["Nonexistent draft", "Review draft"], ids=["missing", "ambiguous"])
def test_invalid_target_does_not_queue_or_modify_tasks(planner, target):
    store, _ = planner
    add_task(planner, "Review draft")
    add_task(planner, "Review draft")
    before = tasks(store)

    submit(planner, action="delete_task", target=target)
    assert store.pending is None
    assert tasks(store) == before

    dispatch("go ahead", *planner)
    assert tasks(store) == before


def test_decline_discards_proposal(planner):
    store, _ = planner
    task_id = add_task(planner, "Review draft")
    before = tasks(store)
    submit(planner, action="delete_task", target=f"#{task_id}")
    assert store.pending is not None

    dispatch("no thanks", *planner)
    assert store.pending is None
    assert tasks(store) == before
    dispatch("go ahead", *planner)
    assert tasks(store) == before


def test_expired_proposal_does_not_apply(planner):
    store, _ = planner
    task_id = add_task(planner, "Review draft")
    before = tasks(store)
    submit(planner, action="finish_task", target=f"#{task_id}")
    assert store.pending is not None
    store.pending = (time.monotonic() - 1, *store.pending[1:])

    dispatch("go ahead", *planner)
    assert store.pending is None
    assert tasks(store) == before


def test_confirmation_does_not_apply_to_renamed_target(planner):
    store, _ = planner
    task_id = add_task(planner, "Review draft")
    before = tasks(store)
    submit(planner, action="delete_task", target=f"#{task_id}")
    assert store.pending is not None
    assert tasks(store) == before

    result = organize({"action": "edit_task", "id": task_id, "title": "Review final"}, *planner)
    assert not result.get("error")
    changed, = tasks(store)
    assert changed["id"] == task_id and changed["title"] == "Review final"

    dispatch("go ahead", *planner)
    assert tasks(store) == [changed]
    assert store.pending is None
