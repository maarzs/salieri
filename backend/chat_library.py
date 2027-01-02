"""Chat navigation, search and explicit text export. No provider access."""
import asyncio
import sqlite3
from datetime import datetime
from pathlib import Path


def _threads(memory):
    rows = memory.conn.execute("""
        SELECT t.id, substr(c.user_message,1,80), totals.n, t.title
        FROM chat_threads t
        LEFT JOIN (SELECT thread_id, count(*) n, min(id) first, max(id) last
                   FROM conversations GROUP BY thread_id) totals ON totals.thread_id=t.id
        LEFT JOIN conversations c ON c.id=totals.first
        ORDER BY t.active DESC, totals.last DESC, t.id DESC
    """)
    return [{"id": ident, "title": name or " ".join((first or "").split()) or f"New chat {ident}",
             "count": count or 0, **({"named": True} if name else {})}
            for ident, first, count, name in rows]


def _thread_id(value):
    if type(value) is not int or not 0 < value < 2**63:
        raise ValueError("Choose a chat from the list.")
    return value


def _rename(memory, thread, title):
    thread = _thread_id(thread)
    if not isinstance(title, str) or not title.isprintable() or len(title.strip()) > 80:
        raise ValueError("Use a single line of up to 80 characters.")
    with memory.conn:
        result = memory.conn.execute("UPDATE chat_threads SET title=? WHERE id=?", (title.strip() or None, thread))
        if not result.rowcount:
            raise ValueError("This chat is no longer available.")


def _search(memory, query, before, thread=None):
    """Return a bounded page of literal Unicode substring matches."""
    query = query.casefold()
    results = []
    rows = memory.conn.execute("""
        SELECT id, thread_id, user_message, salieri_response, timestamp FROM conversations
        WHERE id < ? AND (? IS NULL OR thread_id=?) ORDER BY id DESC
    """, (before or 2**63 - 1, thread, thread))
    for ident, thread, user, reply, timestamp in rows:
        for role, text in (("You", user), ("Salieri", reply)):
            pos = text.casefold().find(query)
            if pos >= 0:
                start, end = max(pos-65, 0), pos+len(query)+130
                snippet = ("…" if start else "") + text[start:end] + ("…" if end < len(text) else "")
                results.append({"id": ident, "thread": thread, "text": snippet,
                                "role": role, "time": timestamp})
                break
        if len(results) == 30:
            break
    return results


def _export(memory):
    """Write only the selected chat, never keys, raw attachments or saved facts."""
    folder = Path.home() / "Downloads"
    folder.mkdir(exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    path = folder / f"Salieri-chat-{memory.active_thread}-{stamp}.txt"
    rows = memory.conn.execute("""
        SELECT timestamp, user_message, salieri_response, source FROM conversations
        WHERE thread_id=? ORDER BY id
    """, (memory.active_thread,))
    with path.open("x", encoding="utf-8") as output:
        for when, user, reply, source in rows:
            label = f" ({source.upper()})" if source else ""
            output.write(f"{when} UTC\nYou\n{user}\n\nSalieri{label}\n{reply}\n\n")
    return str(path)


async def handle_library(backend, websocket, data):
    memory = backend.memory
    action = data.get("action")
    result = {"type": "chat_library", "action": action, "request": data.get("request")}
    switched = False
    try:
        if action in ("switch", "create"):
            if backend.voice_busy or backend.active_voice_call:
                raise ValueError("Finish voice input before changing chats.")
            target = int(data.get("thread")) if action == "switch" else None
            memory.switch_thread(target)
            backend.reminders.pending = None
            backend.stage.previous = None
            switched = True
            await backend.handle_load_history(websocket, 50, 0)
        elif action == "rename":
            _rename(memory, data.get("thread"), data.get("title"))
        elif action == "export":
            result["path"] = await asyncio.to_thread(_export, memory)
        elif action == "search":
            query = str(data.get("query", "")).strip()[:200]
            before = int(data.get("before", 0))
            thread = _thread_id(data["thread"]) if "thread" in data else None
            result["matches"] = await asyncio.to_thread(_search, memory, query, before, thread) if query else []
        elif action != "list":
            raise ValueError("Unknown chat action.")
        result["active"] = memory.active_thread
        if action in ("list", "switch", "create", "rename"):
            result["threads"] = await asyncio.to_thread(_threads, memory)
    except (ValueError, TypeError, OverflowError) as exc:
        result["error"] = str(exc)
    except sqlite3.Error:
        result["error"] = "Could not access the chat library. Try again."
    except OSError:
        result["error"] = "Could not save the text file. Check your Downloads folder."
    await backend.send_json(websocket, result)
    return switched
