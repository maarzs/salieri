import {build} from 'vite';
import {chromium} from 'playwright';
import {unzipSync} from 'fflate';
import {PNG} from 'pngjs';
import pixelmatch from 'pixelmatch';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here,'../..');
const out = path.join(root,'visual-results');
const baseline = path.join(root,'visual-baseline');
const check = process.argv.includes('--check');
const approve = process.argv.includes('--approve');
assert(!(check && approve));
fs.mkdirSync(out,{recursive:true});
const failures=[], shots=[];
const shell = path.join(here,'shell.js');
const bundle = await build({root,configFile:false,logLevel:'error',
  resolve:{alias:[
    {find:'./hooks/useBackend',replacement:shell},
    {find:/^@tauri-apps\/api\/(core|event|window)$/,replacement:shell},
  ]},
  esbuild:{jsx:'automatic'},
  build:{write:false,assetsInlineLimit:Infinity,rollupOptions:{input:path.join(here,'fixture.jsx'),output:{inlineDynamicImports:true}}}});
const code = bundle.output.find(f=>f.isEntry).code;
const css = bundle.output.filter(f=>f.fileName.endsWith('.css')).map(f=>f.source).join('\n');
const browser = await chromium.launch({headless:true,channel:process.env.VISUAL_CHANNEL ||
  (process.platform==='win32'?'msedge':undefined)});
const meta = {browser:browser.version(),platform:process.platform};
const read = name=>path.join(out,name+'.png');
const fail = message=>{console.error(message);failures.push(message);};

async function open(query='',scale=1,width=380,height=404){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:scale,
    colorScheme:'dark',locale:'en-US',timezoneId:'Asia/Jakarta',reducedMotion:query==='animate'?'no-preference':'reduce',serviceWorkers:'block'});
  page.setDefaultTimeout(4500);
  page.on('pageerror',e=>fail('Runtime: '+e.message));
  page.on('console',m=>{if(m.type()==='error') fail(m.text());});
  await page.clock.setFixedTime(new Date('2026-05-08T14:00:00+07:00'));
  await page.addInitScript(()=>{
    if(location.search.includes('lose-context')){
      const original=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...opts){
        const result=original.call(this,type,...opts);
        if(type==='webgl2'){
          const extension=result.getExtension('WEBGL_lose_context');
          window.loseContext=()=>extension.loseContext();
          window.restoreContext=()=>extension.restoreContext();
        }
        return result;
      };
    }
    if(location.search.includes('no-webgl')){
      const original=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...opts){
        return type==='webgl2'?null:original.call(this,type,...opts);
      };
    }
    window.WebSocket=class {constructor(){throw new Error('Unexpected WebSocket in visual fixture');}};
    navigator.mediaDevices && (navigator.mediaDevices.getUserMedia=()=>{throw new Error('Unexpected microphone request');});
  });
  // No HTTP server. All requests are fulfilled from the in-memory build or refused.
  await page.route('**/*', async route=>{
    const url=new URL(route.request().url());
    if(url.origin==='http://localhost' && url.pathname==='/')
      return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><div id="root"></div><link rel="stylesheet" href="/app.css"><script type="module" src="/app.js"></script>'});
    if(url.href==='http://localhost/app.js') return route.fulfill({contentType:'text/javascript',body:code});
    if(url.href==='http://localhost/app.css') return route.fulfill({contentType:'text/css',body:css});
    const worker=bundle.output.find(f=>f.fileName===url.pathname.slice(1)&&f.fileName.endsWith('.js'));
    if(worker && url.origin==='http://localhost')return route.fulfill({contentType:'text/javascript',body:worker.source||worker.code});
    fail('Unexpected request: '+url.origin+url.pathname);
    return route.abort();
  });
  await page.goto('http://localhost/?'+query);
  await page.locator(query.includes('first-run')?'.settings-panel .intro':'.mascot canvas:visible').waitFor({timeout:8000}).catch(async e=>{
    console.error('Renderer:',(await page.locator('body').innerText()).slice(0,500));throw e;
  });
  await page.addStyleTag({content:'*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}'});
  return page;
}

async function snap(page,name,transparent=false){
  await page.evaluate(async()=>{await document.fonts.ready; await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));});
  const problems=await page.evaluate(()=>{
    const result=[];
    const dialog=document.querySelector('dialog[open]');
    const scope=dialog || document.querySelector('.app-container');
    if(!scope || document.querySelector('.error-boundary')) return ['App did not render'];
    for(const el of [scope,...scope.querySelectorAll('button,select,input,nav,.messages-container,.settings-footer,.composer,.composer-box,.composer-footer,.message,.fw-chart,.routine-item,.settings-section')]){
      if(!el.getClientRects().length || getComputedStyle(el).visibility==='hidden' || el.closest('.quick-reply[data-visible=false]'))continue;
      const r=el.getBoundingClientRect();
      const label=el.getAttribute('aria-label')||el.className||el.textContent.slice(0,30);
      if(r.left < -1 || r.right>innerWidth+1) result.push(label+' outside window');
      if(el.matches('nav,.composer,.messages-container,.companion-strip,.routine-item,.fw-chart,.settings-section') && el.scrollWidth>el.clientWidth+2)
        result.push(label+' horizontal overflow '+(el.scrollWidth-el.clientWidth)+'px');
      if(el.matches('.composer,.composer-box,.composer-footer,.settings-footer,.call-hangup') && r.bottom>innerHeight+1) result.push(label+' below window');
    }
    // Bookmarks intentionally sit outside message boxes, inside the transcript.
    for (const el of scope.querySelectorAll('.keep-action')){
      const container=el.closest('.messages-container').getBoundingClientRect();
      const rect=el.getBoundingClientRect();
      if(rect.left<container.left || rect.right>container.right) result.push('Bookmark clipped');
    }
    const luminance = color => color.match(/[0-9]+/g).slice(0,3).map(v=>Number(v)/255)
      .map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4))
      .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    for(const el of scope.querySelectorAll('.routine-add,.settings-btn--primary,.routine-form button[type=submit]')){
      const s=getComputedStyle(el);
      if(el.disabled || !el.getClientRects().length || s.backgroundColor.startsWith('rgba'))continue;
      const [a,b]=[luminance(s.color),luminance(s.backgroundColor)].sort((a,b)=>a-b);
      if((b+.05)/(a+.05)<4.5) result.push(el.innerText+' contrast below 4.5:1');
    }
    return result;
  });
  for(const problem of problems) fail(name+': '+problem);
  const buffer=await page.screenshot({path:read(name),omitBackground:true,animations:'disabled'});
  if(transparent){
    const {width,height,data}=PNG.sync.read(buffer);
    const bounds=await page.locator('.mascot').boundingBox();
    const scale=width/page.viewportSize().width;
    let count=0, outside=0;
    for(let y=0;y<height;y++) for(let x=0;x<width;x++){
      const a=data[4*(y*width+x)+3];
      if(a>100) count++;
      const dx=Math.max(bounds.x-x/scale,x/scale-bounds.x-bounds.width);
      const dy=Math.max(bounds.y-y/scale,y/scale-bounds.y-bounds.height);
      if((Math.max(dx,dy)>18 && a>0) || (dx>-2 && dy>-2 && a>20)) outside++;
    }
    if(outside || count<1000) fail(name+': unexpected transparency, '+outside+' outside pixels, '+count+' visible');
  }
  shots.push({name,transparent});
}

