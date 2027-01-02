"""Deterministic chat and speech commands. Only None delegates to conversation."""
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta
import math
import re
import time

from tools.reminders import parse_reminder_intent, parse_time
from tools.arithmetic import calculate
from tools.phrasing import mentions_repeat, normalize_request, recurring_request, repeat_clock, repeat_schedule
from tools.proposals import Draft, Review
from tools.recall import recall_query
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
_ID_NUMBERS = "satu dua tiga empat lima enam tujuh delapan sembilan".split()
_WORDS.update({word: i for i, word in enumerate(_ID_NUMBERS, 1)})
_WORDS.update({"sepuluh": 10, "sebelas": 11})
_ID_TENS = re.compile(r"\b(" + "|".join(_ID_NUMBERS[1:]) + r") (belas|puluh)(?: (" + "|".join(_ID_NUMBERS) + r"))?\b")


def _id_number(match):
    digit = _WORDS[match[1]]
    if match[2] == "belas":
        return match[0] if match[3] else str(10 + digit)
    return str(10 * digit + _WORDS.get(match[3], 0))


# A bare ordinal ("the second one") isn't evidence for a timer.
DURATION_UNIT = re.compile(r"\b(?!second\b)(?=\w{2,}\b)(?:" +
                           "|".join(_UNITS[k] for k in (3600, 60, 1)) + r")\b", re.I)
_PART = re.compile(r"(\d{1,9}(?:\.\d{1,3})?)\s*-?\s*(" + "|".join(_UNITS.values()) + r")(?=\d|\s|,|$)", re.I)
_TIMER = r"(?:timer|countdown|count down)"
TIMER_SUBJECT = re.compile(rf"\b{_TIMER}s?\b", re.I)
_START = r"(?:set|start|run|create|begin|make|put on|pasang|atur|mulai|jalankan|buat)"
START_REQUEST = re.compile(rf"\b{_START}\b", re.I)
_HINT = "How long should the timer run? Try “start a 30 second timer” or “timer 1m 30s”."


@dataclass
class Result:
    text: str
    event: dict | None = None


def duration(text):
    """Consume the entire string. Never silently accept a partial duration."""
    value = text.lower().strip()
    value = _ID_TENS.sub(_id_number, value)
    value = re.sub(r"\bse(jam|menit|detik)\b", r"1 \1", value)
    value = re.sub(r"\b(?:satu|1) setengah (jam|menit)\b", r"1.5 \1", value)
    value = re.sub(r"\b(?:satu|1) (jam|menit) setengah$", r"1.5 \1", value)
    value = re.sub(r"\bseperempat jam\b", "15 menit", value)
    value = re.sub(r"^(?:half (?:an? )?|setengah )(hour|minute|jam|menit)$", r"0.5 \1", value)
    value = re.sub(r"^(?:a |one )?quarter (?:of )?(?:an? )?hour$", "15 minutes", value)
    value = re.sub(r"^(?:an?|one) (hour|minute) and a half$", r"1.5 \1", value)
    value = re.sub(r"^(?:an?|one) and a half (hours|minutes)$", r"1.5 \1", value)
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
        lines.append(f"#{row['id']}  {detail}" if row["kind"] == "timer" else f"Reminder #{row['id']} · {detail}")
    return "\n".join(lines)


def _create(store, message, deadline, response, recurring=None, kind="reminder", label=""):
    ident = store.add_reminder(message, deadline, recurring, kind=kind, label=label)
    if kind == "timer":
        _remember_timer(store, ident)
    else:
        _focus(store, "reminder", [ident])
    return Result(response, {"type":"reminder_set", "id":ident, "fire_at":deadline,
                            "message":message, "kind":kind, "recurring":recurring})


def _remember_timer(store, ident):
    # Only the immediately preceding timer turn may resolve "it". Reuse
    # pending so changing chats or clearing history also clears this reference.
    store.pending = time.monotonic() + 120, f"timer-ref:{ident}"


_CORRECTION_CUE = r"(?:(?:(?:no|sorry)[, ]+)?i meant|(?:bukan[, ]+)?maksudku|actually|wait|on second thought)[, ]+|no, "


