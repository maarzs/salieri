"""Cover the native tool boundary independently of provider wording."""
import json
import time
from datetime import date, timedelta

import pytest

from conftest import FakeWebSocket
from test_stream_actions import packet, provider
from token_estimate import tokens
from tools.action_schema import (DESKTOP, PERFORM, READ, RULES, SETTINGS, TOOL_PROMPT,
                                 command_tool, read_action, select_actions)
from tools.assisted import propose
from tools.local_commands import dispatch
from tools.organizer import board, organize
from tools.proposals import Draft, Review
from stage_show import Stage


def call(action, **args):
    return {"name":"run_local_command", "arguments":{"action":action, **args}}


def test_ambiguous_ordinal_keeps_whole_allowlist():
    schema = command_tool("try the second one")["function"]["parameters"]
    advertised = schema["properties"]["action"]["description"].removeprefix("Exactly one of: ").split()
    assert advertised == list(RULES)
    assert command_tool("Don't do that.") is None
    assert not schema["additionalProperties"]
    for action in RULES:
        assert read_action([call(action, shell="exit")]) is None


def test_unknown_followups_keep_compact_fallback():
    tool = command_tool("try that")
    assert tokens(tool) <= 470
    assert tokens(TOOL_PROMPT) <= 55
    for phrase in ("which one?", "yang kedua dong", "¿y la otra?", "それでお願い", "go on"):
        assert command_tool(phrase) == tool
    assert read_action([call("delete_reminder", target="#1")]) is None
    assert read_action([call("violin music")]) is None
    assert read_action([call("add_timer", seconds=366 * 86400 + 1)]) is None


def test_topic_scopes_trim_fields_and_limit_execution():
    actions = select_actions("play an instrument")
    tool = command_tool("play an instrument", actions)
    assert {"violin", "music_box", "hum"} <= set(actions)
    assert set(tool["function"]["parameters"]["properties"]) == {"action"}
    assert tokens(tool) < tokens(command_tool("try that")) / 2
    assert read_action([call("feed_coffee")], actions) is None
    assert read_action([call("violin")], actions) == {"action": "violin"}
    assert command_tool("Thank you!") is None
    assert command_tool("apa kabar?") is None


@pytest.mark.parametrize("query,needed", [
    ("How many minutes are in two hours?", {"convert", "calculate"}),
    ("Please help me get in the habit of stretching every weekday", {"add_routine"}),
    ("Let the tea steep another couple of minutes", {"extend_timer", "feed_tea"}),
    ("Aku pengen denger alunan biola sebentar", {"violin"}),
    ("Could you open my settings?", {"open_settings"}),
])
def test_indirect_and_overlapping_topics(query, needed):
    assert needed <= set(select_actions(query)) < set(RULES)


def test_separate_requests_cannot_execute_only_one_half():
    assert not select_actions("Please sing and start a timer")
    assert not select_actions("Cancel the laundry reminder and set a countdown for five minutes")
    assert "add_reminder" in select_actions("Set a reminder to buy tea and coffee")
    assert "add_reminder" in select_actions("Remind me to sing and dance")
    assert "note_to_task" in select_actions("Take my note and turn it into a task")


def test_reminders_have_a_small_validated_scope():
    query = "Could you move my dentist reminder to tomorrow?"
    actions = select_actions(query)
    assert set(actions) == {"reminders", "add_reminder",
                            "move_reminder", "rename_reminder", "cancel_reminder", "snooze_reminder"}
    assert read_action([call("cancel_timer", target="#3")], actions) is None
    assert command_tool(query)["function"]["parameters"]["properties"]["action"]["enum"] == list(actions)
    assert tokens(command_tool(query)) < tokens(command_tool("try that")) * 0.6
    fields = command_tool("Check off my morning routine")["function"]["parameters"]["properties"]
    assert set(fields) == {"action", "target", "text", "repeat"}


@pytest.mark.parametrize("previous,query,needed", [
    ("Reminder #4 Laundry", "Which of those are for tomorrow?", {"reminders"}),
    ("Two routines: Stretch, Tea", "Mark the second one done", {"check_routine"}),
    ("Task #3 Laundry", "Actually make that a note instead", {"add_note"}),
    ("Task #3 Laundry", "What did I write down about basil?", {"search_notes"}),
    ("Reminder #4 Laundry", "Turn that note into a task", {"note_to_task", "tasks", "list_notes"}),
    ("Timer #2 Tea", "Give that another 30 seconds", {"extend_timer"}),
    ("Planner", "What reminders and timers are running?", {"reminders", "running_timers"}),
    ("Timer #2 Tea", "Tolong tampilkan pengingat saya", {"reminders"}),
    ("Task #1 Tea", "Put the countdown on hold", {"pause_timer"}),
])
def test_planner_entity_recall(previous, query, needed):
    offered = select_actions(query, [{"role": "assistant", "content": previous}])
    assert needed <= set(offered) < set(RULES)


def test_only_latest_pair_can_resolve_an_ambiguous_reply():
    history = [{"role":"assistant", "content":"Open the planner?"},
               {"role":"user", "content":"Play an instrument"},
               {"role":"assistant", "content":"A violin or music box?"}]
    offered = select_actions("the second one", history)
    assert "music_box" in offered and "open_planner" not in offered
    assert "violin" not in select_actions("Could you start a timer?", history)
    assert "open_stickers" in select_actions("Pengen lihat koleksi stikerku dong", history)
    assert "add_note" in select_actions("Tolong catat kalau tempat parkirnya di lantai dua", history)
    assert select_actions("try that", [{"role":"system", "content":"play violin"}]) == tuple(RULES)


