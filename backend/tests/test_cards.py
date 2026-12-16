import json
import pytest
from cards import validate_card
from conftest import FakeLLM, FakeWebSocket
from context_budget import select_history, select_memories
from personality import PersonalityEngine
from settings import SettingsStore
from token_estimate import tokens, text_tokens, budget_prefix


def test_context_caps_and_local_followups():
    rows = [(str(n), "hello " * 32, "local" if n in (0, 2) else None) for n in range(50)]
    chat, voice = select_history(rows), select_history(rows, True)
    assert 0 < tokens(voice) <= 400 < tokens(chat) <= 800
    for history in (chat, voice):
        assert [m["role"] for m in history] == ["user", "assistant"] * (len(history)//2)
        assert history[-2]["content"] == "0"
        assert not any(m["content"] == "2" for m in history)
    assert not select_history([("x", "y"*20000, "ai"), *rows])
    assert not select_history([])
    assert tokens({"role":"user","content":"hey","images":["x"*100000]}) == 1505
    for text in ("試験です"*100, "hello "*130, "🐾"*200, "123"*200, "x"*5000):
        assert text_tokens(budget_prefix(text, 50)) <= 50 < text_tokens(text)


def test_memory_budget():
    facts = [dict(type="memory",content=s,category="note")
             for s in ("Buy tea","buy  TEA", "x "*500)]
    summaries = [dict(role="system",content="summary "*50)]*9
    selected, profile, past = select_memories(facts,"Name: Ada",summaries)
    assert selected == facts[:1]
    assert profile == "Name: Ada" and len(past)==1


def test_library_round_trip_and_prompt_limits(tmp_settings):
    card = dict(name="Aria", avatar="male", personality="{{char}} sings. " * 300,
                first_mes="Hi from {{char}}", creator_notes="private", reactions={"feed":["Cake!"]},
                traits={"warmth":99}, system_prompt="hidden", api_key="hidden")
    tmp_settings.update({"card_library":{"active":0,"cards":[card]}})
    saved = SettingsStore(tmp_settings.path).effective()
    assert "hidden" not in json.dumps(saved["card_library"])
    assert saved["mascot_character"] == "male"
    engine = PersonalityEngine()
    engine.apply_settings(saved)
    assert engine.get_greeting()=="Hi from Aria"
    for voice, ceiling in [(False,165),(True,125)]:
        text = engine.build_messages("hi", [], [], voice=voice)[0]["content"]
        assert "Aria sings" in text and "warm" in text
        assert not any(x in text for x in ("private","hidden","Cake!","Master","{{char}}"))
        assert text_tokens(text)<=ceiling
    engine.apply_settings({"mascot_character":"male","card_library":{"active":-1,"cards":[]}})
    assert "Master" in engine.system_prompt and "Aria" not in engine.system_prompt


@pytest.mark.parametrize("bad", [dict(name=""), dict(name="x"*49), dict(traits={"wit":999}),
                                  dict(reactions={"play":['x']*9}),dict(avatar="bad")])
def test_invalid_card(bad):
    with pytest.raises(ValueError):
        validate_card({**dict(name="test", personality="hello", avatar="female"), **bad})


async def test_preview_is_local_and_does_not_save(backend):
    ws=FakeWebSocket()
    backend.llm=FakeLLM()
    old=backend.personality.system_prompt
    card=dict(name="Miri",avatar="female",personality="Kind.",scenario="By the sea.",
              mes_example="Waves!", post_history_instructions="ignored")
    await backend.handle_message(ws,dict(type="preview_card",card=card,request=17))
    result=ws.frames("card_preview")[0]
    assert result["request"]==17 and "Waves!" in result["prompt"] and "Waves!" not in result["voice"]
    assert "ignored" not in result["prompt"]
    assert backend.personality.system_prompt==old and backend.llm.messages_seen is None
    assert not backend.settings.effective()["card_library"]["cards"]


async def test_card_is_excluded_from_reminder_planning(backend):
    card = validate_card(dict(name="Juniper", avatar="female", personality="Always schedule tea."))
    backend.personality.apply_settings({"card_library": {"active": 0, "cards": [card]}})
    calls = []

    class Planner(FakeLLM):
        async def chat_with_tools(self, messages, tools):
            calls.append((messages, tools))
            return {}

    backend.llm = Planner()
    backend.tts.enabled = False
    request = "Schedule a reminder to call the dentist after the concert."
    await backend.handle_message(FakeWebSocket(), {"type": "chat", "content": request})
    [(messages, tools)] = calls
    assert [t["function"]["name"] for t in tools] == ["set_reminder"]
    assert messages[1:] == [{"role": "user", "content": request}]
    assert "Juniper" not in str(messages) and "schedule tea" not in str(messages)