def _timer_followup(cmd, store, memory, ident):
    reply = _correction(cmd).removesuffix(" instead")
    # A duration replaces time left only with an explicit correction cue.
    reset = re.fullmatch(r"(?:make (?:it|that)|(?:change|reset|set) (?:it|that) to) (.+)", reply)
    remaining = duration(reset[1]) if reset else None
    if not reset and (cmd.endswith(" instead") or (not re.match(r"wait[, ]", cmd) and re.match(_CORRECTION_CUE, cmd))):
        remaining = duration(reply)
    extra = re.fullmatch(r"(?:give (?:it|that) (?:another |an extra )?|extend (?:it|that) by |add (?:another |an extra )?)(.+?)(?: to it)?", reply)
    seconds = duration(extra[1]) if extra else None
    shorter = re.fullmatch(r"take (.+) off (?:it|that|the timer)|(?:shorten (?:it|that) by |"
                           r"kurangi(?: waktunya)? )(.+)|subtract (.+) from (?:it|that)", reply)
    reduction = duration(next(part for part in shorter.groups() if part)) if shorter else None
    change = re.fullmatch(r"(pause|resume|continue|cancel|stop) (?:it|that|that one)", reply)
    if not remaining and not seconds and not reduction and not change and cmd not in ("how much longer", "how long left", "how much longer on it",
                                  "how much time does it have left", "berapa lama lagi"):
        return None
    rows = [r for r in store.list_reminders() if r["kind"] == "timer" and r["id"] == ident]
    if not rows:
        return Result("That timer is no longer running.")
    if remaining or reduction:
        action = "shorten" if reduction else "reset_timer"
        event = organize(dict(action=action, id=ident, seconds=reduction or remaining), store, memory)
        _remember_timer(store, ident)
        label = rows[0]["label"] or f"Timer #{ident}"
        state = " (still paused)" if rows[0]["paused"] is not None else ""
        message = (f"Took {describe(reduction)} off {label}" if reduction
                   else f"{label} reset to {describe(remaining)}")
        return Result(event.get("error", f"{message}{state}."), event)
    if seconds:
        return dispatch(f"extend timer #{ident} by {seconds} seconds", store, memory)
    if change:
        return dispatch(f"{change[1]} timer #{ident}", store, memory)
    _remember_timer(store, ident)
    return Result(_list(rows))


@dataclass(frozen=True)
class Reference:
    kind: str
    ids: tuple[int, ...]
    action: str = ""
    lookup: bool = False
    after_clock: bool = False


def _focus(store, kind, ids, action="", lookup=False):
    if ids or lookup:
        store.pending = time.monotonic() + 180, Reference(kind, tuple(ids), action, lookup)


