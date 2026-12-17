import {build} from 'vite';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';
import pixelmatch from 'pixelmatch';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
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
  build:{write:false,assetsInlineLimit:Infinity,rollupOptions:{input:path.join(here,'fixture.jsx')}}});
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
    fail('Unexpected request: '+url.origin+url.pathname);
    return route.abort();
  });
  await page.goto('http://localhost/?'+query);
  await page.locator('.mascot canvas:visible').waitFor();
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
async function testPetMotion(){
  // Use the running renderer for gesture and motion checks, independent of static snapshots.
  const p=await open('animate');
  const character=p.locator('.mascot');
  const box=await character.boundingBox();
  await character.click({modifiers:['Shift'],position:{x:box.width/2,y:box.height*.18}});
  await p.locator('.mascot[data-mood=happy]').waitFor();
  await character.click({modifiers:['Shift'],position:{x:box.width/2,y:box.height*.34}});
  await p.locator('.mascot[data-mood=surprised]').waitFor();
  await character.press('Shift+F10');
  await p.setViewportSize({width:420,height:680});
  await p.locator('.pet-panel[open]').waitFor();
  await button(p,'Play');
  await button(p,'Ball');
  const canvas=p.locator('.pet-stage canvas');
  // Locate the orange ball independently of the character's normal idle movement.
  const height=await canvas.evaluate(async el=>{
    const ctx=el.getContext('2d');
    const samples=[];
    const start=performance.now();
    do {
      const pixels=ctx.getImageData(255,180,75,200).data;
      for(let i=0;i<pixels.length;i+=4){
        if(pixels[i]===255 && pixels[i+1]===138 && pixels[i+2]===92){
          samples.push(Math.floor(i/300));
          break;
        }
      }
      if(samples.length>1 && Math.max(...samples)-Math.min(...samples)>25) break;
      await new Promise(done=>requestAnimationFrame(done));
    } while(performance.now()-start<3000);
    return Math.max(...samples)-Math.min(...samples);
  });
  assert.ok(height>25,'The ball should travel while motion is enabled');
  await p.close();
}

async function scenes(){
  await testPetMotion();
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
  await page.keyboard.press('Escape');
  await page.locator('.planner-open').click();
  await page.locator('.day-card').waitFor();
  await snap(page,'planner');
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
    await p.getByLabel('Behavior mode').selectOption('assistant');
    assert.equal((await saved()).mode,'assistant');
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
    await button(p,'Close companion');
    assert.deepEqual((await saved()).outfit,{});
    await p.close();
  }
  for(const phase of ['listening','thinking','speaking']){
    const p=await open('phase='+phase,1,420,680);
    await snap(p,'voice-'+phase);
    await p.close();
  }
}
try {await scenes();} finally {await browser.close();}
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
