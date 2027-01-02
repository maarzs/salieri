"""A model can draft one new planner item. Only a local confirmation commits it."""
from dataclasses import dataclass
from datetime import date, datetime, timedelta
import re
import time

from tools.reminders import parse_time

DRAFT = {"type": "function", "function": {
    "name": "draft_item",
    "description": "Propose one requested item for user review. Don't invent missing times.",
    "parameters": {"type": "object", "properties": {
        "kind": {"type":"string", "enum":["note", "task", "timer", "reminder"]},
        "title": {"type":"string", "description":"User's wording for the item, optional for timers"},
        "when": {"type":"string", "description":"Task: today or tomorrow. Timer: integer seconds. Reminder: in N minutes, at HH:MM or tomorrow at HH:MM."},
    }, "required":["kind"]},
}}


@dataclass(frozen=True)
class Draft:
    kind: str
    title: str
    when: str
    repeat: str = ""


@dataclass(frozen=True)
class Review:
    """One prepared local change bound to the item the user actually saw."""
    title: str
    data: dict
    thread: int
    kind: str = ""
    original: dict | None = None


def planning_kind(text):
    q = text.casefold().strip()
    if len(q) > 600 or not q or q[0] in "'\"“‘\x60" or re.search(
        r"\b(?:if|unless|never|not|don't|don’t|dont|jangan|kalau|suppose|pretend|example|"
        r"how to|how do|explain|translate|instead of|code|why|what|which|already)\b", q):
        return None
    if q.startswith(("please remind", "remind me", "can you remind", "could you remind",
                     "set a reminder", "schedule a reminder", "ingatkan ")):
        return "reminder"
    # Deliberately narrow the planner to action requests. Chat keeps its normal streaming path.
    if re.search(r"\b(?:ping me|alert me|nudge me|heads[- ]up|buzz me|notify me|"
                 r"jog my memory|flag this|give me a shout|let me know in|"
                 r"kasih (?:tau|tahu)|ingetin|ingatin|catetin|masukin|catatkan)\b", q):
        return "item"
    target = re.search(r"\b(?:tasks?|to[- ]?dos?|my list|timers?|countdown|reminder|"
                       r"planner|notes?|notebook|agenda|things to do)\b", q)
    request = re.match(r"(?:(?:hey |hi )?salieri[, ]+)?(?:could|would|can|will) (?:you|we) ", q)
    if target and (request or re.search(
            r"\b(?:put|stick|pop|toss|drop|add|make|create|schedule|queue|set|save|record|"
            r"log|file|capture|pencil|write|keep|start|run|need|want)\b", q)):
        if re.search(r"\b(?:help me|summarize|improve|ideas|advice|list of|write a story|draft a)\b", q):
            return None
        return "item"
    return None


def read_draft(plan, expected):
    calls = plan.get("tool_calls") if isinstance(plan, dict) else None
    if not isinstance(calls, list) or len(calls) != 1 or not isinstance(calls[0], dict):
        return None
    call = calls[0]
    args = call.get("arguments")
    if not isinstance(args, dict) or call.get("name") != expected:
        return None
    legacy = expected == "set_reminder"
    kind = "reminder" if legacy else args.get("kind")
    title = args.get("message" if legacy else "title", "")
    when = args.get("fire_at" if legacy else "when", "")
    repeat = args.get("recurring", "") if legacy else ""
    if kind not in ("note", "task", "reminder", "timer") or repeat not in ("", "daily", "weekdays", "weekly"):
        return None
    if not isinstance(title, str) or len(title) > 500 or (title and not title.isprintable()):
        return None
    title = title.strip()
    if not title and kind != "timer":
        return None
    if kind == "timer" and type(when) is int:
        when = str(when)
    if not isinstance(when, str) or len(when) > 64 or (when and not when.isprintable()):
        return None
    when = when.lower().strip()
    if kind == "timer":
        if not re.fullmatch(r"[0-9]{1,8}", when) or not 1 <= int(when) <= 366*86400 or len(title)>80:
            return None
    elif kind == "task":
        if when not in ("", "today", "tomorrow"):
            return None
        when = (date.today() + timedelta(days=int(when=="tomorrow"))).isoformat()
    elif kind == "reminder":
        try:
            stamp = parse_time(when)
            if not stamp or not 0 < stamp - time.time() <= 366*86400:
                return None
            if not when.startswith("in "):
                when = datetime.fromtimestamp(stamp).strftime("%Y-%m-%d %H:%M:%S")
        except (ValueError, OverflowError, OSError):
            return None
    elif when:
        return None
    return Draft(kind, title, when, repeat)


async def suggest(llm, text, kind, registry):
    tool = DRAFT if kind == "item" else next(
        tool for tool in registry.schemas() if tool["function"]["name"] == "set_reminder")
    # Never put imported personas, older messages or saved notes in this request.
    messages = [
        {"role":"system", "content":"Draft one explicit user request only. No execution. "
         "Skip the tool for hypothetical, ambiguous or multiple actions. Preserve names and language. "
         f"Local time {datetime.now():%a %Y-%m-%d %H:%M}."},
        {"role":"user", "content":text},
    ]
    result = await llm.chat_with_tools(messages, [tool])
    draft = read_draft(result, tool["function"]["name"])
    if not draft:
        return None, "I haven’t changed anything. Could you give me the item and when you want it?"
    detail = draft.when + (" seconds" if draft.kind == "timer" else "")
    parts = [draft.kind.title(), draft.title, detail, draft.repeat]
    return draft, " · ".join(part for part in parts if part) + "\nShould I add this?"