def _resolve(text, store, memory, ref):
    """Resolve short replies against the exact ordered ids seen in this chat."""
    initial = text
    text = re.sub(rf"^(?:{_CORRECTION_CUE}|no[, ]+)", "", text, flags=re.I)
    cmd = text.lower().removesuffix(" instead")
    immediate = len(ref.ids) == 1 and not (ref.action or ref.lookup)
    corrected = text != initial or text.lower().endswith(" instead")
    if immediate and ref.kind in ("task", "reminder"):
        # Indonesian clock edits retain the original date when it is omitted.
        indo = re.fullmatch(r"(?:(ubah|ganti|pindah(?:kan)?) (?:ke |jadi )?)?"
                            r"(?:(hari ini|besok|lusa)(?: |$))?((?:jam|pukul) .+)?", cmd)
        if indo and (corrected or indo[1] or indo[3]):
            day = {"hari ini": "today", "besok": "tomorrow", "lusa": "day after tomorrow"}.get(indo[2], "")
            clock = repeat_clock(indo[3]) if indo[3] else ""
            if clock is not None and (clock or day):
                cmd = "make it " + (day + " " + clock).strip()
        if ref.kind == "task" and corrected and cmd in ("today", "tomorrow"):
            cmd = "make it " + cmd
    if ref.kind == "reminder" and immediate:
        if cmd in ("what did i just ask you to remind me about", "when will you remind me",
                   "when is that", "when is it", "what time was that", "kapan kamu ingatkan aku"):
            rows = [r for r in store.list_reminders() if r["kind"] == "reminder" and r["id"] == ref.ids[0]]
            if not rows:
                return Result("That reminder is no longer scheduled.")
            _focus(store, "reminder", [ref.ids[0]])
            return Result(_list(rows))
        # Distinguish an immediate correction from a number selecting a list item.
        if (corrected and repeat_schedule(cmd)) or cmd.startswith("repeat it "):
            cmd = "make it " + cmd.removeprefix("repeat it ")
        if (corrected or cmd.startswith("at ")) and re.fullmatch(
            r"(?:(?:today|tomorrow|day after tomorrow) )?(?:at )?\d{1,2}(?::\d{2}){0,2} ?(?:am|pm)?"
            r"|today|tomorrow|day after tomorrow|besok|in .+", cmd
        ):
            cmd = "make it " + cmd
    other_day = re.fullmatch(r"(?:(?:what|how) about |and |for |kalau )?(today|tomorrow|hari ini|besok)", cmd)
    if ref.lookup and other_day and ref.kind in ("task", "reminder"):
        return dispatch(f"which {ref.kind}s are due {other_day[1]}", store, memory)
    if not ref.ids:
        return None
    select = re.search(r"\b(?:the )?(first|second|third|fourth|last)(?: one| task| reminder| note)?(?=$| (?:as |off|done|complete|to |for |in |at ))", cmd)
    if select and not (cmd[:select.start()] in ("", "rename ") or re.match(
        r"^(?:mark|finish|complete|check|reopen|move|shift|reschedule|cancel|remind me about) ", cmd
    )):
        select = None
    ident = None
    if select:
        if select[0].endswith((" task", " reminder", " note")) and not select[0].endswith(" "+ref.kind):
            return None
        pos = {"first": 0, "second": 1, "third": 2, "fourth": 3, "last": -1}[select[1]]
        if pos >= len(ref.ids):
            _focus(store, ref.kind, ref.ids, ref.action, ref.lookup)
            return Result("That wasn't in the list. Which item did you mean?")
        ident = ref.ids[pos]
        text = text[:select.start()] + "it" + text[select.end():]
        cmd = cmd[:select.start()] + "it" + cmd[select.end():]
    elif re.fullmatch(r"(?:#|number )?\d{1,12}", cmd):
        ident = int(cmd.lstrip("#").removeprefix("number "))
        if ident not in ref.ids:
            _focus(store, ref.kind, ref.ids, ref.action, ref.lookup)
            return Result("That number wasn't in the list.")
        cmd = "it"
    elif len(ref.ids) == 1:
        ident = ref.ids[0]
    if cmd == "it" and ident is not None and ref.action:
        text = ref.action
        cmd = text.lower()
    rename = re.fullmatch(rf"(?:rename (?:it|that|this|(?:the|this|that) {ref.kind})|"
                          r"(?:change|update) (?:its|the) (?:title|name)) to (.+)", text, re.I)
    subject = rf"(?:it|that|this|that one|that {ref.kind})"
    complete = re.fullmatch(rf"(?:mark {subject} (?:as )?(?:done|complete|finished)|"
                            rf"(?:complete|finish|check off) {subject}|check {subject} off|"
                            rf"(?:i'm done with|i finished) {subject}|(?:undo|reopen)(?: {subject})?|sudah selesai)", cmd)
    move = re.fullmatch(rf"(?:(?:move|push|shift|change|reschedule|make|postpone) {subject} (?:to |for |until )?|"
                        r"(?:make that ))(today|tomorrow|besok|.+)", cmd)
    reminder = re.fullmatch(rf"(?:remind me (?:about|of)|nudge me about) {subject}((?: (?:in|at|tomorrow)\b.*)?)", cmd)
    convert = re.fullmatch(rf"(?:turn {subject} into a task|add {subject} to my (?:tasks|to-do list))(?: (?:for )?(today|tomorrow))?", cmd)
    cancel = re.fullmatch(rf"cancel {subject}", cmd)
    if ref.after_clock and not move:
        return None
    if not (rename or complete or move or reminder or convert or cancel or cmd == "it" and select):
        return None
    if complete and ref.kind != "task" or cancel and ref.kind != "reminder":
        return None
    if not ident:
        _focus(store, ref.kind, ref.ids, text if rename else cmd)
        return Result(f"Which {ref.kind}? You can say the number or “the second one”.")
    rows = (tasks(store) if ref.kind == "task" else notes(memory) if ref.kind == "note"
            else [r for r in store.list_reminders() if r["kind"] == "reminder"])
    item = next((r for r in rows if r["id"] == ident), None)
    if not item:
        return Result(f"That {ref.kind} is no longer available.")
    title = item[{"task":"title", "note":"content", "reminder":"message"}[ref.kind]]
    if rename:
        edit = dict(action="edit_"+ref.kind, id=ident, title=rename[1])
        if ref.kind == "task":
            edit["day"] = item["day"]
        elif ref.kind == "reminder":
            edit["when"] = item["fire_at"]
        event = organize(edit, store, memory)
        _focus(store, ref.kind, [ident])
        return Result(event.get("error", f"Updated {ref.kind} #{ident} to “{rename[1]}”."), event)
    if reminder:
        when = reminder[1].strip()
        if not when:
            return _ask(store, "when:"+title, f"When should I remind you to {title}?")
        return _schedule_topic(title, when, store)
    if convert and ref.kind == "note":
        day = date.today() + timedelta(days=int(convert[1] == "tomorrow"))
        return _save_item(store, memory, "task", title, day.isoformat())
    if complete and ref.kind == "task":
        verb = "reopen" if cmd.startswith(("reopen", "undo")) else "complete"
        return dispatch(f"{verb} task #{ident}", store, memory)
    if cancel and ref.kind == "reminder":
        return dispatch(f"cancel reminder #{ident}", store, memory)
    if move:
        when = move[1]
        if ref.kind == "task" and when in ("today", "tomorrow", "besok", "day after tomorrow"):
            day = date.today() + timedelta(days={"today": 0, "day after tomorrow": 2}.get(when, 1))
            event = organize(dict(action="edit_task", id=ident, title=title, day=day.isoformat()), store, memory)
            _focus(store, ref.kind, [ident])
            return Result(event.get("error", f"Moved “{title}” to {day}."), event)
        if ref.kind == "reminder":
            if schedule := repeat_schedule(when):
                cadence, weekday, clock = schedule
                first = item["fire_at"] if clock == "" else parse_time(clock) if clock else None
                deadline = _first_occurrence(first, cadence, weekday)
                _focus(store, ref.kind, [ident])
                if not deadline:
                    return Result("Choose a valid time for that repeat.")
                event = organize(dict(action="edit_reminder", id=ident, title=title, when=deadline,
                                      recurring=cadence), store, memory)
                return Result(event.get("error", _repeat_response(title, deadline, cadence)), event)
            if when in ("once", "one time", "one-time", "just once"):
                event = organize(dict(action="edit_reminder", id=ident, title=title,
                                      when=item["fire_at"], recurring=None), store, memory)
                _focus(store, ref.kind, [ident])
                return Result(event.get("error", f"“{title}” will go off once at {datetime.fromtimestamp(item['fire_at']):%a %H:%M}."), event)
            seconds = duration(when.removeprefix("in "))
            original = datetime.fromtimestamp(item["fire_at"])
            deadline = (time.time()+seconds if seconds else
                        parse_time(when, original=original) or parse_time("at "+when, original=original))
            if when in ("tomorrow", "besok", "today", "day after tomorrow"):
                day = "tomorrow" if when == "besok" else when
                deadline = parse_time(f"{day} at {original:%H:%M:%S}")
            if deadline:
                event = organize(dict(action="edit_reminder", id=ident, title=title, when=deadline), store, memory)
                _focus(store, ref.kind, [ident])
                return Result(event.get("error", f"Moved “{title}” to {datetime.fromtimestamp(deadline):%a %H:%M}."), event)
        _focus(store, ref.kind, [ident])
        return Result(f"Which day or time did you mean for “{title}”?")
    if select and cmd == "it":
        _focus(store, ref.kind, [ident])
        return Result(f"{ref.kind.title()} #{ident} · {title}")
    return None


