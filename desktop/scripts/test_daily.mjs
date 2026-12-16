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
  page.setDefaultTimeout(35000);
  // Only native window management is stubbed. Keep the real useBackend and WebSocket.
  await page.addInitScript(port => {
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
  const box = page.locator('.input-area input[type=text]');
  const replies = page.locator('.message--salieri');
  async function open() {
    await page.goto('http://localhost:5174/');
    await page.getByRole('button', { name: 'Expand chat' }).press('Enter');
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
  await open();
  const time = () => new Date().toTimeString().slice(0, 5);
  const before = time();
  const answer = await ask('what time is it now', /\d\d:\d\d/);
  assert(answer.includes(before) || answer.includes(time()));
  await ask('And what time will it be 25 minutes from now?', /\d\d:\d\d/);
  await ask('hari ini hari apa?', /\d{4}/);
  await ask('add a task to finish the slides today', /finish the slides/);
  await ask('take a note', /write down/);
  await ask('Use the blue cover for the slides', /Note saved/);
  await ask('remind me to stretch in 10 minutes', /stretch/);
  await ask("what’s on my plate today?", /Task #1.*finish the slides/);
  await ask('run a 30 second timer', /30 seconds/);
  await ask('how much longer?', /left/);
  await ask('pause it', /paused/);
  await ask('resume it', /resumed/);
  await ask('cancel it', /Cancelled/);
  await ask('what timers do I have?', /No timers/);
  await ask('set a timer for 3 seconds', /3 seconds/);
  await page.locator('.message--system').filter({hasText:/3 seconds elapsed/}).waitFor({timeout:9000});
  const count = await replies.count();
  await open();
  await replies.nth(count - 1).waitFor();
  await ask('what reminders do I have?', /Reminder #1.*stretch/);
  await ask('what was my note about the slides?', /blue cover/);
  await ask('/remind me at 14:00 to send the deck', /send the deck/);
  await ask('list reminders', /send the deck/);
  await ask('/note Use the blue cover for the slides', /Note saved/);
  await ask('/notes about slides', /blue cover/);
  await ask('Put check the links on my list for today', /check the links/);
  await ask('Which tasks are due today?', /check the links/);
  await ask('mark that as done', /Which task/);
  await ask('the second one', /Completed.*check the links/);
  await ask('remind me to call Sam', /When/);
  await ask('what time is it now?', /\d\d:\d\d/);
  await ask('in half an hour', /call Sam/);
  await ask('actually make it in 45 minutes instead', /Moved.*Sam/);
  await ask('Have I got any reminders about Sam?', /Reminder #.*Sam/);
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