const button=(page,name)=>page.getByRole('button',{name,exact:true}).click();
async function chat(page,width=420,height=680){
  await page.setViewportSize({width,height});
  await button(page,'Expand chat');
  await page.locator('.chat-nav').waitFor();
  await page.locator('canvas:visible').waitFor();
}
async function companionDesk(){
  const p=await open();
  const character=p.getByRole('button',{name:'Expand chat'});
  const orbit=async label=>{
    await character.click({button:'right'});
    if(label==='Pocket'&&!shots.some(s=>s.name==='orbit'))await snap(p,'orbit');
    await p.getByRole('menuitem',{name:label,exact:true}).click();
    await p.setViewportSize({width:420,height:680});
  };
  const compact=async()=>{
    await p.keyboard.press('Escape');
    await p.setViewportSize({width:380,height:404});
    await character.waitFor();
  };
  await orbit('Pocket');
  await p.locator('.pocket canvas:visible').waitFor();
  await snap(p,'pocket-empty');
  await compact();
  await p.evaluate(()=>{
    const data=new DataTransfer();
    for(const text of ['Alpha','Beta'])data.items.add(new File([text],'Note.txt',{type:'text/plain'}));
    for(const ev of ['dragover','drop'])document.querySelector('.mascot').dispatchEvent(
      new DragEvent(ev,{dataTransfer:data,bubbles:true,cancelable:true}));
  });
  await p.setViewportSize({width:420,height:680});
  await p.locator('.pocket canvas:visible').waitFor();
  await snap(p,'pocket-parcel');
  await button(p,'Pack ZIP');
  const save=p.getByRole('link',{name:/Save ZIP/});
  await save.waitFor();
  await snap(p,'pocket-result');
  const [file]=await Promise.all([p.waitForEvent('download'),save.click()]);
  const pieces=Object.values(unzipSync(fs.readFileSync(await file.path()))).map(a=>Buffer.from(a).toString());
  assert.deepEqual(pieces.sort(),['Alpha','Beta']);
  await button(p,'Clear all');
  await p.locator('.pocket input').setInputFiles({name:'moss.png',mimeType:'image/png',buffer:fs.readFileSync(read('orbit'))});
  // Delay decoding and ZIP completion so both ways of closing Pocket are covered.
  await p.evaluate(()=>{
    const decode=HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode=function(){
      if(!this.src.startsWith('blob:'))return decode.call(this);
      HTMLImageElement.prototype.decode=decode;
      return new Promise((_,reject)=>{window.rejectPicture=()=>reject(new Error('Late decode failure'));});
    };
  });
  await button(p,'Resize JPEG');
  await p.waitForFunction(()=>!!window.rejectPicture);
  await compact();
  await orbit('Pocket');
  await p.evaluate(()=>window.rejectPicture());
  await p.getByText('moss.png').waitFor();
  assert.equal(await p.locator('.pocket [role="alert"]').count(),0);
  await p.evaluate(()=>{
    const original=window.Worker;
    window.Worker=class extends original{
      postMessage(){window.zipStarted=true;}
      terminate(){window.zipStopped=true; window.Worker=original;super.terminate();}
    };
  });
  await button(p,'Pack ZIP');
  await p.waitForFunction(()=>window.zipStarted);
  await button(p,'Close pocket');
  await p.waitForFunction(()=>window.zipStopped);
  await p.setViewportSize({width:380,height:404});
  await orbit('Pocket');
  assert.equal(await p.locator('.pocket [role="alert"]').count(),0);
  await button(p,'Resize JPEG');
  const [jpg]=await Promise.all([p.waitForEvent('download'),p.getByRole('link',{name:/Save JPEG/}).click()]);
  assert.equal(fs.readFileSync(await jpg.path()).readUInt16BE(0),0xffd8);
  await compact();
  await orbit('Check-ins');
  await p.getByPlaceholder('my interview').fill('my audition');
  await button(p,'Add');
  await snap(p,'check-ins');
  await p.evaluate(()=>{
    const key='salieri.check-ins.v1';
    const pending=JSON.parse(localStorage.getItem(key));
    pending[0].due=Date.now()-1000;
    localStorage.setItem(key,JSON.stringify(pending));
  });
  await p.setViewportSize({width:380,height:404});
  await p.reload();
  await p.getByText('How did things go with your audition?').waitFor();
  await snap(p,'check-bubble');
  await button(p,'Went well');
  assert.equal(await p.evaluate(()=>localStorage.getItem('salieri.check-ins.v1')),null);
  await orbit('Room');
  await p.locator('.visitor-bird').click();
  await p.mouse.move(1,1);
  await snap(p,'room-visitor');
  await button(p,'Visitor on');
  assert.equal(await p.locator('.visitor-bird').isVisible(),false);
  assert.equal(await p.evaluate(()=>window.visual.requests.length),0);
  await p.close();
  const boy=await open('character=male');
  await snap(boy,'silver',true);
  await boy.close();
}

async function creativeDesk(){
  const page=await open();
  await chat(page);
  async function action(name){
    await page.keyboard.press('Control+k');
    const field=page.getByRole('combobox',{name:'Search actions and tasks'});
    await field.fill(name);
    await field.press('Enter');
  }
  const plant=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('salieri.garden.v1')));
  await action('garden');
  await button(page,'Plant Tulip');
  await button(page,'Water');
  await page.locator('.garden-stage button:disabled').waitFor();
  assert.equal((await plant()).growth,1);
  await snap(page,'garden-sprout');
  await button(page,'Room');
  await page.locator('[data-item=plant]').click();
  assert.equal((await plant()).growth,1);
  // Exercise a recovered focus session and a second day of watering.
  await page.evaluate(()=>{
    const g=JSON.parse(localStorage.getItem('salieri.garden.v1'));
    localStorage.setItem('salieri.garden.v1',JSON.stringify({...g,watered:'2026-05-07',lastFocus:0}));
    localStorage.setItem('salieri.focus.v1',JSON.stringify({blocks:[{end:Date.now()-10000,minutes:10}],active:null}));
  });
  await page.reload();
  await chat(page);
  await action('garden');
  assert.equal((await plant()).growth,2);
  await button(page,'Water');
  await page.getByRole('button',{name:'Pick flower'}).waitFor();
  await snap(page,'garden-bloom');
  await button(page,'Pick flower');
  assert.equal((await plant()).blooms.tulip,1);
  await button(page,'Care');
  await button(page,'Wardrobe');
  await page.locator('.pet-grid button').filter({hasText:'Cat ears'}).click();
  await button(page,'Diary');
  await button(page,'Postcard');
  await page.getByLabel('Postcard caption').fill('You did it. Time for a little tea!');
  const exportBtn=page.getByRole('button',{name:'Save PNG'});
  await page.locator('.card-save:enabled').waitFor();
  assert.equal(await page.getByLabel('Postage stamp').inputValue(),'tulip');
  await snap(page,'postcard-lake');
  const initial=await page.locator('.postcard>canvas').evaluate(c=>c.toDataURL());
  await button(page,'Read');
  await page.locator('.card-save:enabled').waitFor();
  assert.notEqual(initial,await page.locator('.postcard>canvas').evaluate(c=>c.toDataURL()));
  await button(page,'Study');
  await page.locator('.card-save:enabled').waitFor();
  await snap(page,'postcard-study');
  const [png]=await Promise.all([
    page.waitForEvent('download',{timeout:9000}),
    exportBtn.click().then(async()=>{
      await page.locator('.postcard [role=status]').filter({hasText:/PNG/}).waitFor();
      assert.equal(await page.locator('.postcard [role=status]').innerText(),'PNG download requested.');
    })
  ]);
  assert.match(png.suggestedFilename(),/^2026-05-08-Salieri.*\.png$/);
  const bytes=fs.readFileSync(await png.path());
  const image=PNG.sync.read(bytes);
  assert.deepEqual([image.width,image.height],[1000,800]);
  assert.equal(bytes.toString('base64'),(await page.locator('.postcard>canvas').evaluate(c=>c.toDataURL())).split(',')[1]);
  fs.writeFileSync(path.join(out,'export-postcard.png'),bytes);
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
    write:async items=>{window.imageSize=(await items[0].getType('image/png')).size;}
  }}));
  await button(page,'Copy image');
  await page.getByText('Image copied.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.imageSize),bytes.length);
  await button(page,'Close companion');
  await action('task Pick up the flowers');
  await page.locator('.agenda textarea').waitFor();
  await page.locator('.date-picks button').filter({hasText:'Mon'}).click();
  assert.equal(await page.getByLabel('Due',{exact:true}).inputValue(),'2026-05-11');
  await snap(page,'date-picks');
  await button(page,'Close planner');
  const sample='echo\n'+'abc'.repeat(55);
  await page.evaluate(code=>{
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async str=>{window.copied=str;}}});
    const ticks=String.fromCharCode(96).repeat(3);
    window.visual.emit({type:'history',history:[{id:999,source:'ai',timestamp:Date.now(),user_message:'Can I copy the code?',response:ticks+'\n'+code+'\n'+ticks}]});
  },sample);
  await button(page,'Copy code');
  assert.equal(await page.evaluate(()=>window.copied),sample);
  await button(page,'Wrap lines');
  await snap(page,'code-wrap');
  await page.close();
}

