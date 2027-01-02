"""Connected typed or transcribed turns, checked against actual stored data."""
import time
from datetime import date, timedelta

import pytest
from conftest import FakeLLM, FakeWebSocket
from tools.local_commands import dispatch
from tools.organizer import tasks, notes
from tools.proposals import Draft, planning_kind, read_draft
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


def test_adjust_remaining_time_without_restarting(ask, store):
    ask("timer 5 minutes named Tea")
    ask("timer 10 minutes named Coffee")
    tea, coffee = store.list_reminders()
    assert "Coffee" in ask("Actually, make it a minute and a half instead")
    current, old = store.list_reminders()
    assert old == tea and current["id"] == coffee["id"]
    assert current["fire_at"] == pytest.approx(time.time()+90, abs=2)
    ask("pause it")
    assert "still paused" in ask("change it to 45 seconds")
    ask("add another 15 seconds")
    updated = next(row for row in store.list_reminders() if row["id"] == coffee["id"])
    assert updated["paused"] == 60
    ask("resume it")
    assert "Coffee" in ask("how much longer?")
    assert store.list_reminders()[0]["fire_at"] == pytest.approx(time.time()+60, abs=2)


@pytest.mark.parametrize("text", ["don't change it to 5 minutes", "what if we make it 10 seconds?",
                                  "make it 5 minutes if you can", "make it zero seconds", "wait 10 seconds", "10 seconds"])
def test_no_implicit_timer_change(text, ask, store, memory_store):
    ask("timer 1 minute")
    before = store.list_reminders()
    dispatch(text, store, memory_store)
    assert store.list_reminders() == before


def test_rename_ambiguous_tasks_preserves_order_and_case(ask, store):
    ask("add task pack for tomorrow")
    ask("add task shop for today")
    ask("show my tasks")
    assert "Which task" in ask("rename it to Buy Milk")
    assert [t["title"] for t in tasks(store)] == ["shop", "pack"]
    ask("the second one")
    assert tasks(store)[1]["title"] == "Buy Milk"
    assert tasks(store)[1]["day"] == (date.today()+timedelta(days=1)).isoformat()
    ask("mark it done")
    ask("change the title to Buy Tea")
    assert tasks(store)[1]["done"] and tasks(store)[1]["title"] == "Buy Tea"
    ask("show my tasks")
    ask("rename the first task to Walk Milo")
    assert tasks(store)[0]["title"] == "Walk Milo"


def test_rename_note_and_reminder(ask, store, memory_store):
    ask("note use the blue cover")
    ask("rename that note to Use the Red Cover")
    note, = notes(memory_store)
    assert note["content"] == "Use the Red Cover"
    ask("remind me to call Sam in 10 minutes")
    previous, = store.list_reminders()
    ask("rename it to Call Sarah")
    assert store.list_reminders() == [{**previous, "message":"Call Sarah"}]
    ask("change that reminder to tomorrow")
    assert store.list_reminders()[0]["message"] == "Call Sarah"


def test_rename_requires_matching_reference(ask, store, memory_store):
    ask("add task Pack")
    dispatch("rename that reminder to Check in", store, memory_store)
    ask("show my tasks")
    dispatch("rename the first reminder to Check in", store, memory_store)
    ask("show my tasks")
    dispatch("don't rename it to Check in", store, memory_store)
    assert tasks(store)[0]["title"] == "Pack"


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
    store.pending = time.monotonic()+120, Draft("task", "Get milk", date.today().isoformat())
    ask("actually make it tomorrow instead")
    assert not tasks(store)
    ask("yeah, go ahead")
    assert tasks(store)[0]["day"] == (date.today()+timedelta(days=1)).isoformat()
    store.pending = time.monotonic()-1, Draft("task", "Should not save", date.today().isoformat())
    assert dispatch("yes", store, memory_store) is None
    assert len(tasks(store)) == 1


def test_correct_missing_times(store, ask):
    ask("remind me to Call Sam")
    ask("Actually, make it in half an hour instead")
    reminder, = store.list_reminders()
    assert reminder["message"] == "Call Sam"
    assert reminder["fire_at"] == pytest.approx(time.time()+1800, abs=2)
    ask("start a timer")
    ask("actually, five minutes instead")
    timer, = [row for row in store.list_reminders() if row["kind"] == "timer"]
    assert timer["fire_at"] == pytest.approx(time.time()+300, abs=2)


@pytest.mark.parametrize("prompt", ["take a note", "add a task", "remind me"])
def test_change_request_mid_prompt(ask, prompt, store, memory_store):
    ask(prompt)
    ask("actually, start a timer for 10 seconds instead")
    timer, = store.list_reminders()
    assert timer["kind"] == "timer"
    ask(prompt)
    ask("No, thanks.")
    assert store.pending is None
    assert not tasks(store) and not notes(memory_store)


