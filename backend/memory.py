"""
Memory Store - SQLite-based persistent memory with semantic search.

Stores conversation history and retrieves relevant past interactions
using sentence embeddings for semantic similarity.
"""

import sqlite3
import json
import logging
import re
from datetime import datetime, timedelta, timezone
from typing import Optional

logger = logging.getLogger("salieri.memory")

# A shared filler word alone should never bring a saved note into chat.
_FILLERS = frozenset((
    "the and for with that this about what what's how are was were can could would "
    "you your from have has did does please tell just "
    "yang dan apa dari aku saya kamu dengan untuk bisa itu ini ada"
).split())


def _keywords(text):
    return {word for word in re.findall(r"[^\W_]+(?:'[^\W_]+)*", text.casefold())
            if len(word) >= (3 if word.isascii() else 2) and word not in _FILLERS}


# ---------------------------------------------------------------------------
# Lightweight fact extraction — offline, zero-dependency regex patterns.
# Each entry: (pattern, category, profile_key or None).
# The *last* capture group is always the extracted value (used for profile
# keys); the cleaned full match becomes the stored memory text.
# ---------------------------------------------------------------------------
FACT_PATTERNS = [
    (re.compile(r"\bmy name is\s+([A-Za-z][\w'-]*)", re.I), "name", "name"),
    (re.compile(r"\bi(?:'m| am) called\s+([A-Za-z][\w'-]*)", re.I), "name", "name"),
    (re.compile(r"\bcall me\s+([A-Za-z][\w'-]*)", re.I), "name", "name"),
    (re.compile(r"\bi(?:'m| am)\s+(\d{1,2})\s+years?\s+old\b", re.I), "age", "age"),
    (re.compile(r"\bi (?:work at|work for)\s+(.{2,60}?)(?=[.,!?;]|$)", re.I), "occupation", "occupation"),
    (re.compile(r"\bi live in\s+(.{2,60}?)(?=[.,!?;]|$)", re.I), "location", "location"),
    (re.compile(r"\bmy favorite ([\w ]+?) (?:is|are)\s+(.{2,60}?)(?=[.,!?;]|$)", re.I), "preference", None),
    (re.compile(r"\bi (?:really )?(?:like|love|enjoy)\s+(.{2,60}?)(?=[.,!?;]|$)", re.I), "interest", None),
]

# Guard against verb-clause false positives on the loose like/love pattern,
# e.g. "I like to think that..." must not become an "interest" fact.
_INTEREST_STOP_PREFIXES = (
    "to ", "that ", "when ", "how ", "what ", "where ", "who ", "why ",
    "it when", "being ",
)

# "Call me" can be a phone request, a quote, or a nickname. Apply these
# guards only when learning automatically, so any old fact remains editable.
_CALL_CONTEXT = frozenset((
    "a an the back again now later today tomorrow tonight soon sometime anytime "
    "before after at by in on if when whenever once as for from to with about "
    "out please maybe something anything what whatever this that names instead "
    "monday tuesday wednesday thursday friday saturday sunday"
).split())


def _name_statement(match: re.Match, value: str) -> bool:
    if value.casefold() in {"not", "never", "no", "what", "unknown", "actually"}:
        return False
    prefix = match.string[max(0, match.start()-100):match.start()].casefold()
    if prefix.rstrip().endswith(('"', '“', '‘', "'", '`')):
        return False
    clause = re.split(r"[.!?;\n]", prefix)[-1]
    if re.search(r"\b(?:don['’]t|do not|never|stop|wouldn['’]t|why|if|pretend|translate|example)\b", clause):
        return False
    if match.group(0).casefold().startswith("call "):
        return value.casefold() not in _CALL_CONTEXT
    return True


