"""Tests for memory.py — fact extraction, profile, keyword search, history.

The MemoryStore fixture (conftest.py) is forced onto the keyword-search path:
no embedding model is ever loaded, so these tests run fully offline.
"""


# ---------------------------------------------------------------------------
# Fact extraction
# ---------------------------------------------------------------------------

def test_extract_name_fact(memory_store):
    stored = memory_store.extract_facts("Hi! My name is Alice.")
    assert len(stored) == 1
    fact = stored[0]
    assert fact["category"] == "name"
    assert "my name is alice" in fact["content"].lower()
    # Profile must carry the extracted value.
    assert memory_store.get_user_profile()["name"] == "Alice"


def test_phone_requests_and_negations_never_change_name(memory_store):
    memory_store.extract_facts("My name is Sam")
    for message in ("call me tomorrow", "please call me back", "call me at 3",
                    "Call me when you're ready", "Can you call me later?",
                    "Don't call me Bob", "please don’t call me Pat",
                    "My name is not Lee", "Why do you call me Boss?",
                    "Translate 'call me Bob' to French", 'He said “my name is Tom”'):
        assert memory_store.extract_facts(message) == [], message
        assert memory_store.get_user_profile()["name"] == "Sam"
    assert memory_store.extract_facts("Please call me Jo-Anne instead.")
    assert memory_store.get_user_profile()["name"] == "Jo-Anne"
    assert memory_store.extract_facts("My name is Sam") == []
    assert memory_store.get_user_profile()["name"] == "Sam"


def test_current_nickname_wins_over_old_memories(memory_store):
    from context_budget import select_memories

    memory_store.extract_facts("My name is Sam")
    memory_store.extract_facts("Call me Alex")
    names = [{"category": "name", "content": "My name is Sam"},
             {"category": "name", "content": "Call me Alex"}]
    note = {"category": "note", "content": "Sam has a blue notebook"}
    facts, profile, _ = select_memories(names + [note], memory_store.profile_summary(), [])
    assert facts == [note]
    assert "Name: Alex" in profile
    assert select_memories(names, "", [])[0] == names


def test_extract_multiple_categories(memory_store):
    text = (
        "I'm 34 years old. I live in Vienna. I work at the opera house. "
        "I really enjoy composing symphonies."
    )
    stored = memory_store.extract_facts(text)
    categories = {f["category"] for f in stored}
    assert {"age", "location", "occupation", "interest"} <= categories
    profile = memory_store.get_user_profile()
    assert profile["age"] == "34"
    assert "Vienna" in profile["location"]


def test_extract_dedupes_repeated_facts(memory_store):
    first = memory_store.extract_facts("My name is Bob")
    second = memory_store.extract_facts("Actually, my name is Bob.")
    assert len(first) == 1
    assert second == []  # case-insensitive dedup keeps the store clean


def test_interest_stop_prefixes_rejected(memory_store):
    # Verb-clause false positives must not become "interest" facts.
    assert memory_store.extract_facts("I like to think about music") == []
    assert memory_store.extract_facts("I love that you're here") == []
    assert memory_store.extract_facts("I enjoy being right") == []


def test_no_facts_in_plain_message(memory_store):
    assert memory_store.extract_facts("What do you think about the weather?") == []


# ---------------------------------------------------------------------------
# User profile
# ---------------------------------------------------------------------------

def test_profile_summary_empty_when_unknown(memory_store):
    assert memory_store.profile_summary() == ""


def test_profile_summary_format(memory_store):
    memory_store.set_user_profile("name", "Alice")
    memory_store.set_user_profile("location", "Vienna")
    summary = memory_store.profile_summary()
    assert summary.startswith("What you know about the user: ")
    assert "Name: Alice" in summary
    assert "Lives in: Vienna" in summary
    assert summary.endswith(".")


# ---------------------------------------------------------------------------
# Keyword search (semantic path deliberately disabled in the fixture)
# ---------------------------------------------------------------------------

def test_search_empty_store(memory_store):
    assert memory_store.search("anything") == []


def test_notes_need_a_meaningful_keyword(memory_store):
    memory_store.store_memory("Book the café for Friday", category="note")
    memory_store.store_memory("Bawa payung untuk besok", category="note")
    memory_store.store_memory("東京 旅行", category="note")
    assert not memory_store.search("What is the plan for lunch?")
    assert not memory_store.search("Apa yang bagus untuk makan?")
    assert not memory_store.search("Cafe")  # A different spelling isn't a full match.
    for word in ("CAFÉ", "payung", "東京"):
        hits = memory_store.search(word)
        assert len(hits) == 1 and word.casefold() in hits[0]["content"].casefold()


def test_search_surfaces_name_fact(memory_store):
    memory_store.extract_facts("My name is Alice")
    memory_store.store_memory("The user likes opera", category="interest")

    results = memory_store.search("what is my name")
    assert results, "keyword search should find the name fact"
    assert results[0]["category"] == "name"
    assert results[0]["type"] == "memory"
    assert "alice" in results[0]["content"].lower()


def test_search_relevance_ordering(memory_store):
    memory_store.store_memory("The user enjoys composing symphonies", category="interest")
    memory_store.store_memory("The user lives in Vienna", category="location")

    results = memory_store.search("tell me about composing symphonies")
    assert results
    assert "symphonies" in results[0]["content"]


def test_search_respects_limit(memory_store):
    for i in range(8):
        memory_store.store_memory(f"music fact number {i} about composing", category="interest")
    results = memory_store.search("music composing", limit=3)
    assert len(results) == 3