def _first_occurrence(first, cadence, weekday):
    """Move the next local clock reading forward to an eligible date."""
    if first is None:
        return None
    start = datetime.fromtimestamp(first)
    if weekday is not None:
        days = (weekday - start.weekday()) % 7
    elif cadence == "weekdays" and start.weekday() >= 5:
        days = 7 - start.weekday()
    else:
        days = 0
    target = start + timedelta(days=days)
    stamp = target.timestamp()
    return stamp if datetime.fromtimestamp(stamp) == target else None


@dataclass(frozen=True)
class RepeatTime:
    topic: str
    cadence: str
    weekday: int | None


def _schedule_recurring(store, topic, cadence, weekday, clock):
    if clock == "":
        return _ask(store, RepeatTime(topic, cadence, weekday),
                    f"What time should I remind you to {topic}? Try “8 am” or “jam 7 malam”.")
    first = _first_occurrence(parse_time(clock) if clock else None, cadence, weekday)
    if first is None:
        return Result("That clock time isn't valid. Try “every Monday at 9 am”.")
    return _create(store, topic, first, _repeat_response(topic, first, cadence), cadence)


def _repeat_response(topic, first, cadence):
    when = datetime.fromtimestamp(first)
    schedule = {"daily": "every day", "weekdays": "every weekday", "weekly": f"every {when:%A}"}[cadence]
    return f"I'll remind you {schedule} at {when:%H:%M} to {topic}. First on {when:%a, %d %b}."


def _schedule_topic(topic, when, store):
    if when.lower() in ("tomorrow", "day after tomorrow"):
        when = when.lower() + " at 9am"
    seconds = duration(when[3:]) if when.lower().startswith("in ") else None
    deadline = time.time()+seconds if seconds else parse_time(when)
    if deadline and deadline > time.time():
        return _create(store, topic, deadline, f"I'll remind you {when} to {topic}.")
    return _ask(store, "when:"+topic, "What time? Try “tomorrow at 9am”.")


def _correction(text):
    if re.fullmatch(r"no, thank(?:s| you)", text, re.I):
        return "no"
    reply = re.sub(rf"^(?:{_CORRECTION_CUE})", "", text, flags=re.I)
    return re.sub(r",? instead$", "", reply, flags=re.I) if reply != text else text


def _time_reply(text):
    reply = text.lower().removesuffix(" instead").rstrip(",")
    return re.sub(r"^(?:no )?(?:(?:make (?:it|that)|change it to) )?(?:for )?", "", reply)


def _reminder_time(reply):
    if reply == "tomorrow":
        return "tomorrow at 9am"
    if duration(reply):
        return "in " + reply
    if re.match(r"^(in |at |today|tomorrow|day after tomorrow|\d)", reply):
        return "at " + reply if reply[0].isdigit() else reply


def _revise(draft, text, store):
    """Corrections replace a proposal. Only a subsequent confirmation commits it."""
    reply = _time_reply(text)
    rename = re.fullmatch(r"(?:rename it to|call it|change (?:the )?(?:title|name) to) (.+)", text, re.I)
    if rename:
        if len(rename[1]) > (80 if draft.kind == "timer" else 500) or not rename[1].isprintable():
            return Result("I couldn't use that title. Nothing was saved.")
        draft = replace(draft, title=rename[1])
    elif draft.kind == "task" and reply in ("today", "tomorrow"):
        when = date.today() + timedelta(days=int(reply == "tomorrow"))
        draft = replace(draft, when=when.isoformat())
    elif draft.kind == "timer" and (seconds := duration(reply.removeprefix("in "))):
        draft = replace(draft, when=str(seconds))
    elif draft.kind == "reminder" and (when := _reminder_time(reply)):
        seconds = duration(when[3:]) if when.startswith("in ") else None
        if seconds:
            when = f"in {seconds} seconds"
        deadline = parse_time(when)
        if not deadline or not 0 < deadline - time.time() <= 366*86400:
            return Result("I couldn't use that time. Nothing was scheduled.")
        draft = replace(draft, when=when)
    else:
        return None
    when = describe(int(draft.when)) if draft.kind == "timer" else draft.when
    detail = " · ".join(filter(None, (draft.kind.title(), draft.title, when, draft.repeat)))
    return _ask(store, draft, detail + "\nShould I add this?")


