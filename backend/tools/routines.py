import sqlite3
from datetime import date, datetime, timedelta

TITLE_MAX = 80
CADENCES = ("daily", "weekdays")


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool) and 0 < value < 2**63

def _parse_today(value):
    if value is None:
        return date.today()
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    raise ValueError("Invalid date")


def _normalize_title(value):
    if not isinstance(value, str):
        raise ValueError("Title must be text")
    title = value.strip()
    if not title or len(title) > TITLE_MAX:
        raise ValueError("Title must be 1-80 characters")
    return title


def _validate_cadence(value):
    if value not in CADENCES:
        raise ValueError("Invalid cadence")
    return value


def _scheduled(cadence, day):
    if cadence == "weekdays":
        return day.weekday() < 5
    return True


def init_routines(db):
    try:
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS routines (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                cadence TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS routine_checks (
                routine_id INTEGER NOT NULL,
                day TEXT NOT NULL,
                PRIMARY KEY (routine_id, day),
                FOREIGN KEY (routine_id) REFERENCES routines(id) ON DELETE CASCADE
            )
            """
        )
        db.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS routines_title_nocase "
            "ON routines(title COLLATE NOCASE)"
        )
        db.execute(
            "CREATE INDEX IF NOT EXISTS routine_checks_day ON routine_checks(day)"
        )
    except sqlite3.Error:
        raise ValueError("Could not initialize routines")


def _routine_row(db, routine_id):
    rows = db.execute(
        "SELECT id, title, cadence, created_at FROM routines WHERE id = ?",
        (routine_id,),
    ).fetchall()
    if not rows:
        return None
    return rows[0]


def _checked_days(db, routine_id):
    rows = db.execute(
        "SELECT day FROM routine_checks WHERE routine_id = ? ORDER BY day",
        (routine_id,),
    ).fetchall()
    checked = set()
    for (day_text,) in rows:
        try:
            checked.add(date.fromisoformat(day_text))
        except (TypeError, ValueError):
            continue
    return checked


def _was_created(created_text, day):
    try:
        created = date.fromisoformat(created_text)
    except (TypeError, ValueError):
        return False
    return day >= created


def _streak(cadence, today, checked, created_text):
    created = date.fromisoformat(created_text)
    d, n = today, 0
    if d not in checked:
        d -= timedelta(days=1)
    while d >= created:
        if d in checked:
            if _scheduled(cadence, d):
                n += 1
            d -= timedelta(days=1)
        elif cadence == 'weekdays' and d.weekday() >= 5:
            d -= timedelta(days=1)
        else:
            break
    return n

def _serialize(routine_row, checked, today):
    routine_id, title, cadence, created_text = routine_row
    week = []
    for offset in range(6, -1, -1):
        day = today - timedelta(days=offset)
        if not _was_created(created_text, day) or not _scheduled(cadence, day):
            week.append(None)
        else:
            week.append(day in checked)
    return {
        "id": routine_id,
        "title": title,
        "cadence": cadence,
        "due": week[-1] is False,
        "done": week[-1] is True,
        "streak": _streak(cadence, today, checked, created_text),
        "week": week,
    }


def routines(db, today=None):
    current = _parse_today(today)
    try:
        rows = db.execute(
            "SELECT id, title, cadence, created_at FROM routines "
            "ORDER BY id"
        ).fetchall()
        result = []
        for row in rows:
            checked = _checked_days(db, row[0])
            result.append(_serialize(row, checked, current))
        return result
    except sqlite3.Error:
        raise ValueError("Could not read routines")


def _check_unique_title(db, title, exclude_id=None):
    rows = db.execute(
        "SELECT id FROM routines WHERE title = ? COLLATE NOCASE",
        (title,),
    ).fetchall()
    for (existing_id,) in rows:
        if existing_id != exclude_id:
            raise ValueError("A routine with that title already exists")


def _insert_routine(db, title, cadence, today):
    _check_unique_title(db, title)
    db.execute(
        "INSERT INTO routines (title, cadence, created_at) VALUES (?, ?, ?)",
        (title, cadence, today.isoformat()),
    )


def _update_routine(db, routine_id, title, cadence):
    _check_unique_title(db, title, exclude_id=routine_id)
    db.execute(
        "UPDATE routines SET title = ?, cadence = ? WHERE id = ?",
        (title, cadence, routine_id),
    )


def _set_check(db, routine_id, day, done):
    if done:
        db.execute(
            "INSERT OR IGNORE INTO routine_checks (routine_id, day) "
            "VALUES (?, ?)",
            (routine_id, day.isoformat()),
        )
    else:
        db.execute(
            "DELETE FROM routine_checks WHERE routine_id = ? AND day = ?",
            (routine_id, day.isoformat()),
        )


def _action_check(db, data, today):
    item_id = data.get("item_id")
    if not _is_int(item_id):
        raise ValueError("Invalid routine id")
    row = _routine_row(db, item_id)
    if row is None:
        raise ValueError("Routine not found")

    _, _, cadence, created_text = row
    if not _was_created(created_text, today):
        raise ValueError("Routine did not exist on that date")
    if not _scheduled(cadence, today):
        raise ValueError("Routine is not scheduled today")

    done = data.get("done")
    if not isinstance(done, bool):
        raise ValueError("done must be a boolean")

    _set_check(db, item_id, today, done)


def apply_routine(db, data, today=None):
    if not isinstance(data, dict):
        raise ValueError("Invalid routine action")

    action = data.get("action")
    current = _parse_today(today)

    try:
        if action == "routine_add":
            title = _normalize_title(data.get("title"))
            cadence = _validate_cadence(data.get("cadence"))
            _insert_routine(db, title, cadence, current)
            return

        if action == "routine_edit":
            item_id = data.get("item_id")
            if not _is_int(item_id):
                raise ValueError("Invalid routine id")
            if _routine_row(db, item_id) is None:
                raise ValueError("Routine not found")
            title = _normalize_title(data.get("title"))
            cadence = _validate_cadence(data.get("cadence"))
            _update_routine(db, item_id, title, cadence)
            return

        if action == "routine_check":
            _action_check(db, data, current)
            return

        if action == "routine_delete":
            item_id = data.get("item_id")
            if not _is_int(item_id):
                raise ValueError("Invalid routine id")
            if _routine_row(db, item_id) is None:
                raise ValueError("Routine not found")
            db.execute(
                "DELETE FROM routine_checks WHERE routine_id = ?",
                (item_id,),
            )
            db.execute("DELETE FROM routines WHERE id = ?", (item_id,))
            return

        raise ValueError("Unknown routine action")
    except sqlite3.IntegrityError:
        raise ValueError("Routine conflict")
    except sqlite3.Error:
        raise ValueError("Could not update routines")
