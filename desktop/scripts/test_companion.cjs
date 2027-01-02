const test=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const path=require('node:path');
const {File}=require('node:buffer');
const {unzipSync}=require('fflate');

function load(name){
  const source=fs.readFileSync(path.join(__dirname,'../src/utils/',name+'.ts'),'utf8');
  const {outputText}=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
  const result={};
  new Function('exports','require',outputText)(result,require);
  return result;
}
const {advanceLife,createLife,focusGesture,workBreak}=load('companionLife');
const {parseCheckIn,readCheckIns,milestone,isCheckInRequest}=load('checkIns');
const {validatePocket,packPocket}=load('pocketFiles');
const start=new Date(2026,11,31,20,30).getTime();

test('focus gestures follow elapsed work once, without catching up or interrupting the finish',()=>{
  const slot=8*60000;
  assert.equal(focusGesture(slot-3000,slot+7000,slot),'stretch');
  assert.equal(focusGesture(slot*2-500,slot*2,slot),'coffee');
  assert.equal(focusGesture(slot,slot+5000,slot),undefined);
  assert.equal(focusGesture(0,slot*2,slot),undefined);
  assert.equal(focusGesture(slot-3000,slot,20000),undefined);
  assert.equal(focusGesture(slot+3000,slot,slot),undefined);
});

test('English and Indonesian check-ins roll over the year and keep names',()=>{
  for(const [s,h] of [
    ['ask me tomorrow at 6 pm about my exam',18],
    ['Check in with me about my exam tomorrow!',17],
    ['Tanya aku besok jam 17 tentang my exam',17],
    ['follow up with me tomorrow at 12 am about my exam',0],
  ]){
    const item=parseCheckIn(s,start);
    assert.ok(item,s);
    assert.equal(item.topic,'my exam');
    assert.equal(item.due,new Date(2027,0,1,h).getTime());
  }
  assert.equal(parseCheckIn('ask me in 5 minutes about Kyoto',start).due,start+300000);
  assert.equal(parseCheckIn('check in with me about Kyoto in 1 hour',start).topic,'Kyoto');
});

test('check-in times round-trip common clock punctuation and midnight',()=>{
  for(const [text,h,m] of [
    ['Please ask me about my exam tomorrow at 12 a.m.',0,0],
    ['ask me tomorrow at 12:05 p.m. about my exam',12,5],
    ['Tolong tanyakan aku soal my exam besok jam 18.15',18,15]
  ]){
    const item=parseCheckIn(text,start);
    assert.ok(isCheckInRequest(text));
    assert.equal(item?.topic,'my exam');
    assert.equal(item?.due,new Date(2027,0,1,h,m).getTime());
  }
});

test('both orders of a malformed local check-in are recognized without scheduling',()=>{
  for(const text of ['ask me about my test tomorrow at 31:00','please follow up with me tomorrow at 12:67 pm about my test',
    'check in with me about my test in 0 hours','tolong tanya aku lagi soal ujian besok jam 25.00',
    'ask me tomorrow at 9:05pm later about my exam','ask me about my exam in -5 minutes']){
    assert.equal(parseCheckIn(text,start),null,text);
    assert.ok(isCheckInRequest(text),text);
  }
  for(const text of ['ask me about my hobbies','ask me about coding in Rust','remind me tomorrow about dinner'])
    assert.equal(isCheckInRequest(text),false,text);
});

test('leave ordinary reminders and conditional requests alone',()=>{
  for(const s of ['remind me tomorrow at 3 pm about lunch','What if you ask me tomorrow about lunch?',
    'ask me tomorrow at 13 pm about school','ask me in 0 minutes about school',
    'ask me about the news','ask me tomorrowish about my exam','tanya aku besok jam 29 tentang musik','ask me tomorrow about '+ 'x'.repeat(141)])
    assert.equal(parseCheckIn(s,start),null,s);
  assert.equal(milestone('I have a job interview tomorrow.'),'my job interview');
  assert.equal(milestone('Besok aku ada ujian'),'ujian');
  for(const s of ['I missed my exam yesterday','Do I have a job interview tomorrow?', 'I have a job interview tomorrow if it is sunny'])
    assert.equal(milestone(s),'');
});

test('recovery rejects corrupt, stale and duplicate entries and caps the list',()=>{
  const item=parseCheckIn('ask me tomorrow about my test',start);
  assert.deepEqual(readCheckIns('bad input',start),[]);
  assert.deepEqual(readCheckIns(JSON.stringify([null,item,item,{...item,id:'old',due:start-86400000*10}]),start),[item]);
  const many=Array.from({length:20},(_,k)=>({...item,id:String(k),topic:String(k)}));
  assert.equal(readCheckIns(JSON.stringify(many),start).length,8);
});