async function testHome(){
  const p=await open('animate');
  const mascot=p.locator('.app-container--compact > .mascot');
  const box=await mascot.boundingBox();
  const stored=key=>p.evaluate(key=>JSON.parse(localStorage.getItem('salieri.'+key+'.v1')),key);
  // Count actual decoded clip starts separately from synthesized oscillators.
  await p.evaluate(()=>{
    window.coos=0;
    window.scenes=[];

    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      if(this.loop && this.buffer?.duration===18){
        window.scenes.push(this);
        this.addEventListener('ended',()=>window.scenes.splice(window.scenes.indexOf(this),1));
      } else if(this.buffer?.sampleRate && this.buffer.duration>.4) window.coos++;
      return start.apply(this,args);
    };
  });
  // Give the browser a real user activation before a hover-only stroke.
  await p.keyboard.press('Tab');
  for (const x of [.4,.55,.61,.46]) await p.mouse.move(box.x+box.width*x,box.y+box.height*.19);
  await p.waitForFunction(()=>window.coos>0,null,{timeout:6000});
  assert.equal((await stored('journal')).counts.pat,1);
  await p.mouse.down();
  await p.mouse.move(box.x+box.width*.86,box.y+box.height*.25,{steps:5});
  await p.mouse.up();
  assert.equal((await stored('journal')).counts.carry,1);
  async function panel() {
    await mascot.press('Shift+F10');
    await p.setViewportSize({width:420,height:680});
    await p.locator('.pet-panel[open]').waitFor();
  }
  await panel();
  await button(p,'Life');
  await snap(p,'companion-life');
  await button(p,'Walk now');
  await p.setViewportSize({width:380,height:404});
  await p.locator('[data-gait=walk]').waitFor();
  await p.mouse.move(box.x+box.width*.48,box.y+box.height*.2);
  await p.mouse.down();
  await p.locator('[data-gait=walk]').waitFor({state:'detached'});
  await p.mouse.move(box.x+box.width*.65,box.y+box.height*.2);
  await p.mouse.up();
  const stopped=await p.evaluate(()=>window.lastMove);
  await p.waitForTimeout(150);
  assert.deepEqual(await p.evaluate(()=>window.lastMove),stopped);
  await panel();
  await button(p,'Life');
  await button(p,'Sit in 3 seconds');
  await p.setViewportSize({width:380,height:404});
  await p.locator('[data-gait=perch]').waitFor({timeout:8500});
  assert.equal((await stored('journal')).counts.perch,1);
  await snap(p,'companion-perch',true);
  const seat=await p.evaluate(()=>{
    const {x,y}=window.lastMove;
    window.visualBounds={x,y,ledge:[130,445,930]};
    return {x,y};
  });
  await p.waitForFunction(({x,y})=>window.lastMove.x===x+30 && window.lastMove.y===y+15,seat,{timeout:3000});
  await p.evaluate(()=>{window.visualBounds={...window.visualBounds,ledge:null};});
  await p.waitForFunction(y=>window.lastMove.y===y+115,seat.y,{timeout:3000});
  await p.locator('[data-gait=perch]').waitFor({state:'detached'});
  await p.evaluate(()=>{delete window.visualBounds;});
  await panel();
  await button(p,'Life');
  await button(p,'Sit in 3 seconds');
  await p.setViewportSize({width:380,height:404});
  await p.locator('[data-gait=perch]').waitFor({timeout:8500});
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.locator('[data-gait=perch]').waitFor({state:'detached'});
  await panel();
  await button(p,'Play');
  for(let i=0;i<3;i++) await button(p,'Poke');
  await p.locator('.pet-stage [data-rare=sneeze]').waitFor();
  await button(p,'Room');
  const mix=p.getByRole('group',{name:'Focus sounds'});
  await mix.getByRole('button',{name:'Rain'}).click();
  await p.waitForFunction(()=>window.scenes.length===1,null,{timeout:4000});
  assert.ok(await p.locator('.home-room').evaluate(el=>el.scrollHeight<=el.clientHeight+1),'Room controls should fit the default window');
  await snap(p,'room-rain');
  await mix.getByRole('button',{name:'Fire'}).click();
  await p.locator('.room-weather[data-scene=fire]').waitFor();
  await mix.getByRole('button',{name:'Off'}).click();
  await p.waitForFunction(()=>window.scenes.length===0,null,{timeout:4000});
  const prop=name=>p.locator('.home-prop[aria-label="'+name+'"]').click();
  for(let i=0;i<3;i++) await prop('Switch lamp');
  assert.ok((await stored('journal')).stickers.comet);
  await prop('Switch lamp');
  for(let i=0;i<3;i++) await prop('Water plant');
  assert.ok((await stored('journal')).stickers.butterfly);
  await p.waitForTimeout(1300);
  await snap(p,'companion-butterfly');
  await button(p,'Decorate');
  await button(p,'Place radio');
  await button(p,'Upper left, lamp');
  assert.equal((await stored('home')).layout[0],'radio');
  await snap(p,'companion-decorate');
  await button(p,'Diary');
  await snap(p,'companion-diary');
  await p.getByRole('button',{name:/Stickers/}).click();
  await snap(p,'companion-stickers');
  assert.equal(await p.locator('.sticker-grid button').count(),15);
  await button(p,'Butterfly Guest, collected');
  assert.match(await p.locator('.sticker-preview').innerText(),/watering the plant/);
  await button(p,'Focus Friend, locked');
  assert.match(await p.locator('.sticker-preview').innerText(),/0 \/ 2/);
  await p.reload();
  await mascot.waitFor();
  await panel();
  await button(p,'Room');
  await snap(p,'companion-room');
  assert.equal((await stored('home')).layout[0],'radio');
  assert.ok((await stored('journal')).stickers.sneeze);
  await prop('Focus for 25 minutes');
  await p.setViewportSize({width:380,height:404});
  await p.locator('[data-work=true]').waitFor();
  await snap(p,'companion-focus',true);
  await panel();
  await button(p,'Room');
  await prop('Focus for 25 minutes');
  assert.match(await p.locator('.home-hint').innerText(),/already open/);
  await p.close();
}

async function testPetMotion(){
  // Use the running renderer for gesture and motion checks, independent of static snapshots.
  const p=await open('animate');
  const character=p.locator('.mascot');
  const box=await character.boundingBox();
  await character.click({modifiers:['Shift'],position:{x:box.width/2,y:box.height*.18}});
  await p.locator('.mascot[data-mood=happy]').waitFor();
  await character.click({modifiers:['Shift'],position:{x:box.width/2,y:box.height*.34}});
  await p.locator('.mascot[data-mood=surprised]').waitFor();
  await character.click({modifiers:['Shift'],position:{x:box.width*.63,y:box.height*.72}});
  await p.locator('.mascot[data-mood=happy]').waitFor();
  // Tug at the cheek of the 3D model, below the eye line.
  await p.keyboard.down('Shift');
  await p.mouse.move(box.x+box.width*.64,box.y+box.height*.49);
  await p.mouse.down();
  await p.mouse.move(box.x+box.width*.75,box.y+box.height*.49,{steps:4});
  await p.mouse.up();
  await p.keyboard.up('Shift');
  await p.locator('.mascot[data-mood=surprised]').waitFor();
  await character.click({modifiers:['Shift'],position:{x:box.width*.63,y:box.height*.61}});
  await p.locator('.mascot[data-mood=happy]').waitFor();
  await p.mouse.move(box.x+box.width*.48,box.y+box.height*.33);
  await p.mouse.wheel(0,-120);
  await p.waitForFunction(w=>document.querySelector('.mascot').getBoundingClientRect().width===w+8,box.width);
  await p.waitForTimeout(400);
  assert.equal((await character.boundingBox()).width,box.width+8);
  await character.press('Shift+F10');
  await p.setViewportSize({width:420,height:680});
  await p.locator('.pet-panel[open]').waitFor();
  await button(p,'Mute sound effects');
  assert.equal(await p.evaluate(()=>localStorage.getItem('salieri.effects.volume')), '0');
  await button(p,'Enable sound effects');
  assert.equal(await p.evaluate(()=>localStorage.getItem('salieri.effects.volume')), '45');
  await button(p,'Play');
  await button(p,'Ball');
  const canvas=p.locator('.pet-stage canvas');
  // Follow saturated red pixels on the ball, excluding blush and skin.
  const height=await canvas.evaluate(async el=>{
    const ctx=el.getContext('2d');
    const samples=[];
    const start=performance.now();
    do {
      const pixels=ctx.getImageData(175,230,150,145).data;
      let count=0,ys=0;
      for(let i=0;i<pixels.length;i+=4){
        const r=pixels[i],g=pixels[i+1],b=pixels[i+2],a=pixels[i+3];
        if(r>155 && r>1.9*g && r>1.6*b && a>240){
          count++;
          ys+=Math.floor(i/600);
        }
      }
      if(count>100)samples.push(ys/count);
      if(samples.length>1 && Math.max(...samples)-Math.min(...samples)>25)break;
      await new Promise(done=>requestAnimationFrame(done));
    } while(performance.now()-start<2600);
    return Math.max(...samples)-Math.min(...samples);
  });
  assert.ok(height>25,'The ball should travel while motion is enabled');
  await p.close();
}

