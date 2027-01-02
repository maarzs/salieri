"""Resolve a validated conversational action using only on-device state."""
from datetime import date, datetime, timedelta
import time

from tools.action_schema import DESKTOP, READ, SETTINGS
from tools.arithmetic import calculate
from tools.local_commands import Result, _ask, _focus, _list, describe, dispatch
from tools.organizer import alerts, notes, organize, routines, tasks
from tools.proposals import Draft, Review
from tools.reminders import parse_time


def _day(value):
    if value in ("", "today", "tomorrow"):
        return (date.today() + timedelta(days=int(value == "tomorrow"))).isoformat()
    return date.fromisoformat(value).isoformat()


def _time(value):
    stamp = parse_time(value)
    if not stamp or not 0 < stamp - time.time() <= 366 * 86400:
        raise ValueError("Choose a future time within one year.")
    return value if value.startswith("in ") else datetime.fromtimestamp(stamp).strftime("%Y-%m-%d %H:%M:%S")


def _rows(kind, store, memory):
    if kind == "task":
        return tasks(store)
    if kind == "note":
        return notes(memory)
    if kind == "routine":
        return routines(store.conn)
    if kind == "alert":
        return alerts(store)
    return [r for r in store.list_reminders() if r["kind"] == kind]


def _label(row):
    return row.get("title") or row.get("content") or row.get("label") or row.get("message")


def _read(args, store, memory):
    action = args["action"]
    text = args.get("text", "")
    if action in ("calculate", "convert"):
        answer = calculate(text.lower())
        return Result(f"{text} → {answer}" if answer else "I couldn't calculate that expression locally.")
    if action == "local_time" and "seconds" in args:
        return Result(datetime.fromtimestamp(time.time() + args["seconds"]).strftime("It’ll be %H:%M on %A, %d %B."))
    if action in READ and len(args) == 1:
        return dispatch(READ[action], store, memory)
    kind = {"search_notes":"note", "list_notes":"note", "tasks":"task", "running_timers":"timer",
            "reminders":"reminder", "recent_alerts":"alert"}.get(action)
    if not kind:
        return None
    rows = _rows(kind, store, memory)
    if text:
        rows = [r for r in rows if text.casefold() in _label(r).casefold()]
    if "when" in args:
        day = _day(args["when"])
        rows = [r for r in rows if (r["day"] if kind == "task" else
                datetime.fromtimestamp(r["fire_at"]).date().isoformat()) == day]
    if not rows:
        return Result(f"No matching {kind}s.")
    if kind in ("task", "reminder", "note"):
        _focus(store, kind, [r["id"] for r in rows], lookup=True)
    if kind in ("timer", "reminder"):
        return Result(_list(rows))
    return Result("\n".join(f"#{r['id']} {_label(r)}" + (
        f" · {r['day']}" + (" ✓" if r["done"] else "") if kind == "task" else "") for r in rows))


def _desktop(args):
    action = args["action"]
    event = {"type":"desktop_action", "action":action}
    if action == "start_focus":
        seconds = args.get("seconds", 1500)
        if seconds % 60 or not 60 <= seconds <= 10800:
            return Result("Choose a focus time of 1 to 180 whole minutes.")
        event["minutes"] = seconds // 60
    if action == "add_checkin":
        event.update(topic=args["text"], due=int(parse_time(args["when"]) * 1000))
    return Result(action.replace("_", " ").capitalize() + ".", event)


def _change(args, store, memory):
    action = args["action"]
    title = args.get("text", "")
    when = args.get("when", "").lower()
    repeat = args.get("repeat", "")
    seconds = args.get("seconds")
    kind = action.split("_")[-1]
    if action == "save_last_reply":
        last = memory.get_recent_context(1)
        if not last or not 0 < len(last[-1]["content"]) <= 500:
            return Result("Choose a reply of up to 500 characters.")
        action, kind, title = "add_note", "note", last[-1]["content"]
    if action in ("add_note", "add_task", "add_reminder", "add_timer"):
        if kind == "task":
            when = _day(when)
        elif kind == "reminder":
            when = _time(when)
            if repeat == "weekdays" and datetime.fromtimestamp(parse_time(when)).weekday() >= 5:
                return Result("Choose a weekday for the first reminder.")
        elif kind == "timer":
            if len(title) > 80:
                return Result("Choose a shorter timer label.")
            when = str(seconds)
        detail = describe(seconds) if kind == "timer" else when
        summary = " · ".join(v for v in (kind.title(), title, detail, repeat) if v)
        return _ask(store, Draft(kind, title, when, repeat), summary + "\nShould I add this?")

    data = dict(args)
    row = None
    parts = [action.replace("_", " ").capitalize()]
    if action == "add_routine":
        repeat = data["repeat"] = repeat or "daily"
    elif action == "add_checkin":
        if len(title) > 140:
            return Result("Choose a shorter topic for this check-in.")
        when = data["when"] = _time(when)
        if parse_time(when) > time.time() + 7 * 86400:
            return Result("Choose a check-in within the next seven days.")
    elif action == "sleep":
        seconds = data["seconds"] = seconds or 3600
    elif action not in SETTINGS and action not in DESKTOP:
        if action == "note_to_task":
            kind = "note"
        rows = _rows(kind, store, memory)
        target = args.get("target", "").casefold()
        if target:
            rows = [r for r in rows if target == f"#{r['id']}" or target == _label(r).casefold()]
        if not rows:
            return Result(f"I couldn't find that {kind}. Nothing changed.")
        if len(rows) > 1:
            choices = _list(rows[:6]) if kind in ("timer", "reminder") else "\n".join(
                f"#{r['id']} {_label(r)}" + (f" · {r['day']}" if kind == "task" else "")
                for r in rows[:6])
            return Result(f"Which {kind}? Give me its number.\n{choices}")
        row = rows[0]
        parts.append(f"#{row['id']} {_label(row)}")
        if action in ("move_task", "note_to_task"):
            when = data["when"] = _day(when)
        if action == "move_reminder":
            when = data["when"] = _time(when)
        if action == "edit_routine" and not (title or repeat):
            return Result("What should change about this routine?")
    if kind == "routine" and repeat == "weekly":
        return Result("Routines support daily or weekdays.")
    parts.extend(p for p in (title, when, repeat, describe(seconds) if seconds else "") if p)
    summary = " · ".join(parts)
    return _ask(store, Review(summary, data, memory.active_thread, kind, row), summary + "\nConfirm this change?")


