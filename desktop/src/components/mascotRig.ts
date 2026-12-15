import type { Pose } from './rigMotion';

type Pen = CanvasRenderingContext2D;

/** Read the composited pixel, so a moving hand is clickable and the gaps stay transparent. */
export function hitsRig(root: Element, x: number, y: number): boolean {
  const canvas = root.querySelector('canvas');
  if (!canvas || canvas.hidden) return !!root.querySelector('img')?.complete;
  const r = canvas.getBoundingClientRect();
  const u = Math.floor((x - r.left) * canvas.width / r.width);
  const v = Math.floor((y - r.top) * canvas.height / r.height);
  if (!(u >= 0 && v >= 0 && u < canvas.width && v < canvas.height)) return false;
  return (canvas.getContext('2d')?.getImageData(u, v, 1, 1).data[3] ?? 0) > 16;
}

function fill(ctx: Pen, path: string, color: string | CanvasGradient) {
  ctx.fillStyle = color;
  ctx.fill(new Path2D(path));
}

function oval(ctx: Pen, x: number, y: number, rx: number, ry: number, color: string | CanvasGradient) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function pivot(ctx: Pen, x: number, y: number, angle: number, dx = 0, dy = 0) {
  ctx.translate(x + dx, y + dy);
  ctx.rotate(angle);
  ctx.translate(-x, -y);
}