class MemoryStore:
    """Persistent memory with conversation storage and semantic retrieval."""

    def __init__(self, db_path: str):
        self.db_path = db_path
        self.conn = sqlite3.connect(db_path, check_same_thread=False)
        self._init_db()

        self.embedder = None
        self._embedder_loaded = False

    def _ensure_embedder(self):
        """Lazy-load the embedding model (only when needed for semantic search)."""
        if self._embedder_loaded:
            return
        self._embedder_loaded = True

        try:
            from sentence_transformers import SentenceTransformer
            self.embedder = SentenceTransformer("all-MiniLM-L6-v2")
            logger.info("Memory: Embedding model loaded")
        except ImportError:
            logger.debug("Optional semantic search unavailable")
        except Exception as exc:
            logger.warning("Failed to load embedding model: %s", exc)

    def _init_db(self):
        """Create database tables if they don't exist."""
        self.conn.execute("""
            CREATE TABLE IF NOT EXISTS conversations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_message TEXT NOT NULL,
                salieri_response TEXT NOT NULL,
                emotion TEXT,
                timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        """)

        self.conn.execute("""
            CREATE TABLE IF NOT EXISTS memories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                content TEXT NOT NULL,
                category TEXT DEFAULT 'general',
                importance REAL DEFAULT 0.5,
                embedding BLOB,
                timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        """)

        self.conn.execute("""
            CREATE TABLE IF NOT EXISTS user_profile (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            )
        """)

        
        self.conn.execute("""
            CREATE TABLE IF NOT EXISTS chat_threads (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                active INTEGER NOT NULL DEFAULT 0
            )
        """)
        self.conn.execute("INSERT OR IGNORE INTO chat_threads(id, active) VALUES(1, 1)")
        self.active_thread = self.conn.execute(
            "SELECT id FROM chat_threads WHERE active = 1"
        ).fetchone()[0]

        # Schema migrations: add columns introduced after the initial release.
        # ALTER TABLE ... ADD COLUMN is safe to call repeatedly in SQLite —
        # it raises an error if the column already exists, which we ignore.
        for stmt in [
            "ALTER TABLE memories ADD COLUMN last_accessed DATETIME",
            "ALTER TABLE memories ADD COLUMN access_count INTEGER DEFAULT 0",
            "ALTER TABLE conversations ADD COLUMN summary TEXT",
            "ALTER TABLE conversations ADD COLUMN thread_id INTEGER NOT NULL DEFAULT 1",
            "ALTER TABLE conversations ADD COLUMN source TEXT",
            "ALTER TABLE chat_threads ADD COLUMN title TEXT",
        ]:
            try:
                self.conn.execute(stmt)
            except sqlite3.OperationalError:
                pass  # column already exists

        self.conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_thread_history ON conversations(thread_id,id)"
        )
        # Index for pagination queries on conversations.
        self.conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_conversations_id ON conversations(id)"
        )

        self.conn.commit()

    def switch_thread(self, thread_id: int | None = None):
        """Create or select a chat. Explicitly saved facts remain shared."""
        with self.conn:
            if thread_id is None:
                thread_id = self.conn.execute("INSERT INTO chat_threads DEFAULT VALUES").lastrowid
            elif not self.conn.execute("SELECT 1 FROM chat_threads WHERE id=?", (thread_id,)).fetchone():
                raise ValueError("Chat not found.")
            self.conn.execute("UPDATE chat_threads SET active=(id=?)", (thread_id,))
        self.active_thread = thread_id

    def store_conversation(self, user_msg: str, response: str, emotion: str = "neutral", source=None):
        """Store a conversation exchange."""
        self.conn.execute(
            "INSERT INTO conversations (user_message, salieri_response, emotion, thread_id, source) "
            "VALUES (?, ?, ?, ?, ?)",
            (user_msg, response, emotion, self.active_thread, source),
        )
        self.conn.commit()

    def get_history(self, limit: int = 100, offset: int = 0) -> list[dict]:
        """Return the most recent exchanges, oldest first, for UI restore.

        Timestamps are normalized to epoch milliseconds so the renderer can
        render them directly (SQLite's CURRENT_TIMESTAMP is UTC).
        """
        rows = self.conn.execute(
            "SELECT id, user_message, salieri_response, emotion, timestamp, source "
            "FROM conversations WHERE thread_id=? ORDER BY id DESC LIMIT ? OFFSET ?",
            (self.active_thread, limit, offset),
        ).fetchall()

        history = []
        for row_id, user_msg, response, emotion, ts, source in reversed(rows):
            try:
                dt = datetime.strptime(ts, "%Y-%m-%d %H:%M:%S")
                epoch_ms = int(dt.replace(tzinfo=timezone.utc).timestamp() * 1000)
            except (TypeError, ValueError):
                epoch_ms = int(datetime.now().timestamp() * 1000)
            history.append({
                "id": row_id,
                "user_message": user_msg,
                "response": response,
                "emotion": emotion or "neutral",
                "timestamp": epoch_ms,
                **({"source": source} if source else {}),
            })
        return history

    def clear_conversations(self) -> int:
        """Delete exchanges in the current chat. Returns rows removed."""
        cur = self.conn.execute("DELETE FROM conversations WHERE thread_id=?", (self.active_thread,))
        self.conn.commit()
        return cur.rowcount or 0

    def store_memory(self, content: str, category: str = "general", importance: float = 0.5):
        """Store a fact or memory with optional embedding."""
        embedding = None
        if self.embedder:
            embedding = self.embedder.encode(content).tobytes()

        self.conn.execute(
            "INSERT INTO memories (content, category, importance, embedding) VALUES (?, ?, ?, ?)",
            (content, category, importance, embedding),
        )
        self.conn.commit()

    def facts(self):
        return [dict(id=row[0], content=row[1], category=row[2]) for row in self.conn.execute(
            "SELECT id,content,category FROM memories ORDER BY id DESC")]

    def change_fact(self, fact_id, content=None):
        """Update/remove the profile entry too so old values stop entering prompts."""
        if content is not None:
            content = content.strip()
            if not 1 <= len(content) <= 500:
                raise ValueError("Enter a memory of 1 to 500 characters.")
        if fact_id is None:
            if content is None:
                raise ValueError("Choose a memory first.")
            if not self.has_memory(content, "note"):
                self.store_memory(content, "note", .9)
            return
        row = self.conn.execute("SELECT category,content FROM memories WHERE id=?", (fact_id,)).fetchone()
        if row is None:
            raise ValueError("This memory has already been removed.")
        category, old = row
        with self.conn:
            for pattern, kind, key in FACT_PATTERNS:
                if kind != category or not key:
                    continue
                match = pattern.search(old)
                if match:
                    self.conn.execute("DELETE FROM user_profile WHERE key=? AND value=?",
                                      (key, match.group(match.lastindex).strip()))
                match = pattern.search(content or "")
                if match:
                    self.conn.execute("INSERT OR REPLACE INTO user_profile VALUES (?,?)",
                                      (key, match.group(match.lastindex).strip()))
            if content is None:
                self.conn.execute("DELETE FROM memories WHERE id=?", (fact_id,))
            else:
                embedding = self.embedder.encode(content).tobytes() if self.embedder else None
                self.conn.execute("UPDATE memories SET content=?,embedding=? WHERE id=?",
                                  (content, embedding, fact_id))

    def has_memory(self, content: str, category: str) -> bool:
        """Case-insensitive exact-match dedup check for stored facts."""
        row = self.conn.execute(
            "SELECT 1 FROM memories WHERE lower(content) = lower(?) AND category = ?",
            (content.strip(), category),
        ).fetchone()
        return row is not None

    def extract_facts(self, text: str) -> list[dict]:
        """Scan a user message for personal facts and persist any new ones.

        Zero-dependency (regex only), so it works without the optional
        sentence-transformers install. Returns the newly stored facts so
        callers can log or surface them.
        """
        stored = []
        for pattern, category, profile_key in FACT_PATTERNS:
            for match in pattern.finditer(text):
                value = match.group(match.lastindex).strip()
                if category == "name" and not _name_statement(match, value):
                    continue
                if category == "interest" and value.lower().startswith(_INTEREST_STOP_PREFIXES):
                    continue  # verb clause, not a hobby/object of interest
                fact = re.sub(r"\s+", " ", match.group(0)).strip().rstrip(".,!?;")
                if self.has_memory(fact, category):
                    # A prior nickname can become current again without adding a copy.
                    if category == "name" and self.get_user_profile().get("name") != value:
                        self.set_user_profile("name", value)
                    continue
                self.store_memory(fact, category=category)
                if profile_key:
                    self.set_user_profile(profile_key, value)
                stored.append({"content": fact, "category": category})
        if stored:
            logger.info(f"Memory: extracted {len(stored)} fact(s) from user message")
        return stored

    def search(self, query: str, limit: int = 5) -> list[dict]:
        """Return stored FACTS relevant to the query.

        Recent conversations are deliberately NOT included here — the server
        already injects them via get_recent_context(), and returning them
        from both paths duplicated every exchange in the prompt.

        Retrieval strategy:
        - With sentence-transformers installed: cosine similarity over
          stored embeddings (semantic).
        - Without it: keyword-overlap scoring (works offline, zero deps).
        """
        results = []

        all_memories = self.conn.execute(
            "SELECT id, content, category, importance, embedding FROM memories"
        ).fetchall()

        if not all_memories:
            return results

        # Semantic search if embedder is available
        self._ensure_embedder()
        if self.embedder:
            query_embedding = self.embedder.encode(query)
            scored = []
            for mem in all_memories:
                if mem[4]:  # Has embedding
                    import numpy as np
                    mem_embedding = np.frombuffer(mem[4], dtype=np.float32)
                    similarity = np.dot(query_embedding, mem_embedding) / (
                        np.linalg.norm(query_embedding) * np.linalg.norm(mem_embedding) + 1e-8
                    )
                    scored.append((similarity, mem))

            scored.sort(key=lambda x: x[0], reverse=True)
            for score, mem in scored[:limit]:
                if score > 0.3:  # Relevance threshold
                    results.append({
                        "type": "memory",
                        "content": mem[1],
                        "category": mem[2],
                        "relevance": float(score),
                    })
            # Facts stored before the embedder was available have no
            # embedding — fall through so keyword scoring can still reach them.
            if results or all(m[4] for m in all_memories):
                return results

        # Keyword fallback: score each fact by overlapping significant words.
        query_words = _keywords(query)
        if not query_words:
            return results

        scored = []
        for _id, content, category, importance, _emb in all_memories:
            mem_words = _keywords(content)
            overlap = len(query_words & mem_words)
            if overlap == 0:
                continue
            # Normalized overlap + a small boost for identity-type facts so
            # "what's my name?" reliably surfaces the name fact.
            score = overlap / max(1, min(len(query_words), len(mem_words)))
            if category in ("name", "age", "occupation", "location"):
                score += 0.25 * overlap
            # Weight by importance (default 0.5) so frequently accessed
            # or explicitly important memories rank higher.
            score *= (0.5 + importance)
            scored.append((score, content, category, _id))

        scored.sort(key=lambda x: x[0], reverse=True)
        hit_ids = []
        for score, content, category, mem_id in scored[:limit]:
            results.append({
                "type": "memory",
                "content": content,
                "category": category,
                "relevance": round(score, 3),
            })
            hit_ids.append(mem_id)

        # Bump access stats for retrieved memories.
        self._touch_memories(hit_ids)

        return results

    def get_user_profile(self) -> dict:
        """Get stored user profile data."""
        rows = self.conn.execute("SELECT key, value FROM user_profile").fetchall()
        return {row[0]: row[1] for row in rows}

    def profile_summary(self) -> str:
        """Compact one-liner profile block for the system prompt.

        Returns an empty string when nothing is known yet, so callers can
        append it unconditionally.
        """
        profile = self.get_user_profile()
        if not profile:
            return ""
        labels = {
            "name": "Name",
            "age": "Age",
            "occupation": "Occupation",
            "location": "Lives in",
        }
        parts = []
        for key, label in labels.items():
            if profile.get(key):
                parts.append(f"{label}: {profile[key]}")
        return "What you know about the user: " + "; ".join(parts) + "."

    def set_user_profile(self, key: str, value: str):
        """Set a user profile value."""
        self.conn.execute(
            "INSERT OR REPLACE INTO user_profile (key, value) VALUES (?, ?)",
            (key, value),
        )
        self.conn.commit()

    def prompt_history(self, count, voice=False, followup=""):
        from context_budget import select_history
        rows = self.conn.execute(
            "SELECT user_message, salieri_response, source FROM conversations "
            "WHERE thread_id=? ORDER BY id DESC LIMIT ?",
            (self.active_thread, max(0, min(50, count))),
        )
        linked = re.search(r"\b(it|them|both|those|these|that|earlier|above|just|this|they|latter|former|"
                           r"tadi|itu|keduanya|tersebut|barusan)\b", followup, re.I)
        return select_history(rows, voice, bool(linked))

    def get_recent_context(self, count: int = 10) -> list[dict]:
        """Get recent conversation context for the prompt."""
        rows = self.conn.execute(
            "SELECT user_message, salieri_response FROM conversations "
            "WHERE thread_id=? ORDER BY id DESC LIMIT ?",
            (self.active_thread, count),
        ).fetchall()

        context = []
        for row in reversed(rows):
            context.append({"role": "user", "content": row[0]})
            context.append({"role": "assistant", "content": row[1]})
        return context
    def _touch_memories(self, ids: list[int]):
        """Bump access_count and last_accessed for retrieved memories.

        This feeds the importance-decay system: frequently recalled facts
        stay relevant; forgotten ones decay.
        """
        if not ids:
            return
        placeholders = ",".join("?" for _ in ids)
        self.conn.execute(
            f"UPDATE memories SET access_count = COALESCE(access_count, 0) + 1, "
            f"last_accessed = CURRENT_TIMESTAMP WHERE id IN ({placeholders})",
            ids,
        )
        self.conn.commit()

    def _recency_weight(self, timestamp_str: str | None, half_life_days: float = 30.0) -> float:
        """Exponential decay weight based on how old a memory is.

        Returns a value in (0, 1] where 1.0 is "just created" and 0.5 is
        one half-life (default 30 days) old. Used to discount stale memories
        in search ranking without discarding them outright.
        """
        if not timestamp_str:
            return 0.5
        try:
            import math
            age = datetime.utcnow() - datetime.fromisoformat(str(timestamp_str))
            days = max(age.total_seconds() / 86400.0, 0)
            return math.exp(-0.693 * days / half_life_days)
        except Exception:
            return 0.5

    def get_conversation_count(self) -> int:
        """Return total number of stored conversations."""
        row = self.conn.execute("SELECT COUNT(*) FROM conversations WHERE thread_id=?", (self.active_thread,)).fetchone()
        return row[0] if row else 0

    def summarize_old_conversations(self, keep_recent: int = 20) -> list[dict]:
        """Return older conversations that should be summarized.

        Finds conversations older than the most recent `keep_recent` that
        have no summary yet. The caller (server.py) is responsible for
        generating the summary text via the LLM and calling
        `store_summary()` to persist it.
        """
        rows = self.conn.execute(
            "SELECT id, user_message, salieri_response, emotion, timestamp "
            "FROM conversations "
            "WHERE thread_id=? AND summary IS NULL "
            "AND id NOT IN ("
            "  SELECT id FROM conversations WHERE thread_id=? ORDER BY id DESC LIMIT ?"
            ") "
            "ORDER BY id ASC LIMIT 10",
            (self.active_thread, self.active_thread, keep_recent),
        ).fetchall()

        return [
            {
                "id": r[0],
                "user_message": r[1],
                "response": r[2],
                "emotion": r[3],
                "timestamp": r[4],
            }
            for r in rows
        ]

    def store_summary(self, conversation_id: int, summary: str):
        """Persist a summarized version of an old conversation."""
        self.conn.execute(
            "UPDATE conversations SET summary = ? WHERE id = ? AND thread_id=?",
            (summary, conversation_id, self.active_thread),
        )
        self.conn.commit()

    def get_summarized_context(self, limit: int = 10) -> list[dict]:
        """Retrieve summaries of older conversations for context injection.

        Returns summarized exchanges (oldest first) that precede the recent
        raw context, giving the LLM compressed long-term memory.
        """
        rows = self.conn.execute(
            "SELECT summary, timestamp FROM conversations "
            "WHERE thread_id=? AND summary IS NOT NULL "
            "ORDER BY id DESC LIMIT ?",
            (self.active_thread, limit),
        ).fetchall()

        return [
            {"role": "system", "content": f"[Earlier conversation summary] {r[0]}"}
            for r in reversed(rows)
            if r[0]
        ]


    def close(self):
        self.conn.close()
