import pytest

from stage_show import Stage


@pytest.fixture(params=[False, True], ids=['female', 'male'])
def male(request):
    return request.param


def music_audio(show):
    assert show is not None
    assert show.action == 'music'
    assert show.audio
    return show.audio


@pytest.mark.parametrize('text', [
    'play the violin',
    'play a violin',
    'Maestro, could you play a violin for me please?',
    'mainkan biola dong',
    'can I hear some violin?',
])
def test_violin_requests_use_the_chamber_track(male, text):
    chamber = music_audio(Stage().request('play violin', male, False))
    clockwork = music_audio(Stage().request('music box', male, False))
    assert chamber != clockwork
    assert music_audio(Stage().request(text, male, False)) == chamber


def test_violin_encore_repeats_and_something_else_switches(male):
    chamber = music_audio(Stage().request('play violin', male, False))
    stage = Stage()
    assert music_audio(stage.request('play a violin', male, False)) == chamber
    assert music_audio(stage.request('encore', male, False)) == chamber
    assert music_audio(stage.request('something else', male, False)) != chamber


@pytest.mark.parametrize('text', ['violin instead?', 'How about a violin?', 'biola dong'])
def test_short_instrument_followup_needs_a_recent_performance(male, text):
    stage = Stage()
    assert stage.request(text, male, False) is None
    stage.request('sing for me', male, False)
    assert music_audio(stage.request(text, male, False)) == music_audio(
        Stage().request('play violin', male, False))


def test_quiet_violin_stops_without_audio(male):
    show = Stage().request('play a violin', male, True)
    assert show is not None
    assert show.action == 'stop'
    assert not show.audio


@pytest.mark.parametrize('text', [
    'What does a violin sound like?',
    '"play a violin"',
    'Please do not play a violin.',
    'Can you teach me how to play a violin?',
    'Play "Violin Concerto in D Major".',
])
def test_non_performance_requests_fall_through(male, text):
    assert Stage().request(text, male, False) is None
