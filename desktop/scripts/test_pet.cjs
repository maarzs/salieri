const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(name) {
  const file = path.join(__dirname, '../src/utils', name + '.ts');
  const {outputText} = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  });
  const exports = {};
  new Function('exports','require',outputText)(exports,id=>{
    assert.equal(id,'./pet');
    return load('pet');
  });
  return exports;
}

const {walkSample}=load('stride');
test('walking follows travel distance across both directions and DPI settings',()=>{
  const left=walkSample(-145,0,.5,1);
  assert.equal(left.direction,-1);
  assert.deepEqual({...left,direction:1},walkSample(145,0,.5,1));
  assert.deepEqual(left,walkSample(-290,0,.5,2));
  assert.deepEqual(left,walkSample(-290,0,.5,1,368));
  assert.deepEqual(left,walkSample(-290,0,.25,1));
  assert.ok(Math.abs(left.stride)>.5);
  const quarter=walkSample(-184*.32,0,.25,1);
  assert.ok(Math.abs(quarter.stride+1)<1e-8);
  for(const t of [-1,0,1,3,NaN]) assert.deepEqual(walkSample(-145,0,t,1),{direction:-1,stride:0,passing:0});
});
const {act,restorePet} = load('pet');
const {parsePetCommand: parse} = load('petCommands');
const now = 1750000000000;
test('desktop action bridge accepts only specific local controls and bounded arguments',()=>{
  const {decodeDesktop}=load('desktopAction');
  const run=(action,params={})=>decodeDesktop({type:'desktop_action',action,...params},now);
  assert.deepEqual(run('feed_coffee'),{pet:parse('drink coffee')});
  assert.deepEqual(run('wear_ears'),{pet:parse('wear cat ears')});
  assert.deepEqual(run('open_garden'),{pet:'Garden'});
  assert.deepEqual(run('start_focus',{minutes:20}),{focus:{kind:'start',minutes:20}});
  assert.deepEqual(run('focus_status'),{focus:{kind:'status'}});
  assert.equal(run('start_focus',{minutes:180.1}),null);
  assert.equal(run('add_checkin',{topic:'Tea',due:now}),null);
  assert.equal(run('add_checkin',{topic:'Tea',due:now+60000}).checkin.topic,'Tea');
  for(const id of ['delete_history','reward','buy','read_clipboard','settings_update','__proto__'])
    assert.equal(run(id),null);
});
const fresh = () => restorePet(null,now);
const update = (pet,action) => act(pet,action,now,false).pet;

test('malformed and zero-value saves cannot corrupt balances or equip unowned items',()=>{
  assert.deepEqual(restorePet('{oops',now),fresh());
  const p = restorePet(JSON.stringify({...fresh(),energy:0,stars:0,fullness:0,mode:'invalid',
    outfit:{head:'crown',pin:'ears'},stock:{tea:-7}}),now);
  assert.equal(p.energy+p.fullness+p.stars+p.stock.tea,0);
  assert.equal(p.mode,'companion');
  assert.deepEqual(p.outfit,{});
  assert.deepEqual(update(p,{type:'buy',item:'tea'}),p);
});

test('a treat discovers the right favorite and cannot be used twice',()=>{
  let p = update(fresh(),{type:'feed',item:'coffee'});
  assert.deepEqual(p.favorites,[]);
  const tea = {type:'feed',item:'tea'};
  for(let i=0;i<3;i++) p=update(p,tea);
  assert.equal(p.stock.tea,0);
  assert.deepEqual(p.favorites,['tea']);
  assert.deepEqual(update(p,tea),p);
  assert.deepEqual(act(fresh(),{type:'feed',item:'coffee'},now,true).pet.favorites,['coffee']);
  assert.deepEqual(update(p,{type:'play',activity:'cake'}),p);
});

test('a pack can change the favorite without changing the avatar',()=>{
  const p=fresh();
  const feed=item=>act(p,{type:'feed',item},now,false,'coffee').pet;
  assert.deepEqual(feed('coffee').favorites,['coffee']);
  assert.deepEqual(feed('tea').favorites,[]);
  assert.ok(feed('coffee').bond > feed('tea').bond);
});

