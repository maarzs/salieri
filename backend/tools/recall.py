"""Read-only topic and date filters. Return the same row ids that were shown."""
import re
from datetime import date, datetime, timedelta
from tools.organizer import tasks, notes

_STOP = set("""a an the and of to for about on in at by with from what which who where when
how did do does done have has had i me my mine we our you your any anything something everything
still yet already just ever got get tell show find list give see know wrote write written down
record recorded noted note notes task tasks todo todos reminder reminders due pending left open
outstanding completed finished are is was were there that this it can could please need saved save
ada apakah apa yang saya aku ini itu di ke dari untuk tentang soal mengenai punya masih sudah belum
catatan tugas pengingat cari carikan tampilkan lihat dong ya hari besok lusa today tomorrow yesterday
overdue kemarin sekarang""".split())
_DAYS = {"day after tomorrow": 2, "lusa": 2, "hari ini": 0, "today": 0, "tomorrow": 1,
         "besok": 1, "yesterday": -1, "kemarin": -1}


def _words(value):
    return set(re.findall(r"[^\W_]+", value.casefold()))


_SUBJECTS = {
    "note": re.compile(r"\b(?:notes?|catatan|write down|wrote|written|jot down)\b"),
    "reminder": re.compile(r"\b(?:reminders?|pengingat)\b"),
    "task": re.compile(r"\b(?:tasks?|todos?|tugas|anything to do|left to do|due|to-do list)\b"),
}


def recall_subjects(text):
    q = text.casefold()
    return [kind for kind, pattern in _SUBJECTS.items() if pattern.search(q)]


def recall_query(text, store, memory):
    q = text.casefold()
    if len(q) > 600 or not re.match(
        r"^(?:what|which|when|do i|did i|have i|show|list|find|any|is there|are there|"
        r"ada|apakah|punya|masih|cari|tampilkan|lihat)\b", q
    ):
        return None
    if re.search(r"\b(?:how to|should|could i|example|would|if|jangan|don't|not|never)\b", q):
        return None
    subjects = recall_subjects(q)
    if not subjects:
        return None
    kind = subjects[0]
    key = {"note": "content", "reminder": "message", "task": "title"}[kind]
    if re.match(r"what (?:is|are) (?:a |an |the )?(?:tasks?|notes?|reminders?)$", q):
        return None
    day = next((d for d in _DAYS if re.search(r"\b" + d + r"\b", q)), None)
    topic = _words(q.replace(day, "") if day and kind != "note" else q) - _STOP - {"jot"}
    if kind == "note":
        rows = notes(memory)
    elif kind == "task":
        completed = bool(re.search(r"\b(?:done|completed|finished)\b", q))
        rows = [t for t in tasks(store) if t["done"] == completed]
    else:
        rows = [r for r in store.list_reminders() if r["kind"] == "reminder"]
    ids, lines = [], []
    for row in rows:
        if not topic <= _words(row[key]):
            continue
        suffix = ""
        if kind != "note":
            when = (datetime.fromtimestamp(row["fire_at"]) if kind == "reminder" else None)
            due = when.date() if when else date.fromisoformat(row["day"])
            if day and due != date.today() + timedelta(days=_DAYS[day]):
                continue
            if "overdue" in q and due >= date.today():
                continue
            suffix = f" · {when:%a %d %b, %H:%M}" if when else f" · {due}"
        ids.append(row["id"])
        lines.append(f"{kind.title()} #{row['id']} · {row[key]}{suffix}")
        if len(lines) == 8:
            break
    return kind, ids, "\n".join(lines) or f"No matching {kind}s."
