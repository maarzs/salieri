const test=require('node:test');
const assert=require('node:assert/strict');
require('./phrasing.js');
const plan=globalThis.planChatter;
const options={seed:327,speed:7,mood:'curious',variation:.75};
test('same settings reproduce a take, different seeds vary it',()=>{
  const input='Apa kabar, Maestro?';
  assert.deepEqual(plan(input,options),plan(input,options));
  assert.notDeepEqual(plan(input,options),plan(input,{...options,seed:24}));
  assert.deepEqual(plan('  ',options),[]);
});
test('a question inside the line has its own inflection and pause',()=>{
  const [first,second]=plan('Hey?! Yes.',options);
  assert(first.bend>0);
  assert(second.bend<0);
  assert(second.at-first.duration>.23);
});
test('short reactions and long lines stay finite and bounded',()=>{
  for(const delivery of [undefined,'scientist','conductor'])
  for(const speed of [3,8,12])for(const line of ['☕','Hi','Wait... huh?', 'A! '.repeat(90),'Halo, apa kabar?']){
    const list=plan(line,{...options,speed,delivery});
    assert(list.length>=1&&list.length<=60);
    let last=-1,end=0;
    for (const e of list){
      assert.notEqual(e.unit,last);
      assert(Number.isInteger(e.unit)&&e.unit>=0&&e.unit<10);
      assert(e.at>=end-1e-7&&e.duration>0&&e.gain>0&&e.gain<=1);
      assert([e.bend,e.accent].every(Number.isFinite));
      last=e.unit; end=e.at+e.duration;
    }
    assert(end<=7.00001);
  }
});

test('same seed and words keep the syllables while each character phrases them differently',()=>{
  const take=delivery=>plan('One more? One more.',{...options,delivery,variation:0});
  const quiet=take('scientist'),proud=take('conductor');
  assert.equal(quiet.length,8);
  assert.deepEqual(quiet.map(e=>e.unit),proud.map(e=>e.unit));
  for(const start of [0,4]){
    const end=start+3;
    assert(quiet[end].gain<quiet[start].gain);
    assert(proud[start].gain>proud[start+1].gain);
    assert(proud[end].duration>proud[start+1].duration);
    assert(proud[start].accent>quiet[start].accent);
  }
  for(const take of [quiet,proud]){
    assert(take[3].bend>0 && take[7].bend<0);
    assert(take[4].at-take[3].at-take[3].duration>.23);
  }
});

test('switching avatars during a call matches the corresponding preview and mouth timings',()=>{
  // Exercise the actual packet handler, with no browser, mic or model.
  const {outputFiles}=require('esbuild').buildSync({
    absWorkingDir:__dirname,entryPoints:['../src/utils/puff.ts'],
    bundle:true,format:'cjs',platform:'node',write:false,
  });
  const mod={exports:{}};
  new Function('module',outputFiles[0].text)(mod);
  const {resolveChatter}=mod.exports;
  const packet=(type,male)=>{
    const frame={type,puff:{male,text:'Again? Very well.'}};
    resolveChatter(frame);
    const bytes=Buffer.from(frame.audio,'base64');
    assert.equal(bytes.toString('ascii',0,4),'RIFF');
    const durationMs=(bytes.length-44)*1000/bytes.readUInt32LE(28);
    assert(frame.timings.length>1);
    let end=0;
    for(const [start,stop,shape] of frame.timings){
      assert(start>=end && stop>start && stop<=durationMs);
      assert(['open','round','wide'].includes(shape));
      end=stop;
    }
    return frame.audio;
  };
  const a=packet('tts_audio',false), b=packet('tts_audio',true);
  assert(a!==b);
  assert(a===packet('voice_tools',false));
  assert(b===packet('voice_tools',true));
  assert(a===packet('tts_audio',false));
});
