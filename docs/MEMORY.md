# Memory System

## Current Implementation

### Storage (SQLite)

Three tables in `salieri.db`:

```sql
conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_message TEXT NOT NULL,
    salieri_response TEXT NOT NULL,
    emotion TEXT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
)

memories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    content TEXT NOT NULL,
    category TEXT DEFAULT 'general',
    importance REAL DEFAULT 0.5,
    embedding BLOB,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
)

user_profile (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
)
```

### Fact Extraction

Regex-based, runs on every user message:
- Name: "my name is X", "I'm called X", "call me X"
- Age: "I'm N years old"
- Occupation: "I work at/for X"
- Location: "I live in X"
- Preferences: "my favorite X is Y"
- Interests: "I like/love/enjoy X" (with stop-prefix filtering)

Extracted facts stored in `memories` table with category. Identity facts (name, age, occupation, location) also upserted into `user_profile`.

Deduplication: case-insensitive match on existing memory content before insert.

### Retrieval

Two paths:

1. **Semantic** (when sentence-transformers installed): encode query with all-MiniLM-L6-v2, cosine similarity against stored embeddings, threshold > 0.3
2. **Keyword fallback**: word overlap scoring with boost for identity-category facts

Search returns top 5 relevant memories. Recent conversation context (last 10 exchanges) provided separately via `get_recent_context()`.

### Profile

`user_profile` table stores key-value pairs. `profile_summary()` produces a one-liner injected into the system prompt: "What you know about the user: Name: X; Age: Y; ..."

## Strengths

- Works offline with zero configuration
- Regex extraction is fast and predictable
- Keyword fallback means memory works even without heavy ML deps
- Profile summary gives the LLM direct access to known facts
- Deduplication prevents memory bloat

## Weaknesses

- Regex extraction misses complex statements ("I've been programming for 20 years")
- Embeddings stored as raw BLOB — no vector index, O(n) scan
- No forgetting mechanism

## Improvements (Stage 5)

- **Importance decay**: search scoring weights results by `(0.5 + importance)`, so explicitly important or frequently accessed memories rank higher
- **Access tracking**: `access_count` and `last_accessed` columns updated on every retrieval, enabling future decay algorithms
- **Recency weight**: `_recency_weight()` provides exponential decay (half-life 30 days) ready for integration into semantic scoring
- **Conversation summarization**: older conversations (beyond the most recent 20) can be summarized via the LLM and stored in a `summary` column. Summaries are injected into the system prompt as compressed long-term context
- **Pagination**: `get_history()` supports `offset` for loading older messages on scroll. The `load_history` protocol returns `total`, `offset`, and `has_more` for frontend pagination

## Future Direction

- LLM-based fact extraction (more flexible, but requires LLM call per message)
- sqlite-vec or similar for indexed vector search
- Explicit "forget" command
- Memory export/import
- Automatic summarization triggered after N unsummarized conversations accumulate