test('language and persona change the reply without affecting care or rewards',()=>{
  const p=fresh();
  const actions=['tea','coffee','cake','berry'].map(item=>({type:'feed',item}))
    .concat(['pat','poke','ball','read','nap','wave','music'].map(activity=>({type:'play',activity})));
  for(const action of actions){
    const messages=new Set();
    for(const male of [false,true]){
      const english=act(p,action,now,male,'cake','en');
      const local=act(p,action,now,male,'cake','id');
      assert.deepEqual(english,act(p,action,now,male,'cake'));
      assert.deepEqual(english.pet,local.pet);
      assert.equal(local.activity,action.item??action.activity);
      assert.ok(english.message && local.message);
      if(action.item==='cake'){
        assert.match(local.message,/Favoritku/);
        assert.deepEqual(local.pet.favorites,['cake']);
        assert.equal(local.pet.bond,9);
      }
      messages.add(english.message);
      messages.add(local.message);
    }
    assert.equal(messages.size,4,JSON.stringify(action));
  }
  assert.match(act(p,{type:'play',activity:'poke'},now,false,'tea','id').message,/Uji/);
  assert.match(act(p,{type:'play',activity:'music'},now,true,'tea','id').message,/aba-abaku/);
  assert.deepEqual(p,fresh());
});

test('outfit slots coexist, replace, clear and survive restart',()=>{
  let p = fresh();
  const wear = item => {p=update(p,{type:'wear',item});};
  wear('crown');
  assert.deepEqual(p.outfit,{});
  wear('ears');
  wear('flower');
  assert.deepEqual(p.outfit,{head:'ears',pin:'flower'});
  p=update(p,{type:'buy',item:'crown'});
  const balance=p.stars;
  assert.equal(update(p,{type:'buy',item:'crown'}).stars,balance);
  wear('crown');
  assert.deepEqual(p.outfit,{head:'crown',pin:'flower'});
  assert.deepEqual(restorePet(JSON.stringify(p),now),p);
  assert.deepEqual(update(p,{type:'remove',item:'flower'}).outfit,{head:'crown'});
  assert.deepEqual(update(p,{type:'clear'}).outfit,{});
});

test('productivity awards are idempotent, play cooldown only limits rewards and absence keeps bond',()=>{
  const reward={type:'reward',id:'task-7',stars:5};
  const p=update(update(fresh(),reward),reward);
  assert.equal(p.stars,35);
  const q=update(p,{type:'play',activity:'ball'});
  const again=act(q,{type:'play',activity:'pat'},now+20,false);
  assert.equal(again.activity,'pat');
  assert.equal(again.pet.stars,36);
  const later=restorePet(JSON.stringify(q),now+30*86400000);
  assert.equal(later.bond,q.bond);
  assert.equal(later.energy,100);
  assert.equal(later.fullness,0);
});

test('direct pet requests work without consuming unrelated chat, reminder or sleep commands',()=>{
  assert.deepEqual(parse('Salieri, please have some coffee!'),{type:'feed',item:'coffee'});
  assert.deepEqual(parse('Give Salieri a strawberry'),{type:'feed',item:'berry'});
  assert.deepEqual(parse('Wear cat ears'),{type:'wear',item:'ears'});
  assert.deepEqual(parse('headpat'),{type:'play',activity:'pat'});
  assert.equal(parse('open companion'),'open');
  for(const text of ['pet adoption','remind me to drink tea','make a coffee timer','play music','read me a story',
    'clear everything','sleep','go to sleep','feed me cake','have some tea?','poke and play ball','what is tea?'])
    assert.equal(parse(text),null,text);
});

test('room placement swaps existing pieces and safely restores sparse layouts',()=>{
  const {restoreHome,arrange}=load('home');
  const initial=restoreHome(null);
  assert.equal(initial.perch || initial.wander,false);
  const swapped=arrange(initial.layout,'radio',0);
  assert.equal(swapped[0],'radio');
  assert.equal(swapped[3],'lamp');
  assert.equal(initial.layout[0],'lamp');
  const sparse=arrange(swapped,null,3);
  assert.deepEqual(restoreHome(JSON.stringify({layout:sparse})).layout,sparse);
  assert.equal(arrange(sparse,'lamp',3)[3],'lamp');
  assert.deepEqual(restoreHome('{"layout":["desk","desk",null,null,null,null],"perch":"true"}'),initial);
  assert.deepEqual(restoreHome('{bad'),initial);
});

