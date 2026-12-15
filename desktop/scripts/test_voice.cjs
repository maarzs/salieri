// Run the desktop controller with a deterministic clock and no audio devices.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function compile(name, mocks) {
  const file = path.join(__dirname, '../src/utils', name + '.ts');
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, ...mocks }, { filename: file });
  return exports;
}

function setup() {
  const sent = [];
  let timer;
  let playing, interrupt;
  const audio = {
    prepareAudio() {},
    monitorInterruption(onReady, onSpeech) {
      interrupt = onSpeech;
      onReady();
      return () => { interrupt = undefined; };
    },
    stopCurrentAudio() { playing = undefined; },
    playBase64Audio(_, callbacks) { playing = callbacks; },
  };
  const { VoiceSession } = compile('voiceSession', {
    require: id => { assert.equal(id, './audio'); return audio; },
    setTimeout: fn => timer = fn,
    clearTimeout: () => { timer = undefined; },
  });
  const session = new VoiceSession(frame => sent.push(frame));
  return {
    session, sent, state: session.snapshot,
    playback: () => playing, interrupt: () => interrupt?.(),
    tick() { const fn = timer; timer = undefined; fn?.(); },
    receive: (type, fields) => session.receive({ type, voice_turn: 'voice-1', ...fields }),
  };
}

test('hands-free waits for actual playback and a gap before reopening', () => {
  const { session, sent, state, receive, playback, tick } = setup();
  session.open();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, 'voice_call_start');
  session.start(true);
  assert.equal(sent[1].hands_free, true);
  receive('status', { status: 'listening' });
  receive('mic_level', { level: .42 });
  assert.equal(state().level, .42);
  receive('stt_result', { content: 'Hello' });
  receive('chat_stream', { content: 'Hi' });
  assert.equal(state().caption, 'Hi');
  receive('chat_response', { content: 'Hi!' });
  receive('tts_audio', { audio: 'xyz' });
  receive('tts_done');
  tick();
  assert.equal(sent.length, 2);
  playback().onStart();
  playback().onLevel(.61);
  assert.equal(state().speechLevel, .61);
  playback().onEnd();
  assert.equal(state().phase, 'waiting');
  assert.equal(sent.length, 2);
  tick();
  assert.equal(sent[2].voice_turn, 'voice-2');
  assert.equal(state().phase, 'starting');
});

test('manual dictation ends after one turn even if automatic was requested', () => {
  const { session, sent, state, receive, tick } = setup();
  session.start(true);
  assert.equal(sent[0].hands_free, false);
  receive('status', { status: 'listening' });
  session.finish();
  session.finish();
  assert.equal(sent[1].type, 'stt_stop');
  receive('tts_done');
  tick();
  assert.equal(state().phase, 'ready');
  assert.equal(sent.length, 2);
});

test('interrupt discards audio and rejects a late reply', () => {
  const { session, sent, receive, playback, state } = setup();
  session.open();
  session.start(true);
  receive('tts_audio', { audio: 'xyz' });
  playback().onStart();
  session.start(true);
  assert.equal(playback(), undefined);
  assert.equal(sent[2].type, 'stt_cancel');
  assert.equal(sent[3].voice_turn, 'voice-2');
  assert.equal(receive('tts_done'), false);
  assert.equal(receive('chat_response', { content: 'old' }), false);
  assert.equal(state().caption, '');
});

for (const action of ['end', 'suspend', 'reset']) {
  test(action + ' cancels a scheduled microphone restart', () => {
    const { session, sent, receive, tick } = setup();
    session.open();
    session.start(true);
    receive('tts_done');
    session[action]();
    tick();
    assert.equal(sent.filter(f => f.type === 'stt_start').length, 1);
    assert.equal(receive('stt_result'), false);
  });
}

test('silence and failed synthesis both leave the microphone paused', () => {
  for (const reason of ['voice_paused', 'tts_done']) {
    const { session, sent, receive, tick, state } = setup();
    session.open();
    session.start(true);
    receive(reason, { audio_unavailable: true });
    tick();
    assert.equal(state().phase, 'paused');
    assert.equal(sent.at(-1).type, 'stt_cancel');
  }
});

test('mouth opens with signal power, falls in silence and stops on cancellation', () => {
  let media, sample, tick;
  const levels = [];
  const api = compile('audio', {
    Audio: class {
      constructor() { media = this; }
      play() { return Promise.resolve(); }
      pause() {}
      removeAttribute() {}
    },
    AudioContext: class {
      state = 'running';
      createMediaElementSource() { return { connect() {}, disconnect() {} }; }
      createAnalyser() {
        return { connect() {}, disconnect() {}, getFloatTimeDomainData(buf) { buf.fill(sample); } };
      }
    },
    setInterval: fn => tick = fn,
    clearInterval: () => { tick = undefined; },
  });
  api.playBase64Audio('xyz', { onStart() {}, onLevel: level => levels.push(level),
    onEnd: assert.fail, onError: assert.fail });
  media.onplaying();
  sample = .1;
  tick();
  sample = 0;
  tick();
  assert.ok(levels[0] > .7 && levels[0] <= 1 && levels[1] < levels[0]);
  api.stopCurrentAudio();
  assert.equal(tick, undefined);
  assert.equal(media.onended, null);
});


