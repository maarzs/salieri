"""Map only complete, explicit requests to the offline commands."""
import re


def _indonesian_reminder(text):
    start = r"(?:ingetin|ingatkan)(?: aku| saya)? "
    relative = re.fullmatch(start + r"dalam (.+?) (?:buat|untuk) (.+)", text, re.I)
    if relative:
        return f"remind me in {relative[1]} to {relative[2]}"
    clock = (r"(?:(?P<day>hari ini|besok|lusa) )?(?:pukul|jam) (?P<hour>\d{1,2})"
             r"(?:[.:](?P<minute>\d{2}))?(?: ?(?P<period>pagi|siang|sore|malam))?")
    topic = r"(?:buat|untuk) (?P<title>.+?)"
    match = (re.fullmatch(start + clock + " " + topic, text, re.I)
             or re.fullmatch(start + topic + " " + clock, text, re.I))
    if not match:
        return None
    day = {"hari ini": "today ", "besok": "tomorrow ", "lusa": "day after tomorrow ", "": ""}
    prefix = day[(match["day"] or "").lower()]
    when = _clock_text(match)
    return f"remind me to {match['title']} {prefix}{when}" if when else None


def _clock_text(match):
    hour, minute = int(match["hour"]), int(match["minute"] or 0)
    period = (match["period"] or "").lower()
    if minute > 59 or hour > 23 or (period and not 1 <= hour <= 12):
        return None
    if period:
        afternoon = period in ("pm", "siang", "sore", "malam") and not (period == "malam" and hour == 12)
        hour = hour % 12 + (12 if afternoon else 0)
    return f"at {hour:02d}:{minute:02d}"


_WEEKDAYS = {
    "monday": 0, "mon": 0, "senin": 0,
    "tuesday": 1, "tue": 1, "tues": 1, "selasa": 1,
    "wednesday": 2, "wed": 2, "rabu": 2,
    "thursday": 3, "thu": 3, "thur": 3, "thurs": 3, "kamis": 3,
    "friday": 4, "fri": 4, "jumat": 4, "jum'at": 4,
    "saturday": 5, "sat": 5, "sabtu": 5,
    "sunday": 6, "sun": 6, "minggu": 6, "ahad": 6,
}

_REPEAT = (
    r"(?:(?:every|setiap|tiap) (?:(?:hari )?(?P<day>" + "|".join(_WEEKDAYS) + r")"
    r"|(?P<work>weekday|hari kerja)|(?P<daily>day|hari)|week)"
    r"|(?P<workdays>weekdays|on weekdays)|(?P<each>daily|harian)|weekly|mingguan)"
)
_CLOCK = (r"(?:at|jam|pukul) (?P<hour>\d{1,2})(?:[.:](?P<minute>\d{2}))?"
          r"(?: ?(?P<period>am|pm|pagi|siang|sore|malam))?")
_TOPIC = r"(?:to|about|buat|untuk) (?P<topic>.+?)"
_SCHEDULES = (_REPEAT + " " + _CLOCK, _CLOCK + " " + _REPEAT)
_REQUESTS = tuple(re.compile(pattern, re.I) for schedule in (*_SCHEDULES, _REPEAT)
                  for pattern in (schedule + " " + _TOPIC, _TOPIC + " " + schedule))
_REMIND = re.compile(r"(?:remind me|set (?:a )?reminder|(?:ingetin|ingatkan)(?: aku| saya)?) ", re.I)


def _schedule(match):
    weekday = _WEEKDAYS.get((match["day"] or "").lower())
    cadence = "weekly"
    if match["daily"] or match["each"]:
        cadence = "daily"
    elif match["work"] or match["workdays"]:
        cadence = "weekdays"
    return cadence, weekday, _clock_text(match) if "hour" in match.re.groupindex else ""


def repeat_schedule(text):
    """A follow-up can keep the previous time by omitting the clock."""
    for pattern in (*_SCHEDULES, _REPEAT):
        if match := re.fullmatch(pattern, text, re.I):
            return _schedule(match)
    return None