async function studioAndClipboard(){
  const page=await open('empty');
  await chat(page);
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{readText:async()=>'Remember to bring a notebook.'}}));
  await page.keyboard.press('Control+k');
  await page.locator('.actions').getByText('Clipboard tools',{exact:true}).click();
  assert.equal(await page.locator('#clipboard-tools-input').inputValue(),'Remember to bring a notebook.');
  const textArea=page.locator('#clipboard-tools-input');
  await textArea.fill('Remember to bring\na notebook.');
  await button(page,'Join lines');
  assert.equal(await textArea.inputValue(),'Remember to bring a notebook.');
  await button(page,'Undo');
  assert.equal(await textArea.inputValue(),'Remember to bring\na notebook.');
  await button(page,'Paste');
  await page.waitForFunction(()=>document.querySelector('#clipboard-tools-input').value==='Remember to bring a notebook.');
  await button(page,'Summarize');
  await snap(page,'clipboard-confirm');
  assert.equal(await page.evaluate(()=>window.visual.requests.length),0);
  await button(page,'Send to demo-model');
  await page.locator('.clipboard-tools__output').waitFor();
  assert.equal(await page.evaluate(()=>window.visual.requests.length),1);
  await page.evaluate(()=>window.visual.delayClipboard=true);
  await button(page,'Explain');
  await button(page,'Send to demo-model');
  await button(page,'Stop request');
  assert(await page.evaluate(()=>window.visual.cancelled===window.visual.requests[1].id));
  await button(page,'Translate');
  await button(page,'Send to demo-model');
  await button(page,'Close clipboard tools');
  assert(await page.evaluate(()=>window.visual.cancelled===window.visual.requests[2].id));
  await button(page,'Settings');
  await button(page,'Voice');
  const engine=page.getByRole('combobox',{name:'Speech engine'});
  await engine.selectOption('aivis');
  await button(page,'Find installed voices');
  await page.getByLabel('Installed speaker').selectOption('34');
  assert.equal(await page.getByLabel('Speaker style ID').inputValue(),'34');
  await snap(page,'installed-speakers');
  await engine.selectOption('bundled');
  await button(page,'Character');
  await button(page,'Character studio');
  await button(page,'Peach');
  await page.locator('.studio-preview canvas:visible').waitFor();
  await snap(page,'studio-look');
  await button(page,'Motion');
  await page.getByLabel('Preview expression').selectOption('Smile');
  await snap(page,'studio-motion');
  await button(page,'Face');
  const slider=page.locator('.pack-studio input[type=range]').nth(1);
  await slider.press('End');
  assert.equal(await page.getByLabel('Preview expression').inputValue(),'Blush');
  await snap(page,'studio-expression');
  assert.equal(await page.getByRole('button',{name:'Layers',exact:true}).count(),0);
  await button(page,'Look');
  const picker=page.waitForEvent('filechooser');
  await button(page,'+ Room background');
  await (await picker).setFiles(path.join(root,'src/assets/mascots/female/tiny.png'));
  await page.getByLabel('Remove Room background').waitFor();
  const download=page.waitForEvent('download');
  await button(page,'Export');
  const json=fs.readFileSync(await (await download).path(),'utf8');
  const pack=JSON.parse(json);
  assert.ok(pack.background.startsWith('data:image/png;'));
  assert.deepEqual(pack.layers,{});
  assert.equal(pack.skin.panel,'#32202b');
  assert.equal(pack.expression.blush,1.6);
  await page.getByLabel('Remove Room background').click();
  async function load(data){
    const chooser=page.waitForEvent('filechooser');
    await page.locator('.pack-studio').getByRole('button',{name:'Import',exact:true}).click();
    await (await chooser).setFiles({name:'sample.salieri.json',mimeType:'application/json',buffer:Buffer.from(data)});
  }
  await load(JSON.stringify({...pack,background:'https://invalid.test/private.png'}));
  await page.locator('.pack-studio [role=alert]').waitFor();
  // Packs created before 0.8 must round-trip without taking over the 3D view.
  const legacy={...pack,layers:{base:pack.background}};
  delete legacy.background;
  await load(JSON.stringify(legacy));
  await page.getByText(/Legacy artwork/).waitFor();
  await button(page,'Apply & save');
  await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--surface')==='#32202b');
  await page.locator('.tiny-study canvas[data-style="3d"]').waitFor();
  await button(page,'Character studio');
  await page.locator('.studio-preview canvas[data-style="3d"]').waitFor();
  await page.getByText(/Legacy artwork/).waitFor();
  const roundTrip=page.waitForEvent('download');
  await button(page,'Export');
  assert.deepEqual(JSON.parse(fs.readFileSync(await (await roundTrip).path(),'utf8')).layers,legacy.layers);
  await snap(page,'studio-legacy');
  await button(page,'Close studio');
  await button(page,'Close settings');
  await page.locator('.companion-portrait canvas[data-style="3d"]').waitFor();
  await snap(page,'portrait-custom');
  await button(page,'Settings');
  await button(page,'Character');
  await button(page,'Restore built-in art and voice');
  await page.waitForFunction(()=>!document.documentElement.style.getPropertyValue('--surface'));
  await button(page,'Close settings');
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox',{name:'Search actions and tasks'}).fill('pack');
  await page.keyboard.press('Enter');
  await button(page,'Packs');
  await page.locator('.studio-entry').waitFor();
  await snap(page,'studio-library');
  await page.locator('.studio-entry button').first().click();
  await page.getByText(/Legacy artwork/).waitFor();
  await button(page,'Apply & save');
  await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--surface')==='#32202b');
  await button(page,'Character studio');
  await button(page,'Packs');
  await page.locator('.studio-entry').first().waitFor();
  assert.equal(await page.locator('.studio-entry').count(),1);
  await button(page,'Look');
  await button(page,'Lake');
  await button(page,'Apply & save');
  await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--surface')==='#10252b');
  await button(page,'Character studio');
  await button(page,'Packs');
  await page.locator('.studio-entry').nth(1).waitFor();
  assert.equal(await page.locator('.studio-entry').count(),2);
  await page.locator('.studio-entry button[aria-label^="Remove saved"]').click();
  await button(page,'Keep');
  assert.equal(await page.locator('.studio-entry').count(),2);
  await page.locator('.studio-entry button[aria-label^="Remove saved"]').click();
  await button(page,'Delete copy');
  await page.locator('.studio-entry').nth(1).waitFor({state:'detached'});
  await page.locator('.studio-entry img').evaluate(img=>img.decode());
  await snap(page,'studio-saved');
  await button(page,'Details');
  await page.locator('.pack-studio input[type=text]').fill('Unsaved draft');
  await page.keyboard.press('Escape');
  await button(page,'Keep editing');
  assert.equal(await page.locator('.pack-studio input[type=text]').inputValue(),'Unsaved draft');
  await button(page,'Close studio');
  await button(page,'Discard edits');
  for(const name of ['Spruce','Juniper','Pine','Snowdrop']){
    await button(page,'Character studio');
    await button(page,'Details');
    await page.locator('.pack-studio input[type=text]').fill(name);
    await button(page,'Apply & save');
    await page.locator('.pack-studio').waitFor({state:'detached'});
  }
  await button(page,'Character studio');
  await button(page,'Packs');
  const filter=page.getByLabel('Filter saved packs by name or card');
  await filter.fill('JUNIPER');
  assert.equal(await page.locator('.studio-entry').count(),1);
  await page.locator('.studio-entry button[aria-label^="Remove saved"]').click();
  await button(page,'Delete copy');
  await page.getByText('No matching packs.').waitFor();
  await filter.fill('');
  assert.equal(await page.locator('.studio-entry').count(),4);
  await button(page,'Close studio');
  await button(page,'Close settings');
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox',{name:'Search actions and tasks'}).fill('stickers');
  await page.keyboard.press('Enter');
  await page.locator('.album').waitFor();
  await page.close();
}

