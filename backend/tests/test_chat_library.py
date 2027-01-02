"""Offline regression tests for chat boundaries and library actions."""
import sqlite3
from pathlib import Path

from chat_library import _rename, _search, _threads, handle_library
from conftest import FakeWebSocket
from memory import MemoryStore


def test_legacy_conversations_migrate_without_inventing_source(tmp_path):
    path = tmp_path / "legacy.db"
    with sqlite3.connect(path) as db:
        db.execute("""CREATE TABLE conversations (
            id INTEGER PRIMARY KEY, user_message TEXT, salieri_response TEXT,
            emotion TEXT, timestamp DATETIME DEFAULT CURRENT_TIMESTAMP)""")
        db.execute("INSERT INTO conversations VALUES (8, 'old', 'saved', NULL, CURRENT_TIMESTAMP)")
    db.close()
    memory = MemoryStore(str(path))
    assert memory.get_history()[0]["id"] == 8
    assert "source" not in memory.get_history()[0]
    memory.switch_thread()
    memory.store_conversation("new", "timer", source="local")
    memory.close()
    reopened = MemoryStore(str(path))
    assert reopened.active_thread == 2
    assert reopened.get_history()[0]["source"] == "local"
    assert _threads(reopened) == [
        {"id": 2, "title": "new", "count": 1}, {"id": 1, "title": "old", "count": 1},
    ]
    reopened.close()


def test_pre_title_threads_upgrade_and_reopen(tmp_path):
    path = str(tmp_path / "before-titles.db")
    db = sqlite3.connect(path)
    db.execute("CREATE TABLE chat_threads(id INTEGER PRIMARY KEY AUTOINCREMENT, active INTEGER DEFAULT 0)")
    db.executemany("INSERT INTO chat_threads VALUES (?,?)", [(1, 0), (9, 1)])
    db.commit()
    db.close()
    memory = MemoryStore(path)
    assert memory.active_thread == 9
    memory.store_conversation("coffee", "tea", source="local")
    _rename(memory, 9, "  Café ☕ ")
    memory.close()
    reopened = MemoryStore(path)
    assert reopened.active_thread == 9
    assert _threads(reopened)[0] == {"id": 9, "title": "Café ☕", "count": 1, "named": True}
    _rename(reopened, 9, "")
    assert _threads(reopened)[0] == {"id": 9, "title": "coffee", "count": 1}
    reopened.close()


def test_switch_isolates_context_summaries_and_clear(memory_store):
    m = memory_store
    m.store_conversation("original", "answer", source="ai")
    m.store_summary(m.get_history()[0]["id"], "original summary")
    m.switch_thread()
    assert m.get_conversation_count() == 0
    assert m.get_recent_context() == m.get_summarized_context() == []
    m.store_conversation("other", "reply")
    assert [r["user_message"] for r in m.summarize_old_conversations(0)] == ["other"]
    assert m.clear_conversations() == 1
    m.switch_thread(1)
    assert m.get_recent_context()[0]["content"] == "original"
    assert m.get_summarized_context()[0]["content"].endswith("original summary")
    assert m.get_history()[0]["source"] == "ai"


def test_search_all_threads_literal_paging(memory_store):
    m = memory_store
    m.store_conversation("Recipe", "Crème brûlée 100%")
    m.switch_thread()
    for i in range(30):
        m.store_conversation(f"crème {i}", "not a match")
    first = _search(m, "CRÈME", 0)
    assert len(first) == 30
    assert first[0]["thread"] == m.active_thread
    second = _search(m, "Crème", first[-1]["id"])
    assert second == _search(m, "%", None)
    assert second[0]["role"] == "Salieri"
    assert second[0]["thread"] == 1


async def test_library_actions_and_scoped_export(backend, tmp_path, monkeypatch):
    monkeypatch.setattr(Path, "home", classmethod(lambda cls: tmp_path))
    ws = FakeWebSocket()
    backend.memory.store_conversation("private", "exclude me")
    backend.reminders.pending = "pending"
    assert await handle_library(backend, ws, {"action": "create"})
    assert backend.reminders.pending is None
    assert ws.frames("history")[-1]["history"] == []
    backend.memory.store_conversation("one", "two", source="local")
    await handle_library(backend, ws, {"action": "export"})
    path = Path(ws.sent[-1]["path"])
    assert path.parent == tmp_path / "Downloads"
    contents = path.read_text(encoding="utf8")
    assert "one" in contents and "two" in contents and "LOCAL" in contents
    assert "private" not in contents
    assert not await handle_library(backend, ws, {"action": "switch", "thread": 999})
    assert ws.sent[-1]["error"] and backend.memory.active_thread == 2
    assert await handle_library(backend, ws, {"action": "switch", "thread": 1})
    assert ws.frames("history")[-1]["history"][0]["user_message"] == "private"


async def test_dispatch_library_search_and_switch(backend):
    ws = FakeWebSocket()
    backend.memory.store_conversation("tea", "Timer running", source="local")
    await backend.handle_message(ws, {"type": "chat_library", "action": "create", "request": 10})
    assert ws.sent[-1]["request"] == 10
    assert ws.sent[-1]["active"] == 2
    assert ws.frames("history")[-1]["thread"] == 2
    await backend.handle_message(ws, {"type": "chat_library", "action": "search", "query": "timer"})
    assert ws.sent[-1]["matches"][0]["thread"] == 1
    await backend.handle_message(ws, {"type": "chat_library", "action": "switch", "thread": 1})
    assert ws.frames("history")[-1]["history"][0]["source"] == "local"


async def test_rename_and_filtered_search_preserve_active_thread(backend):
    ws = FakeWebSocket()
    m = backend.memory
    m.store_conversation("tea", "first")
    m.switch_thread()
    m.store_conversation("tea", "second")
    current = m.active_thread
    for title in ("", "  Tea ☕  ", "My plan"):
        await handle_library(backend, ws, {"action":"rename","thread":1,"title":title})
        entry = next(r for r in ws.sent[-1]["threads"] if r["id"] == 1)
        assert entry["title"] == (title.strip() or "tea")
        assert bool(entry.get("named")) == bool(title.strip())
    for thread, title in ((1,"bad\nname"),(1,"x"*81),(1,None),(999,"oops"),(True,"bool")):
        await handle_library(backend, ws, {"action":"rename","thread":thread,"title":title})
        assert ws.sent[-1]["error"]
    assert _threads(m)[-1]["title"] == "My plan"
    await handle_library(backend, ws, {"action":"search","query":"tea","thread":current})
    assert [hit["thread"] for hit in ws.sent[-1]["matches"]] == [current]
    await handle_library(backend, ws, {"action":"search","query":"tea","thread":0})
    assert ws.sent[-1]["error"]
    assert m.active_thread == current
    assert len(_search(m,"tea",0)) == 2
    assert not ws.frames("history")
