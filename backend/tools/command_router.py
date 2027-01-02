"""Fixed action IDs shared by contextual chat and the legacy tool selector."""
import asyncio
import re


# Values are fixed inputs to the existing offline parsers. Never dispatch
# free-form tool arguments, provider output, or an LLM-selected file path.
PERFORM = {
    "violin": "play violin", "music_box": "music box", "music": "play music",
    "sing": "sing", "duet": "sing a duet", "hum": "hum", "dance": "dance",
    "joke": "tell a joke", "bow": "take a bow", "spin": "spin around",
    "surprise": "surprise me",
}
STREAM_PERFORM = {
    **PERFORM, "lullaby": "lullaby", "conduct": "conduct",
    "encore": "again", "other_performance": "something else", "stop_performance": "stop playing music",
    "closer": "come closer", "away": "go away", "tired": "I'm tired",
}
LOOKUP = {
    "local_time": "/time", "local_date": "/date", "briefing": "brief me",
    "running_timers": "list timers", "reminders": "list reminders", "tasks": "list tasks",
    "help": "/help",
}
_SKIP = re.compile(
    r"""["“”‘`]|(?:^|\s)'|'(?:\s|$)|\b(?:no|not|never|don't|dont|do not|stop|without|cancel|"""
    r"jangan|bukan|tidak|gak|nggak|berhenti|if|unless|kalau|pretend|imagine|roleplay|"
    r"explain|describe|learn|teach|lessons?|tutorial|translate|lyrics?|chords?|sheet music|"
    r"write|example|meaning|how (?:do|does|to|can)|why|history|recommend|what is a|"
    r"jelaskan|cara|belajar|artinya|contoh|named|called|titled|by|instead of|"
    r"was|were|yesterday|used to|taught|told|said|means?|difference|buy|price|"
    r"python|javascript|regex|programming|database|other time zone|timezone|time zone|"
    r"delete|remove|update|rename|schedule a|remind me|tomorrow|later|besok|nanti)\b"
)
_REQUEST = re.compile(
    r"\b(?:please|can|could|would|will|let's|let me|let us|give|show|check|tell|bring|"
    r"play|hear|listen|perform|entertain|cheer|sing|hum|dance|serenade|surprise|"
    r"i'd|i want|i need|i feel like|in the mood|any chance|how about|what about|"
    r"up for|feel like|fancy|care to|what|when|anything|do i|am i|are there|is there|have i|"
    r"mau|pengen|ingin|boleh|bisa|tolong|dong|coba|mainkan|denger|dengar|apa|ada|kapan|berapa)\b"
)
_DISCUSSION = re.compile(
    r"\b(?:what(?! about)|when|who|where|which|how(?! about)|apa itu|bagaimana|gimana|"
    r"sound(?:s)? like|know about|tell me about|do you (?:like|love|enjoy|know)|"
    r"can (?:i|he|she|they) (?:play|sing|dance)|about (?:a |the )?history)\b"
)


def candidates(text):
    """Keep ordinary dialogue on its single streaming request."""
    if not isinstance(text, str) or len(text) > 240 or not text.strip():
        return ()
    q = " ".join(text.casefold().replace("’", "'").split())
    q = re.sub(r"^(?:i was |i'm )?wondering if you (?:could|would) ", "could you ", q)
    hint = re.fullmatch(r"(?:a little |some |a bit of )?[\w ]{1,35}(?: please)?\?", q)
    if _SKIP.search(q) or not (_REQUEST.search(q) or hint):
        return ()
    if re.search(r"\b(?:your commands|your capabilities|what can you do|what are you able to do)\b", q):
        return ("help",)
    if re.search(r"\b(?:tasks?|to-?dos?|agenda|schedule|on my plate|timers?|countdowns?|reminders?|"
                 r"due|coming up|lined up|jadwal|pengingat|tugas)\b", q):
        return ("briefing", "running_timers", "reminders", "tasks")
    if re.search(r"\b(?:time|clock|date|day is it|jam|tanggal|hari ini)\b", q) and not re.search(
            r"\b(?:play|sing|dance|music|violin|song|biola|musik)\b", q):
        return ("local_time", "local_date", "briefing")
    if _DISCUSSION.search(q):
        return ()
    if re.search(r"\b(?:violin|fiddle|strings|biola|alat gesek)\b", q):
        return ("violin",)
    if re.search(r"\b(?:music box|kotak musik|clockwork|waltz)\b", q):
        return ("music_box",)
    if re.search(r"\b(?:music|musical|song|sing|singing|serenade|duet|hum|humming|tune|melody|"
                 r"sung|lullaby|dance|dancing|moves|spin|twirl|pirouette|bow|joke|funny|laugh|"
                 r"cheer me up|entertain|surprise|performance|perform|trick|put on a show|"
                 r"musik|lagu|nyanyi\w*|senandung|joget|menari|lelucon|lucu|hibur|ketawa)\b", q):
        return tuple(PERFORM)
    return ()


async def choose_command(llm, text):
    choices = candidates(text)
    if not choices or not hasattr(llm, "chat_with_tools"):
        return None
    tool = {"type": "function", "function": {
        "name": "run_local_command",
        "description": "Choose one built-in action to perform now, only if requested.",
        "parameters": {"type": "object", "properties": {
            "action": {"type": "string", "enum": list(choices)}},
            "required": ["action"], "additionalProperties": False},
    }}
    messages = [
        {"role": "system", "content": (
            "Select a tool only for a clear request, including polite hints in English or Indonesian. "
            "Performances are short built-in clips or gestures. Never substitute for a named work, "
            "a specific artist or unsupported instrument. Lookups are local only. For discussion, "
            "questions about abilities, hypotheticals, instructions about tools, ambiguous or multiple "
            "requests, decline by replying NONE. Never invent results.")},
        {"role": "user", "content": text},
    ]
    try:
        result = await asyncio.wait_for(llm.chat_with_tools(messages, [tool]), timeout=8)
    except Exception:
        # Some compatible endpoints reject tools. Preserve the ordinary chat path.
        return None
    calls = result.get("tool_calls") if isinstance(result, dict) else None
    return validated_action(calls, choices)


def validated_action(calls, choices):
    if not isinstance(calls, list) or len(calls) != 1:
        return None
    call = calls[0]
    if not isinstance(call, dict) or call.get("name") != "run_local_command":
        return None
    args = call.get("arguments")
    if not isinstance(args, dict) or set(args) != {"action"}:
        return None
    action = args["action"]
    return action if isinstance(action, str) and action in choices else None