def _confirm(draft, cmd, store, memory):
    cmd = re.sub(r"^(?:yeah|yep|yes|sure)[, ]+", "", cmd) if "," in cmd else cmd
    if cmd not in ("yes", "yes please", "yeah", "yeah go ahead", "yes go ahead", "yep", "sure", "okay", "ok", "please do", "do it", "go ahead",
                   "sounds good", "confirm", "add it", "ya", "iya", "boleh", "lanjut"):
        return None
    if isinstance(draft, Review):
        if cmd == "add it" and not draft.data["action"].startswith("add_"):
            return Result("That was a different change. Nothing changed.")
        from tools.assisted import commit
        return commit(draft, store, memory)
    if draft.kind == "timer":
        seconds = int(draft.when)
        return _create(store, f"Time’s up! {draft.title or describe(seconds)}", time.time()+seconds,
                       f"Timer started for {describe(seconds)}.", kind="timer", label=draft.title)
    if draft.kind == "reminder":
        when = parse_time(draft.when)
        if not when or when <= time.time():
            return Result("That time has passed. I didn’t schedule anything.")
        return _create(store, draft.title, when, f"I’ll remind you {draft.when} to {draft.title}.", draft.repeat)
    return _save_item(store, memory, draft.kind, draft.title, draft.when)


