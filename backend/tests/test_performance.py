"""Contract tests for local English and Indonesian performance intents."""

import asyncio
import base64
import io
import wave

import pytest
from conftest import FakeWebSocket
from stage_show import Stage

from tools.performance import parse_performance


@pytest.mark.parametrize(
    ('text', 'expected'),
    [
        ('Can you sing?', 'sing'),
        ('Please sing for me.', 'sing'),
        ('Hum something, please.', 'hum'),
        ('Please dance for me.', 'dance'),
        ('Play some music, please.', 'music'),
        ('Make me laugh, please.', 'joke'),
        ("I'm tired.", 'tired'),
        ('Come closer, please.', 'closer'),
        ('Please go away.', 'away'),
        ('Stop singing, please.', 'stop'),
        ('Bow, please.', 'bow'),
        ('Please spin.', 'spin'),
        ('Tolong nyanyi.', 'sing'),
        ('Tolong menari.', 'dance'),
        ('Tolong putar musik.', 'music'),
        ('Aku capek.', 'tired'),
        ('Tolong mendekat.', 'closer'),
    ],
)
def test_performance_actions(text, expected):
    assert parse_performance(text) == expected


@pytest.mark.parametrize(
    ('text', 'expected'),
    [('do it again', 'again'), ('something else', 'other'), ('stop', 'stop')],
)
def test_performance_followups_require_context(text, expected):
    assert parse_performance(text, previous='sing') == expected
    assert parse_performance(text) is None


@pytest.mark.parametrize('previous', [None, 'sing'])
@pytest.mark.parametrize(
    'text',
    [
        'Set a timer for a minute and a half',
        'Stop the timer, please.',
        'Tolong setel timer lima menit.',
        "Please don't sing for me.",
        'Tolong jangan nyanyi.',
        'Can she sing for me?',
        'Please sing Happy Birthday.',
        'Play "Dancing Queen", please.',
        'Tolong nyanyikan lagu Indonesia Raya.',
        'What does "sing for me" mean?',
        'I said "do it again" in the rehearsal.',
        'Dia bilang "tolong nyanyi" tadi.',
    ],
)
def test_non_performance_text_is_not_an_action(text, previous):
    assert parse_performance(text, previous=previous) is None


@pytest.mark.parametrize("male", [False, True])
def test_performance_library(male):
    stage = Stage()
    for request, count in [("sing for me", 3), ("hum something", 2), ("play music", 2)]:
        unique = set()
        for i in range(count):
            show = stage.request(request if not i else "again", male, False)
            pcm = base64.b64decode(show.audio, validate=True)
            with wave.open(io.BytesIO(pcm)) as wav:
                assert wav.getnchannels() == 1
                assert 7 < wav.getnframes()/wav.getframerate() < 14
                unique.add(pcm)
        assert len(unique) == count
    assert stage.request("stop", male, False).action == "stop"
    assert not stage.request("again", male, False)
    assert not stage.request("sing for me", male, True).audio
    assert not stage.request("again", male, False)
    assert stage.request("sing for me", male, False).audio
    assert not stage.request("what time is it?", male, False)
    assert not stage.request("stop", male, False)


@pytest.mark.parametrize('male', [True, False])
@pytest.mark.parametrize('cue,animation', [
    ('sing a duet','sing'), ('lullaby','sing'), ('play the music box','music_box'),
    ('tolong putar kotak musik','music_box'), ('wind up your music box','music_box'),
    ('play a violin','violin'),
])
def test_selected_clip_and_animation_survive_encore(male, cue, animation):
    stage=Stage()
    first=stage.request(cue,male,False)
    assert first.animation==animation
    again=stage.request('encore',male,False)
    assert again.animation==animation and first.audio==again.audio
    assert stage.request('something else',male,False).audio!=first.audio
    assert stage.request('stop the music box',male,False).action=='stop'
    assert not stage.request('again',male,False)


def test_duet_identifiable_instruments_and_no_audio_surprises_during_quiet_time():
    stage = Stage()
    duet = stage.request("sing a duet", False, False)
    assert duet.action == "sing"
    with wave.open(io.BytesIO(base64.b64decode(duet.audio))) as song:
        assert song.getnchannels() == 2
    assert stage.request("play violin", False, False).audio != stage.request("music box", False, False).audio
    assert all(not stage.request("surprise me", True, True).audio for _ in range(6))


async def test_typed_and_voice_local_performance(backend, monkeypatch):
    backend.tts.enabled = False
    monkeypatch.setattr(backend, "quiet", lambda: False)
    ws = FakeWebSocket()
    await backend.handle_chat(ws, "sing for me")
    reply = ws.frames("chat_response")[-1]
    assert reply["source"] == "local" and reply["show"] == "sing"
    audio = ws.frames("tts_audio")[-1]
    assert audio["show"] == "sing" and "voice_turn" not in audio
    backend._voice_task = asyncio.current_task()
    backend._voice_id = "test-stage"
    try:
        await backend.handle_chat(ws, "something else")
        assert ws.frames("tts_audio")[-1]["voice_turn"] == "test-stage"
        assert ws.frames("tts_audio")[-1]["audio"] != audio["audio"]
        assert ws.frames("tts_done")[-1]["voice_turn"] == "test-stage"
        await backend.handle_chat(ws, "stop")
        assert ws.frames("chat_response")[-1]["show"] == "stop"
        assert len(ws.frames("tts_audio")) == 2
    finally:
        backend._voice_task = backend._voice_id = None
