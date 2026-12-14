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
  let playing;
  const audio = {
    prepareAudio() {},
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
    playback: () => playing,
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
