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
  new Function('exports',outputText)(exports);
  return exports;
}

const {act,restorePet} = load('pet');
const {parsePetCommand: parse} = load('petCommands');
const now = 1750000000000;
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