// Paint the moving iris inside the eyelid, with the catchlight following the pupil.
function eye(ctx: Pen, male: boolean, side: number, p: Pose) {
  const left = side === -1;
  ctx.save();
  ctx.translate(male ? 275 : left ? 206 : 275, male ? 168 : left ? 148 : 143);
  ctx.rotate(male ? -.14 : -.045);
  ctx.scale(left ? -.87 : 1, 1);
  const ink = male ? '#34141a' : '#120e10';
  const iris = ctx.createLinearGradient(0, -10, 0, 11);
  iris.addColorStop(0, male ? '#560d19' : '#09251b');
  iris.addColorStop(.56, male ? '#ba3041' : '#347047');
  iris.addColorStop(1, male ? '#ffabb0' : '#b3ed95');
  const open = (male ? 8.2 : 9.9) * (1 - p.closed) *
    (p.shocked ? 1.19 : p.grumpy ? .58 : p.happy ? .84 : 1);
  const top = 4 * p.closed - open;
  const edge = 2 - open * .64;
  const tilt = p.grumpy ? 5 : p.hurt ? -3 : 1;
  const lash = 'M-21 ' + (edge + tilt) + ' Q-4 ' + (top - open * .32 + 9 * p.closed)
    + ' 20 ' + (edge - tilt);
  if (open > .6) {
    ctx.save();
    const mask = new Path2D(lash + ' Q10 ' + (3 + open * 1.55) + ' -12 ' + (2 + open * .7) + 'Z');
    ctx.clip(mask);
    ctx.fillStyle = '#fffaf6';
    ctx.fillRect(-26, -15, 52, 30);
    const u = (p.x * 5 + (male ? 1 : 0)) * side;
    const v = (male ? -1.7 : -2) + p.y * 2.7;
    oval(ctx, u, v, 12.5, 12.8, ink);
    oval(ctx, u, v, 11.4, 11.6, iris);
    oval(ctx, u, v - 2.7, p.shocked ? 4 : 6, 8.8, male ? '#530b18' : '#0a2519');
    oval(ctx, u - side * 7, v + 1, 2.8, 2.3, 'white');
    oval(ctx, u + side * 6, v + 6, 1.6, 1.4, '#fff9');
    ctx.restore();
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4.1;
  ctx.stroke(new Path2D(lash));
  if (open > 2) fill(ctx, 'M8 ' + (top - 1) + ' L26 ' + (edge - tilt - 4) + ' L18 ' + (edge - tilt + 2), ink);

  ctx.translate(0, (left ? -25 : -27) + (p.grumpy ? 4 : p.shocked ? -2 : p.near ? -1.5 : 0));
  ctx.rotate(p.grumpy ? -.33 : p.hurt ? .32 : p.curious && !left ? -.22 : male ? -.13 : .06);
  const width = male ? 18 : 12;
  fill(ctx, 'M-' + width + ' 2Q-3 -4 ' + width + ' 0Q0 0 -' + width + ' 4', male ? '#654f50' : ink);
  ctx.restore();
}

function expression(ctx: Pen, male: boolean, p: Pose) {
  const skin = male ? '#fde5d4' : '#fae3d3';
  ctx.save();
  ctx.lineCap = 'round';
  if (male) {
    // The left eye stays behind his fringe. Preserve the nose and shaded cheek.
    fill(ctx, 'M250 149L255 137L292 134L302 156L293 173Q279 180 249 176Z', skin);
    eye(ctx, true, 1, p);
  } else {
    fill(ctx, 'M184 138L195 120L211 113L223 135L226 161Q205 165 193 159Z', skin);
    fill(ctx, 'M251 136L258 110L281 114L300 130L292 156Q272 164 254 154Z', skin);
    eye(ctx, false, -1, p);
    eye(ctx, false, 1, p);
  }
  if (p.happy || p.grumpy) {
    for (const [x, y] of male ? [[210, 198], [277, 185]] : [[210, 168], [273, 164]]) {
      const blush = ctx.createRadialGradient(x, y, 0, x, y, 15);
      blush.addColorStop(0, '#ef7b7788');
      blush.addColorStop(1, '#ef7b7700');
      oval(ctx, x, y, 15, 7, blush);
    }
  }

  ctx.translate(male ? 243 : 240, male ? 203 : 180);
  ctx.rotate(male ? -.14 : -.04);
  oval(ctx, 0, 0, male ? 21 : 12, 6, skin);
  const open = Math.max(p.shocked && !p.talking ? .58 : 0, p.jaw);
  if (open < .08) {
    const end = p.smile * -2.8;
    ctx.lineWidth = 2.3;
    ctx.strokeStyle = '#703a34';
    ctx.beginPath();
    ctx.moveTo(-9, end);
    ctx.quadraticCurveTo(-2, -end * 1.9, 9, end);
    ctx.stroke();
  } else {
    const wide = p.shape === 'wide';
    ctx.scale(p.shape === 'round' ? .59 : wide ? 1.24 : 1, (.14 + open) * (wide ? .72 : 1));
    fill(ctx, 'M-10 -4 Q0 -8 10 -4 Q9 9 0 9 Q-9 9 -10 -4', '#59242f');
    oval(ctx, 0, 5, 5.7, 2.8, '#ec898b');
    if (wide || p.happy) fill(ctx, 'M-8 -4 Q0 -6 8 -4 L7 -1H-7Z', '#fff4e9');
  }
  ctx.restore();
}

/** Cut the supplied 500px artwork into independently jointed parts once per mount.
 * Hair and coat backs overlap under the shoulders, so rotating the neck or arms
 * reveals matching material instead of a duplicate frozen pose. */
export function makeRig(ctx: Pen, sprite: HTMLImageElement, male: boolean) {
  const layer = (path: string, x: number, y: number, w: number, h: number) => {
    const piece = document.createElement('canvas');
    piece.width = w;
    piece.height = h;
    const pen = piece.getContext('2d')!;
    pen.translate(-x, -y);
    pen.clip(new Path2D(path));
    pen.drawImage(sprite, 0, 0, 500, 500);
    return (px = 0, py = 0, angle = 0) => {
      ctx.save();
      pivot(ctx, px, py, angle);
      ctx.drawImage(piece, x, y);
      ctx.restore();
    };
  };
  const head = layer(male
    ? 'M95 0H390V230H286L277 217Q245 236 210 230L198 236L175 227L98 210Z'
    : 'M97 0H388V173L333 159L299 175Q241 218 190 178L145 166L97 166Z', 95, 0, 295, 235);
  const backL = layer(male
    ? 'M160 300H209V406L195 454H150Z'
    : 'M80 154L198 164L232 206L215 223L182 317L183 351L202 402L206 418L216 410L222 457H90Z',
    80, 150, 160, 310);
  const backR = layer(male
    ? 'M276 317L311 326L316 369L350 389L380 469H324L299 411Z'
    : 'M268 188L340 140L428 190V459H317L294 411L330 391L319 345L325 319L307 264L293 259L280 217L269 203Z',
    265, 140, 165, 325);
  const base = layer(male
    ? 'M199 339L290 340L310 422L336 490H153L204 421Z'
    : 'M205 349L290 349L312 447L329 500H178L209 455L212 408L192 399Z',
    150, 330, 188, 170);
  const torso = layer(male
    ? 'M216 224L278 214L303 240L290 293L295 344L249 360L207 352L201 338L205 290L196 259Z'
    : 'M229 208L266 191L282 209L307 274L314 290L290 287L294 326L300 356L320 349L333 391L299 412L278 359L204 356L203 413L180 398L194 344L199 325L223 244L215 239Z',
    175, 190, 165, 226);
  // Separate sleeves pivot at the shoulders. The white lining sits behind
  // the moving cuffs to cover the area normally occluded by each hand.
  const leftCuff = !male && layer('M216 238L223 244L199 324L192 349L181 342L182 308Z', 178, 237, 50, 115);
  const rightCuff = !male && layer('M289 287L312 282L327 320L317 328L321 348L301 357L294 326Z', 287, 280, 43, 80);
  const arm = male && layer('M110 215L179 219L190 239L218 238L207 298L173 322L92 281Z', 90, 215, 130, 110);
  const sleeve = male && layer('M286 230L321 234L364 318L345 394L316 375L309 344L273 258Z', 276, 230, 90, 168);
  const lock = male && layer('M215 0H295V42L281 50Q262 23 220 29Z', 215, 0, 85, 55);

  return (p: Pose, decorate?: () => void) => {
    ctx.setTransform(ctx.canvas.width / 500, 0, 0, ctx.canvas.height / 500, 0, 0);
    ctx.clearRect(0, 0, 500, 500);
    const trail = p.lag - p.angle;
    const swing = trail * .19 + p.lag * .09;
    ctx.save();
    pivot(ctx, 250, 370, p.angle * .08, 0, -p.rise * .25);
    if (!male) {
      fill(ctx, 'M171 134L337 138L366 325L342 387L302 424L227 432L167 382L156 317L168 240Z', '#11221a');
    }
    backL(male ? 210 : 197, male ? 332 : 178, swing + p.rise * .002);
    backR(male ? 294 : 320, male ? 332 : 178, swing - p.rise * .003);
    ctx.restore();
    base();

    ctx.save();
    pivot(ctx, 250, 355, p.angle * .095, 0, -p.rise * .56);
    if (male) {
      oval(ctx, 246, 249, 46, 30, '#39343e');
      arm && arm(209, 253, p.reach * .19 + p.rise * .009);
      sleeve && sleeve(295, 250, -p.reach * .16 + p.rise * .004);
    }
    if (leftCuff && rightCuff) {
      fill(ctx, 'M212 254L188 352L214 334L317 363L307 294L292 280Z', '#e3ebef');
      leftCuff(219, 244, p.reach * .25 + p.rise * .009);
      rightCuff(302, 287, -p.reach * .29 - p.rise * .01);
    }
    torso();
    const neck = male ? 222 : 191;
    pivot(ctx, 249, neck, p.angle, p.x * 2, p.nod - p.rise * .33);
    head();
    if (lock) lock(280, 46, trail * .7 + swing * 2);
    expression(ctx, male, p);
    decorate?.();
    ctx.restore();
  };
}