test('idle actions adapt to attention without interrupting work or repeating',()=>{
  for(const male of [false,true]){
    let state=createLife(start,male);
    const seen=new Set();
    for(let step=1;step<400;step++){
      const now=start+step*5000;
      const focus=step%7===0,busy=step%4===0;
      const {life,act}=advanceLife(state,{now,male,energy:step%101,bond:50,busy,focus,near:step%3===0});
      for(const key of ['energy','boredom','curiosity','affection','concentration','mischief']){
        assert.ok(life[key]>=0 && life[key]<=100,key);
      }
      if(focus||busy)assert.equal(act,undefined);
      if(act){
        assert.ok(now-state.lastActAt>=40000);
        assert.notEqual(act,state.lastAct);
        seen.add(act);
      }
      state=life;
    }
    assert.ok(seen.size>=4,[...seen].join(','));
  }
});

function sampleIdles(male,hour){
  const origin=Date.UTC(2026,0,15,hour);
  let state=createLife(origin,male);
  const acts=[];
  for(let step=1;step<=56;step++){
    const now=origin+step*53000;
    const input={now,male,hour,energy:[82,55,68,36,74][step%5],bond:50,
      near:step%3===0,busy:false,focus:false};
    for(const guard of ['busy','focus']){
      assert.equal(advanceLife(state,{...input,[guard]:true}).act,undefined,
        `${guard} at hour ${hour}`);
    }
    const {life,act}=advanceLife(state,input);
    if(act){
      assert.notEqual(act,acts[acts.length-1],`repeated idle at hour ${hour}`);
      assert.ok(now-state.lastActAt>=40000,`early idle at hour ${hour}`);
      assert.equal(advanceLife(life,{...input,now:now+39999}).act,undefined,
        `cooldown at hour ${hour}`);
      acts.push(act);
    }
    state=life;
  }
  assert.ok(acts.length>=8,`too few idles for ${male ? 'conductor' : 'scientist'} at hour ${hour}`);
  return acts;
}

test('daytime idles mix character signatures with grooming and existing acts',()=>{
  for(const male of [false,true]){
    const signature=male?'music':'coffee';
    const seen=new Set();
    for(const hour of [6,12,21]){
      const acts=sampleIdles(male,hour);
      assert.ok(acts.includes(signature),`${signature} missing at hour ${hour}: ${acts.join(',')}`);
      const signaturePair=male ? ['music','proud'] : ['coffee','read'];
      assert.ok(acts.includes(signaturePair[1]),signaturePair[1]);
      assert.ok(acts.filter(a=>signaturePair.includes(a)).length>acts.length/3,'signature acts should be common');
      for(const act of acts)seen.add(act);
    }
    assert.ok(seen.has('groom'),`${signature} character never grooms`);
    assert.ok(seen.size>=4,[...seen].join(','));
    if(male)assert.ok(!seen.has('coffee'),'coffee is the scientist’s signature');
    else assert.ok(!seen.has('music'),'music is the conductor’s signature');
  }
});

test('night idles favor sleepy moments without coffee, ball or music',()=>{
  for(const male of [false,true]){
    for(const hour of [22,23,0,5]){
      const acts=sampleIdles(male,hour);
      const label=`${male ? 'conductor' : 'scientist'} at hour ${hour}: ${acts.join(',')}`;
      assert.ok(!acts.some(a=>['ball','music','coffee'].includes(a)),label);
      assert.equal(workBreak(male,hour),'stretch');
      assert.ok(acts.includes('yawn')&&acts.includes('nap'),label);
      assert.ok(acts.filter(act=>act==='yawn'||act==='nap').length>acts.length/2,label);
    }
  }
});

test('daytime focus breaks have a signature and do not alter the focus timer',()=>{
  for(const hour of [6,12,21]){
    assert.equal(workBreak(false,hour),'coffee');
    assert.equal(workBreak(true,hour),'groom');
  }
});

test('pat and poke affect the next interaction even while quiet',()=>{
  const life=createLife(start,false);
  const input={male:false,energy:56,bond:15,near:true,busy:true,focus:false,now:start+400};
  const pat=advanceLife(life,{...input,event:'pat'});
  const poke=advanceLife(life,{...input,event:'poke'});
  assert.equal(pat.act,undefined);
  assert.ok(pat.life.affection>poke.life.affection);
  assert.ok(poke.life.mischief>pat.life.mischief);
});

test('Pocket refuses paths, reserved names and oversized batches',()=>{
  for(const name of ['..','../x','abc\\foo','NUL.txt','COM1.txt.exe','__proto__','a:foo','bad.'])
    assert.ok(validatePocket([new File(['sample'],name)]),name);
  assert.ok(validatePocket([{name:'archive',size:33*1024*1024}]));
  assert.ok(validatePocket(Array.from({length:13},()=>new File([],'t'))));
});

test('archive retains case collisions, existing suffixes and unicode',async()=>{
  const names=['photo.jpg','Photo.jpg','photo (1).jpg','bunga🌸.jpg'];
  const zip=await packPocket(names.map((name,i)=>new File([String(i)],name)));
  const files=unzipSync(new Uint8Array(await zip.arrayBuffer()));
  assert.equal(new Set(Object.keys(files).map(s=>s.toLowerCase())).size,4);
  assert.deepEqual(Object.values(files).map(x=>Buffer.from(x).toString()).sort(),['0','1','2','3']);
});
