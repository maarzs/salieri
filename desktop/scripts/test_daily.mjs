// Headless production chat against the shipped Windows sidecar. No profile or API key required.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { preview } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const backend = path.resolve(root, '../release/win-unpacked/backend');
const python = path.join(backend, 'python/python.exe');
assert(fs.existsSync(python), 'Build release/win-unpacked first.');
assert(fs.existsSync(path.join(root, 'dist/index.html')), 'Build the production UI first.');
const assets=fs.readdirSync(path.join(root,'dist/assets'));
assert.equal(assets.filter(name=>/^tiny-.*\.png$/.test(name)).length,2,'Both model stills are packaged');
assert.deepEqual(assets.filter(name=>/^(?:arms|hair|heads|outfits|neutral|portrait|preview)-.*\.png$/.test(name)),[],
  'Retired character sheets must stay out of the desktop build');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'salieri-daily-'));
const port = 22000 + Math.floor(Math.random() * 15000);
const env = { ...process.env, APPDATA: profile, HF_HUB_OFFLINE: '1' };
for (const key of Object.keys(env)) if (/^(OPENAI_|SALIERI_|OLLAMA_)/.test(key)) delete env[key];

let proc, browser, server;
try {
  const data = path.join(profile, 'Salieri');
  fs.mkdirSync(data);
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ local_only: true, tts_enabled: false }));
  proc = spawn(python, ['-B', 'server.py', '--port', String(port)], {
    env, cwd: backend, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'],
  });
  let log = '';
  proc.stderr.on('data', chunk => { log += chunk; });
  for (let i = 0; i < 240 && proc.exitCode === null && !log.includes('server listening'); i++) await wait(250);
  assert(proc.exitCode === null && log.includes('server listening'), 'Sidecar failed to start.');
  server = await preview({ root, configFile: false, logLevel: 'error',
    preview: { host: 'localhost', port: 5174, strictPort: true } });
  browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const page = await browser.newPage({ viewport: { width: 420, height: 680 }, deviceScaleFactor: 1.25 });
  page.setDefaultTimeout(15000);
  let chatRequests=0, readId, cancelledRead, audioParts=0;
  page.on('websocket',ws=>{
    ws.on('framesent',({payload})=>{
      if(typeof payload!=='string')return;
      const packet=JSON.parse(payload);
      if(packet.type==='chat') chatRequests++;
      if(packet.type==='read_aloud') readId=packet.read_id;
      if(packet.type==='cancel_read') cancelledRead=packet.read_id;
    });
    ws.on('framereceived',({payload})=>{
      if(typeof payload!=='string')return;
      const packet=JSON.parse(payload);
      if(packet.type==='tts_audio' && packet.read_id && packet.read_id===readId && packet.audio) audioParts++;
    });
  });
  // Only native window management is stubbed. Keep the real useBackend and WebSocket.
  await page.addInitScript(port => {
    // Track actual decoded clips across cache hits. The short “Sure.” response
    // is 355 ms, while synthesized UI cues also use AudioBufferSourceNode.
    window.decodedClips=new WeakSet();
    const decode=BaseAudioContext.prototype.decodeAudioData;
    BaseAudioContext.prototype.decodeAudioData=function(...args){
      const result=decode.apply(this,args);
      result.then(buffer=>window.decodedClips.add(buffer),()=>{});
      return result;
    };
    // Existing installations can still have the retired appearance preference.
    localStorage.setItem('salieri.character.style','2d');
    let id = 0;
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: {label:'main'}, currentWebview: {label:'main'} },
      transformCallback: () => ++id, unregisterCallback: () => {},
      invoke: async cmd => {
        if (cmd === 'get_backend_port') return port;
        if (cmd === 'get_backend_status') return { port, running: true };
        if (cmd === 'plugin:event|listen') return ++id;
        if (cmd.endsWith('outer_position')) return { x: 0, y: 0 };
        return false;
      },
    };
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
  }, port);
  const box = page.locator('.input-area .message-editor textarea');
  const replies = page.locator('.message--salieri');
  async function open() {
    await page.goto('http://localhost:5174/');
    await page.locator('.mascot canvas[data-style="3d"]:visible').first().waitFor();
    const avatar=page.getByRole('button', { name: 'Expand chat' });
    assert.equal(await avatar.getAttribute('title'),null,'desktop hover has no tooltip');
    await avatar.press('Enter');
    await page.locator('.title-bar').getByText('Local Only', { exact: true }).waitFor();
  }
  async function ask(text, pattern) {
    const index = await replies.count();
    await box.fill(text);
    await box.press('Enter');
    const reply = replies.nth(index);
    await reply.getByText('Local', {exact:true}).waitFor({timeout:5000});
    const actual = await reply.innerText();
    assert.match(actual, pattern, text + ' → ' + actual);
    console.log('PASS', text);
    return actual;
  }
  const suggested = page.getByRole('group', {name:'Suggested replies'});
  async function choose(name, pattern) {
    const index = await replies.count();
    await suggested.getByRole('button', {name, exact:true}).click({timeout:5000});
    const reply = replies.nth(index);
    await reply.getByText('Local', {exact:true}).waitFor({timeout:5000});
    assert.match(await reply.innerText(), pattern);
    console.log('PASS button', name);
  }
  async function snapshot(name) {
    if (process.env.SALIERI_SCREENSHOTS === '1') {
      await wait(350);
      await page.screenshot({path:path.join(root,'visual-results',name+'-071.png')});
    }
  }
  await open();
  await page.locator('.companion-portrait canvas[data-style="3d"]:visible').waitFor();
  console.log('PASS Production 3D desktop and header with a legacy appearance preference.');
  assert.equal(await page.locator('.companion-portrait [title],.message-editor [title]').count(),0);
  await snapshot('welcome');
  // Check that desktop-only actions never reach the chat socket.
  const originalCount=chatRequests;
  const typeLocal=async text=>{await box.fill(text);await box.press('Enter');};
  await typeLocal('open check-ins');
  const notice=page.getByLabel('Notice plans for tomorrow');
  assert.equal(await notice.isChecked(),false);
  await notice.check();
  await page.keyboard.press('Escape');
  await typeLocal('I have a job interview tomorrow');
  await page.getByText(/ask about your job interview/).waitFor();
  const invalidCheck='please ask me about my audition tomorrow at 28:30';
  await typeLocal(invalidCheck);
  await page.getByText(/Check the topic and time/).waitFor();
  assert.equal(await box.inputValue(),invalidCheck);
  assert.equal(chatRequests,originalCount);
  await typeLocal('please ask me about my audition tomorrow at 6 p.m.');
  await page.getByText(/ask about your audition/).waitFor();
  await open();
  await typeLocal('open check-ins');
  assert.equal(await notice.isChecked(),true);
  await notice.uncheck();
  for(const name of ['my job interview','my audition']){
    await page.getByRole('button',{name:'Remove '+name}).click();
  }
  await page.keyboard.press('Escape');
  await typeLocal('open pocket');
  await page.locator('.pocket input').setInputFiles([
    {name:'tea.txt',mimeType:'text/plain',buffer:Buffer.from('Pour water')},
    {name:'tea.txt',mimeType:'text/plain',buffer:Buffer.from('Steep')}]);
  await page.getByRole('button',{name:'Pack ZIP'}).click();
  const [archive]=await Promise.all([page.waitForEvent('download'),
    page.getByRole('link',{name:/Save ZIP/}).click({timeout:6000})]);
  const {unzipSync}=await import('fflate');
  const contents=unzipSync(fs.readFileSync(await archive.path()));
  assert.deepEqual(Object.values(contents).map(x=>Buffer.from(x).toString()).sort(),['Pour water','Steep']);
  await page.getByRole('button',{name:'Clear all'}).click();
  await page.keyboard.press('Escape');
  assert.equal(chatRequests,originalCount);
  console.log('PASS Pack ZIP, duplicate names, opt-in check-ins, reload and deletion with zero chat packets.');
  const time = () => new Date().toTimeString().slice(0, 5);
  const before = time();
  const answer = await ask('what time is it now', /\d\d:\d\d/);
  assert(answer.includes(before) || answer.includes(time()));
  await ask('Hello Salieri!',/window|audience/);
  await box.fill('Write a science fiction story');
  await box.press('Enter');
  const offline=page.getByRole('group',{name:'Local options'});
  await offline.getByRole('button',{name:'Browse actions'}).click();
  await page.getByRole('dialog',{name:'Quick actions'}).waitFor();
  await page.keyboard.press('Escape');
  await ask('aku capek',/timer lima menit/);
  await choose('No thanks',/nothing changed/);
  await ask("I'm tired",/five-minute/);
  await choose('Start timer',/5 minutes/);
  await ask('cancel it',/Cancelled/);
  await ask('start a 30 second timer for the eggs',/eggs/);
  await ask('give it another ten seconds',/extended/);
  await ask('cancel it',/Cancelled/);
  console.log('PASS Local help, explicit break confirmation and labeled timer follow-ups.');
  if(process.env.SALIERI_STAGE_TEST==='1'){
    // Use the actual production audio element. No mock timeline or fake model.
    const playing=page.locator('.mascot[data-show] canvas[data-style="3d"]:visible');
    const stop=page.getByRole('button',{name:'Stop playback',exact:true});
    const check=async(text,kind)=>{
      await ask(text,/./);
      await page.locator('.mascot[data-show="'+kind+'"]').waitFor({timeout:5000});
      await playing.waitFor();
    };
    await check('sing for me','sing');
    await stop.waitFor();
    await page.waitForTimeout(650);
    const first=await playing.evaluate(c=>c.toDataURL());
    await page.waitForTimeout(320);
    assert.ok(await playing.evaluate(c=>c.toDataURL())!==first, 'Singing should move the 3D model');
    await page.screenshot({path:path.join(root,'visual-results','stage-singing.png')});
    const n=await replies.count();
    const seek=page.getByRole('slider',{name:'Performance position'});
    await page.getByRole('button',{name:'Pause performance'}).click();
    await seek.press('End');
    await seek.press('ArrowLeft');
    await page.waitForTimeout(260);
    assert.ok(Number(await seek.inputValue())>6);
    await page.getByRole('button',{name:'Encore',exact:true}).click();
    await page.getByRole('button',{name:'Pause performance'}).waitFor();
    assert.ok(Number(await seek.inputValue())<2);
    assert.equal(await replies.count(),n,'Replay must not append chat messages');
    await stop.waitFor();
    await check('again','sing');
    await check('something else','sing');
    await check('sing a duet','sing');
    await check('play a violin','violin');
    await page.waitForTimeout(600);
    await page.screenshot({path:path.join(root,'visual-results','stage-violin.png')});
    await check('again','violin');
    await check('something else','music_box');
    await page.waitForTimeout(1050);
    await page.screenshot({path:path.join(root,'visual-results','stage-box.png')});
    await ask('stop',/stopp|cut/i);
    await stop.waitFor({state:'hidden',timeout:2000});
    for(const [request,kind] of [['hum something','hum'],['play some music','violin'],['conduct for me','music'],['dance for me','dance']]){
      await check(request,kind);
      await stop.click();
      await playing.waitFor({state:'hidden',timeout:1800});
    }
    await check('make me laugh','joke');
    await check('spin around','spin');
    await check('take a bow','bow');
    await check("I'm tired",'tired');
    await check('nyanyi dong','sing');
    await stop.waitFor({state:'hidden',timeout:15000});
    await playing.waitFor({state:'hidden',timeout:1200});
    await box.fill('Unfinished draft');
    await page.keyboard.press('Control+k');
    const lookup=page.getByRole('combobox',{name:'Search actions and tasks'});
    await lookup.fill('performance');
    await lookup.press('Enter');
    const list=page.getByRole('combobox',{name:'Search performances'});
    await snapshot('repertoire');
    await list.fill('kotak musik');
    await list.press('Enter');
    await page.locator('.mascot[data-show="music_box"]').waitFor({timeout:5000});
    assert.equal(await box.inputValue(),'Unfinished draft');
    await stop.click();
    await playing.waitFor({state:'hidden',timeout:1800});
    await page.keyboard.press('Control+k');
    await lookup.fill('could you start a 5 minute timer for tea');
    await page.getByRole('option',{name:/Start 5m .*tea/}).waitFor();
    await page.keyboard.press('Escape');
    await box.clear();
    console.log('PASS Ctrl+K stage and timer lookup preserve the draft.');
    console.log('PASS Real local stage playback, changing frames, encore, natural finish, typed and button stops.');
  }
  await ask('And what time will it be 25 minutes from now?', /\d\d:\d\d/);
  await ask('hari ini hari apa?', /\d{4}/);
  await ask('add a task to finish the slides today', /finish the slides/);
  await ask('what time is it?', /\d\d:\d\d/);
  await ask('no, I meant tomorrow', /Moved .*finish the slides/i);
  await ask('maksudku hari ini', /Moved .*finish the slides/i);
  await ask('take a note', /write down/);
  await ask('Use the blue cover for the slides', /Note saved/);
  await ask('remind me to stretch in 10 minutes', /stretch/);
  await ask("what’s on my plate today?", /Task #1.*finish the slides/);
  await ask('run a 30 second timer', /30 seconds/);
  await ask('how much longer?', /left/);
  await ask('pause it', /paused/);
  await ask('take 5 seconds off it', /Took 5 seconds off/i);
  await ask('resume it', /resumed/);
  await ask('cancel it', /Cancelled/);
  await ask('what timers do I have?', /No timers/);
  await ask('set a timer for 3 seconds', /3 seconds/);
  await page.keyboard.press('Escape');
  const alarm=page.locator('.speech-bubble').filter({hasText:/3 seconds elapsed/});
  await alarm.waitFor({timeout:9000});
  await alarm.click();
  await page.getByRole('button',{name:'Expand chat'}).press('Enter');
  await page.locator('.message--system').filter({hasText:/3 seconds elapsed/}).waitFor({timeout:9000});
  console.log('PASS Timer fired in character view and was dismissed inline.');
  const count = await replies.count();
  await open();
  await replies.nth(count - 1).waitFor();
  await ask('what reminders do I have?', /Reminder #\d+.*stretch/);
  await ask('what was my note about the slides?', /blue cover/);
  await ask('/remind me at 14:00 to send the deck', /send the deck/);
  await ask('list reminders', /send the deck/);
  await ask('/note Use the blue cover for the slides', /Note saved/);
  await ask('/notes about slides', /blue cover/);
  await ask('Put check the links on my list for today', /check the links/);
  await ask('Which tasks are due today?', /check the links/);
  await ask('mark that as done', /Which task/);
  await snapshot('pick-task');
  await choose(/check the links/i, /Completed.*check the links/);
  await ask('remind me to call Sam', /When/);
  await ask('what time is it now?', /\d\d:\d\d/);
  await ask('in half an hour', /call Sam/);
  await ask('actually make it in 45 minutes instead', /Moved.*Sam/);
  await ask('Have I got any reminders about Sam?', /Reminder #.*Sam/);
  await ask('set a timer', /how long/i);
  await box.fill('draft to keep');
  await choose('5 min', /5 minutes/);
  assert.equal(await box.inputValue(), 'draft to keep');
  await ask('actually make it 30 seconds instead', /30 seconds/);
  await ask('cancel it', /Cancelled/);
  await ask('remind me in 3 seconds to water fern', /water fern/);
  const actions = page.getByRole('group', {name:'Reminder actions'});
  await actions.waitFor({timeout:9000});
  await snapshot('alert');
  assert(await actions.evaluate(group => {
    const bounds = group.closest('.messages-container').getBoundingClientRect();
    const box = group.getBoundingClientRect();
    return box.top >= bounds.top && box.bottom <= bounds.bottom;
  }), 'Both reminder actions should be fully visible without scrolling');
  await open();
  await page.locator('.chat-alert').filter({hasText:/water fern/}).waitFor({timeout:5000});
  await snapshot('recovered');
  await actions.getByRole('button', {name:'Snooze 10 min'}).click();
  await actions.waitFor({state:'hidden',timeout:5000});
  await ask('list reminders', /water fern/);
  await ask('remind me in 3 seconds to check the oven', /check the oven/);
  await page.goto('about:blank');
  await wait(4000);
  await open();
  const recovered = page.locator('.chat-alert').filter({hasText:/check the oven/});
  await recovered.getByRole('button', {name:'Dismiss'}).click({timeout:5000});
  await recovered.waitFor({state:'hidden',timeout:5000});
  await open();
  await ask('list reminders', /water fern/);
  assert.equal(await actions.count(), 0);
  await ask('remind me in 3 seconds to open the window', /open the window/);
  await page.keyboard.press('Escape');
  const desktopAlert=page.locator('.check-bubble[aria-label="Desktop reminder"]');
  await desktopAlert.getByText(/open the window/).waitFor({timeout:9000});
  await desktopAlert.getByRole('button',{name:'Dismiss'}).click();
  await desktopAlert.waitFor({state:'hidden',timeout:3000});
  await page.getByRole('button',{name:'Expand chat'}).press('Enter');
  await page.getByRole('group',{name:'Reminder actions'}).waitFor({state:'hidden'});
  console.log('PASS Dismiss reminder in desktop bubble.');
  await ask('remind me every Friday to Check seedlings', /What time.*Check seedlings/);
  await choose('Noon', /12:00.*Check seedlings/);
  await ask('cancel it', /Cancelled/);
  await ask('ingetin aku setiap Senin jam 8.15 pagi buat Olahraga', /08:15.*Olahraga/);
  await ask('make it every weekday', /every weekday.*08:15.*Olahraga/);
  await ask('actually every Tuesday at 4:45 pm', /16:45.*Olahraga/);
  await ask('make it just once', /Olahraga.*once/);
  await ask('cancel it', /Cancelled/);
  assert.doesNotMatch(await ask('list reminders', /water fern/),/Olahraga/);
  const button = name => page.getByRole('button', {name, exact:true});
  await button('Planner').click({timeout:4000});
  const planner = page.getByRole('dialog', {name:'Planner'});
  await snapshot('planner');
  await planner.getByRole('button',{name:'Tasks',exact:true}).click();
  await planner.getByLabel('Filter Tasks').selectOption({label:'Done'});
  await planner.getByLabel('Search Tasks').fill('links');
  assert.match(await planner.innerText(), /check the links/);
  assert.doesNotMatch(await planner.innerText(), /finish the slides/);
  await snapshot('filtered');
  await button('Close planner').click();
  await box.fill('Bring chairs');
  await box.press('Shift+Enter');
  await box.pressSequentially('Check projector');
  const unsent = 'Bring chairs\nCheck projector';
  assert.equal(await box.inputValue(),unsent);
  await snapshot('draft');
  const transcript = page.locator('.messages-container');
  await page.waitForFunction(() => {
    const el = document.querySelector('.messages-container');
    return el.scrollHeight - el.scrollTop - el.clientHeight < 3;
  }, undefined, {timeout:2000});
  await transcript.evaluate(el => { el.scrollTop = 150; });
  const jump = button('Jump to latest message');
  await jump.waitFor();
  await box.press('Shift+Enter');
  await page.waitForFunction(() => document.querySelector('.message-editor textarea').clientHeight >= 60);
  assert(await transcript.evaluate(el => el.scrollTop < 175));
  await box.press('Backspace');
  await jump.click();
  await jump.waitFor({state:'hidden'});
  await button('New chat').click();
  await page.locator('.welcome').waitFor({timeout:5000});
  assert.equal(await box.inputValue(),'');
  await box.fill('second draft');
  await button('Chats').click();
  const original = page.locator('.chat-results button').filter({hasText:'what time is it now'});
  await original.waitFor({timeout:5000});
  const pin=original.locator('..').getByRole('button',{name:/^Pin /});
  await pin.click();
  await original.locator('..').getByRole('button',{name:/^Unpin /}).waitFor();
  assert.match(await page.locator('.chat-thread').first().innerText(),/what time is it now/);
  const remember=page.getByLabel('Remember unsent text on this device');
  assert.equal(await remember.isChecked(),false);
  assert.equal(await page.evaluate(()=>localStorage.getItem('salieri.drafts.v1')),null);
  await remember.check();
  await snapshot('chats');
  await original.click();
  await replies.first().waitFor({timeout:5000});
  assert.equal(await box.inputValue(),unsent);
  await open();
  await page.waitForFunction(value=>document.querySelector('.input-area textarea')?.value===value,unsent,{timeout:6000});
  await button('Chats').click();
  await remember.uncheck();
  assert.equal(await page.evaluate(()=>localStorage.getItem('salieri.drafts.v1')),null);
  await button('Close chats').click();
  assert.equal(await box.inputValue(),unsent);
  console.log('PASS Draft recovery after reload and deletion of persisted copies.');
  await button('Settings').click();
  await snapshot('settings');
  await button('Voice').click();
  await button('Speaking voice').click();
  await page.locator('#speaking-voice:focus').waitFor({timeout:4000});
  if (process.env.SALIERI_VOICE_TEST === '1') {
    const engine=page.locator('select').filter({has:page.locator('option[value="qwen"]')});
    assert.equal(await engine.inputValue(),'puff');
    // Observe the bytes given to the actual browser player without replacing playback.
    await page.evaluate(()=>{
      const play=HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play=function(){
        if(this.src.startsWith('data:audio/wav;base64,')) window.lastPreview=this.src.split(',')[1];
        return play.call(this);
      };
    });
    const {render,packWave,rate}=await import('../voice-lab/sound.js');
    for(const [name,gender] of [['salieri','female'],['maestro','male']]){
      const {voice}=JSON.parse(fs.readFileSync(path.join(root,'voice-lab',name+'.json'),'utf8'));
      const {pcm}=render("Oh, you're back! Missed me?",{...voice,variation:voice.variation/100},gender==='male');
      const expected=Buffer.from(packWave(pcm,rate));
      await page.evaluate(()=>{window.lastPreview=''});
      await button('Preview '+gender+' voice').click();
      await page.getByText('Playing…',{exact:true}).waitFor({timeout:5000});
      const actual=Buffer.from(await page.evaluate(()=>window.lastPreview),'base64');
      assert(actual.equals(expected),name+' differs from Voice Studio');
      fs.writeFileSync(path.join(root,'visual-results',name+'-puff.wav'),actual);
      await page.waitForFunction(()=>!document.querySelector('.character-voices button').disabled);
    }
    console.log('PASS Both Puff preview WAVs matched Voice Studio byte for byte.');
    await engine.selectOption('qwen');
    await page.getByText('Turn off Local Only to download the voice.').waitFor({timeout:4000});
    assert.equal(await button('Install enhanced voice').count(),0);
    await engine.selectOption('elevenlabs');
    await page.getByText('Local Only is on. Bundled voices will play instead.').waitFor({timeout:4000});
    assert.equal(await page.locator('.character-voices button:disabled').count(),2);
    await engine.selectOption('bundled');
    const clips=assets.filter(name=>name.endsWith('.ogg'));
    assert.equal(clips.length,192);
    await page.evaluate(async files=>{
      const ctx=new AudioContext();
      try {
        for (const file of files) {
          const decoded=await ctx.decodeAudioData(await (await fetch('/assets/'+file)).arrayBuffer());
          if(decoded.duration<0.08 || decoded.duration>5) throw Error('Invalid clip '+file);
        }
      } finally {await ctx.close();}
    },clips);
    console.log('PASS Local Only blocks online previews and installs. All 192 reaction files decoded.');
    assert.equal(await page.locator('.character-voices button').count(), 2);
    for (const name of ['female','male']) {
      const sample = button('Preview '+name+' voice');
      await sample.click();
      await page.getByText('Playing…',{exact:true}).waitFor({timeout:20000});
      await snapshot('preview-'+name);
      await page.waitForFunction(() => !document.querySelector('.character-voices button').disabled);
    }
    console.log('PASS Offline voice previews played to completion.');
  }
  await button('Character').click();
  await button('Appearance').click();
  await page.locator('#character-appearance:focus').waitFor({timeout:4000});
  await snapshot('appearance');
  await button('Close settings').click();
  assert.equal(await box.inputValue(),unsent);
  console.log('PASS Planner filters, multiline drafts across conversations and settings.');
  // Validate decoding against Vite's production URLs, including transparent
  // padding between props, instead of relying on the inline visual fixture.
  const artFiles=fs.readdirSync(path.join(root,'dist/assets')).filter(name=>name.endsWith('.webp'));
  const grids={care:[4,4],keepsakes:[4,4],furniture:[3,2],desk:[1,1],study:[1,1],lake:[1,1],morning:[1,1],lamplight:[1,1],daylight:[1,1]};
  for (const [sheet,grid] of Object.entries(grids)) {
    const asset=artFiles.find(file=>file.startsWith(sheet+'-'));
    assert(asset,'Missing artwork '+sheet);
    const cells=await page.evaluate(async ([asset,cols,rows])=>{
      const image=new Image();
      image.src='/assets/'+asset;
      await image.decode();
      const canvas=document.createElement('canvas');
      canvas.width=cols*64;
      canvas.height=rows*64;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      return Array.from({length:cols*rows},(_,index)=>{
        const pixels=ctx.getImageData(index%cols*64,Math.floor(index/cols)*64,64,64).data;
        let solid=0,clear=0;
        for(let i=3;i<pixels.length;i+=4) {
          if (pixels[i]>180) solid++;
          if (pixels[i]<12) clear++;
        }
        return {solid,clear};
      });
    },[asset,...grid]);
    for (const [i,cell] of cells.entries()){
      assert(cell.solid>275,sheet+' cell '+i+' is empty');
      if (cells.length>1 || sheet==='desk') assert(cell.clear>200,sheet+' cell '+i+' lost transparency');
    }
  }
  console.log('PASS All nine local WebP images decoded, with visible art and expected transparency.');
  const priorRequests=chatRequests;
  await button('Chats').click();
  await page.locator('.chat-thread').first().getByRole('button',{name:/^Unpin /}).waitFor();
  await button('Close chats').click();
  const priorDraft=await box.inputValue();
  await page.keyboard.press('Control+f');
  const currentSearch=page.getByRole('searchbox',{name:'Find in this chat'});
  await currentSearch.waitFor();
  await page.locator('.chat-thread .rename-chat').click();
  const nameField=page.getByRole('textbox',{name:'Chat name',exact:true});
  await nameField.fill('Lantern desk');
  await snapshot('chat-rename');
  await nameField.press('Enter');
  await page.locator('.chat-thread strong').filter({hasText:'Lantern desk'}).waitFor();
  await currentSearch.fill('what time is it now');
  await currentSearch.press('Enter');
  await page.locator('.chat-results button').filter({hasText:'Lantern desk'}).first().waitFor();
  await button('Close chats').click();
  await button('Chats').click();
  await page.getByRole('button',{name:'Rename Lantern desk'}).click();
  await nameField.fill('');
  await nameField.press('Enter');
  await page.locator('.chat-thread strong').filter({hasText:'what time is it now'}).waitFor();
  await button('Close chats').click();
  assert.equal(await box.inputValue(),priorDraft);
  console.log('PASS Rename, Ctrl+F scoped search and reset title with unsent text.');
  const source=page.locator('.message--user').last();
  const text=await source.locator('.bubble-text').innerText();
  await source.getByRole('button',{name:'Message actions'}).click();
  await button('Plan').click();
  await button('Plan Notes').click();
  const field=page.locator('.agenda textarea[aria-label=Text]');
  assert.equal(await field.inputValue(),text.trim());
  await field.fill('Lantern sketch for Thursday');
  await page.locator('.agenda').getByRole('button',{name:'Save',exact:true}).click();
  await page.locator('.agenda article').filter({hasText:'Lantern sketch'}).waitFor();
  await button('Close planner').click();
  await page.keyboard.press('Control+k');
  const finder=page.getByRole('combobox',{name:'Search actions and tasks'});
  await finder.fill('thursday lantern');
  await page.locator('.actions [role=option]').filter({hasText:'Lantern sketch'}).waitFor();
  await finder.press('Enter');
  assert.equal(await field.inputValue(),'Lantern sketch for Thursday');
  await page.locator('.agenda').getByRole('button',{name:'Cancel'}).click();
  await button('Close planner').click();
  assert.equal(await box.inputValue(),priorDraft);
  console.log('PASS Pinned chat, editable message to note and keyboard planner search.');
  const runAction=async phrase=>{
    await page.keyboard.press('Control+k');
    await finder.fill(phrase);
    await finder.press('Enter');
  };
  await runAction('remind desk watering');
  const repeat=planner.getByLabel('Repeat',{exact:true});
  assert.equal(await field.inputValue(),'desk watering');
  await repeat.selectOption('daily');
  await planner.getByRole('button',{name:'Save'}).click();
  const entry=planner.locator('article').filter({hasText:'desk watering'});
  await entry.filter({hasText:'daily'}).waitFor();
  await button('Close planner').click();
  await runAction('desk watering');
  assert.equal(await repeat.inputValue(),'daily');
  await repeat.selectOption('weekly');
  await planner.getByRole('button',{name:'Save'}).click();
  await entry.filter({hasText:'weekly'}).waitFor();
  await entry.getByRole('button',{name:'Edit'}).click();
  await repeat.selectOption('');
  await planner.getByRole('button',{name:'Save'}).click();
  await entry.waitFor();
  assert.doesNotMatch(await entry.innerText(),/weekly/);
  await button('Close planner').click();
  await runAction('task buy ink tomorrow');
  assert.equal(await field.inputValue(),'buy ink');
  const nextDay=new Date();nextDay.setDate(nextDay.getDate()+1);
  assert.equal(await planner.getByLabel('Due',{exact:true}).inputValue(),nextDay.toLocaleDateString('sv-SE'));
  await planner.getByRole('button',{name:'Cancel'}).click();
  await button('Close planner').click();
  for(const [query,title] of [['ingatkan minum besok jam 8','minum'],['remind me tomorrow at 8 am to call Sam','call Sam']]){
    await runAction(query);
    assert.equal(await field.inputValue(),title);
    assert.equal(await planner.getByLabel('Due',{exact:true}).inputValue(),nextDay.toLocaleDateString('sv-SE')+'T08:00');
    await planner.getByRole('button',{name:'Cancel'}).click();
    await button('Close planner').click();
  }
  await runAction('1m30s basil');
  const basil=page.locator('.timers>div').filter({hasText:'basil'});
  await basil.waitFor();
  assert.match(await basil.innerText(),/01:[23]\d/);
  await basil.getByRole('button',{name:'Pause timer'}).click();
  await basil.getByRole('button',{name:'Resume timer'}).waitFor();
  await basil.getByRole('button',{name:/Adjust timer/}).click();
  const adjust=page.getByRole('dialog',{name:'Adjust timer'});
  await adjust.getByLabel('Duration').fill('2m 30s');
  await snapshot('timer-adjust');
  await adjust.getByRole('button',{name:'Set remaining'}).click();
  await basil.getByText('02:30').waitFor();
  await basil.getByRole('button',{name:'Resume timer'}).click();
  await basil.getByRole('button',{name:'Pause timer'}).waitFor();
  await basil.getByRole('button',{name:/Cancel timer/}).click();
  await basil.waitFor({state:'detached'});
  assert.equal(await box.inputValue(),priorDraft);
  console.log('PASS Weekly reminder changes, quick timer and cancellation with the local database.');

  await page.evaluate(()=>{
    window.petVoices=0;
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      if(window.decodedClips.has(this.buffer) && this.buffer.getChannelData(0).some(v=>Math.abs(v)>.001)){
        window.petVoices++;
      }
      return start.apply(this,args);
    };
  });
  await box.fill('Could you show me your room?');
  await box.press('Enter');
  await page.locator('.home-scene').waitFor({timeout:4500});
  await page.locator('.home-resident button').click();
  await page.waitForFunction(()=>window.petVoices>0,null,{timeout:4000});
  for(let i=0;i<3;i++) await page.locator('.home-prop[data-item=plant]').click();
  await button('Close companion').click();
  await box.fill('open your sticker book');
  await box.press('Enter');
  await page.locator('.album [data-earned=true]').filter({hasText:'Butterfly Guest'}).waitFor({timeout:4000});
  await button('Close companion').click();
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{readText:async()=>'Test clipboard text'}}));
  await page.keyboard.press('Control+k');
  await page.locator('.actions').getByText('Clipboard tools',{exact:true}).click();
  assert.equal(await page.locator('#clipboard-tools-input').inputValue(),'Test clipboard text');
  assert(await button('Translate').isDisabled());
  assert(await button('Summarize').isDisabled());
  assert(await button('Explain').isDisabled());
  assert(await button('Read aloud').isEnabled());
  const clipboardInput=page.locator('#clipboard-tools-input');
  await clipboardInput.fill('Meet (https://example.org/page). Ask lee@example.org or Lee@example.org');
  await button('Links').click();
  assert.equal(await clipboardInput.inputValue(),'https://example.org/page');
  await button('Undo').click();
  await button('Emails').click();
  assert.equal(await clipboardInput.inputValue(),'lee@example.org');
  await button('Undo').click();
  await page.locator('#clipboard-tools-input').fill('She held the lantern.\nThe path wound uphill.');
  await button('Join lines').click();
  assert.equal(await page.locator('#clipboard-tools-input').inputValue(),'She held the lantern. The path wound uphill.');
  await button('Undo').click();
  if(process.env.SALIERI_VOICE_TEST==='1'){
    const stopReading=page.locator('.clipboard-tools').getByRole('button',{name:'Stop reading',exact:true});
    await button('Read aloud').click();
    await stopReading.waitFor({timeout:10000});
    for(let i=0;i<200 && !audioParts;i++) await wait(100);
    assert.ok(audioParts>0,'Expected a real offline speech packet');
    await stopReading.click();
    await button('Read aloud').waitFor({timeout:5000});
    const previous=readId;
    await page.locator('#clipboard-tools-input').fill('This paragraph is read on this device. '.repeat(40));
    await button('Read aloud').click();
    await stopReading.waitFor();
    await page.evaluate(()=>{
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await button('Read aloud').waitFor({timeout:5000});
    assert.ok(readId && previous!==readId);
    assert.equal(cancelledRead,readId);
    console.log('PASS Offline narration, stop, and targeted cancellation on simulated window hide.');
  }
  await button('Close clipboard tools').click();
  await button('Settings').click();
  await button('Character').click();
  await button('Character studio').click();
  await button('Lake').click();
  await button('Details').click();
  await page.locator('.pack-studio input[type=text]').fill('Dawn');
  await button('Apply & save').click();
  await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--surface')==='#10252b');
  await open();
  await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--surface')==='#10252b');
  await button('Settings').click();
  await button('Character').click();
  await button('Character studio').click();
  await button('Details').click();
  assert.equal(await page.locator('.pack-studio input[type=text]').inputValue(),'Dawn');
  await button('Close studio').click();
  await button('Restore built-in art and voice').click();
  await page.waitForFunction(()=>!document.documentElement.style.getPropertyValue('--surface'));
  assert.equal(chatRequests,priorRequests);
  console.log('PASS Local Only clipboard controls and pack save, reload and reset.');
  await button('Close settings').click();
  await runAction('5m greens');
  await page.locator('.timers>div').filter({hasText:'greens'}).waitFor();
  await box.fill('Work with me');
  await box.press('Enter');
  await page.locator('.app-container--compact [data-work=true]').waitFor({timeout:6500});
  assert.equal(chatRequests,priorRequests);
  const checkFocus=async (duration,paused)=>page.waitForFunction(([duration,paused])=>{
    const f=JSON.parse(localStorage.getItem('salieri.focus.v1'))?.active;
    return duration ? f?.duration===duration*60000 && !!f.paused===paused : f===null;
  },[duration,paused],{timeout:3000});
  await checkFocus(25,false);
  await page.getByRole('button',{name:/Show all timers/}).click();
  const greens=page.locator('.timers>div').filter({hasText:'greens'});
  await greens.getByRole('button',{name:/Cancel timer/}).click();
  await greens.waitFor({state:'detached'});
  await checkFocus(25,false);
  console.log('PASS Timer controls remain reachable during focus.');
  const command=async text=>{await box.fill(text);await box.press('Enter');};
  await command('pause focus');
  await checkFocus(25,true);
  await command('pause focus');
  await command('start a 12 minute focus session');
  await page.getByText(/Stop it first/).waitFor();
  await checkFocus(25,true);
  await command('resume focus');
  await checkFocus(25,false);
  const notices=page.locator('.message--system');
  const nextNotice=await notices.count();
  await command('how much focus time is left?');
  await notices.nth(nextNotice).filter({hasText:/^Focus · [0-9]+:[0-9]{2} left[.]/}).waitFor();
  await checkFocus(25,false);
  await command('stop focus');
  await checkFocus(0,false);
  await command('mulai fokus 12 menit');
  await checkFocus(12,false);
  if(process.env.SALIERI_ROUND_TEST==='1'){
    await button('Expand chat').press('Enter');
    await command('stop focus');
    await checkFocus(0,false);
    await page.keyboard.press('Control+k');
    await finder.fill('pomodoro');
    await finder.press('Enter');
    await page.locator('.focus-fields button').filter({hasText:'sprint'}).click();
    await page.getByLabel('Focus minutes').fill('1');
    await page.getByLabel('Break minutes').press('Home');
    await button('Start focus').click();
    await checkFocus(1,false);
    const readLog=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('salieri.focus.v1')));
    const garden=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('salieri.garden.v1')));
    const beforeGrowth=(await garden()).growth;
    const startLog=await readLog();
    assert.deepEqual(startLog.active.plan,{work:1,rest:1,rounds:2});
    console.log('Running one real minute of focus and a one-minute break.');
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('salieri.focus.v1')).active?.phase==='break',null,{timeout:75000});
    assert.equal((await readLog()).blocks.length,startLog.blocks.length+1);
    await button('Start round 2').waitFor({timeout:75000});
    assert.equal((await garden()).growth,beforeGrowth+1);
    await checkFocus(1,true);
    await open();
    await checkFocus(1,true);
    await button('Start round 2').click();
    assert.equal((await garden()).growth,beforeGrowth+1);
    await checkFocus(1,false);
    assert.equal((await readLog()).blocks.length,startLog.blocks.length+1);
    await button('End timer').click();
    await checkFocus(0,false);
    console.log('PASS Timed break, second round restart, resume and end. One completed block.');
  }
  assert.equal(chatRequests,priorRequests);
  console.log('PASS Room, WAV playback, collectible, focus desk and local session controls. Zero chat requests.');
  assert(!log.includes('HTTP Request: POST'));
  console.log('PASS Daily chat, timer firing, history, note and reminder recovery. Local Only.');
} finally {
  await browser?.close();
  await server?.close();
  if (proc && proc.exitCode === null) {
    const exit = once(proc, 'exit');
    proc.kill();
    await exit;
  }
  fs.rmSync(profile, {recursive:true, force:true, maxRetries:3});
}
