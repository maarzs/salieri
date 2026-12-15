import sqlite3
from datetime import date, timedelta
import pytest
from tools.routines import init_routines, routines, apply_routine


def test_repeated_init_is_idempotent():
    db = sqlite3.connect(":memory:")
    init_routines(db); init_routines(db)
    assert routines(db) == []


def test_check_and_undo_are_idempotent():
    db = sqlite3.connect(":memory:"); init_routines(db)
    apply_routine(db, {"action": "routine_add", "title": "Stretch", "cadence": "daily"})
    rid = routines(db)[0]["id"]
    for _ in range(2):
        apply_routine(db, {"action": "routine_check", "item_id": rid, "done": True})
    assert routines(db)[0]["done"] is True
    for _ in range(2):
        apply_routine(db, {"action": "routine_check", "item_id": rid, "done": False})
    assert routines(db)[0]["done"] is False
    assert routines(db)[0]["streak"] == 0


def test_weekday_streak_skips_weekend_until_monday():
    db = sqlite3.connect(":memory:"); init_routines(db)
    apply_routine(db, {"action": "routine_add", "title": "Standup", "cadence": "weekdays"}, today=date(2026, 1, 2))
    rid = routines(db)[0]["id"]
    fri = date(2026, 1, 2); sat = fri + timedelta(days=1); sun = sat + timedelta(days=1); mon = sun + timedelta(days=1)
    apply_routine(db, {"action": "routine_check", "item_id": rid, "done": True}, today=fri)
    assert routines(db, today=sat)[0]["streak"] == 1
    assert routines(db, today=sun)[0]["streak"] == 1
    assert routines(db, today=mon)[0]["streak"] == 1
    apply_routine(db, {"action": "routine_check", "item_id": rid, "done": True}, today=mon)
    assert routines(db, today=mon)[0]["streak"] == 2


def test_add_rejects_invalid_duplicate_titles():
    db = sqlite3.connect(":memory:"); init_routines(db)
    apply_routine(db, {"action": "routine_add", "title": "Walk", "cadence": "daily"})
    with pytest.raises(ValueError):
        apply_routine(db, {"action": "routine_add", "title": "walk", "cadence": "daily"})
    assert len(routines(db)) == 1


def test_delete_removes_routine():
    db = sqlite3.connect(":memory:"); init_routines(db)
    apply_routine(db, {"action": "routine_add", "title": "Read", "cadence": "daily"})
    rid = routines(db)[0]["id"]
    apply_routine(db, {"action": "routine_delete", "item_id": rid})
    assert routines(db) == []
