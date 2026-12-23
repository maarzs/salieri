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

const {act,restorePet}=load('pet');
const now = 1750000000000;
const fresh = () => restorePet(null,now);
const run = (pet,action) => act(pet,action,now,false);
const update = (pet,action) => run(pet,action).pet;

function owned() {
  let pet = fresh();
  pet = update(pet,{type:'wear',item:'ears'});
  pet = update(pet,{type:'wear',item:'flower'});
  assert.ok(pet.owned.includes('ears'));
  assert.ok(pet.owned.includes('flower'));
  return pet;
}

test('named looks round-trip through save, load, and forget',()=>{
  let pet = owned();
  pet = update(pet,{type:'clear'});
  pet = update(pet,{type:'wear',item:'ears'});
  pet = update(pet,{type:'wear',item:'flower'});

  const saved = run(pet,{type:'saveLook',slot:1,name:'Ears + Flower'});
  assert.equal(typeof saved.message,'string');
  assert.deepEqual(saved.pet.looks[1].name,'Ears + Flower');
  assert.deepEqual(saved.pet.looks[1].outfit,pet.outfit);

  pet = update(saved.pet,{type:'clear'});
  assert.deepEqual(pet.outfit,{});
  pet = update(pet,{type:'loadLook',slot:1});
  assert.deepEqual(pet.outfit,{head:'ears',pin:'flower'});

  const restored = restorePet(JSON.stringify(pet),now);
  assert.deepEqual(restored.looks[1],{
    name:'Ears + Flower',
    outfit:{head:'ears',pin:'flower'},
  });

  pet = update(pet,{type:'clear'});
  pet = update(pet,{type:'forgetLook',slot:1});
  assert.equal(pet.looks[1],null);
});

test('saving a look does not buy or unlock anything',()=>{
  let pet = owned();
  const before = {owned:[...pet.owned],stars:pet.stars,stock:{...pet.stock}};
  const result = run(pet,{type:'saveLook',slot:0,name:'Owned'});
  assert.equal(result.pet.stars,before.stars);
  assert.deepEqual(result.pet.owned,before.owned);
  assert.deepEqual(result.pet.stock,before.stock);
  assert.deepEqual(result.pet.looks[0].outfit,pet.outfit);
});

test('restoring an earlier saved version preserves named looks',()=>{
  let pet = owned();
  pet = update(pet,{type:'saveLook',slot:2,name:'First'});
  const version = JSON.stringify(pet);

  pet = update(pet,{type:'clear'});
  pet = update(pet,{type:'saveLook',slot:2,name:'Second'});
  assert.equal(pet.looks[2].name,'Second');

  const restored = restorePet(version,now);
  assert.equal(restored.looks[2].name,'First');
  assert.deepEqual(restored.looks[2].outfit,{head:'ears',pin:'flower'});
});

test('looks exclude unowned and incompatible items when persisted or loaded',()=>{
  const base = fresh();
  const raw = JSON.stringify({
    ...base,
    outfit:{},
    looks:[
      {name:'Unowned',outfit:{head:'crown',pin:'glasses'}},
      {name:'Mixed',outfit:{head:'ears',pin:'bow'}},
      null,
    ],
  });
  const pet = restorePet(raw,now);
  assert.deepEqual(pet.looks[0].outfit,{});
  assert.deepEqual(pet.looks[1].outfit,{head:'ears'});
  assert.equal(pet.looks[2],null);
});

test('invalid look slots are safe and do not mutate the pet',()=>{
  let pet = owned();
  pet = update(pet,{type:'saveLook',slot:0,name:'Valid'});
  for (const slot of [-1,3,1.5,Number.NaN]) {
    const saved = run(pet,{type:'saveLook',slot,name:'Bad'});
    assert.deepEqual(saved.pet,pet);
    assert.equal(typeof saved.message,'string');
    const loaded = run(pet,{type:'loadLook',slot});
    assert.deepEqual(loaded.pet,pet);
    const forgotten = run(pet,{type:'forgetLook',slot});
    assert.deepEqual(forgotten.pet,pet);
  }
  assert.equal(pet.looks[0].name,'Valid');
});