test('journal deduplicates each day, awards on repeats, and keeps stickers past its 60-entry cap',()=>{
  const {restoreJournal,remember}=load('moments');
  let state=restoreJournal(null);
  for (let i=0;i<3;i++) state=remember(state,'pat',now+i,false);
  assert.equal(state.entries.length,1);
  assert.equal(state.stickers.pat,'Soft Paws');
  assert.equal(state.counts.pat,3);
  for (let d=1;d<=75;d++) state=remember(state,'focus',now+d*86400000,true);
  assert.equal(state.entries.length,60);
  assert.deepEqual(restoreJournal(JSON.stringify(state)),state);
  assert.deepEqual(restoreJournal(JSON.stringify({entries:[null,{kind:'pat',day:'2026-02-31',line:'X'}],
    stickers:{pat:'fake'},counts:{pat:-1}})),restoreJournal(null));
});

test('secrets require a burst of matching taps, and reset after discovery',()=>{
  const sequence=load('home').secrets();
  assert.equal(sequence('sneeze',1),false);
  assert.equal(sequence('sneeze',2),false);
  assert.equal(sequence('sneeze',3000),false);
  assert.equal(sequence('comet',3100),false);
  assert.equal(sequence('comet',3200),false);
  assert.equal(sequence('comet',3300),true);
  assert.equal(sequence('comet',3400),false);
});

test('strokes need a reversal on the head and a carried character settles after release',()=>{
  const {strokeTracker,carrySpring}=load('gestures');
  const stroke=strokeTracker();
  assert.equal(stroke.sample(.1,.4,0),false);
  assert.equal(stroke.sample(.6,.4,50),false);
  assert.equal(stroke.sample(.2,.4,90),true);
  for (const x of [.5,.1,.9]) assert.equal(stroke.sample(x,.5,150),false);
  assert.equal(stroke.sample(.6,1.2,1400),false);
  const spring=carrySpring();
  let angle=0;
  for(let i=0;i<=600;i+=16) angle=spring(i,2200,true);
  assert.ok(angle>.1 && angle<=.2);
  for(let i=620;i<2500;i+=16) angle=spring(i,0,false);
  assert.ok(Math.abs(angle)<.001);
});

test('window ledges and walks stay inside scaled, negative-coordinate monitors',()=>{
  const {destination}=load('roam');
  const bounds={x:-570,y:0,w:570,h:606,left:-1920,top:0,width:1920,height:1080,ledge:[-1600,580,-900]};
  assert.deepEqual(destination(bounds,'perch',390,1.5),{x:-1252,y:190,window:true});
  assert.deepEqual(destination({...bounds,ledge:[-1800,0,-100]},'perch',390,1.5),{x:-787,y:474,window:false});
  assert.equal(destination({...bounds,x:-1920},'walk',390,1.5).x,-1702);
  assert.deepEqual(destination({...bounds,cursor:[-1060,530]},'closer',390,1.5),
    {x:-1216,y:249,window:false});
  assert.deepEqual(destination({...bounds,cursor:[420,1200]},'closer',390,1.5),
    {x:-570,y:474,window:false});
  assert.equal(destination({...bounds,x:-1750},'away',390,1.5).x,-1920);
  assert.equal(destination({...bounds,ledge:[0,580,1000]},'perch',390,1.5).window,false);
});

test('direct desktop requests stay local without swallowing planning or general chat',()=>{
  assert.equal(parse('Could you show me your room?'),'Room');
  assert.equal(parse('open your sticker book'),'Stickers');
  assert.equal(parse('Please show our diary!'),'Diary');
  assert.equal(parse('Can you walk around my desktop?'),'walk');
  assert.equal(parse('sit on this window'),'perch');
  for (const text of ['Remind me to go for a walk','What is a diary?','plan a walk around the city','work with me on a story']) assert.equal(parse(text),null);
});

test('offline text tools keep paragraphs, lists, code and deliberate line breaks',()=>{
  const {cleanText,unwrapText,wordCount}=load('clipboardText');
  assert.equal(cleanText('  a   \r\n\r\n\r\n  b \t'),'  a\n\n  b');
  assert.equal(unwrapText('One\ntwo\n\n# Title\n- a\n- b\n\nthree  \nfour'),
    'One two\n\n# Title\n- a\n- b\n\nthree\nfour');
  const code='~~~js\n  a;\n  b;\n~~~';
  assert.equal(unwrapText(code),code);
  assert.equal(wordCount('Satu dua tiga. A café!'),5);
});

