"""Deterministic chat and speech commands. Only None delegates to conversation."""
from dataclasses import dataclass
from datetime import date, datetime, timedelta
import math
import re
import time

from tools.reminders import parse_reminder_intent, parse_time
from tools.arithmetic import calculate
from tools.routines import routines
from tools.routine_commands import routine_command
from tools.organizer import organize, tasks, notes, alerts

_UNITS = {
    86400: r"days?|hari|d",
    3600: r"hours?|hrs?|jam|h",
    60: r"minutes?|mins?|menit|m",
    1: r"seconds?|secs?|detik|s",
}
_WORDS = dict(zip("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(), range(20)))
_WORDS.update({word: i*10 for i, word in enumerate("twenty thirty forty fifty sixty seventy eighty ninety".split(), 2)})
_WORDS.update({"a": 1, "an": 1})
_PART = re.compile(r"(\d{1,9}(?:\.\d{1,3})?)\s*-?\s*(" + "|".join(_UNITS.values()) + r")(?=\d|\s|,|$)", re.I)
_TIMER = r"(?:timer|countdown|count down)"
_START = r"(?:set|start|run|create|begin|make|put on|pasang|atur|mulai|jalankan|buat)"
_HINT = "How long should the timer run? Try “start a 30 second timer” or “timer 1m 30s”."


@dataclass
class Result:
    text: str
    event: dict | None = None


def duration(text):
    """Consume the entire string. Never silently accept a partial duration."""
    value = text.lower().strip()
    value = re.sub(r"\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[ -](one|two|three|four|five|six|seven|eight|nine)\b",
                   lambda m: str(_WORDS[m[1]] + _WORDS[m[2]]), value)
    value = re.sub(r"\b[a-z]+\b", lambda m: str(_WORDS.get(m[0], m[0])), value)
    total = 0
    previous = math.inf
    while value:
        part = _PART.match(value)
        if not part:
            return None
        factor = next(k for k, pattern in _UNITS.items() if re.fullmatch(pattern, part[2]))
        if factor >= previous:
            return None
        previous = factor
        total += float(part[1]) * factor
        value = value[part.end():].strip()
        if value:
            value = re.sub(r"^,?\s*(?:(?:and|dan)\s+)?", "", value)
            if not value:
                return None
    return round(total) if 1 <= total <= 366*86400 and abs(round(total) - total) < 1e-6 else None


def describe(seconds):
    parts = []
    for factor, name in zip(_UNITS, ("day", "hour", "minute", "second")):
        amount, seconds = divmod(seconds, factor)
        if amount:
            parts.append(f"{amount} {name}" + ("s" if amount != 1 else ""))
    return " ".join(parts) or "0 seconds"


def _list(rows):
    if not rows:
        return "Nothing is scheduled."
    lines = []
    for row in rows:
        if row["kind"] == "timer":
            left = describe(max(0, math.ceil(row.get("paused") or row["fire_at"] - time.time())))
            detail = f"{row.get('label') or 'Timer'} · {left} left" + (" · paused" if row.get("paused") else "")
        else:
            when = datetime.fromtimestamp(row["fire_at"]).strftime("%a %d %b, %H:%M:%S")
            detail = f"{row['message']} · {when}" + (f" · {row['recurring']}" if row["recurring"] else "")
        lines.append(f"#{row['id']}  {detail}")
    return "\n".join(lines)


def _create(store, message, deadline, response, recurring=None, kind="reminder", label=""):
    ident = store.add_reminder(message, deadline, recurring, kind=kind, label=label)
    return Result(response, {"type":"reminder_set", "id":ident, "fire_at":deadline,
                            "message":message, "kind":kind, "recurring":recurring})


def _ask(store, request, question):
    store.pending = time.monotonic()+120, request
    return Result(question)


def _previous(memory):
    history = memory.get_history(limit=5)
    return [item["user_message"] for item in reversed(history)
            if not item["user_message"].lower().startswith(("what was i doing", "remind me about that"))]


def _planner(text, store, memory):
    cmd = text.lower()
    today = date.today().isoformat()

    def run(response, action, **kwargs):
        event = organize(dict(action=action, **kwargs), store, memory)
        return Result(event.get("error", response), event)

    routine = routine_command(text, store, memory)
    if routine:
        return Result(*routine)
    if cmd in ("brief me", "daily briefing", "what's next", "what’s next", "what is next",
               "plan my day", "agenda hari ini", "apa selanjutnya", "/today"):
        due = [t for t in tasks(store) if not t["done"] and t["day"] <= today]
        pending = [r for r in store.list_reminders() if r["kind"] == "reminder"
                   and datetime.fromtimestamp(r["fire_at"]).date().isoformat() == today]
        lines = []
        if due:
            first = due[0]
            label = "Overdue" if first["day"] < today else "First up"
            lines.append(f"{label} · {first['title']}")
            if len(due) > 1:
                lines.append(f"{len(due)-1} more due. Open Planner to choose a focus block.")
        if pending:
            item = min(pending,key=lambda row:row["fire_at"])
            lines.append(f"Next reminder · {datetime.fromtimestamp(item['fire_at']):%H:%M} · {item['message']}")
        outstanding = [r["title"] for r in routines(store.conn) if r["due"]]
        if outstanding:
            lines.append("Routines left · " + ", ".join(outstanding[:3]) +
                         (f" and {len(outstanding)-3} more" if len(outstanding)>3 else ""))
        running = [r for r in store.list_reminders() if r["kind"] == "timer"]
        if running:
            lines.append(_list(running))
        return Result("\n".join(lines) or "Your day is clear. Add a task or start a focus session in Actions.")
    if cmd in ("mute yourself", "mute voice", "unmute yourself", "unmute voice"):
        enabled = cmd.startswith("unmute")
        return Result("Voice on." if enabled else "Voice muted.", {"type":"voice_toggle","enabled":enabled})
    if cmd in ("wake up", "wake up salieri"):
        return Result("I'm awake.", {"type":"sleep_toggle", "seconds":0})
    sleep = re.fullmatch(r"(?:go to sleep|sleep)(?: for (.+))?", cmd)
    if sleep:
        seconds = duration(sleep[1] or "1 hour")
        if seconds:
            return Result(f"Quiet for {describe(seconds)}.", {"type":"sleep_toggle","seconds":seconds})
        return Result("Try “go to sleep for an hour”.")
    if cmd in ("what was i doing earlier", "what was i doing", "what did we talk about"):
        history = _previous(memory)
        return Result("Earlier you said:\n" + "\n".join("• " + t[:200] for t in history[:3])
                      if history else "No earlier messages in this conversation.")
    reference = re.fullmatch(r"remind me (?:about|of) that(.*)", cmd)
    if reference:
        history = _previous(memory)
        if not history:
            return _ask(store, "reminder", "What should I remind you about?")
        subject = re.sub(r"^(?:take a note:?|add (?:a )?task:?|remember that|i need to) ", "", history[0], flags=re.I)
        text = "remind me to " + subject[:350] + reference[1]
        cmd = text.lower()
    about = re.fullmatch(r"remind me (?:about|to) (.+?)(?: (tomorrow(?: at .+)?|at .+|in .+))?", text, re.I)
    if about:
        topic, when = about.groups()
        if not when:
            return _ask(store, "when:"+topic, f"When should I remind you to {topic}?")
        if when.lower() == "tomorrow":
            when = "tomorrow at 9am"
        seconds = duration(when[3:]) if when.lower().startswith("in ") else None
        deadline = time.time()+seconds if seconds else parse_time(when)
        if deadline:
            return _create(store, topic, deadline, f"I'll remind you {when} to {topic}.")
        return _ask(store, "when:"+topic, "What time? Try “tomorrow at 9am”.")
    if cmd == "remind me":
        return _ask(store, "reminder", "What should I remind you about?")
    if cmd in ("take a note", "save a note", "new note", "add a note"):
        return _ask(store, "note", "What should I write down?")
    note = re.fullmatch(r"(?:take a note|new note|add (?:a )?note|note)[:,]? (.+)", text, re.I)
    if note:
        return run("Note saved.", "note", title=note[1])
    search = re.fullmatch(r"(?:(?:search|find|show|list)(?: my)? )?notes(?: (?:for |about )?(.+))?", cmd)
    if search:
        matches = [n["content"] for n in notes(memory) if (search[1] or "") in n["content"].lower()]
        return Result("\n".join("• "+n for n in matches[:20]) or "No matching notes.")
    if cmd in ("add a task", "add task", "new task"):
        return _ask(store, "task", "What’s the task?")
    task = re.fullmatch(r"(?:add (?:a )?task(?: to)?|new task|task|todo)[:,]? (.+?)(?: (today|tomorrow))?", text, re.I)
    if task:
        day = (date.today()+timedelta(days=int((task[2] or "").lower()=="tomorrow"))).isoformat()
        return run(f"Added “{task[1]}” for {day}.", "add_task", title=task[1], day=day)
    done = re.fullmatch(r"(?:mark|complete|finish|check off|reopen) (?:my )?task #?(.+?)(?: (?:as )?done)?", cmd)
    if done:
        found = [t for t in tasks(store) if str(t["id"]) == done[1] or t["title"].lower() == done[1]]
        if len(found) != 1:
            return Result("Choose a task by number. Try “list tasks”.")
        item = found[0]
        if item["done"] != cmd.startswith("reopen"):
            return Result("That task is already in that state.")
        return run(("Reopened " if item["done"] else "Completed ")+item["title"]+".", "toggle_task", id=item["id"])
    if re.fullmatch(r"(?:(?:show(?: me)?|list|what are|what's|what is)(?: on)? )?(?:(?:my|the|today's|daily|open) )*(?:tasks|agenda|to-do list|todo list)(?: for today| today)?", cmd):
        daily = "today" in cmd or "agenda" in cmd
        lines = [f"#{t['id']}  {t['title']} · {t['day']}" for t in tasks(store) if not t["done"] and (not daily or t["day"] <= today)]
        if "agenda" in cmd:
            items = [r for r in store.list_reminders() if r["kind"]=="reminder" and datetime.fromtimestamp(r["fire_at"]).date().isoformat() == today]
            if items:
                lines.append(_list(items))
        return Result("\n".join(lines) or "Nothing pending.")
    timer = re.fullmatch(r"(pause|resume|continue) (?:my |the |that )?(?:(.+) )?timer(?: #?(.+))?", cmd)
    extra = re.fullmatch(r"add (?:another |an extra )?(.+?)(?: to (?:my |the |that )?(?:(.+) )?timer(?: #?(.+))?)?", cmd)
    extend = re.fullmatch(r"extend (?:my |the |that )?(?:(.+) )?timer(?: #?(.+))? by (.+)", cmd)
    if timer or extend or (extra and duration(extra[1])):
        if timer:
            action = "pause" if timer[1]=="pause" else "resume"
            target, seconds = timer[2] or timer[3], None
        else:
            action = "extend"
            target = (extend[1] or extend[2]) if extend else (extra[2] or extra[3])
            seconds = duration(extend[3] if extend else extra[1])
        rows = [r for r in store.list_reminders() if r["kind"]=="timer" and
                (not target or target in (str(r["id"]),r["label"].lower()))]
        if not rows:
            return Result("No matching timer.")
        if len(rows)>1:
            return _ask(store, text, "Which timer?\n"+_list(rows))
        item = rows[0]
        label = item["label"] or f"Timer #{item['id']}"
        change = {"pause":"paused","resume":"resumed","extend":"extended by "+describe(seconds or 0)}[action]
        return run(f"{label} {change}.", action, id=item["id"], seconds=seconds)
    snooze = re.fullmatch(r"snooze(?: (?:my |the |that )?reminder(?: #?(\d+))?)?(?: (?:for )?(.+))?", cmd)
    if snooze:
        seconds = duration(snooze[2] or "10 minutes")
        if not seconds:
            return Result("Try “snooze for 10 minutes”.")
        recent = alerts(store)
        response = f"Snoozed by {describe(seconds)}."
        if recent and not snooze[1]:
            return run(response, "snooze_alert", id=recent[0]["id"], seconds=seconds)
        rows = [r for r in store.list_reminders() if r["kind"]=="reminder" and
                (not snooze[1] or str(r["id"]) == snooze[1])]
        if len(rows)!=1:
            return Result("Choose a reminder by number. Try “list reminders”.")
        return run(response, "snooze", id=rows[0]["id"], seconds=seconds)
    edit = re.fullmatch(r"(?:edit|move|change|reschedule) reminder #?(\d+) (?:to )?(.+)", text, re.I)
    if edit:
        row = next((r for r in store.list_reminders() if str(r["id"]) == edit[1] and r["kind"]=="reminder"), None)
        if not row:
            return Result("No such reminder.")
        when = parse_time(edit[2]) or parse_time("at "+edit[2])
        if not when and re.match(r"^(?:at |in |tomorrow|\d)", edit[2], re.I):
            return Result("Choose a time like “tomorrow at 9am”.")
        return run("Reminder updated.", "edit_reminder", id=row["id"], title=row["message"] if when else edit[2],
                   when=when or row["fire_at"])
    result = calculate(cmd)
    if result:
        return Result(result)


def dispatch(text, store, memory):
    """Match explicit requests, not quoted examples or questions about timers."""
    text = " ".join(text.split()).rstrip(".!?")
    text = re.sub(r"^(?:(?:hey |hi )?salieri[, ]+|(?:can|could|would|will) you |please[, ]+|tolong )+", "", text, flags=re.I)
    text = re.sub(r",? please$", "", text, flags=re.I)
    cmd = text.lower()
    pending, store.pending = store.pending, None
    if pending and time.monotonic() < pending[0]:
        request = pending[1]
        if cmd in ("never mind", "nevermind", "cancel", "forget it"):
            return Result("Cancelled.")
        if request == "timer" and duration(cmd):
            return dispatch("timer "+text, store, memory)
        if request in ("note", "task", "reminder"):
            prefix = {"note":"note ", "task":"add task ", "reminder":"remind me to "}[request]
            return dispatch(prefix+text, store, memory)
        if request.startswith("when:") and (duration(cmd) or re.match(r"^(in |at |tomorrow|\d)", cmd)):
            when = ("in " if duration(cmd) else "at " if cmd[0].isdigit() else "")+text
            return dispatch("remind me to "+request[5:]+" "+when, store, memory)
        if re.fullmatch(r"#?\d+", cmd) and request not in ("timer",) and not request.startswith("when:"):
            base = request if "timer" in request.lower() or "reminder" in request.lower() else request+" to timer"
            return dispatch(base+" "+text, store, memory)
    local = _planner(text, store, memory)
    if local:
        return local
    if cmd in ("help", "/help", "local commands", "what can you do offline"):
        return Result("Today · “brief me” for your next task, reminder and timers. Ctrl+K opens Actions.\n"
                      "Routines · “add routine Stretch weekdays”, “list routines”, “check routine Stretch”, “undo routine #1”\n"
                      "Timers · “timer 30s named Tea”, “pause timer”, “add five minutes”, “resume timer”, “cancel timer”\n"
                      "Planner · “add task buy milk”, “show my agenda”, “complete task #1”, “remind me in 10 minutes to stretch”, “snooze for 5 minutes”\n"
                      "Notes · “take a note”, “search notes for tea”, “what was I doing earlier?”\n"
                      "Tools · “calculate 15% of 350,000”, “convert 75 F to C”, “what time is it?”, “mute yourself”, “go to sleep for an hour”, “wake up”")
    if cmd in ("what time is it", "what's the time", "current time", "jam berapa sekarang"):
        return Result(datetime.now().strftime("It’s %H:%M."))
    if cmd in ("what day is it", "what's today's date", "what is today's date", "today's date", "tanggal berapa sekarang"):
        return Result(datetime.now().strftime("%A, %d %B %Y"))
    if cmd in ("list memories", "show my memories", "what do you remember about me"):
        facts = memory.facts()
        return Result("\n".join("• " + fact["content"] for fact in facts) or "I have no saved facts or notes yet.")
    note = re.fullmatch(r"(?:remember that|save a note:?|ingat bahwa)\s+(.+)", text, re.I)
    if note:
        if len(note[1]) > 500:
            return Result("Please shorten that note to 500 characters or less.")
        memory.change_fact(None, note[1])
        return Result("Saved in Memory.")
    listing = re.fullmatch(r"(?:(?:show|list|check|show me|what are|do i have|lihat)(?: all)? (?:my |the |any )?)?(?:active |pending |running )?(timers?|reminders|pengingat)(?: status)?", cmd)
    if listing or cmd in ("how much time is left", "how much time left", "how long is left", "time left", "timer status", "how much time is left on my timer"):
        if cmd != "timer":
            rows = store.list_reminders()
            if not listing or listing[1].startswith("timer"):
                rows = [r for r in rows if r["kind"] == "timer"]
                if not rows:
                    return Result("No timers are running.")
            return Result(_list(rows))
    cancel = re.fullmatch(r"(?:cancel|stop|delete|remove|batalkan|hentikan) (?:my |the |that )?(timer|countdown|reminder|pengingat)(?: (?:number |#)?(.+))?", cmd)
    if cancel:
        kind = "timer" if cancel[1] in ("timer","countdown") else "reminder"
        target = cancel[2]
        rows = [r for r in store.list_reminders() if r["kind"] == kind]
        if target:
            rows = [r for r in rows if target in (str(r["id"]), r["message"].lower(), r["label"].lower())]
        if not rows:
            return Result(f"No matching {kind} is running.")
        if len(rows) != 1:
            return _ask(store, f"cancel {kind}", f"Which {kind}? Say “cancel {kind} #” followed by its number.\n" + _list(rows))
        ident = rows[0]["id"]
        if store.cancel_reminder(str(ident)):
            return Result(f"Cancelled {kind} #{ident}.", {"type":"reminder_cancelled","id":ident})
        return Result(f"That {kind} already ended.")
    if re.match(r"^(?:remind me |ingatkan (?:saya|aku) |set (?:a )?reminder )", cmd):
        clean = re.sub(r"^(?:ingatkan (?:saya|aku)|set (?:a )?reminder)", "remind me", text, flags=re.I)
        clean = re.sub(r"^remind me to (.+) ((?:in|at|tomorrow at) .+)$", r"remind me \2 to \1", clean, flags=re.I)
        clean = re.sub(r"^remind me (.+?) lagi (?:untuk )?(.+)$", r"remind me in \1 to \2", clean, flags=re.I)
        relative = re.fullmatch(r"remind me in (.+?) to (.+)", clean, re.I)
        if relative:
            seconds = duration(relative[1])
            if seconds:
                return _create(store, relative[2], time.time()+seconds,
                               f"I'll remind you in {describe(seconds)} to {relative[2]}.")
        item = parse_reminder_intent(clean)
        if item:
            when, repeat = item["fire_at"], item["recurring"]
            label = {"daily":"every day ", "weekdays":"every weekday ", "weekly":"every week "}.get(repeat,"")
            return _create(store, item["message"], parse_time(when),
                           f"I'll remind you {label}{when} to {item['message']}.", repeat)
        if re.match(r"^remind me (?:in |at |tomorrow|every |to )", clean, re.I):
            return Result("When and what should I remind you about? Try “remind me in 30 seconds to check the tea”.")
    named = re.fullmatch(r"(.*?\btimer\b.*) (?:named|called|labeled) (.+)", text, re.I)
    name = named[2] if named else ""
    body = re.sub(rf"^(?:{_START} )?(?:me )?(?:a |an |the |my )?", "", named[1].lower() if named else cmd)
    prefix = re.fullmatch(r"(.+) timer for (.+)", body)
    if prefix and duration(prefix[2]) and re.match(rf"^{_START} ", cmd):
        name = prefix[1]
        body = "timer "+prefix[2]
    before = re.fullmatch(rf"(.+?) {_TIMER}(?: for me)?", body)
    after = re.fullmatch(rf"{_TIMER}(?: (?:for |of |selama )?(.+))?", body)
    if before or after:
        raw = (before or after)[1] or ""
        seconds = duration(raw)
        if seconds:
            label = describe(seconds)
            if name:
                if len(name)>80:
                    return Result("Choose a timer name up to 80 characters.")
                return _create(store, f"Time’s up! {name}", time.time()+seconds,
                               f"{name} timer started for {label}.", kind="timer", label=name)
            return _create(store, f"Time’s up! {label} elapsed.", time.time()+seconds,
                           f"Timer started for {label}.", kind="timer")
        if after or re.match(rf"^{_START} ", cmd) or re.match(r"^\d", body):
            return _ask(store, "timer", _HINT)
    if re.match(rf"^{_START} .*?\b{_TIMER}\b", cmd):
        return _ask(store, "timer", _HINT)
    return None
