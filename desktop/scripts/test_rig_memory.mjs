// Run from desktop with "node scripts/test_rig_memory.mjs". Real WebGL, no backend or profile.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { build } from 'vite';

const bundle = await build({
  configFile: false, logLevel: 'error',
  build: {
    target: 'es2022', write: false,
    lib: { entry: 'scripts/chibi/desktop.mjs', name: 'Chibi', formats: ['iife'] },
  },
});
const browser = await chromium.launch({ headless: true, channel: 'msedge' });
try {
  const page = await browser.newPage();
  await page.clock.install();
  await page.addScriptTag({ content: bundle[0].output[0].code });
  await page.evaluate(() => {
    const gl = WebGL2RenderingContext.prototype;
    const live = new Set();
    for (const kind of ['Buffer', 'Texture']) {
      const create = gl['create'+kind], discard = gl['delete'+kind];
      gl['create'+kind] = function(...args) {
        const obj = create.apply(this, args);
        live.add(obj);
        return obj;
      };
      gl['delete'+kind] = function(obj) {
        live.delete(obj);
        return discard.call(this, obj);
      };
    }
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 500;
    const ctx = canvas.getContext('2d');
    window.count = () => live.size;
    window.paint = (rig, time, extras={}) => {
      const pose = { x:0, y:0, closed:0, angle:0, lag:0, rise:0, nod:0, reach:0, jaw:0, blush:0, sip:0 };
      if (!rig.paint(ctx, { time, age:time, tilt:0, pose, ...extras })) throw Error('Lost WebGL');
      if (!ctx.getImageData(250,180,1,1).data[3]) throw Error('Missing face');
      return canvas.toDataURL();
    };
    window.first = Chibi.acquire(false);
    window.second = Chibi.acquire(true);
    // The coffee cup is hidden while reading and bowing. Upload the idle props
    // before measuring the return from a performance.
    paint(first, .5);
    paint(first, 1, {outfit:{head:'ears'}, activity:'read'});
    paint(second, 1);
    for (const rig of [first,second]) {
      const violin = showAge => ({show:'violin',showAge});
      const down = paint(rig, 2, violin(.49));
      const allocated = count();
      if (paint(rig, 3, violin(.75)) === down) throw Error('Bowing froze');
      paint(rig, 4);
      paint(rig, 5, violin(.49));
      if (count() !== allocated) throw Error('Encore allocated extra WebGL resources');
      const held = paint(rig, 6, {...violin(.49),still:true});
      if (paint(rig, 6, {...violin(.75),still:true}) !== held) throw Error('Still violin moved');
      if (paint(rig, 6, {still:true}) === held) throw Error('Violin missing or not released');
    }
    first.release();
  });
  const both = await page.evaluate(() => count());
  await page.clock.fastForward(7000);
  await page.evaluate(() => {
    window.reused = Chibi.acquire(false);
    first.release(); // A stale release must never discard a new lease.
  });
  await page.clock.fastForward(6000);
  assert.equal(await page.evaluate(() => count()), both);
  await page.evaluate(() => reused.release());
  await page.clock.fastForward(12100);
  const one = await page.evaluate(() => count());
  assert.ok(one > 0 && one < both, 'the expired rig must release its buffers independently');
  assert.ok(await page.evaluate(() => paint(second, 2) !== paint(second, 2.5)), 'active animation froze');
  await page.evaluate(() => second.release());
  await page.clock.fastForward(12100);
  assert.ok(await page.evaluate(() => {
    const restored = Chibi.acquire(false);
    return paint(restored, 2) !== paint(restored, 2.4);
  }), 'recreation after full disposal failed');
  console.log('PASS two animated rigs, reuse and independent expiry, then full recreation.', {both, one});
} finally {
  await browser.close();
}