def repeat_clock(text):
    match = re.fullmatch(_CLOCK, text, re.I) or re.fullmatch(_CLOCK, "at " + text, re.I)
    return _clock_text(match) if match else None


def recurring_request(text):
    """Return (topic, cadence, Monday-based weekday or None, clock) for explicit repeats."""
    prefix = _REMIND.match(text)
    if not prefix or len(text) > 1000:
        return None
    for pattern in _REQUESTS:
        if match := pattern.fullmatch(text, prefix.end()):
            return match["topic"], *_schedule(match)
    return None


def mentions_repeat(text):
    return _REMIND.match(text) and re.search(
        r"\b(?:every|weekdays|setiap|tiap)\b|\b(?:daily|weekly|harian|mingguan)(?: (?:at|jam|pukul|to|buat|untuk)\b|$)",
        text, re.I)


def normalize_request(text):
    if len(text) > 1000 or re.search(
        r"\b(?:never|don't|don’t|dont|jangan|kalau|unless|suppose|hypothetically|if)\b|"
        r"\b(?:and then|then|and also) (?:add|set|start|remind|cancel)\b", text, re.I
    ):
        return text
    s = re.sub(r"^(?:kindly |go ahead and |mind |would you mind |can we |let's |let’s )", "", text, flags=re.I)
    if mentions_repeat(s):
        return s
    m = re.fullmatch(r"(?:add|put|place|put down|putting|adding) (.+?) (?:to|on|onto|in) "
                     r"(?:my |the )?(?:to[- ]?do(?: list|s)?|task list|tasks|list)"
                     r"(?: (?:for |by )?(today|tomorrow))?", s, re.I)
    if m:
        if m[1].lower() in ("it", "this", "that"):
            return "turn that into a task" + (f" for {m[2]}" if m[2] else "")
        return f"add task {m[1]} {m[2] or ''}".strip()
    m = re.fullmatch(r"(?:add|make|create) (?:a )?task (?:to |for )?(.+?)(?: (?:for |by )(today|tomorrow))?", s, re.I)
    if m:
        return f"add task {m[1]} {m[2] or ''}".strip()
    m = re.fullmatch(r"(?:jot(?:ting)? down|write down|make a note(?: of)?|note that|catat(?:in)?|simpan catatan)"
                     r"[:,]? (?:(?:that|bahwa) )?(.+)", s, re.I)
    if m:
        return "note " + m[1]
    m = re.fullmatch(r"(?:give me a heads[- ]up|ping me|nudge me|alert me|let me know|remind me|give me a reminder)"
                     r" (in .+?|at .+?|(?:today|tomorrow|day after tomorrow)(?: at .+?)?) (?:to|about|that) (.+)", s, re.I)
    if m and not re.search(r"\b(?:every|daily|weekdays)\b", m[1], re.I):
        return f"remind me {m[1]} to {m[2]}" if m[1].lower().startswith("in ") else f"remind me to {m[2]} {m[1]}"
    m = re.fullmatch(r"(?:ping me|nudge me|give me a heads[- ]up|alert me) (?:to|about) (.+)", s, re.I)
    if m:
        return "remind me to " + m[1]
    if reminder := _indonesian_reminder(s):
        return reminder
    m = re.fullmatch(r"(?:ingetin|ingatkan)(?: aku| saya)? (?:dalam )?(.+?) lagi (?:buat|untuk) (.+)", s, re.I)
    if m:
        return f"remind me in {m[1]} to {m[2]}"
    m = re.fullmatch(r"(?:tambah(?:kan|in)?|masukkan) (?:tugas )?(.+?) (?:ke|di) (?:daftar )?(?:tugas|todo|to-do)(?: (besok|hari ini))?", s, re.I)
    if m:
        return f"add task {m[1]}" + (" tomorrow" if (m[2] or "").lower() == "besok" else "")
    m = re.fullmatch(r"(?:put|throw|pop) (?:a |an )?(.+?) (?:on the clock|on a timer)|"
                     r"(?:can i (?:get|have)|i need|give me|set up) (?:a |an )?(.+? timer|timer for .+)", s, re.I)
    if m:
        return "timer " + m[1] if m[1] else "start " + m[2]
    return text
