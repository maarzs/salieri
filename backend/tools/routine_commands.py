import re
from tools.routines import routines
from tools.organizer import organize


def routine_command(text, store, memory):
    t = text.strip().rstrip(".!?。！？")
    db = store.conn
    m = re.fullmatch(r"(?:add routine|tambah rutinitas)\s+(.+)", t, re.I)
    if m:
        raw = m.group(1).strip()
        cad = "daily"
        c = re.fullmatch(r"(.+?)\s+(daily|weekdays)", raw, re.I)
        if c:
            raw, cad = c.group(1).strip(), c.group(2).lower()
        data = {"action": "routine_add", "title": raw, "cadence": cad}
        ev = organize(data, store, memory)
        if ev.get("error"):
            return ev["error"], None
        return f"Added {cad} routine '{raw}'.", ev
    if re.fullmatch(r"(?:list routines|daftar rutinitas)", t, re.I):
        rs = routines(db)
        if not rs:
            return "No routines.", None
        lines = [f"#{r['id']} {r['title']} ({r['cadence']}, streak {r['streak']}){' [done]' if r['done'] else ''}{' [due]' if r['due'] else ''}" for r in rs]
        return "\n".join(lines), None
    m = re.fullmatch(
        r"\s*(?:(check|selesai)\s+(?:routine|rutinitas)\s+(.+?)|(undo|batalkan)\s+(?:routine|rutinitas)\s+(.+?))\s*",
        t, re.I)
    if not m:
        return None
    verb, check_target, undo_verb, undo_target = m.groups()
    done = verb is not None
    target = (check_target if done else undo_target).strip()
    rows = routines(db)
    if target.startswith("#"):
        digits = target[1:]
        if not digits.isdigit():
            return "Choose a routine by number or title.", None
        hits = [r for r in rows if str(r["id"]) == digits]
    else:
        key = target.casefold()
        hits = [r for r in rows if str(r["title"]).casefold() == key]
    indonesian = (verb or undo_verb).lower() in ("selesai","batalkan")
    if not hits and not indonesian:
        return f"No routine named '{target}'.", None
    if not hits:
        return (f"Rutinitas '{target}' tidak ditemukan.", None)
    if len(hits) > 1:
        return (f"Choose a routine by number.", None)
    routine = hits[0]
    event = organize({"action": "routine_check", "item_id": routine["id"], "done": done}, store, memory)
    if event.get("error"):
        return event["error"], None
    if not indonesian:
        return ("Checked off " if done else "Unchecked ") + routine["title"] + ".", event
    status = "selesai" if done else "dibatalkan"
    return (f"Rutinitas '{routine['title']}' ditandai {status}.", event)