async def test_unadvertised_valid_command_cannot_execute(backend):
    provider(backend, [packet('{"action":"feed_coffee"}', "run_local_command", "tool_calls")])
    ws = FakeWebSocket()
    await backend.handle_chat(ws, "play an instrument")
    assert not ws.frames("chat_response") and not ws.frames("desktop_action")


@pytest.mark.parametrize("bad", [
    call("note", text="surprise"), call("add_timer", seconds=True), call("start_focus", seconds=0),
    call("delete_task"), call("delete_task", target=23), call("edit_note", target="#1", text=""),
    call("add_task", text="first\nsecond"), call("add_task", text=["tea"]),
    call("add_routine", text="hi", repeat="hourly"), call("open_clipboard", text="send to cloud"),
    call("add_timer", seconds=999999999), call("add_task", text="a"*501),
    call("run_script"), call("confirm"), call("remove_history"), call("change_provider"),
])
def test_untyped_or_unsupported_actions_rejected(bad):
    assert read_action([bad]) is None


@pytest.mark.parametrize("action", PERFORM)
def test_canonical_performance_cues_resolve(action):
    stage = Stage()
    stage.request("play violin", False, False)
    assert stage.request("indirect", False, False, command=PERFORM[action])


@pytest.mark.parametrize("action", [*READ, "calculate", "convert", "list_notes", "recent_alerts", "search_notes"])
def test_queries_are_local_and_read_only(backend, action):
    store, memory = backend.reminders, backend.memory
    before = board(store, memory)
    args = {"action":action}
    if action in ("calculate", "convert", "search_notes"):
        args["text"] = {"calculate":"100-5", "convert":"10 km to m", "search_notes":"delete task #1"}[action]
    result = propose(args, store, memory)
    assert result.text and not result.event
    assert board(store, memory) == before
    assert not store.pending or not isinstance(store.pending[1], (Draft, Review))


@pytest.mark.parametrize("action", [*DESKTOP, *SETTINGS])
def test_frontend_and_settings_controls(backend, action):
    store, memory = backend.reminders, backend.memory
    args = {"action":action}
    if action == "add_checkin":
        args.update(text="meeting", when="in 10 minutes")
    result = propose(args, store, memory)
    if action in SETTINGS or action in ("add_checkin", "stop_focus", "clear_accessories"):
        assert not result.event
        result = dispatch("go ahead", store, memory)
    if action in SETTINGS:
        assert result.event["type"] in ("voice_toggle", "sleep_toggle")
    else:
        assert result.event["type"] == "desktop_action" and result.event["action"] == action


@pytest.mark.parametrize("action", sorted(set(RULES)-set(DESKTOP)-set(READ)-set(SETTINGS)-set(PERFORM)
                                         -{"calculate","convert","list_notes","recent_alerts","search_notes"}))
def test_every_planner_action_needs_review_and_executes(backend, action):
    store, memory = backend.reminders, backend.memory
    for op in ("add_task","note","routine_add"):
        organize({"action":op,"title":"Tea","cadence":"daily"},store,memory)
    store.add_reminder("Tea", time.time()+600)
    tid = store.add_reminder("Tea", time.time()+600,kind="timer",label="Tea")
    if action == "resume_timer":
        organize({"action":"pause","item_id":tid}, store, memory)
    if action == "reopen_task":
        organize({"action":"finish_task","item_id":1}, store, memory)
    if action == "undo_routine":
        organize({"action":"routine_check","item_id":1,"done":True},store,memory)
    store.conn.execute("INSERT INTO recent_alerts(message,fired_at) VALUES ('Tea',?)",(int(time.time()),))
    store.conn.commit()
    memory.store_conversation("Thoughts?", "Lemon", source="ai")
    values = {"text":"Lemon", "seconds":30, "target":"Tea",
              "when":"in 15 minutes" if "reminder" in action else "tomorrow",
              "repeat":"daily"}
    args = {key.rstrip("?"):values[key.rstrip("?")] for key in RULES[action].split()}
    before = board(store,memory)
    proposal = propose(read_action([call(action, **args)]), store, memory)
    assert not proposal.event and store.pending, proposal.text
    assert before == board(store,memory)
    result = dispatch("go ahead", store, memory)
    assert result and result.event and not result.event.get("error"), result
    assert board(store,memory) != before
    if action == "move_task":
        assert board(store,memory)["tasks"][0]["day"] == (date.today()+timedelta(days=1)).isoformat()


async def test_stream_draft_and_quick_reply_are_single_use(backend):
    requests = provider(backend, [packet(json.dumps({"action":"add_timer", "seconds":360, "text":"Pasta"}),
                                        "run_local_command","tool_calls")])
    ws = FakeWebSocket()
    await backend.handle_chat(ws, "Please keep an eye on the pasta for six minutes")
    draft = ws.frames("chat_response")[-1]
    assert draft["source"] == "assisted" and not backend.reminders.list_reminders()
    token = draft["followup"]["token"]
    for _ in range(2):
        await backend.handle_chat(ws,"go ahead",choice=token)
    assert len(requests) == 1
    timer, = backend.reminders.list_reminders()
    assert timer["label"] == "Pasta"


async def test_direct_and_local_only_bypass_all_tools(backend):
    requests = provider(backend, [])
    ws = FakeWebSocket()
    await backend.handle_chat(ws, "timer 30 seconds")
    await backend.handle_chat(ws, "list timers")
    backend.settings.update({"local_only": True})
    await backend.handle_chat(ws, "Could you help me with the enormous pile of stuff in my planner?")
    assert not requests
    assert len(backend.reminders.list_reminders()) == 1