async function studyAudit(){
  const p=await open('',1,360,600);
  await chat(p,360,600);
  await p.locator('.study-view[data-night=false]').waitFor();
  const canvas=await p.locator('.companion-portrait canvas').elementHandle();
  await p.evaluate(()=>window.visual.emit({type:'history',history:Array.from({length:14},(_,n)=>({
    id:n+1,source:'ai',timestamp:Date.now(),user_message:'Garden plan '+(n+1),
    response:'Leave space for the path and a bench under the trees.'
  }))}));
  const list=p.locator('.messages-container');
  await p.waitForFunction(()=>document.querySelector('.messages-container').scrollTop>250);
  await list.evaluate(el=>el.scrollTop=20);
  await p.locator('.study[data-folded=true]').waitFor();
  const portrait=p.locator('.companion-portrait');
  assert.ok(await portrait.evaluate(box=>{
    const b=box.getBoundingClientRect(), c=box.querySelector('canvas').getBoundingClientRect();
    const eye=(c.top-b.top+.44*c.height)/b.height;
    return b.width>=48 && c.width/b.width>=1.45 && eye>.38 && eye<.67 &&
      (c.top-b.top+.61*c.height)/b.height<.96;
  }),'reading mode shows the complete face');
  await snap(p,'reading-portrait');
  await button(p,'Jump to latest message');
  await p.locator('.study[data-folded=false]').waitFor();
  await p.waitForFunction(()=>{ const el=document.querySelector('.messages-container');
    return el.scrollHeight-el.scrollTop-el.clientHeight<2; });
  assert.ok(await canvas.evaluate(el=>el.isConnected),'folding preserves the live 3D renderer');
  await button(p,'Focus');
  await snap(p,'radio-chooser');
  await button(p,'25m');
  await button(p,'Pause');
  await snap(p,'radio-paused');
  await button(p,'Resume');
  await button(p,'End timer');
  await p.locator('.study[data-folded=false]').waitFor();
  await p.close();
}
async function scenes(){
  await testPetMotion();
  const night=await open('empty');
  await night.clock.setFixedTime(new Date('2026-05-08T22:00:00+07:00'));
  await chat(night);
  await night.locator('.study-view[data-night=true]').waitFor();
  await snap(night,'welcome-night');
  await night.close();
  const cards=await open('empty');
  await chat(cards);
  await button(cards,'Settings');
  await button(cards,'Character');
  await button(cards,'New card');
  await cards.locator('#name').fill('Juniper');
  await cards.locator('#personality').fill('A gentle stargazer. Explain hard things with everyday examples.');
  await cards.locator('#first_mes').fill('I’m {{char}}. What are you curious about today?');
  await cards.locator('.settings-form').evaluate(el=>el.scrollTop=el.querySelector('.card-library').getBoundingClientRect().top-el.getBoundingClientRect().top+el.scrollTop-8);
  await snap(cards,'card-editor');
  await cards.getByText('Alternate greetings and reactions',{exact:true}).click();
  await cards.locator('#reaction-pat').fill('Thanks from {{char}}!');
  await cards.getByText('Alternate greetings and reactions',{exact:true}).click();
  const download=cards.waitForEvent('download');
  await button(cards,'Export PNG');
  const png=await download;
  const file=await png.path();
  assert.ok(file);
  await cards.locator('input[aria-label="Import character file"]').setInputFiles({
    name:'roundtrip.png',mimeType:'image/png',buffer:fs.readFileSync(file)
  });
  await cards.locator('select[aria-label="Character card"] option').nth(2).waitFor({state:'attached'});
  assert.equal(await cards.locator('#name').inputValue(),'Juniper');
  await button(cards,'Save');
  await cards.getByText('Settings saved',{exact:true}).first().waitFor();
  await button(cards,'Close settings');
  await cards.getByText('I’m Juniper. What are you curious about today?',{exact:true}).waitFor();
  await snap(cards,'card-welcome');
  await button(cards,'Open companion');
  await button(cards,'Pat Juniper');
  await cards.getByText('Thanks from Juniper!',{exact:true}).waitFor();
  await snap(cards,'card-reaction');
  await cards.close();
  for(const character of ['female','male']){
    const page=await open('character='+character);
    await page.mouse.move(2,2);
    await snap(page,character+'-alpha',true);
    for(const [bg,color] of Object.entries({dark:'#171922',light:'#f4f3ef',pattern:'repeating-linear-gradient(45deg,#31455a 0 12px,#345874 12px 24px)'})){
      await page.evaluate(c=>document.body.style.background=c,color);
      await snap(page,character+'-'+bg);
    }
    for(const [name,state,mood,time,level] of [
      ['blink','idle','neutral',1.91,0],['happy','idle','happy',1,0],['concerned','idle','concerned',1,0],
      ['surprised','idle','surprised',.25,0],['sleep','sleeping','sleepy',2,0],
      ['talk','speaking','happy',.72,.9],['thinking','thinking','neutral',.5,0]]){
      await page.evaluate(args=>window.drawFrame(...args),[state,mood,time,level]);
      await snap(page,character+'-'+name);
    }
    await page.close();
  }
  const page=await open();
  await chat(page);
  for(const theme of ['forest','paper','twilight','character']){
    await page.evaluate(t=>window.visual.theme(t),theme);
    await snap(page,'chat-'+theme);
  }
  await page.evaluate(()=>window.visual.theme('forest'));
  await page.keyboard.press('Control+k');
  await page.locator('.actions[open]').waitFor();
  await snap(page,'actions');
  await page.getByRole('combobox',{name:'Search actions and tasks'}).fill('pomodoro');
  await page.locator('.actions [role=option]').first().click();
  await page.locator('.focus-fields button').filter({hasText:'sprint'}).click();
  await snap(page,'focus-plan');
  await button(page,'Start focus');
  await page.locator('.focus-round').waitFor();
  await snap(page,'focus-active');
  await button(page,'End timer');
  await page.keyboard.press('Control+k');
  await page.locator('.actions[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.planner-open').click();
  await page.locator('.day-card').waitFor();
  await snap(page,'planner');
  await page.evaluate(()=>window.visual.theme('paper'));
  await snap(page,'planner-paper');
  await page.evaluate(()=>window.visual.theme('forest'));
  await page.locator('.routines').scrollIntoViewIfNeeded();
  await snap(page,'routines');
  await button(page,'+ Routine');
  await page.getByLabel('Routine title').fill('Read a chapter');
  await page.mouse.move(1,1);
  await snap(page,'routine-editor');
  await button(page,'Cancel');
  await button(page,'Week');
  await page.locator('.fw-chart').waitFor();
  await snap(page,'week');
  await button(page,'Close planner');
  await button(page,'Settings');
  for(const name of ['Models','Character','Voice','Memory','Desktop']){
    await button(page,name);
    await snap(page,'settings-'+name.toLowerCase());
    if(name==='Voice' || name==='Models' || name==='Character'){
      await page.locator('.settings-form').evaluate(el=>el.scrollTop=el.scrollHeight);
      await snap(page,'settings-'+name.toLowerCase()+'-bottom');
    }
  }
  await button(page,'Close settings');
  await page.evaluate(()=>window.visual.emit({type:'reminders_list',reminders:[
    {id:1,kind:'timer',label:'Tea',fire_at:Date.now()/1000+90},
    {id:2,kind:'timer',label:'Design review',paused:330,fire_at:Date.now()/1000+330}]}));
  await button(page,'Focus');
  await button(page,'25m');
  await snap(page,'timers-focus');
  await page.close();
  for(const scale of [1.25,1.5,2]){
    const p=await open('empty',scale);
    await snap(p,'alpha-'+scale,true);
    await chat(p);
    await snap(p,'welcome-'+scale);
    await p.close();
  }
  const narrow=await open('',1,360,600);
  await chat(narrow,360,600);
  await narrow.evaluate(()=>window.visual.emit({type:'history',history:[{
    id:3,source:'ai',timestamp:Date.now(),user_message:'Can you format this long reference?',
    response:'Project reference '+ 'ABC123'.repeat(24)+'\n\nKeep it on screen without horizontal scrolling.'
  }]}));
  await snap(narrow,'narrow-long-reply');
  await narrow.close();
  for(const character of ['female','male']){
    const p=await open('character='+character);
    const saved=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('salieri.pet.v1')));
    await p.getByRole('button',{name:'Expand chat'}).click({button:'right'});
    await p.getByRole('menuitem',{name:'Care'}).click();
    await p.setViewportSize({width:420,height:680});
    await p.locator('.pet-panel[open]').waitFor();
    await snap(p,'pet-'+character);
    const item=character==='male'?'Coffee':'Tea';
    await p.getByRole('button',{name:'Feed '+item,exact:false}).dragTo(p.locator('.pet-stage'));
    await p.locator('.pet-stage [data-mood=happy]').waitFor();
    assert.equal((await saved()).stock[item.toLowerCase()],2);
    await snap(p,'pet-feed-'+character);
    await button(p,'Shop');
    await button(p,'Buy Glasses for 16 stars');
    await button(p,'Wardrobe');
    await p.locator('.pet-grid button').filter({hasText:'Cat ears'}).click();
    await p.locator('.pet-grid button').filter({hasText:'Flower'}).click();
    await p.locator('.pet-grid button').filter({hasText:'Glasses'}).click();
    await button(p,'+ Save outfit');
    await p.getByLabel('Name this look').fill('Day trip');
    await button(p,'Save');
    await button(p,'Clear all');
    assert.deepEqual((await saved()).outfit,{});
    await button(p,'Wear Day trip');
    assert.deepEqual((await saved()).outfit,{head:'ears',face:'glasses',pin:'flower'});
    await snap(p,'pet-wardrobe-'+character);
    await button(p,'Play');
    await button(p,'Headpat');
    await snap(p,'pet-pat-'+character);
    for (const game of ['Ball','Music','Poke','Wave','Nap','Read']) {
      await button(p,game);
      if (game === 'Nap') await snap(p,'pet-nap-'+character);
      if (game === 'Read') await snap(p,'pet-book-'+character);
    }
    await button(p,'Shop');
    await p.mouse.move(1,1);
    await snap(p,'pet-shop-'+character);
    assert.ok(await p.locator('.pet-grid').evaluate(el=>el.scrollHeight<=el.clientHeight));
    await p.evaluate(()=>window.visual.theme('paper'));
    await p.setViewportSize({width:360,height:600});
    await snap(p,'pet-paper-'+character);
    assert.ok(await p.locator('.pet-grid').evaluate(el=>el.scrollHeight<=el.clientHeight));
    await p.setViewportSize({width:420,height:680});
    await p.keyboard.press('Escape');
    await p.locator('.pet-panel').waitFor({state:'detached'});
    await p.setViewportSize({width:380,height:404});
    await p.reload();
    await p.locator('.mascot canvas:visible').waitFor();
    await snap(p,'pet-dressed-'+character,true);
    assert.deepEqual((await saved()).outfit,{head:'ears',face:'glasses',pin:'flower'});
    assert.equal((await saved()).stars,15);
    await chat(p);
    await p.locator('.message-editor textarea').fill('Have some coffee');
    await button(p,'Send message');
    await p.locator('.title-bar [data-mood=happy]').waitFor();
    assert.equal((await saved()).stock.coffee,character==='male'?1:2);
    await button(p,'Open companion');
    await p.locator('.pet-panel[open]').waitFor();
    await button(p,'Life');
    await p.getByLabel('Behavior mode').selectOption('assistant');
    assert.equal((await saved()).mode,'assistant');
    await button(p,'Care');
    // Task + habit completions pay once, even if the user undoes and checks again.
    for(const done of [true,false,true]){
      await p.evaluate(done=>window.visual.emit({type:'organizer',board:{
        ...window.visual.schedule,
        tasks:window.visual.schedule.tasks.map(t=>t.id===1?{...t,done}:t),
        routines:window.visual.schedule.routines.map(r=>r.id===2?{...r,done}:r)
      }}),done);
      await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal((await saved()).stars,30);
    }
    await button(p,'Shop');
    await button(p,'Buy Crown for 24 stars');
    await button(p,'Wardrobe');
    await p.locator('.pet-grid button').filter({hasText:'Crown'}).click();
    await snap(p,'pet-crown-'+character);
    await button(p,'Clear all');
    await button(p,'Room');
    await p.evaluate(()=>window.visual.theme('paper'));
    await snap(p,'home-paper-'+character);
    await p.locator('.home-prop[data-item=desk]').click();
    await p.setViewportSize({width:380,height:404});
    await p.locator('.app-container--compact [data-work=true]').waitFor();
    await snap(p,'desk-'+character,true);
    await p.getByRole('button',{name:'Expand chat'}).press('Shift+F10');
    await p.setViewportSize({width:420,height:680});
    await button(p,'Life');
    await p.getByLabel('Work beside me during focus').uncheck();
    await button(p,'Close companion');
    await p.locator('[data-work=true]').waitFor({state:'detached'});
    assert.match(await p.locator('.floating-timer').innerText(),/25:00/);
    assert.deepEqual((await saved()).outfit,{});
    await p.close();
  }
  for(const phase of ['listening','thinking','speaking']){
    const p=await open('phase='+phase,1,420,680);
    await snap(p,'voice-'+phase);
    await p.close();
  }
}
async function writingStudy(){
  for(const kind of ['female','male']){
    const p=await open('character='+kind+'&animate');
    await p.evaluate(()=>{
      const duration=25*60000;
      localStorage.setItem('salieri.focus.v1',JSON.stringify({blocks:[],
        active:{phase:'focus',duration,end:Date.now()+duration,paused:0}}));
    });
    await p.reload();
    const canvas=p.locator('.mascot[data-work=true] canvas[data-style="3d"]');
    await canvas.waitFor();
    const still=await canvas.evaluate(c=>c.toDataURL());
    assert.ok(await canvas.evaluate(c=>{
      // A visible desk leg is outside the old circular pointer mask.
      const box=c.getBoundingClientRect();
      const hit=document.elementFromPoint(box.left+box.width*.175,box.top+box.height*.907);
      return c.getContext('2d').getImageData(87,453,1,1).data[3]>16 && hit?.closest('.mascot')===c.parentElement;
    }),kind+' desk leg accepts pointer events');
    fs.writeFileSync(read('writing-'+kind),Buffer.from(still.split(',')[1],'base64'));
    await p.emulateMedia({reducedMotion:'no-preference'});
    await p.waitForFunction(old=>document.querySelector('.mascot canvas').toDataURL()!==old,still);
    await canvas.waitFor();
    await p.close();
  }
}

