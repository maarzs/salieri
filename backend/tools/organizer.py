"""Shared local operations for the planner and typed commands."""
from datetime import date, datetime
from tools.routines import apply_routine, routines
import math
import time


def tasks(store):
    return [dict(id=i, title=t, day=d, done=bool(done)) for i, t, d, done in
            store.conn.execute("SELECT id,title,day,done FROM tasks ORDER BY done,day,id")]


def next_task(store):
    today = date.today().isoformat()
    row = store.conn.execute("SELECT title FROM tasks WHERE done=0 AND day<=? ORDER BY day,id LIMIT 1",
                             (today,)).fetchone()
    return row[0] if row else ""


def notes(memory):
    return [item for item in memory.facts() if item["category"] == "note"]


def alerts(store):
    return [dict(id=i, message=m, fired_at=f) for i, m, f in store.conn.execute(
        "SELECT id,message,fired_at FROM recent_alerts WHERE fired_at>=? ORDER BY id DESC", (time.time()-86400,))]


def board(store, memory):
    return dict(routines=routines(store.conn), tasks=tasks(store), reminders=store.list_reminders(), notes=notes(memory),
                alerts=alerts(store), today=date.today().isoformat())


def _text(data):
    text = str(data.get("title") or "").strip()
    if not 1 <= len(text) <= 500:
        raise ValueError("Enter 1 to 500 characters.")
    return text


def _date(data):
    try:
        return date.fromisoformat(data.get("day") or date.today().isoformat()).isoformat()
    except (TypeError, ValueError):
        raise ValueError("Choose a valid date.")


def _when(data):
    when = data.get("when")
    if type(when) not in (float, int) or not time.time() < when < 253370764800:
        raise ValueError("Choose a time in the future.")
    return when


def _repeat(data, fire_at):
    repeat = data.get("recurring")
    if repeat not in (None, "daily", "weekdays", "weekly"):
        raise ValueError("Choose daily, weekdays, weekly, or no repeat.")
    if repeat == "weekdays" and datetime.fromtimestamp(fire_at).weekday() >= 5:
        raise ValueError("Choose a weekday for the first reminder.")
    return repeat


def _seconds(data):
    seconds = data.get("seconds", 600)
    if type(seconds) is not int or not 1 <= seconds <= 366*86400:
        raise ValueError("Choose a duration between one second and one year.")
    return seconds


def change_timer(store, ident, action, seconds=None):
    row = store.conn.execute("SELECT fire_at,paused,label FROM reminders WHERE kind='timer' AND id=?",
                             (ident,)).fetchone()
    if not row:
        raise ValueError("That timer is no longer available.")
    deadline, paused, label = row
    now = time.time()
    if paused is None and deadline <= now:
        raise ValueError("That timer has ended.")
    if action == "pause":
        if paused is not None:
            raise ValueError("This timer is already paused.")
        paused = deadline - now
    elif action == "resume":
        if paused is None:
            raise ValueError("This timer is already running.")
        deadline, paused = now + paused, None
    elif action == "reset_timer":
        seconds = _seconds({"seconds": seconds})
        if paused is None:
            deadline = now + seconds
        else:
            paused = seconds
    elif action in ("extend", "shorten"):
        seconds = _seconds({"seconds": seconds})
        if action == "shorten":
            if seconds >= (paused if paused is not None else deadline - now):
                raise ValueError("That would use up the timer. Choose a smaller amount or stop it.")
            seconds = -seconds
        if paused is None:
            deadline += seconds
        else:
            paused += seconds
    else:
        raise ValueError("Unknown timer action.")
    with store.conn:
        store.conn.execute("UPDATE reminders SET fire_at=?,paused=?,message=? WHERE id=?",
                           (deadline, paused, f"Time’s up! {label}".strip(), ident))
    store.changed.set()
    return math.ceil(paused if paused is not None else deadline-now)


