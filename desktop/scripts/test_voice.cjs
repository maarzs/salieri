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
    playback: () => playing, interrupt: () => interrupt?.(), monitor: () => interrupt,
    tick() { const fn = timer; timer = undefined; fn?.(); },
    receive: (type, fields) => session.receive({ type, voice_turn: 'voice-1', ...fields }),
  };
}

test('packet timings follow queued audio in order and stop on interruption', () => {
  const calls = [];
  const audio = {
    prepareAudio() {}, stopCurrentAudio() {}, monitorInterruption() { return () => {}; },
    playBase64Audio(data, callbacks, timings) { calls.push({ data, callbacks, timings }); },
  };
  const { VoiceSession } = compile('voiceSession', {
    require: () => audio, setTimeout() {}, clearTimeout() {},
  });
  const session = new VoiceSession(() => {});
  session.open(); session.start(true);
  const first = [[0, 100, 'wide']], second = [[0, 200, 'round']];
  session.receive({ type: 'tts_audio', voice_turn: 'voice-1', audio: 'a', segment: true, timings: first });
  session.receive({ type: 'tts_audio', voice_turn: 'voice-1', audio: 'b', segment: true, timings: second });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].timings, first);
  calls[0].callbacks.onEnd();
  assert.equal(calls[1].data, 'b');
  assert.equal(calls[1].timings, second);
  session.start(true);
  calls[1].callbacks.onLevel(.9, 'round');
  assert.equal(session.snapshot().speechShape, undefined);
});

test('stage transport pauses the watchdog, seeks, replays and rejects stale controls', () => {
  let media, watchdog,failed=false;
  const api=compile('audio',{
    Audio:class {
      constructor(){media=this;this.currentTime=0;this.duration=12;}
      play(){this.paused=false;return Promise.resolve();}
      pause(){this.paused=true;}
      removeAttribute(){}
    },
    setInterval(fn,ms){if(ms===1000)watchdog=fn;return 1;},
    clearInterval(){},
  });
  const play=()=>{
    api.playBase64Audio('clip',{onStart(){},onEnd(){},onError(){failed=true;}});
    media.onplaying();
  };
  play();
  const controls=api.currentPlayback();
  controls.toggle();
  assert.ok(media.paused);
  for(let i=0;i<25;i++)watchdog();
  assert.equal(failed,false);
  controls.seek(6.5);
  assert.equal(api.playbackSeconds(),6.5);
  controls.replay();
  assert.equal(media.paused,false);
  assert.equal(api.playbackSeconds(),0);
  play();
  controls.toggle();
  controls.seek(4);
  assert.equal(api.playbackSeconds(),0);
  assert.equal(media.paused,false);
  api.stopCurrentAudio();
  assert.equal(api.currentPlayback(),undefined);
});

test('timed shapes use media time without an analyser and stop cleanly', () => {
  let media;
  const intervals = new Map();
  let next = 0;
  const levels = [];
  const api = compile('audio', {
    Audio: class {
      constructor() { media = this; this.currentTime = 0; }
      play() { return Promise.resolve(); }
      pause() {}
      removeAttribute() {}
    },
    AudioContext: class { constructor() { throw new Error('unavailable'); } },
    setInterval(fn, ms) { const id = ++next; intervals.set(id, { fn, ms }); return id; },
    clearInterval(id) { intervals.delete(id); },
  });
  api.playBase64Audio('wav', { onStart() {}, onLevel: (level, shape) => levels.push([level, shape]),
    onEnd() {}, onError() {} }, [[0, 100, 'wide'], [200, 300, 'round'], ['bad', 4, 'open']]);
  media.onplaying();
  const sample = [...intervals.values()].find(x => x.ms === 33).fn;
  assert.equal(levels.at(-1)[1], 'wide');
  media.currentTime = .1; sample();
  assert.equal(levels.at(-1)[1], 'closed');
  media.currentTime = .25; sample();
  assert.equal(api.playbackSeconds(), .25);
  assert.equal(levels.at(-1)[1], 'round');
  media.currentTime = .05; sample();
  assert.equal(api.playbackSeconds(), .05);
  assert.equal(levels.at(-1)[1], 'wide');
  api.stopCurrentAudio();
  assert.equal(api.playbackSeconds(), 0);
  const count = levels.length;
  sample();
  assert.equal(levels.length, count);
  assert.equal(intervals.size, 0);
});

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