def propose(args, store, memory):
    """Only called after schema validation. No generated string becomes a command."""
    store.pending = None
    action = args["action"]
    try:
        result = _read(args, store, memory)
        if result:
            return result
        if action in DESKTOP and action not in ("stop_focus", "add_checkin", "clear_accessories"):
            return _desktop(args)
        return _change(args, store, memory)
    except (ValueError, OverflowError, OSError):
        return Result("I couldn't resolve that date or time. Nothing changed.")


def commit(review, store, memory):
    """User confirmation consumes the proposal before this function is called."""
    if review.thread != memory.active_thread:
        return Result("That request was for a different chat. Nothing changed.")
    args, row = review.data, review.original
    action = args["action"]
    if row and row not in _rows(review.kind, store, memory):
        return Result("That item changed since I asked. Nothing changed.")
    if action in SETTINGS:
        if action in ("mute_voice", "unmute_voice"):
            enabled = action == "unmute_voice"
            return Result("Voice on." if enabled else "Voice muted.", {"type":"voice_toggle", "enabled":enabled})
        seconds = args.get("seconds", 0)
        return Result(f"Quiet for {describe(seconds)}." if seconds else "I'm awake.",
                      {"type":"sleep_toggle", "seconds":seconds})
    if action in DESKTOP:
        if action == "add_checkin" and (parse_time(args["when"]) or 0) <= time.time():
            return Result("That time has passed.")
        return _desktop(args)
    data = {"item_id":row["id"]} if row else {}
    if action == "cancel_timer":
        if not store.cancel_reminder(str(row["id"])):
            return Result("That timer is no longer available.")
    elif review.kind == "timer":
        data["action"] = "reset_timer" if action == "reset_timer" else action.removesuffix("_timer")
    elif action in ("rename_task", "move_task"):
        data.update(action="edit_task", title=args.get("text", row["title"]), day=args.get("when", row["day"]))
    elif action == "reopen_task":
        if not row["done"]:
            return Result("That task is already open.")
        data["action"] = "toggle_task"
    elif action == "note_to_task":
        data.update(action="add_task", title=row["content"], day=args["when"])
    elif action in ("rename_reminder", "move_reminder"):
        stamp = parse_time(args["when"]) if "when" in args else row["fire_at"]
        data.update(action="edit_reminder", title=args.get("text", row["message"]), when=stamp,
                    recurring=args.get("repeat", row["recurring"]))
    elif action in ("add_routine", "edit_routine"):
        data.update(action="routine_add" if not row else "routine_edit",
                    title=args.get("text") or row["title"], cadence=args.get("repeat") or row["cadence"])
    elif action in ("check_routine", "undo_routine"):
        data.update(action="routine_check", done=action == "check_routine")
    else:
        data["action"] = {
            "finish_task":"finish_task", "delete_task":"remove_task", "edit_note":"edit_note",
            "delete_note":"remove_note", "delete_routine":"routine_delete", "snooze_reminder":"snooze",
            "cancel_reminder":"remove_reminder", "dismiss_alert":"dismiss", "snooze_alert":"snooze_alert",
        }[action]
        if action == "edit_note":
            data["title"] = args["text"]
    if "seconds" in args:
        data["seconds"] = args["seconds"]
    event = organize(data, store, memory)
    if event.get("error"):
        return Result(event["error"], event)
    if action == "add_routine":
        return Result(f"Added “{data['title']}” to your {data['cadence']} routines.", event)
    if action == "note_to_task":
        return Result(f"Added “{data['title']}” for {data['day']}.", event)
    if action.startswith(("delete_", "cancel_", "dismiss_")):
        return Result(f"Removed “{_label(row)}”.", event)
    return Result(f"Updated “{data.get('title') or _label(row)}”.", event)