def _apply(data, store, memory):
    action = data.get("action")
    # Protocol v1 assigns its own string id to messages. It is never a row id.
    ident = data.get("item_id", data.get("id"))
    if not action:
        return
    if isinstance(action, str) and action.startswith("routine_"):
        return apply_routine(store.conn, data)
    if action not in ("add_timer","add_task","add_reminder","note") and (type(ident) is not int or not 0 < ident < 2**63):
        raise ValueError("Choose an item first.")
    db = store.conn
    if action in ("pause", "resume", "extend", "shorten", "reset_timer"):
        change_timer(store, ident, action, data.get("seconds"))
    elif action == "note":
        memory.change_fact(None, _text(data))
    elif action in ("remove_note", "edit_note"):
        if not any(row["id"] == ident for row in notes(memory)):
            raise ValueError("That note is no longer available.")
        memory.change_fact(ident, _text(data) if action == "edit_note" else None)
    elif action == "add_timer":
        seconds = _seconds(data)
        label = _text(data) if data.get("title") else ""
        store.add_reminder(f"Time’s up! {label}".strip(),time.time()+seconds,kind="timer",label=label)
    elif action == "add_task":
        db.execute("INSERT INTO tasks (title,day) VALUES (?,?)", (_text(data), _date(data)))
    elif action == "edit_task":
        db.execute("UPDATE tasks SET title=?,day=? WHERE id=?", (_text(data), _date(data), ident))
    elif action == "finish_task":
        row = db.execute("UPDATE tasks SET done=1 WHERE id=? AND done=0 RETURNING title", (ident,)).fetchone()
        if row:
            return row[0]
    elif action == "toggle_task":
        cursor = db.execute("UPDATE tasks SET done=1-done WHERE id=? RETURNING title,done", (ident,))
        row = cursor.fetchone()
        if row and row[1]:
            return row[0]
    elif action == "remove_task":
        db.execute("DELETE FROM tasks WHERE id=?", (ident,))
    elif action == "add_reminder":
        when = _when(data)
        store.add_reminder(_text(data), when, _repeat(data, when))
    elif action in ("dismiss", "snooze_alert"):
        row = db.execute("SELECT message FROM recent_alerts WHERE id=?", (ident,)).fetchone()
        if not row:
            raise ValueError("That alert has already been cleared.")
        db.execute("DELETE FROM recent_alerts WHERE id=?", (ident,))
        if action == "snooze_alert":
            store.add_reminder(row[0], time.time()+_seconds(data))
    elif action in ("edit_reminder", "snooze", "remove_reminder"):
        if action == "edit_reminder":
            message, when = _text(data), _when(data)
            if "recurring" in data:
                cur = db.execute("UPDATE reminders SET message=?, fire_at=?, recurring=? WHERE id=? AND kind='reminder'",
                                 (message, when, _repeat(data, when), ident))
            else:
                cur = db.execute("UPDATE reminders SET message=?, fire_at=? WHERE id=? AND kind='reminder'",
                                 (message, when, ident))
        elif action == "snooze":
            cur = db.execute("UPDATE reminders SET fire_at=fire_at+? WHERE id=? AND kind='reminder'",
                             (_seconds(data), ident))
        else:
            cur = db.execute("DELETE FROM reminders WHERE id=? AND kind='reminder'", (ident,))
        if not cur.rowcount:
            raise ValueError("That reminder is no longer pending.")
        store.changed.set()
    else:
        raise ValueError("Unknown planner action.")


def organize(data, store, memory):
    """Return a new snapshot after a mutation or a read-only refresh."""
    result = {"type": "organizer"}
    try:
        with store.conn:
            completed = _apply(data, store, memory)
        if data.get("action") == "snooze_alert":
            result["notice"] = "Reminder snoozed"
        elif data.get("action") == "dismiss":
            result["notice"] = "Reminder dismissed"
        if data.get("action") == "add_timer":
            result["created_timer"] = True
        if completed:
            result["completed"] = completed
    except ValueError as exc:
        result["error"] = str(exc)
    result["board"] = board(store, memory)
    if result.get("error"):
        result["board"]["error"] = result["error"]
    return result
