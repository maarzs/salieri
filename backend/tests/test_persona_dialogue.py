"""Offline dialogue stays distinct without changing command outcomes."""
from datetime import datetime

import pytest

from personality import PersonalityEngine
from presence import Presence
from stage_show import Stage
from token_estimate import text_tokens
from tools.offline_chat import offline_reply


@pytest.mark.parametrize("character", ["female", "male"])
def test_default_persona_fits_both_prompts(character):
    engine = PersonalityEngine()
    engine.apply_settings({"mascot_character": character})
    assert text_tokens(engine.system_prompt) <= 165
    assert text_tokens(engine.voice_prompt) <= 145
    assert "financial advice" in engine.voice_prompt
    assert engine.response_length_instruction in engine.voice_prompt


def test_night_greeting_respects_mood(memory_store, monkeypatch):
    class Late(datetime):
        @classmethod
        def now(cls):
            return cls(2027, 1, 1, 1)

    monkeypatch.setattr("presence.datetime", Late)
    presence = Presence(memory_store.conn)
    assert "Fewer interruptions" in presence.greeting("female", "Alex")
    assert "Pianissimo" in presence.greeting("male", "Alex")
    presence.remember("male", "concerned")
    assert "How are things" in presence.greeting("male", "Alex")


def test_scientist_stays_composed_in_ordinary_conversation():
    engine = PersonalityEngine()
    assert "unbothered scientist" in engine.voice_prompt
    for line in ["A calm, quiet evening.", "A difficult problem.", "Malam yang tenang.",
                 "You didn’t miss much.", "It’s late. We can still do this."]:
        assert engine.detect_emotion(line) not in {"sleepy", "sad"}, line
    assert engine.detect_emotion("I’m sleepy.") == "sleepy"
    assert engine.detect_emotion("Aku sedih.") == "sad"
    engine.apply_settings({"mascot_character": "male"})
    assert engine.detect_emotion("A calm, quiet evening.") == "sleepy"


@pytest.mark.parametrize("query,expected", [
    ("how are you", "Fine."), ("apa kabar", "Biasa aja."),
    ("thanks", "Easy fix."), ("makasih", "Santai."),
])
def test_scientist_plays_it_cool_offline(query, expected):
    assert expected in offline_reply(query, False)
    assert expected not in offline_reply(query, True)


@pytest.mark.parametrize("praise", ["Bravo!", "Maestro, hebat sekali!"])
def test_offline_praise_is_personal_and_exact(praise):
    assert offline_reply(praise, False) != offline_reply(praise, True)
    assert offline_reply(praise + " How did you make that?", True) is None


@pytest.mark.parametrize("request_text,repeat", [
    ("play violin", "again"),
    ("tolong putar kotak musik", "lagi"),
])
def test_persona_changes_stage_lines_without_changing_music(request_text, repeat):
    performances = []
    for male in (False, True):
        stage = Stage()
        first = stage.request(request_text, male, False)
        encore = stage.request(repeat, male, False)
        assert first.audio and first.audio == encore.audio
        assert first.text and encore.text and first.text != encore.text
        performances.append((first, encore))
    for scientist, conductor in zip(*performances):
        assert scientist.animation == conductor.animation
        assert scientist.audio == conductor.audio
        assert scientist.text != conductor.text