def _save_item(store, memory, kind, title, day=""):
    task = kind == "task"
    event = organize(dict(action="add_task" if task else "note", title=title, day=day), store, memory)
    if event.get("error"):
        return Result(event["error"], event)
    if task:
        _focus(store, kind, [max(t["id"] for t in event["board"]["tasks"])])
        return Result(f"Added “{title}” for {day}.", event)
    _focus(store, kind, [n["id"] for n in event["board"]["notes"] if n["content"] == title][:1])
    return Result("Note saved.", event)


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
        if not event.get("error") and action in ("edit_reminder", "snooze", "toggle_task"):
            _focus(store, "task" if action == "toggle_task" else "reminder", [kwargs["id"]])
        return Result(event.get("error", response), event)

    question = cmd.replace("’", "'")
    agenda = re.fullmatch(
        r"(?:(?:show me |tell me )?what (?:do i (?:have|need) to do|do i have(?: on| planned| scheduled| going on)?)"
        r"|(?:show me |tell me )?what(?:'s| is) on my (?:plate|schedule|list|calendar|agenda)"
        r"|do i have anything(?: planned| scheduled| going on)?|anything(?: planned| scheduled| on my plate)?)"
        r"(?: for)? (today|tomorrow)|(?:apa )?(?:jadwal|tugas)(?: saya| aku)? (hari ini|besok)", question)
    if agenda:
        cmd = "show my agenda " + ("tomorrow" if (agenda[1] or agenda[2]) in ("besok", "tomorrow") else "today")
    if question in ("what did i miss", "catch me up", "give me a rundown of my day", "morning briefing"):
        cmd = "brief me"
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
    if repeat := recurring_request(text):
        return _schedule_recurring(store, *repeat)
    if mentions_repeat(text):
        return Result("Choose one repeat and time, like “remind me every Monday at 9 am to plan” "
                      "or “ingatkan aku setiap hari jam 8 pagi untuk minum”.")
    # A title can contain prepositions ("check in at the hotel"). Match
    # the actual time suffix before falling back to a prompt for missing time.
    about = re.fullmatch(
        r"remind me (?:about|to) (.+?) ((?:(?:today|tomorrow|day after tomorrow) )?"
        r"at \d{1,2}(?::\d{2}){0,2} ?(?:am|pm)?|day after tomorrow|tomorrow)", text, re.I
    ) or re.fullmatch(r"remind me (?:about|to) (.+?)(?: (in .+|at .+))?", text, re.I)
    if about:
        topic, when = about.groups()
        if not when:
            return _ask(store, "when:"+topic, f"When should I remind you to {topic}?")
        return _schedule_topic(topic, when, store)
    if cmd == "remind me":
        return _ask(store, "reminder", "What should I remind you about?")
    if re.fullmatch(r"(?:save|keep|write down|jot down|note) (?:that|this|your (?:answer|reply)|the last reply)(?: as a note)?", cmd):
        latest = memory.get_history(limit=1)
        if not latest or not latest[0]["response"].strip():
            return _ask(store, "note", "What should I write down?")
        body = latest[0]["response"].strip()
        if len(body) > 500:
            return _ask(store, "note", "That reply is longer than a note. Which part should I keep?")
        return _save_item(store, memory, "note", body)
    if cmd in ("take a note", "save a note", "new note", "add a note"):
        return _ask(store, "note", "What should I write down?")
    note = re.fullmatch(r"(?:take a note|new note|add (?:a )?note|note)[:,]? (.+)", text, re.I)
    if note:
        return _save_item(store, memory, "note", note[1])
    search = re.fullmatch(r"(?:(?:search|find|show|list)(?: my)? )?notes(?: (?:for |about )?(.+))?", cmd)
    recall = re.fullmatch(r"(?:what (?:was|is|were|are) my notes? (?:about|on)|what did i (?:write|note|save) (?:down )?about) (?:the )?(.+)", cmd)
    if search or recall:
        topic = (search or recall)[1] or ""
        rows = [n for n in notes(memory) if topic in n["content"].lower()][:20]
        _focus(store, "note", [n["id"] for n in rows])
        matches = [n["content"] for n in rows]
        return Result("\n".join("• "+n for n in matches[:20]) or "No matching notes.")
    if cmd in ("add a task", "add task", "new task"):
        return _ask(store, "task", "What’s the task?")
    task = re.fullmatch(r"(?:add (?:a )?task(?: to)?|new task|task|todo)[:,]? (.+?)(?: (today|tomorrow))?", text, re.I)
    if task:
        day = (date.today()+timedelta(days=int((task[2] or "").lower()=="tomorrow"))).isoformat()
        return _save_item(store, memory, "task", task[1], day)
    done = re.fullmatch(r"(?:mark|complete|finish|check off|reopen) (?:my )?task #?(.+?)(?: (?:as )?done)?", cmd)
    if done:
        found = [t for t in tasks(store) if str(t["id"]) == done[1] or t["title"].lower() == done[1]]
        if len(found) != 1:
            return Result("Choose a task by number. Try “list tasks”.")
        item = found[0]
        if item["done"] != cmd.startswith("reopen"):
            return Result("That task is already in that state.")
        return run(("Reopened " if item["done"] else "Completed ")+item["title"]+".", "toggle_task", id=item["id"])
    if re.fullmatch(r"(?:(?:show(?: me)?|list|what are|what's|what is)(?: on)? )?(?:(?:my|the|today's|tomorrow's|daily|open) )*(?:tasks|agenda|to-do list|todo list)(?: (?:for )?(?:today|tomorrow))?", cmd):
        tomorrow = "tomorrow" in cmd
        selected = (date.today()+timedelta(days=1)).isoformat() if tomorrow else today
        daily = "today" in cmd or "agenda" in cmd
        visible = [t for t in tasks(store) if not t["done"] and
                   (t["day"] == selected if tomorrow else not daily or t["day"] <= today)]
        _focus(store, "task", [t["id"] for t in visible], lookup=True)
        lines = [f"Task #{t['id']} · {t['title']}" + ("" if t["day"] == today else f" · {t['day']}")
                 for t in visible]
        if "agenda" in cmd:
            items = [r for r in store.list_reminders() if r["kind"]=="reminder" and datetime.fromtimestamp(r["fire_at"]).date().isoformat() == selected]
            if items:
                if visible:
                    store.pending = None  # mixed agenda: "it" is ambiguous
                else:
                    _focus(store, "reminder", [r["id"] for r in items])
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
        result = run(f"{label} {change}.", action, id=item["id"], seconds=seconds)
        if not result.event.get("error"):
            _remember_timer(store, item["id"])
        return result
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


def _clock(cmd):
    """Only answer whole local-clock questions. Never substitute for another city or event."""
    query = cmd.replace("’", "'").removeprefix("tell me ").removeprefix("do you know ")
    query = re.sub(r"^(?:(?:could|can|may) i (?:get|have)|give me) (?:a )?", "", query)
    offset = re.fullmatch(r"(?:and )?what time (?:will it be|is it) (?:in (.+?)(?: from now)?|(.+) from now)", query)
    if offset:
        seconds = duration(offset[1] or offset[2])
        if seconds:
            now = time.time()
            later = datetime.fromtimestamp(now + seconds)
            same_day = later.date() == datetime.fromtimestamp(now).date()
            return Result(later.strftime("It’ll be %H:%M." if same_day else "It’ll be %H:%M on %A, %d %B %Y."))
    query = re.sub(r" (?:right )?now$| (?:at the moment|please)$", "", query)
    if re.fullmatch(r"(?:sudah |udah |sekarang )?(?:jam|pukul) berapa(?: sekarang| ini)?", query):
        return Result(datetime.now().strftime("Sekarang pukul %H:%M."))
    if re.fullmatch(r"(?:what time (?:is it|it is)|what(?:'s| is) (?:the )?(?:current |local )?time"
                    r"|(?:the )?(?:current |local )?time|time check|/time)", query):
        return Result(datetime.now().strftime("It’s %H:%M."))
    if re.fullmatch(r"(?:hari ini |sekarang )?(?:hari apa|tanggal berapa)(?: hari ini| sekarang)?", query):
        now = datetime.now()
        day = ("Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu")[now.weekday()]
        month = ("Januari Februari Maret April Mei Juni Juli Agustus September Oktober November Desember"
                 .split()[now.month - 1])
        return Result(f"{day}, {now.day} {month} {now.year}.")
    if re.fullmatch(r"(?:what (?:day|date)(?: of the week)? is (?:it|today)|what(?:'s| is) (?:the |today's )?(?:day|date)"
                    r"|(?:what about |and )?the date|today's date|date|/date)(?: today)?", query):
        return Result(datetime.now().strftime("%A, %d %B %Y"))
    return None