test('a quick push-to-talk release sends stop once the microphone opens', () => {
  const { session, receive, state, sent } = setup();
  session.start(false);
  session.finish();
  session.finish();
  assert.equal(sent.length, 1);
  receive('status', { status: 'listening' });
  assert.equal(state().phase, 'transcribing');
  assert.equal(sent.at(-1).type, 'stt_stop');
  assert.equal(sent.length, 2);
});

test('stream playback waits through gaps and drains each queued sentence in order', () => {
  const { session, receive, playback, state, tick, sent } = setup();
  session.open();
  session.start(true);
  receive('tts_audio', { audio: 'first', segment: true });
  playback().onStart();
  playback().onEnd();
  assert.equal(state().phase, 'synthesizing');
  tick();
  assert.equal(sent.length, 2);
  receive('tts_audio', { audio: 'second', segment: true });
  playback().onStart();
  const second = playback();
  receive('tts_audio', { audio: 'third', segment: true });
  receive('chat_response', { content: 'first second third' });
  receive('tts_done');
  assert.equal(playback(), second);
  assert.equal(state().phase, 'speaking');
  second.onEnd();
  assert.notEqual(playback(), second);
  tick();
  assert.equal(sent.length, 2);
  playback().onStart();
  playback().onEnd();
  tick();
  assert.equal(sent.at(-1).voice_turn, 'voice-2');
});

test('interruption listening is opt-in and releases pending audio when hidden', () => {
  const { session, receive, state, sent, playback, interrupt } = setup();
  session.open();
  session.start(true);
  receive('tts_audio', { audio: 'first', segment: true });
  playback().onStart();
  assert.equal(state().monitoring, false);
  session.setBargeIn(true);
  assert.equal(state().monitoring, true);
  const old = playback();
  receive('tts_audio', { audio: 'second', segment: true });
  interrupt();
  assert.equal(sent.at(-1).voice_turn, 'voice-2');
  assert.equal(state().monitoring, false);
  old.onEnd();
  assert.equal(playback(), undefined);
  assert.equal(state().phase, 'starting');
  receive('tts_audio', { audio: 'third', segment: true, voice_turn: 'voice-2' });
  playback().onStart();
  assert.equal(state().monitoring, true);
  session.suspend();
  interrupt();
  assert.equal(state().monitoring, false);
  assert.equal(state().bargeIn, false);
  assert.equal(sent.at(-1).type, 'stt_cancel');
});

test('speech synthesis never selects a remote voice or silently falls back', () => {
  let spoken, timeout, error;
  const voices = [{ lang: 'id-ID', localService: false }, { lang: 'en-US', localService: true }];
  const api = compile('audio', {
    window: { speechSynthesis: {
      getVoices: () => voices, speak: utterance => { spoken = utterance; },
      addEventListener() {}, removeEventListener() {}, cancel() {},
    } },
    SpeechSynthesisUtterance: class {},
    setTimeout: fn => timeout = fn,
    clearTimeout: () => { timeout = undefined; },
  });
  const spec = { lang: 'id-ID', text: 'Hai', rate: 1, pitch: 1 };
  const callbacks = { onStart() {}, onEnd() {}, onError: msg => { error = msg; } };
  api.playLocalSpeech(spec, callbacks);
  timeout();
  assert.match(error, /id-ID/);
  assert.equal(spoken, undefined);
  voices.push({ lang: 'id-ID', localService: true });
  api.playLocalSpeech(spec, callbacks);
  assert.equal(spoken.voice, voices[2]);
  spoken.onend();
  assert.equal(timeout, undefined);
});

test('echo cancellation must be active before the interruption mic is accepted', async () => {
  let stopped = false, failed = false;
  const track = { getSettings: () => ({ echoCancellation: false }), stop() { stopped = true; } };
  const api = compile('audio', {
    AudioContext: class { state = 'running'; },
    navigator: { mediaDevices: { getUserMedia: async options => {
      assert.equal(options.audio.echoCancellation, true);
      return { getAudioTracks: () => [track] };
    } } },
    clearInterval() {},
  });
  api.prepareAudio();
  api.monitorInterruption(assert.fail, assert.fail, () => { failed = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(failed && stopped);
});