def test_keep_literal_note_wording(ask, memory_store):
    ask("take a note")
    ask("Use the blue cover instead")
    assert notes(memory_store)[0]["content"] == "Use the blue cover instead"


def test_decline_selection(ask, store, memory_store):
    ask("add task Buy milk")
    ask("add task Get tea")
    ask("show my tasks")
    ask("mark it done")
    ask("actually, never mind")
    assert store.pending is None
    assert dispatch("the second one", store, memory_store) is None
    assert not any(row["done"] for row in tasks(store))


@pytest.mark.parametrize("kind,when", [("timer", "30"), ("reminder", "in 30 seconds")])
def test_revise_before_confirming(kind, when, store, ask):
    store.pending = time.monotonic()+120, Draft(kind, "Tea", when)
    ask("Actually, make it five minutes instead")
    ask("call it Green Tea")
    assert not store.list_reminders()
    ask("yes")
    item, = store.list_reminders()
    assert item["kind"] == kind and "Green Tea" in item["message"]
    assert item["fire_at"] == pytest.approx(time.time()+300, abs=2)


def test_abandon_wrong_draft(ask, store, memory_store):
    store.pending = time.monotonic()+120, Draft("note", "Wrong note", "")
    ask("Actually, forget it")
    assert dispatch("yes", store, memory_store) is None
    assert not notes(memory_store)


@pytest.mark.parametrize("paused", [False, True], ids=["running", "paused"])
@pytest.mark.parametrize("phrase,seconds", [("take 15 seconds off it", 15),
                                           ("kurangi 30 detik", 30)])
def test_shorten_timer_followup(ask, store, phrase, seconds, paused):
    ask("timer 2 minutes")
    if paused:
        ask("pause it")
    before, = store.list_reminders()
    ask(phrase)
    after, = store.list_reminders()
    assert after["id"] == before["id"]
    assert after["kind"] == "timer"
    if paused:
        assert before["paused"] is not None
        assert after["paused"] == before["paused"] - seconds
    else:
        assert after["paused"] is None
        assert after["fire_at"] == pytest.approx(before["fire_at"] - seconds, abs=1)


@pytest.mark.parametrize("paused", [False, True], ids=["running", "paused"])
def test_over_subtraction_leaves_timer_unchanged(ask, store, paused):
    ask("timer 2 minutes")
    if paused:
        ask("pause it")
    before, = store.list_reminders()
    assert (before["paused"] is not None) == paused
    ask("take 3 minutes off it")
    assert store.list_reminders() == [before]


def test_correct_timer_duration_with_no_i_meant(ask, store):
    ask("timer 1 minute")
    before, = store.list_reminders()
    ask("no, I meant 2 minutes")
    after, = store.list_reminders()
    assert after["id"] == before["id"]
    assert after["kind"] == "timer" and after["paused"] is None
    assert after["fire_at"] == pytest.approx(time.time() + 120, abs=2)


def test_edit_recent_task_after_checking_clock(ask, store, memory_store):
    ask("add task Pick up the key today")
    ask("what time is it?")
    ask("no, I meant tomorrow")
    task, = tasks(store)
    assert task["title"] == "Pick up the key"
    assert task["day"] == (date.today()+timedelta(days=1)).isoformat()
    ask("maksudku hari ini")
    assert tasks(store)[0]["day"] == date.today().isoformat()
    ask("what time is it?")
    dispatch("mark it done", store, memory_store)
    assert not tasks(store)[0]["done"]


def test_local_reminder_time_edit_after_clock(ask, store, memory_store):
    from datetime import datetime

    ask("ingatkan aku besok jam 8 pagi untuk Hubungi Ibu")
    before, = store.list_reminders()
    ask("sekarang jam berapa?")
    ask("bukan, maksudku jam 4 sore")
    item, = store.list_reminders()
    assert item["id"] == before["id"] and item["message"] == "Hubungi Ibu"
    assert datetime.fromtimestamp(item["fire_at"]) == datetime.fromtimestamp(before["fire_at"]).replace(hour=16)
    ask("ganti ke lusa jam 8.30 pagi")
    later, = store.list_reminders()
    assert datetime.fromtimestamp(later["fire_at"]) == datetime.fromtimestamp(before["fire_at"]).replace(minute=30) + timedelta(days=1)
    ask("what time is it?")
    dispatch("cancel it", store, memory_store)
    assert store.list_reminders() == [later]


@pytest.mark.parametrize("phrase", ["don't take 15 seconds off it", "take 10 seconds off it if possible",
                                     "jangan kurangi 30 detik", "kurangi 10 detik lalu tambah satu menit"])
def test_no_unrequested_timer_reduction(phrase, store, memory_store, ask):
    ask("timer 2 minutes")
    before = store.list_reminders()
    dispatch(phrase, store, memory_store)
    assert store.list_reminders() == before