def dispatch(text, store, memory):
    """Match explicit requests, not quoted examples or questions about timers."""
    text = " ".join(text.split()).rstrip(".!?")
    # Accept command examples copied from chat, without treating paths as commands.
    if re.match(r"^/(?:note|notes|timer|task|remind me)(?: |$)", text, re.I):
        text = text[1:]
        store.pending = None
    text = re.sub(r"^(?:(?:hey |hi )?(?:salieri|maestro)[, ]+|(?:can|could|would|will) you |please[, ]+|tolong )+", "", text, flags=re.I)
    text = re.sub(r",? please$", "", text, flags=re.I)
    text = normalize_request(text)
    cmd = text.lower()
    pending, store.pending = store.pending, None
    if pending and time.monotonic() >= pending[0]:
        pending = None
    if pending:
        request = pending[1]
        prompting = isinstance(request, (Draft, Review, RepeatTime)) or (isinstance(request, Reference) and request.action) or (
            isinstance(request, str) and not request.startswith("timer-ref:"))
        if prompting:
            corrected = _correction(text)
            if corrected != text:
                text = normalize_request(corrected)
            reply = text.lower().replace("’", "'")
            if reply in ("no", "nope", "no thanks", "no thank you", "cancel", "cancel that", "cancel it",
                         "never mind", "nevermind", "forget it", "forget that", "don't", "don't do that",
                         "don't save it", "don't add it", "scratch that", "jangan", "batal"):
                return Result("Okay, nothing changed." if isinstance(request, Draft) else "Cancelled.")
            aside = _clock(reply)
            if aside:
                store.pending = pending
                return aside
    if pending and isinstance(pending[1], RepeatTime):
        request = pending[1]
        if clock := repeat_clock(_time_reply(text.lower())):
            return _schedule_recurring(store, request.topic, request.cadence, request.weekday, clock)
        if re.match(r"^(?:at |jam |pukul |\d)", text, re.I):
            return _ask(store, request, "Choose a valid clock time, like “8 am” or “17:30”.")
        pending = None
    if pending and isinstance(pending[1], (Draft, Review)):
        result = _confirm(pending[1], cmd, store, memory)
        if not result and isinstance(pending[1], Draft):
            result = _revise(pending[1], text, store)
        if result:
            return result
        pending = None
    if pending and isinstance(pending[1], Reference):
        ref = pending[1]
        # A clock question can help choose a better time. Keep only an
        # explicit reschedule of one recent item, never delete/complete.
        if (ref.kind in ("task", "reminder") and len(ref.ids) == 1 and not ref.lookup
                and not ref.action and (aside := _clock(cmd))):
            store.pending = (pending[0], replace(ref, after_clock=True))
            return aside
        result = _resolve(text, store, memory, ref)
        if result:
            return result
        pending = None
    if pending and pending[1].startswith("timer-ref:"):
        followup = _timer_followup(cmd, store, memory, int(pending[1].split(":")[1]))
        if followup:
            return followup
        pending = None
    if pending:
        request = pending[1]
        cmd = text.lower()
        reply = _time_reply(text)
        if request == "timer" and duration(reply.removeprefix("in ")):
            return dispatch("timer "+reply.removeprefix("in "), store, memory)
        if request in ("note", "task", "reminder"):
            # A fresh explicit command supersedes the open question.
            command = _command(text, store, memory)
            if command:
                return command
            prefix = {"note":"note ", "task":"add task ", "reminder":"remind me to "}[request]
            return dispatch(prefix+text, store, memory)
        if request.startswith("when:"):
            if repeat := repeat_schedule(reply):
                return _schedule_recurring(store, request[5:], *repeat)
            if when := _reminder_time(reply):
                return _schedule_topic(request[5:], when, store)
        if re.fullmatch(r"#?\d+", cmd) and request not in ("timer",) and not request.startswith("when:"):
            base = request if "timer" in request.lower() or "reminder" in request.lower() else request+" to timer"
            return dispatch(base+" "+text, store, memory)
    return _command(text, store, memory)