// Count actual GPU calls on one deterministic production frame, not the React shell.
async function modelAudit(){
  for(const kind of ['female','male']){
    const page=await open('character='+kind);
    await page.locator('canvas[data-style="3d"]').waitFor();
    const {calls,triangles,models,strip}=await page.evaluate(()=>{
      const canvas=document.querySelector('.mascot canvas');
      const gl=WebGL2RenderingContext.prototype;
      let calls=0, triangles=0;
      const originals={drawElements:gl.drawElements,drawArrays:gl.drawArrays};
      let ok=false;
      try{
        gl.drawElements=function(...args){calls++;triangles+=args[1]/3;return originals.drawElements.apply(this,args)};
        gl.drawArrays=function(...args){calls++;triangles+=args[2]/3;return originals.drawArrays.apply(this,args)};
        ok=window.drawFrame('idle','neutral',1.2,0,{still:true});
      }finally{Object.assign(gl,originals)}
      if(!ok)throw Error('No WebGL model');
      const models=[canvas.toDataURL()];
      const sheet=document.createElement('canvas');
      sheet.width=840;sheet.height=630;
      const ctx=sheet.getContext('2d');
      ctx.fillStyle='#f2e3cf';ctx.fillRect(0,0,sheet.width,sheet.height);
      const frames=[{}, {angle:48}, {angle:92}, {angle:180},
        {activity:'wave'}, {activity:'read'}, {activity:'pat'}, {activity:'nap'},
        {activity:'tea'}, {activity:'music'}, {outfit:{head:'ears',face:'glasses',pin:'flower'}}, {angle:-46}];
      frames.forEach((frame,i)=>{
        window.drawFrame('idle','neutral',1.2,0,{...frame,age:.8});
        ctx.drawImage(canvas,i%4*210,Math.floor(i/4)*210,210,210);
        if(i>0)models.push(canvas.toDataURL());
      });
      return {calls,triangles,models,strip:sheet.toDataURL()};
    });
    console.log(kind+' idle: '+calls+' calls, '+triangles+' triangles');
    const png=url=>Buffer.from(url.split(',')[1],'base64');
    fs.writeFileSync(read('turns-'+kind),png(strip));
    fs.writeFileSync(read('neutral-'+kind),png(models[0]));
    // Includes one directional-light shadow pass and the final depth composite.
    assert.ok(calls>0 && calls<72 && triangles>0 && triangles<120000,'idle render budget');
    if(process.argv.includes('--refresh-stills')){
      fs.writeFileSync(path.join(root,'src/assets/mascots',kind,'tiny.png'),png(models[0]));
    }else{
      const fallback=PNG.sync.read(fs.readFileSync(path.join(root,'src/assets/mascots',kind,'tiny.png')));
      const live=PNG.sync.read(png(models[0]));
      const mismatch=pixelmatch(fallback.data,live.data,null,live.width,live.height,{threshold:.12});
      assert.ok(mismatch<2500,kind+' startup portrait is stale, check --models --refresh-stills');
    }
    for(const url of models){
      const {width,height,data}=PNG.sync.read(png(url));
      let cropped=0;
      for(let offset=3;offset<data.length;offset+=4){
        const i=(offset-3)/4;
        if(data[offset]>32 && (i%width===0 || i%width===width-1 || i<width || i>=width*(height-1)))cropped++;
      }
      assert.equal(cropped,0,kind+' clipped at the canvas edge');
    }
    await page.close();
    if(!process.argv.includes('--refresh-stills')){
      const offline=await open('character='+kind+'&no-webgl');
      const still=await offline.locator('canvas[data-style="still"]').evaluate(el=>el.toDataURL());
      const visible=PNG.sync.read(png(still));
      const portrait=PNG.sync.read(png(models[0]));
      assert.ok(pixelmatch(visible.data,portrait.data,null,500,500,{threshold:.12})<2500,kind+' failed WebGL fallback');
      await offline.close();
    }
  }
}