test('local focus commands are distinct from timers and ordinary chat',()=>{
  const {focusCommand:parse}=load('focusCommand');
  for(const [text,minutes] of [
    ['focus for 15 minutes',15],['Salieri, could you please study with me for 25 minutes?',25],
    ['focus together for 20 min',20],['work with me',25],["let’s focus for half an hour",30],
    ['start a 12-minute focus session',12],['begin a 7 minute pomodoro',7],
    ['mulai fokus 30 menit',30],['fokus selama 10 menit',10],['Pomodoro',25],['focus for 3h',180],
  ])assert.deepEqual(parse(text),{kind:'start',minutes},text);
  for(const [text,kind] of [
    ['Pause focus!','pause'],['resume my focus timer','resume'],['stop focus','stop'],
    ['how much focus time is left?','status'],['berapa sisa waktu fokus?','status'],
    ['jeda fokus','pause'],['lanjutkan fokus','resume'],['akhiri sesi fokus','stop'],
    ['focus for 181m','range'],['focus for 0m','range']
  ])assert.deepEqual(parse(text),{kind},text);
  for(const text of ['start a timer','pause timer','cancel timer','how much time is left?',
    "don't pause focus",'what if I stop focus?','how do I focus','"focus for 15 minutes"',
    'work with me on a story','focus on the second sentence','remind me to focus for 10 minutes'])
    assert.equal(parse(text),null,text);
});

test('soundscapes are deterministic, level matched and continuous at loop boundaries',()=>{
  const {ambience}=load('ambience');
  assert.equal(ambience('rain',22050,NaN,713).length,0);
  const rms=a=>Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length);
  for(const scene of ['rain','shore','fire']){
    const data=ambience(scene,22050,18,713);
    assert.equal(data.length,22050*18);
    assert.deepEqual(data,ambience(scene,22050,18,713));
    assert.ok(data.every(v=>Math.abs(v)<=.5));
    assert.ok(Math.abs(rms(data)-.07)<.002,scene);
    assert.ok(rms(data.slice(-1000))>.012 && rms(data.slice(0,1000))>.012,scene);
    assert.ok(Math.abs(data[0]-data.at(-1))<.25,scene);
  }
});

test('window garden credits water once per date and each new focus block once',()=>{
  const {restoreGarden,tendGarden}=load('garden');
  const initial=restoreGarden(null,500);
  const plant=tendGarden(initial,{type:'plant',seed:'daisy'});
  assert.equal(plant.seed,'daisy');
  const water={type:'water',day:'2026-12-28'};
  const watered=tendGarden(plant,water);
  assert.equal(watered.growth,1);
  assert.equal(tendGarden(watered,water),watered);
  assert.equal(tendGarden(watered,{type:'focus',end:500}),watered);
  assert.equal(tendGarden(watered,{type:'plant',seed:'tulip'}),watered);
  const focus=end=>({type:'focus',end});
  const bloom=tendGarden(tendGarden(watered,focus(1000)),focus(2000));
  assert.equal(bloom.growth,3);
  const later=tendGarden(bloom,focus(2500));
  const picked=tendGarden(restoreGarden(JSON.stringify(later)),{type:'pick'});
  assert.equal(picked.growth,0);
  assert.equal(picked.blooms.daisy,1);
  assert.equal(tendGarden(picked,focus(2500)),picked);
  assert.equal(tendGarden(picked,water),picked);
  assert.equal(tendGarden(picked,{type:'water',day:'2026-12-29'}).growth,1);
});

test('garden storage rejects bad dates, forged counts and unknown seeds',()=>{
  const {restoreGarden,tendGarden}=load('garden');
  assert.deepEqual(restoreGarden('{"seed":"nope"}'),restoreGarden(null));
  const g=restoreGarden('{"seed":"tulip","growth":-1,"blooms":{"daisy":-1},"watered":"2026-02-30"}');
  assert.equal(g.watered,'');
  assert.equal(g.blooms.daisy,0);
  assert.equal(tendGarden(g,{type:'water',day:'2026-02-29'}),g);
  assert.equal(tendGarden(g,{type:'pick'}),g);
});

test('garden and postcard requests stay local without intercepting normal chat',()=>{
  for (const query of ['open my garden','Could you show me our window garden?', 'buka kebun!'])
    assert.equal(parse(query),'Garden',query);
  for (const query of ['make a postcard','Salieri, please create a postcard.', 'buat kartu pos'])
    assert.equal(parse(query),'Postcard',query);
  for (const query of ['What should I plant in my garden?', 'show me the garden center nearby', 'make a postcard for my friend in French', 'buat kartu pos untuk ibu', 'remind me to water the garden'])
    assert.equal(parse(query),null,query);
});