def _command(text, store, memory):
    cmd = text.lower()
    if cmd in ("what can you play", "what can you sing", "what instruments can you play",
               "show me the performances", "what songs do you know", "what can you perform"):
        return Result("I can play a short violin piece or wind up my music box. I can also sing, hum, "
                      "dance or do a duet. Pick one in Actions → Performances.")
    if cmd in ("kamu bisa main apa", "bisa main apa", "lagu apa yang kamu bisa"):
        return Result("Aku bisa main biola, memutar kotak musik, nyanyi, bersenandung, atau menari. "
                      "Pilih di Actions → Performances.")
    local = _planner(text, store, memory)
    if local:
        return local
    if cmd in ("bantuan", "kamu bisa apa", "apa yang bisa kamu lakukan"):
        return Result("Coba “jadwal hari ini”, “pasang timer 30 detik untuk teh”, "
                      "“ingatkan aku dalam 10 menit untuk minum”, atau “mainkan biola”. "
                      "Tekan Ctrl+K untuk melihat pilihan lain.")
    if cmd in ("help", "/help", "local commands", "what can you do offline", "what can you do",
               "what can you do for me", "show your commands", "show me your commands",
               "list commands", "what are your commands"):
        return Result("Today · “brief me” for your next task, reminder and timers. Ctrl+K opens Actions.\n"
                      "Performances · “sing for me”, “play a violin”, “music box”, “dance”, “again”, “stop”\n"
                      "Routines · “add routine Stretch weekdays”, “list routines”, “check routine Stretch”, “undo routine #1”\n"
                      "Timers · “timer 30s named Tea”, “pause timer”, “add five minutes”, “resume timer”, “cancel timer”\n"
                      "Planner · “add task buy milk”, “show my agenda”, “complete task #1”, “remind me in 10 minutes to stretch”, “snooze for 5 minutes”\n"
                      "Repeats · “remind me every Monday at 9 am to plan”, “ingatkan saya setiap hari jam 8 pagi untuk minum”\n"
                      "Notes · “take a note”, “search notes for tea”, “what was I doing earlier?”\n"
                      "Tools · “calculate 15% of 350,000”, “convert 75 F to C”, “what time is it?”, “mute yourself”, “go to sleep for an hour”, “wake up”")
    clock = _clock(cmd)
    if clock:
        return clock
    if cmd in ("list memories", "show my memories", "what do you remember about me"):
        facts = memory.facts()
        return Result("\n".join("• " + fact["content"] for fact in facts) or "I have no saved facts or notes yet.")
    note = re.fullmatch(r"(?:remember that|save a note:?|ingat bahwa)\s+(.+)", text, re.I)
    if note:
        if len(note[1]) > 500:
            return Result("Please shorten that note to 500 characters or less.")
        memory.change_fact(None, note[1])
        return Result("Saved in Memory.")
    query = re.fullmatch(r"what (?:active |pending |running )?(reminders|timers) do i have(?: (?:right )?now)?", cmd)
    if query:
        cmd = "list " + query[1]
    listing = re.fullmatch(r"(?:(?:show|list|check|show me|what are|do i have|lihat)(?: all)? (?:my |the |any )?)?(?:active |pending |running )?(timers?|reminders|pengingat)(?: status)?", cmd)
    if listing or cmd in ("how much time is left", "how much time left", "how long is left", "time left", "timer status", "how much time is left on my timer",
                           "how much longer on my timer", "berapa sisa waktu timer", "ada timer aktif",
                           "do i have any timers on right now", "do i have any timers running", "any timers running"):
        if cmd != "timer":
            rows = store.list_reminders()
            if not listing or listing[1].startswith("timer"):
                rows = [r for r in rows if r["kind"] == "timer"]
                if not rows:
                    return Result("No timers are running.")
                if len(rows) == 1:
                    _remember_timer(store, rows[0]["id"])
            else:
                rows = [r for r in rows if r["kind"] == "reminder"]
                _focus(store, "reminder", [r["id"] for r in rows], lookup=True)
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
            if repeat:
                return _schedule_recurring(store, item["message"], repeat, None, when)
            return _schedule_topic(item["message"], when, store)
        if re.match(r"^remind me (?:in |at |tomorrow|every |to )", clean, re.I):
            return Result("When and what should I remind you about? Try “remind me in 30 seconds to check the tea”.")
    lookup = recall_query(text, store, memory)
    if lookup:
        kind, ids, answer = lookup
        _focus(store, kind, ids, lookup=True)
        return Result(answer)
    named = re.fullmatch(r"(.*?\btimer\b.*) (?:named|called|labeled) (.+)", text, re.I)
    name = named[2] if named else ""
    body = re.sub(rf"^(?:{_START} )?(?:me )?(?:a |an |the |my )?", "", named[1] if named else text, flags=re.I)
    # Split a trailing label only when the remaining phrase is a complete
    # timer and duration. "timer for 5 minutes" has no label.
    split = re.fullmatch(r"(.+) (?:for|untuk|buat) (.+)", body, re.I)
    if split and not named and split[2].lower() != "me":
        timed = re.fullmatch(rf"(.+) {_TIMER}|{_TIMER} (?:for |of |selama )?(.+)", split[1], re.I)
        if timed and duration(timed[1] or timed[2]):
            if duration(split[2]) or re.search(r"\b(?:and then|another timer|lalu|instead|jangan)\b", split[2], re.I):
                return _ask(store, "timer", _HINT)
            body, name = split[1], split[2]
    body = body.lower()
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