async function tinyStudy(){
  for(const kind of ['female','male']){
    const page=await open('character='+kind+'&animate');
    const canvas=page.locator('canvas[data-style="3d"]');
    await canvas.waitFor();
    const png=Buffer.from(await canvas.evaluate(c=>c.toDataURL().split(',')[1]),'base64');
    const {data,width,height}=PNG.sync.read(png);
    assert.equal(width,500);
    assert.equal(height,500);
    let pixels=0;
    for(let j=3;j<data.length;j+=4)if(data[j]>16)pixels++;
    assert.ok(pixels>38000 && pixels<195000,'transparent mascot silhouette');
    assert.equal(data[3],0);
    assert.equal(data[(width*250+250)*4+3],255);
    fs.writeFileSync(read('tiny-'+kind),png);
    await chat(page);
    await button(page,'Settings');
    await button(page,'Character');
    await button(page,'Appearance');
    const preview=page.locator('.tiny-study canvas[data-style="3d"]');
    await preview.waitFor();
    const action=page.getByLabel('Try an action');
    await action.selectOption('signature');
    await snap(page,'tiny-settings-'+kind);
    const frame=()=>preview.evaluate(c=>c.toDataURL());
    const front=await frame();
    await page.getByRole('slider',{name:/Turn/}).press('End');
    await page.waitForFunction(old=>document.querySelector('.tiny-study canvas').toDataURL()!==old,front);
    await button(page,'Front view');
    const poses=new Map([[front,'signature']]);
    for(const id of ['pat','wave','nap','walk','lift','idle']){
      // Walking deliberately stays idle with reduced motion. Exercise it with movement enabled.
      await page.emulateMedia({reducedMotion:id==='walk'?'no-preference':'reduce'});
      await action.selectOption(id);
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      assert.equal(await preview.count(),1);
      const shot=await frame();
      assert.ok(!poses.has(shot),kind+' '+id+' repeated '+poses.get(shot));
      poses.set(shot,id);
    }
    assert.equal(poses.size,7,kind+' must show distinct actions');
    assert.equal(await page.getByRole('combobox',{name:'Character style'}).count(),0);
    await button(page,'Close settings');
    await page.evaluate(()=>localStorage.setItem('salieri.character.style','2d'));
    await page.reload();
    await page.locator('.mascot canvas[data-style="3d"]').first().waitFor();
    await page.close();
  }
  const lost=await open('lose-context');
  await lost.locator('canvas[data-style="3d"]').waitFor();
  await lost.evaluate(()=>window.loseContext());
  await lost.locator('canvas[data-style="still"]:visible').waitFor();
  await lost.evaluate(()=>window.restoreContext());
  await lost.locator('canvas[data-style="3d"]:visible').waitFor();
  await lost.close();
  const fallback=await open('no-webgl');
  await fallback.locator('canvas[data-style="still"]:visible').waitFor();
  const still=await fallback.locator('canvas[data-style="still"]').evaluate(el=>el.toDataURL());
  const png=PNG.sync.read(Buffer.from(still.split(',')[1],'base64'));
  assert.ok(png.data[(250*png.width+250)*4+3]>128,'the 3D still is visible without WebGL');
  await fallback.close();
  console.log('PASS 3D poses, rotation, legacy settings and WebGL loss and recovery.');
}
// Verify the actual visible circle, not just the full backing canvas bounds.
async function controlsAudit(){
  const tip='Right-click me for shortcuts!';
  const p=await open('first-run',1,420,680);
  const character=p.getByRole('button',{name:'Expand chat'});
  await button(p,'Close settings');
  await p.setViewportSize({width:380,height:404});
  await p.locator('.mascot canvas[data-style="3d"]').waitFor();
  await p.getByText(tip,{exact:true}).waitFor();
  await snap(p,'first-desktop');
  await character.click({button:'right'});
  await p.locator('.orbit-menu').waitFor();
  assert.equal(await p.locator('.orbit-menu [title]').count(),0);
  await p.keyboard.press('Escape');
  await p.locator('.orbit-menu').waitFor({state:'detached'});
  assert.equal(await p.getByText(tip).count(),0);
  await p.reload();
  await button(p,'Close settings');
  await character.hover();
  assert.equal(await p.getByText(tip).count(),0,'first-run setup must not repeat desktop tips');
  await p.close();

  const page=await open('animate');
  const avatar=page.locator('.mascot');
  await avatar.hover();
  assert.equal(await page.getByText(tip).count(),0,'no unsolicited hints for existing profiles');
  assert.equal(await avatar.locator('[title]').count(),0);
  assert.equal(await avatar.getAttribute('title'),null);
  await chat(page,360,600);
  assert.equal(await page.locator('.companion-portrait [title], .message-editor [title],.chat-nav [title]').count(),0);
  await button(page,'Settings');
  await button(page,'Desktop');
  const guide=page.locator('.control-guide');
  assert.equal(await guide.evaluate(e=>e.open),false);
  await guide.locator('summary').focus();
  await page.keyboard.press('Enter');
  await guide.getByText('Shift-drag a cheek').waitFor();
  assert.equal(await guide.evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
  await snap(page,'controls');
  await guide.getByText('New line').scrollIntoViewIfNeeded();
  await snap(page,'controls-keyboard');
  await page.close();
  console.log('PASS one-time welcome, silent desktop hover and keyboard-accessible controls.');
}

async function portraitAudit(){
  for(const kind of ['female','male']){
    for(const style of ['3d','still']){
      const page=await open('character='+kind+(style==='still'?'&no-webgl':''),kind==='female'?1:1.5);
      await page.locator('canvas[data-style="'+style+'"]').first().waitFor();
      await chat(page,kind==='female'?420:360,600);
      const portrait=page.locator('.companion-portrait');
      await portrait.locator('canvas[data-style="'+style+'"]').waitFor();
      const target=await portrait.evaluate(box=>{
        const b=box.getBoundingClientRect(), c=box.querySelector('canvas').getBoundingClientRect();
        return {width:b.width,x:(c.left-b.left)/b.width,y:(c.top-b.top)/b.height,scale:c.width/b.width};
      });
      // Landmarks from the built-in 500px neutral renders.
      const [eye,lip,chin]=[.44,.52,.61];
      const y=v=>target.y+target.scale*v;
      const label=kind+' '+style;
      assert.ok(target.width>=100 && Math.abs(target.scale-1)<.02,label+' full body');
      assert.ok(y(.08)>=0 && y(.95)<=1,label+' head and feet fit');
      assert.ok(Math.abs(target.x+target.scale/2-.5)<.02,label+' centered');
      assert.ok(y(eye)>.38 && y(eye)<.67 && y(lip)<.8 && y(chin)<.96,label+' visible eyes, mouth and chin');
      await snap(page,'portrait-'+kind+'-'+style);
      await portrait.click();
      await page.getByRole('button',{name:'Expand chat'}).waitFor();
      await page.close();
    }
  }
  const orbit=await open();
  for(const size of [120,300]){
    await orbit.setViewportSize({width:380,height:size+220});
    await orbit.evaluate(size=>window.visual.resizeMascot(size),size);
    await orbit.waitForFunction(size=>document.querySelector('.mascot').offsetWidth===size,size);
    await orbit.getByRole('button',{name:'Expand chat'}).click({button:'right'});
    await snap(orbit,'orbit-'+size);
    for(const label of ['Care','Pocket','Room','Chat','Focus','Garden','Settings','Check-ins']){
      const current=orbit.getByRole('menuitem',{name:label,exact:true});
      assert.ok(await current.evaluate(el=>el===document.activeElement && el.tabIndex===0),label+' keyboard order');
      await orbit.keyboard.press('ArrowRight');
    }
    await orbit.keyboard.press('Escape');
    await orbit.waitForFunction(()=>document.activeElement?.matches('.mascot[role=button]'));
  }
  await orbit.close();
  const call=await open('phase=speaking',1,360,404);
  await snap(call,'short-call');
  const handsFree=await open('phase=ready',1,360,404);
  await handsFree.getByLabel('Hands-free').check();
  await snap(handsFree,'short-handsfree');
  assert.equal(await handsFree.locator('.call').evaluate(el=>el.scrollHeight<=el.clientHeight+1),true,'hands-free fits without scrolling');
  await handsFree.close();
  await call.close();
  const pocket=await open();
  await pocket.getByRole('button',{name:'Expand chat'}).click({button:'right'});
  await pocket.getByRole('menuitem',{name:'Pocket',exact:true}).click();
  await pocket.setViewportSize({width:340,height:490});
  await pocket.locator('.pocket canvas:visible').waitFor();
  await pocket.locator('.pocket input').setInputFiles({name:'note.png',mimeType:'image/png',buffer:fs.readFileSync(read('portrait-female-3d'))});
  await snap(pocket,'short-pocket');
  for(const [width,height] of [[340,490],[420,680]]){
    await pocket.setViewportSize({width,height});
    const scene=await pocket.locator('.pocket-scene').boundingBox();
    const model=await pocket.locator('.pocket-scene .mascot').boundingBox();
    const message=await pocket.locator('.pocket-scene [role=status]').boundingBox();
    assert.ok(model.y>=scene.y-1 && model.y+model.height<=scene.y+scene.height+1,'Pocket character fits');
    assert.ok(model.x+model.width<=message.x+1,'Pocket text clears character');
  }
  await pocket.close();
  console.log('Checked four portrait frames and compact layouts.');
}
try {
  if(process.argv.includes('--models'))await modelAudit();
  else if(process.argv.includes('--study'))await studyAudit();
  else if(process.argv.includes('--scenes'))await scenes();
  else if(process.argv.includes('--controls'))await controlsAudit();
  else if(process.argv.includes('--portraits'))await portraitAudit();
  else if(process.argv.includes('--tiny'))await tinyStudy();
  else if(process.argv.includes('--motion'))await testPetMotion();
  else if(process.argv.includes('--writing'))await writingStudy();
  else if(process.argv.includes('--studio')) await studioAndClipboard();
  else if(process.argv.includes('--desk')) await creativeDesk();
  else if(process.argv.includes('--pocket')) await companionDesk();
  else {await modelAudit(); await studyAudit(); await controlsAudit(); await portraitAudit(); await tinyStudy(); await writingStudy(); await companionDesk(); await studioAndClipboard(); await creativeDesk(); await testHome(); await scenes();}
} finally {await browser.close();}
if(process.argv.includes('--models')||process.argv.includes('--tiny')||process.argv.includes('--motion')||process.argv.includes('--writing')) process.exit(failures.length ? 1 : 0);

console.log(shots.length,'screens captured',meta);
const manifest = path.join(baseline,'manifest.json');
const list=shots.map(s=>s.name);
if(check){
  if(!fs.existsSync(manifest)) fail('No approved images. Inspect the gallery, then run npm run visual:approve.');
  else {
    const prior=JSON.parse(fs.readFileSync(manifest,'utf8'));
    if(JSON.stringify(prior.names)!==JSON.stringify(list)) fail('Scene list changed. Review the gallery.');
    if(prior.browser!==meta.browser) console.warn('Browser version changed:',prior.browser,'to',meta.browser);
    for(const shot of shots){
      // Walking and perching run with real motion. Their pixels change between frames.
      // Geometry, alpha bounds, cancellation and saved progress are asserted in testHome.
      if(shot.name==='companion-perch') continue;
      const file=path.join(baseline,shot.name+'.png');
      if(!fs.existsSync(file)){fail('Missing baseline: '+shot.name);continue;}
      const before=PNG.sync.read(fs.readFileSync(file)), after=PNG.sync.read(fs.readFileSync(read(shot.name)));
      const {width,height}=after;
      if(before.width!==width || before.height!==height){fail('Size changed: '+shot.name);continue;}
      const diff=new PNG({width,height});
      const count=pixelmatch(before.data,after.data,diff.data,width,height,{threshold:.1});
      if(count>0){
        shot.changed=count;
        fs.writeFileSync(read(shot.name+'-diff'),PNG.sync.write(diff));
        if(count>width*height*.001) fail(shot.name+': '+count+' changed pixels');
      }
    }
  }
}
if(approve && !failures.length){
  fs.mkdirSync(baseline,{recursive:true});
  for(const name of list)fs.copyFileSync(read(name),path.join(baseline,name+'.png'));
  fs.writeFileSync(manifest,JSON.stringify({...meta,names:list},null,2));
}
const html = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
  '<title>Salieri · visual review</title><style>body{margin:4vw;background:#111a19;color:#eff9f2;font:16px system-ui}h1{letter-spacing:-1px}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(315px,100%),1fr));gap:22px}figure{margin:0}figcaption{margin:14px 0 8px;font-weight:600;text-transform:capitalize}a{color:#a2eac3}img{width:100%;display:block;border-radius:10px}.alpha{background:repeating-conic-gradient(#bbb 0 25%,#eee 0 50%) 50%/20px 20px}pre{white-space:pre-wrap;color:#ffaaa3}</style>'+
  '<h1>Salieri · Visual review</h1><p>'+shots.length+' scenes · '+meta.browser+' · '+failures.length+' issues</p>'+
  '<pre>'+failures.join('\n').replaceAll('&','&amp;').replaceAll('<','&lt;')+'</pre><main>'+
  shots.map(({name,transparent,changed})=>'<figure><figcaption>'+name.replaceAll('-',' ')+
    (changed?' · <a href="'+name+'-diff.png">'+changed+' pixels changed</a>':'')+
    '</figcaption><a href="'+name+'.png"><img class="'+(transparent?'alpha':'')+'" alt="'+name+'" src="'+name+'.png"></a></figure>').join('')+'</main>';
fs.writeFileSync(path.join(out,'index.html'),html);
console.log(path.join(out,'index.html'));
if(failures.length) process.exitCode=1;