test('a local performance owns the speaking turn until it ends or is interrupted',()=>{
  const {session,receive,playback,state,tick,sent}=setup();
  session.open();
  session.start(true);
  receive('stt_result',{content:'sing for me'});
  receive('chat_response',{content:'Ahem.',show:'sing'});
  receive('tts_audio',{audio:'xyz',show:'sing',segment:true});
  const song=playback();
  song.onStart();
  receive('tts_done');
  tick();
  assert.equal(state().performance,'sing');
  assert.equal(sent.length,2);
  session.start(false);
  song.onEnd();
  assert.equal(state().performance,undefined);
  assert.equal(state().phase,'starting');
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

test('mouth tracks vowel changes, closes in silence and stops on cancellation', () => {
  let media, sample, tick, frequencyBin, interval;
  const levels = [];
  const shapes = [];
  const api = compile('audio', {
    Audio: class {
      constructor() { media = this; }
      play() { return Promise.resolve(); }
      pause() {}
      removeAttribute() {}
    },
    AudioContext: class {
      state = 'running';
      sampleRate = 48000;
      createMediaElementSource() { return { connect() {}, disconnect() {} }; }
      createAnalyser() {
        return { connect() {}, disconnect() {}, frequencyBinCount: 256,
          getFloatTimeDomainData(buf) { buf.fill(sample); },
          getFloatFrequencyData(buf) { buf.fill(-Infinity); buf[frequencyBin] = -12; } };
      }
    },
    setInterval: (fn, ms) => { tick = fn; interval = ms; return 1; },
    clearInterval: () => { tick = undefined; },
  });
  api.playBase64Audio('xyz', { onStart() {}, onLevel(level, shape) { levels.push(level); shapes.push(shape); },
    onEnd: assert.fail, onError: assert.fail });
  media.onplaying();
  assert.equal(interval, 33);
  sample = .1;
  for (frequencyBin of [5, 10, 20]) tick();
  assert.deepEqual(shapes, ['round', 'open', 'wide']);
  sample = 0;
  for (let i=0; i<6; i++) tick();
  assert.ok(levels[0] > .7 && levels[0] <= 1 && levels[3] < levels[2]);
  assert.equal(shapes.at(-1), 'closed');
  const stale = tick;
  api.stopCurrentAudio();
  stale();
  assert.equal(levels.length, 9);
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

test('stalled playback fails once, even before play resolves, and frees the audio device', () => {
  let media, tick;
  const errors = [];
  const api = compile('audio', {
    Audio: class {
      constructor() { media = this; this.currentTime = 0; }
      play() { return new Promise(() => {}); }
      pause() { this.paused = true; }
      removeAttribute() {}
    },
    setInterval(fn, ms) { assert.equal(ms, 1000); return tick = fn; },
    clearInterval(id) { if (tick === id) tick = undefined; },
  });
  const callbacks = { onStart() {}, onLevel() {}, onEnd: assert.fail, onError: reason => errors.push(reason) };
  api.playBase64Audio('first', callbacks);
  const stale = tick;
  for (let i = 0; i < 12; i++) tick();
  assert.equal(tick, undefined);
  assert.equal(media.paused, true);
  assert.equal(media.onended, null);
  assert.match(errors[0], /stalled/);
  api.playBase64Audio('second', callbacks);
  media.onplaying();
  stale();
  for (let i = 0; i < 40; i++) { media.currentTime += .9; tick(); }
  assert.equal(errors.length, 1, 'progressing speech has no hard timeout');
  for (let i = 0; i < 12; i++) tick();
  assert.equal(errors.length, 2);
  assert.equal(media.paused, true);
  assert.equal(tick, undefined);
});

test('playback failure pauses hands-free and discards queued speech', () => {
  const { session, receive, playback, sent, state, tick } = setup();
  session.open();
  session.start(true);
  receive('tts_audio', { audio: 'first', segment: true });
  playback().onStart();
  receive('tts_audio', { audio: 'second', segment: true });
  receive('tts_done');
  playback().onError('Playback stalled');
  tick();
  assert.equal(state().notice, 'Playback stalled');
  assert.equal(state().phase, 'paused');
  assert.equal(playback(), undefined);
  assert.equal(sent.at(-1).type, 'stt_cancel');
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

test('a late interruption cannot reopen the microphone or replace a newer reply', () => {
  const { session, sent, receive, playback, monitor, state } = setup();
  session.open();
  session.setBargeIn(true);
  session.start(true);
  receive('tts_audio', { audio: 'first' });
  playback().onStart();
  const stale = monitor();
  assert.equal(typeof stale, 'function');
  session.pause();
  stale();
  assert.equal(state().phase, 'paused');
  session.setBargeIn(true);
  session.start(true);
  receive('tts_audio', { voice_turn: 'voice-2', audio: 'next' });
  playback().onStart();
  assert.equal(state().monitoring, true);
  const count = sent.length;
  stale();
  assert.equal(state().phase, 'speaking');
  assert.equal(sent.length, count);
  monitor()();
  assert.equal(sent.at(-1).voice_turn, 'voice-3');
});

test('a brief tap cannot interrupt but sustained speech stops monitoring after 120 ms', async () => {
  let sample = .1, tick, period, interruptions = 0, stopped = 0;
  const track = { getSettings: () => ({ echoCancellation: true }), stop() { stopped++; } };
  const api = compile('audio', {
    AudioContext: class {
      state = 'running';
      createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
      createAnalyser() {
        return { disconnect() {}, getFloatTimeDomainData(buf) { buf.fill(sample); } };
      }
    },
    navigator: { mediaDevices: { getUserMedia: async () => ({ getAudioTracks: () => [track] }) } },
    setInterval: (fn, ms) => { tick = fn; period = ms; }, clearInterval() {},
  });
  api.prepareAudio();
  api.monitorInterruption(() => {}, () => { interruptions++; }, assert.fail);
  await new Promise(resolve => setImmediate(resolve));
  tick(); tick();
  sample = 0; tick();
  sample = .1;
  tick(); tick(); tick();
  assert.equal(interruptions, 0);
  tick();
  assert.equal(4 * period, 120);
  assert.equal(interruptions, 1);
  assert.equal(stopped, 1);
});

test('bundled voice data uses a WAV source without a remote fallback', () => {
  let src;
  const api = compile('audio', {
    Audio: class {
      constructor(url) { src = url; }
      play() { return Promise.resolve(); }
      pause() {}
      removeAttribute() {}
    },
    setInterval: () => 1, clearInterval() {},
  });
  api.playBase64Audio('UklGRg==', {onStart() {}, onLevel() {}, onEnd() {}, onError: assert.fail});
  assert.equal(src, 'data:audio/wav;base64,UklGRg==');
  api.stopCurrentAudio();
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

function soundRig() {
  const sources = [];
  const param = {setValueAtTime(){}, linearRampToValueAtTime(){}, exponentialRampToValueAtTime(){}, setTargetAtTime(){}};
  const node = () => ({connect(){},disconnect(){this.disconnected = true;},gain:param});
  let resume;
  const ready = new Promise(resolve => {resume = resolve;});
  class Context {
    currentTime = 0;
    state = 'suspended';
    createGain = node;
    sampleRate = 24000;
    createBuffer(_,length){return {getChannelData:()=>new Float32Array(length)};}
    createBufferSource(){return Object.assign(this.createOscillator(),{type:'noise'});}
    createBiquadFilter(){return {...node(),frequency:param};}
    resume() {return ready.then(()=>{this.state = 'running';});}
    createOscillator(){
      const source = {...node(), frequency:param, start(t){this.startAt=t;}, stop(t=0){this.stopAt=t;}};
      sources.push(source);
      return source;
    }
  }
  const sfx = compile('sfx', {AudioContext:Context, performance:{now:()=>40}});
  return {sfx, sources, unlock:async()=>{resume();await new Promise(resolve=>setImmediate(resolve));}};
}

test('SFX first gesture plays after resume, rapid repeats coalesce and mute stops future notes', async()=>{
  const {sfx,sources,unlock} = soundRig();
  sfx.primeSfx();
  sfx.playCue('reward');
  assert.equal(sources.length,0);
  await unlock();
  assert.ok(sources.some(s=>s.startAt>0));
  const count=sources.length;
  sfx.playCue('reward');
  assert.equal(sources.length,count);
  sfx.setSfxMuted(true);
  assert.ok(sources.every(s=>s.stopAt===0 && s.disconnected));
  sfx.playCue('timer');
  assert.equal(sources.length,count);
});

test('quiet hours or zero volume cancel a pending cue even after re-enabling',async()=>{
  for(const mute of [s=>{s.setSfxVolume(0);s.setSfxVolume(.45);},s=>{s.setSfxMuted(true);s.setSfxMuted(false);}]){
    const {sfx,sources,unlock}=soundRig();
    sfx.playCue('pat');
    mute(sfx);
    await unlock();
    assert.equal(sources.length,0);
    sfx.playCue('pat');
    assert.ok(sources.length>0);
  }
});

test('interaction cues layer foley and tones, rate-limit repeats and stop on mute', async()=>{
  for(const cue of ['lift','land','open','pack','pat','poke','ball','sip','bite','read']){
    const {sfx,sources,unlock}=soundRig();
    sfx.playCue(cue);
    await unlock();
    assert.ok(sources.some(s=>s.type==='noise'),cue);
    assert.ok(sources.some(s=>s.type!=='noise'),cue);
    assert.ok(sources.every(s=>s.startAt>=0&&s.stopAt>s.startAt&&s.stopAt<1),cue);
    const n=sources.length;
    sfx.playCue(cue);
    assert.equal(n,sources.length);
    sfx.setSfxVolume(0);
    assert.ok(sources.every(s=>s.disconnected&&s.stopAt===0));
    sfx.playCue('timer');
    assert.equal(n,sources.length);
  }
});