def test_search_no_significant_words(memory_store):
    memory_store.store_memory("The user likes opera", category="interest")
    # Only sub-3-char tokens -> nothing to match on.
    assert memory_store.search("hi ok") == []


# ---------------------------------------------------------------------------
# Conversation history
# ---------------------------------------------------------------------------

def test_history_roundtrip_order_and_shape(memory_store):
    memory_store.store_conversation("first user msg", "first reply", emotion="happy")
    memory_store.store_conversation("second user msg", "second reply")

    history = memory_store.get_history(limit=10)
    assert len(history) == 2
    # Oldest first, UI-ready shape.
    assert history[0]["user_message"] == "first user msg"
    assert history[0]["response"] == "first reply"
    assert history[0]["emotion"] == "happy"
    assert history[1]["emotion"] == "neutral"  # default
    for entry in history:
        assert isinstance(entry["timestamp"], int)
        assert entry["timestamp"] > 0


def test_history_limit_returns_most_recent(memory_store):
    for i in range(5):
        memory_store.store_conversation(f"q{i}", f"a{i}")
    history = memory_store.get_history(limit=2)
    assert [h["user_message"] for h in history] == ["q3", "q4"]


def test_clear_conversations(memory_store):
    memory_store.store_conversation("q", "a")
    removed = memory_store.clear_conversations()
    assert removed == 1
    assert memory_store.get_history() == []
    # Clearing an already-empty store is a no-op.
    assert memory_store.clear_conversations() == 0


def test_recent_context_pairs_user_and_assistant(memory_store):
    memory_store.store_conversation("hello there", "hi!")
    context = memory_store.get_recent_context(count=10)
    assert context == [
        {"role": "user", "content": "hello there"},
        {"role": "assistant", "content": "hi!"},
    ]


# ---------------------------------------------------------------------------
# Pagination
# ---------------------------------------------------------------------------

def test_history_offset_paginates(memory_store):
    for i in range(6):
        memory_store.store_conversation(f"q{i}", f"a{i}")
    # First page: most recent 3
    page1 = memory_store.get_history(limit=3, offset=0)
    assert [h["user_message"] for h in page1] == ["q3", "q4", "q5"]
    # Second page: next 3
    page2 = memory_store.get_history(limit=3, offset=3)
    assert [h["user_message"] for h in page2] == ["q0", "q1", "q2"]


def test_get_conversation_count(memory_store):
    assert memory_store.get_conversation_count() == 0
    memory_store.store_conversation("q1", "a1")
    memory_store.store_conversation("q2", "a2")
    assert memory_store.get_conversation_count() == 2


# ---------------------------------------------------------------------------
# Access tracking
# ---------------------------------------------------------------------------

def test_touch_memories_increments_count(memory_store):
    memory_store.store_memory("user likes chess", category="interest")
    # Get the ID of the just-inserted row.
    row = memory_store.conn.execute(
        "SELECT id FROM memories ORDER BY id DESC LIMIT 1"
    ).fetchone()
    mem_id = row[0]

    # Before any search: access_count should be 0.
    cnt = memory_store.conn.execute(
        "SELECT COALESCE(access_count, 0) FROM memories WHERE id = ?", (mem_id,)
    ).fetchone()[0]
    assert cnt == 0

    # Search that hits this memory.
    results = memory_store.search("chess")
    assert results, "should find chess memory"

    cnt = memory_store.conn.execute(
        "SELECT COALESCE(access_count, 0) FROM memories WHERE id = ?", (mem_id,)
    ).fetchone()[0]
    assert cnt == 1


# ---------------------------------------------------------------------------
# Conversation summarization
# ---------------------------------------------------------------------------

def test_summarize_old_returns_unsummarized(memory_store):
    for i in range(25):
        memory_store.store_conversation(f"q{i}", f"a{i}")

    # With keep_recent=20, there should be 5 unsummarized old conversations.
    old = memory_store.summarize_old_conversations(keep_recent=20)
    assert len(old) == 5
    assert old[0]["user_message"] == "q0"


def test_store_summary_marks_as_done(memory_store):
    for i in range(25):
        memory_store.store_conversation(f"q{i}", f"a{i}")

    old = memory_store.summarize_old_conversations(keep_recent=20)
    for conv in old:
        memory_store.store_summary(conv["id"], f"Summary of {conv['user_message']}")

    # After summarizing, no more unsummarized old conversations.
    remaining = memory_store.summarize_old_conversations(keep_recent=20)
    assert remaining == []


def test_get_summarized_context(memory_store):
    for i in range(25):
        memory_store.store_conversation(f"q{i}", f"a{i}")

    old = memory_store.summarize_old_conversations(keep_recent=20)
    for conv in old:
        memory_store.store_summary(conv["id"], f"Summary of {conv['user_message']}")

    context = memory_store.get_summarized_context(limit=3)
    assert len(context) == 3
    assert context[0]["role"] == "system"
    assert "[Earlier conversation summary]" in context[0]["content"]


# ---------------------------------------------------------------------------
# Importance-weighted scoring
# ---------------------------------------------------------------------------

def test_search_factors_importance(memory_store):
    # Store two memories with different importance levels.
    memory_store.store_memory("user plays guitar in bands", category="interest", importance=0.9)
    memory_store.store_memory("user plays guitar at home", category="interest", importance=0.1)

    results = memory_store.search("guitar")
    assert len(results) == 2
    # Higher-importance memory should rank first.
    assert "bands" in results[0]["content"]
