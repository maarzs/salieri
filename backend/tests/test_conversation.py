"""Connected typed or transcribed turns, checked against actual stored data."""
import time
from datetime import date, timedelta

import pytest
from conftest import FakeLLM, FakeWebSocket
from tools.local_commands import dispatch
from tools.organizer import tasks, notes
from tools.proposals import planning_kind, read_draft
from tools.reminders import ReminderStore


@pytest.fixture
def store(tmp_path):
    db = ReminderStore(tmp_path / "dialogue.db")
    yield db
    db.close()


@pytest.fixture
def ask(store, memory_store):
    def chat(text):
        response = dispatch(text, store, memory_store)
        assert response, text
        memory_store.store_conversation(text, response.text, source="local")
        return response.text
    return chat


def test_tasks_by_position(store, ask):
    ask("Put buy groceries on my to-do list for tomorrow")
    ask("actually move it to today")
    ask("put pack the slides on my task list for today")
    reply = ask("Which tasks are due today?")
    assert "groceries" in reply and "slides" in reply
    assert "Which" in ask("mark that as done")
    assert not any(t["done"] for t in tasks(store))
    ask("the second one")
    assert [t["title"] for t in tasks(store) if t["done"]] == ["pack the slides"]
    ask("undo that")
    assert not any(t["done"] for t in tasks(store))


def test_note_to_task(ask, store, memory_store):
    ask("Could you jot down that the launch deck needs edits?")
    assert notes(memory_store)[0]["content"] == "the launch deck needs edits"
    assert "needs edits" in ask("What did I write down about the launch?")
    ask("turn that into a task for tomorrow")
    assert tasks(store)[0]["day"] == (date.today()+timedelta(days=1)).isoformat()
    assert tasks(store)[0]["title"] == "the launch deck needs edits"
    ask("mark it done")
    assert tasks(store)[0]["done"]


def test_relative_time(ask, store):
    ask("Set a timer for a minute and a half")
    ask("how long is left?")
    ask("give it another 30 seconds")
    assert store.list_reminders()[0]["fire_at"] == pytest.approx(time.time()+120,abs=2)
    ask("stop it")
    ask("Remind me to call Sam")
    ask("what time is it now?")
    ask("in half an hour")
    assert store.list_reminders()[0]["fire_at"] == pytest.approx(time.time()+1800,abs=2)
    ask("actually make it in 45 minutes instead")
    item, = store.list_reminders()
    assert item["message"] == "call Sam" and item["fire_at"] == pytest.approx(time.time()+2700,abs=2)
    assert "call Sam" in ask("Have I got any reminders about Sam?")


def test_bilingual(ask, store):
    ask("tolong ingetin aku 10 menit lagi buat minum")
    assert store.list_reminders()[0]["message"] == "minum"
    ask("catat bahwa kopi habis")
    assert "kopi habis" in ask("ada catatan soal kopi?")


@pytest.mark.parametrize("text", ["If I said set a timer for 20 minutes, what would happen?",
                                  "Don't put milk on my task list", "Explain how to jot down a note",
                                  "Jangan ingetin aku 10 menit lagi buat minum"])
def test_no_accidental_writes(text, store, memory_store):
    dispatch(text, store, memory_store)
    assert not planning_kind(text)
    assert not (tasks(store) or store.list_reminders() or notes(memory_store))


def test_stale_items(store, memory_store, ask):
    ask("add task pack")
    store.pending = (time.monotonic()-1, store.pending[1])
    dispatch("mark it done", store, memory_store)
    assert not tasks(store)[0]["done"]


@pytest.mark.parametrize("confirmation,saved", [("no thanks",False), ("go ahead",True)])
async def test_semantic_draft_requires_confirmation(backend, confirmation, saved):
    class Planner(FakeLLM):
        async def chat_with_tools(self, messages, tools):
            assert len(messages) == 2
            assert len(tools) == 1 and tools[0]["function"]["name"] == "draft_item"
            return {"tool_calls":[{"name":"draft_item","arguments":{
                "kind":"task","title":"Get milk","when":"tomorrow"}}]}

    backend.llm = Planner()
    backend.tts.enabled = False
    ws = FakeWebSocket()
    await backend.handle_chat(ws, "Can you pop Get milk into my planner for tomorrow?")
    assert "Get milk" in ws.frames("chat_response")[-1]["content"]
    assert not tasks(backend.reminders)
    await backend.handle_chat(ws, confirmation)
    assert bool(tasks(backend.reminders)) == saved


def test_reject_unknown_or_malformed_actions():
    for args in ({"kind":"delete"}, {"kind":"timer","when":"-1"},
                 {"kind":"task","title":42}, {"kind":"reminder","when":"never","title":"tea"}):
        assert read_draft({"tool_calls":[{"name":"draft_item","arguments":args}]}, "draft_item") is None


def test_switch_days_is_read_only(store, ask):
    ask("put sign contract on my list for tomorrow")
    assert "sign contract" in ask("Which tasks are due tomorrow?")
    assert "sign contract" not in ask("And today?")
    assert "sign contract" in ask("what about tomorrow?")
    ask("set a 30 second timer")
    assert len(store.list_reminders()) == 1
    assert tasks(store)[0]["day"] == (date.today()+timedelta(days=1)).isoformat()


def test_recent_local_results_are_scoped_to_followups(ask, memory_store):
    ask("add task send the deck")
    ask("jot down that the cover should be blue")
    context = memory_store.prompt_history(8, followup="Based on both of those, where do I start?")
    assert "send the deck" in str(context) and "blue" in str(context)
    assert "send the deck" not in str(memory_store.prompt_history(8, followup="Tell me a story"))
    assert not memory_store.prompt_history(0, followup="both of those")
    memory_store.switch_thread(None)
    assert not memory_store.prompt_history(8, followup="both of those")


def test_save_last_reply_as_data(ask, store, memory_store):
    memory_store.store_conversation("Give me an example", "cancel timer #1", source="ai")
    ask("save that as a note")
    assert notes(memory_store)[0]["content"] == "cancel timer #1"
    assert not store.list_reminders()


def test_draft_edit_and_expiry(store, ask, memory_store):
    from tools.proposals import Draft
    store.pending = time.monotonic()+120, Draft("task", "Get milk", date.today().isoformat())
    ask("actually make it tomorrow instead")
    assert not tasks(store)
    ask("yeah, go ahead")
    assert tasks(store)[0]["day"] == (date.today()+timedelta(days=1)).isoformat()
    store.pending = time.monotonic()-1, Draft("task", "Should not save", date.today().isoformat())
    assert dispatch("yes", store, memory_store) is None
    assert len(tasks(store)) == 1
