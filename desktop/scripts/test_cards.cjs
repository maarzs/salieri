const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
function load(name) {
  const file = path.join(__dirname, '../src/utils', name + '.ts');
  const {outputText} = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  });
  const exports = {};
  new Function('exports',outputText)(exports);
  return exports;
}

const {parseCard,serializeCard}=load('cards'),{writeCardPng,readCardPng}=load('cardPng');
const png=fs.readFileSync(path.join(__dirname,'../src/assets/mascots/female/portrait.png'));
const v2={spec:'chara_card_v2',spec_version:'2.0',data:{
  name:'Salieri',personality:'calm',description:'host',first_mes:'Hi {{user}}',
  mes_example:'<START>',alternate_greetings:['yo {{user}}'],
  system_prompt:'secret',post_history_instructions:'secret',unknown:'strip',
  extensions:{salieri:{traits:{wit:70},reactions:{feed:['Thanks!']}}}
}};

test('V2 fields round trip without external instructions or unknown properties',()=>{
  const card=parseCard(JSON.stringify(v2),'female');
  for(const key of ['name','personality','description','first_mes','mes_example','alternate_greetings'])
    assert.deepEqual(card[key],v2.data[key]);
  assert.equal(card.traits.wit,70);
  assert.deepEqual(card.reactions.feed,['Thanks!']);
  const json=serializeCard(card);
  assert.ok(!json.includes('secret'));
  const data=JSON.parse(json).data;
  assert.equal(data.unknown,undefined);
  assert.equal(data.system_prompt,'');
  assert.equal(data.post_history_instructions,'');
  assert.deepEqual(parseCard(json,'male'),card);
});

test('legacy flat card imports and validation',()=>{
  const card=parseCard(JSON.stringify({name:'Old',personality:'p'}),'male');
  assert.equal(card.name,'Old');
  assert.equal(card.avatar,'male');
  assert.throws(()=>parseCard(JSON.stringify({name:'',personality:'p'}),'male'));
  assert.throws(()=>parseCard('{oops','male'));
  assert.throws(()=>parseCard(JSON.stringify({name:'x'.repeat(49),personality:'p'}),'male'));
  assert.throws(()=>parseCard(JSON.stringify({name:'bad',description:'  '}),'male'));
});

test('renderLine substitutes only simple placeholders',()=>{
  const {renderLine}=load('cards');
  assert.equal(renderLine('{{char}} greets {{user}}','Salieri'),'Salieri greets you');
});

test('PNG tEXt chara round-trips Unicode and replaces metadata',()=>{
  const data=JSON.stringify({name:'Салиери ✨'});
  const out=writeCardPng(png,data);
  assert.ok(out instanceof Uint8Array);
  assert.equal(readCardPng(out),data);
  const data2=JSON.stringify({name:'New'});
  const out2=writeCardPng(out,data2);
  assert.equal(readCardPng(out2),data2);
  assert.equal(Buffer.from(out2).indexOf(Buffer.from(data).toString('base64')),-1);
  assert.throws(()=>readCardPng(out.subarray(0,out.length-10)));
  assert.throws(()=>readCardPng(new Uint8Array([0,1,2])));
  const corrupt=out.slice();
  corrupt[corrupt.length-16]^=1;
  assert.throws(()=>readCardPng(corrupt));
});
