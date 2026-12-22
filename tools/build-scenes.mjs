// Builds the layered (animated) illustration scenes and the four new complete pictures from the owner's
// pack (art-src/pack2, untouched bytes; kept out of the site).
//
// For every scene layer: place it on the common 2048 stage (scene-layouts.json + CALIB below), clean the
// faint residual halo (runtime copy only), trim to its visible box, and write two sizes for a stage that is
// 480 / 800 px wide. Writes js/views/scenes.js (boxes, pivots, motion data, as % of the stage).
// Complete pictures 11–14 are trimmed and written like build-illustrations.mjs does.
// Uses the local Edge canvas (no npm image packages). Re-run after changing CALIB.
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PACK = join(ROOT, 'art-src/pack2');
const OUT = join(ROOT, 'assets/illustrations');
const LAYOUT = JSON.parse(readFileSync(join(PACK, 'scene-layouts.json'), 'utf8'));

// group in scene-layouts.json → folder in layers/
const DIRS = { parking: 'parking', clock: 'clock', bell: 'bell', announcements: 'announcements', success: 'success', installation: 'installation' };
const L = (group, file) => ({ ...LAYOUT[group].find((x) => x.file === file), dir: DIRS[group] });

// Visual calibration on top of the starting points (stage px on the 2048 stage). Measured by rendering
// each scene next to the approved complete picture (tests/screenshots/scenes-calibration.png).
const CALIB = {
  'parkOut.car': { dx: 680, dy: 600 }, 'parkOut.shadow': { dx: 680, dy: 600 }, 'parkOut.arrow': { dx: 260, dy: 420 },   // final pose: driven out of the spot
  'find.magnifier': { scale: 1.3, dx: 90, dy: 40 },
  'news.body': { scale: 1.3, dx: -40, dy: -40 }, 'news.building': { scale: 1.25 },
  'news.bubble': { scale: 1.2, o: [43.8, 40.4] },                 // o: grows from the centre of its oval body, like the symbol inside it (v12)
  'news.waves': { scale: 1.2, dx: 80, dy: 71, o: [42.7, 40] },    // dx/dy: centred in the bubble's oval body (v12); o: grows from its own centre
  'install.icon': { scale: 2.6 },
};

// Scenes: which layers, in which order, with which part name (CSS hooks .p-NAME).
// `pivotStage` = rotation point in stage coordinates (for parts that swing together, e.g. the bell group).
const SCENES = {
  parkFree: { fallback: '01-parking-available', layers: [
    ['platform', L('parking', 'parking-platform.webp')], ['sign', L('parking', 'parking-sign.webp')],
    ['shadow', L('parking', 'parking-car-shadow.webp')], ['car', L('parking', 'parking-car.webp')],
    ['arrow', L('parking', 'parking-arrow-in.webp')], ['check', L('parking', 'parking-checkmark.webp')],
    ['sparkles', L('parking', 'parking-sparkles.webp')]] },
  parkOut: { fallback: '02-offer-parking', layers: [
    ['platform', L('parking', 'parking-platform.webp')], ['sign', L('parking', 'parking-sign.webp')],
    ['shadow', L('parking', 'parking-car-shadow.webp')], ['car', L('parking', 'parking-car.webp')],
    ['arrow', L('parking', 'parking-arrow-out.webp')]] },
  find: { fallback: '03-find-parking', layers: [
    ['platform', L('parking', 'parking-platform.webp')], ['shadow', L('parking', 'parking-car-shadow.webp')],
    ['car', L('parking', 'parking-car.webp')], ['magnifier', L('parking', 'parking-magnifier.webp')]] },
  clock: { fallback: '09-clock', layers: [
    ['body', L('clock', 'clock-body.webp')], ['hour', L('clock', 'clock-hour-hand.webp')], ['minute', L('clock', 'clock-minute-hand.webp')],
    ['cap', L('clock', 'clock-center-cap.webp')], ['sparkles', L('clock', 'clock-sparkles.webp')]] },
  bell: { fallback: null, layers: [
    ['clapper', { ...L('bell', 'bell-clapper.webp'), pivotStage: [1170, 490] }], ['body', L('bell', 'bell-body.webp')],
    ['waves', L('bell', 'bell-sound-waves.webp')], ['sparkles', L('bell', 'bell-sparkles.webp')]] },
  news: { fallback: '06-building-announcements', layers: [
    ['building', L('announcements', 'megaphone-building.webp')], ['body', L('announcements', 'megaphone-body.webp')],
    ['bubble', L('announcements', 'megaphone-message-bubble.webp')], ['waves', L('announcements', 'megaphone-sound-waves.webp')],
    ['sparkles', L('announcements', 'megaphone-sparkles.webp')]] },
  success: { fallback: '12-success', layers: [
    ['badge', L('success', 'success-badge.webp')], ['check', L('success', 'success-checkmark.webp')], ['confetti', L('success', 'success-confetti.webp')]] },
  install: { fallback: '10-install-app', layers: [
    ['phone', L('installation', 'install-phone-body.webp')], ['icon', L('installation', 'install-app-icon.webp')],
    ['arrow', L('installation', 'install-arrow.webp')], ['sparkles', L('installation', 'install-sparkles.webp')]] },
};
const COMPLETE = ['11-building-welcome', '12-success', '13-report-problem', '14-parking-neutral'];

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage();
await page.setContent('<canvas></canvas>');
await page.evaluate(() => {
  // load a source, clean the faint halo (alpha <3 → 0, 3–8 ramps), return a canvas + visible box
  window.loadClean = async (b64) => {
    const img = new Image(); img.src = 'data:image/webp;base64,' + b64; await img.decode();
    const W = img.naturalWidth, H = img.naturalHeight, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const id = x.getImageData(0, 0, W, H), d = id.data;
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let k = 3, p = 0; k < d.length; k += 4, p++) {
      const v = d[k]; if (v < 9) d[k] = v < 3 ? 0 : Math.round((v - 3) * 9 / 6);
      if (d[k] >= 12) { const i = p % W, j = (p / W) | 0; if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
    }
    x.putImageData(id, 0, 0);
    window._src = c;
    const P = 32;                                  // keep the soft glow just outside the visible edge
    return { W, H, box: [Math.max(0, x0 - P), Math.max(0, y0 - P), Math.min(W - 1, x1 + P), Math.min(H - 1, y1 + P)] };
  };
  // render a region of the loaded source to w×h (two-step for quality), return base64 WebP
  window.renderRegion = async (sx, sy, sw, sh, w, h, q) => {
    const mid = document.createElement('canvas'); mid.width = Math.max(1, Math.min(sw, w * 2)); mid.height = Math.max(1, Math.round(sh * mid.width / sw));
    const m = mid.getContext('2d'); m.imageSmoothingQuality = 'high'; m.drawImage(window._src, sx, sy, sw, sh, 0, 0, mid.width, mid.height);
    const t = document.createElement('canvas'); t.width = Math.max(1, w); t.height = Math.max(1, h);
    const tx = t.getContext('2d'); tx.imageSmoothingQuality = 'high'; tx.drawImage(mid, 0, 0, t.width, t.height);
    const blob = await new Promise((r) => t.toBlob(r, 'image/webp', q));
    const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (const v of buf) s += String.fromCharCode(v);
    return btoa(s);
  };
});
const b64 = (p) => readFileSync(p).toString('base64');
let bytes = 0;
const write = (rel, data) => { const buf = Buffer.from(data, 'base64'); bytes += buf.length; writeFileSync(join(OUT, rel), buf); return buf.length; };

// ---- complete pictures 11–14 (same treatment as build-illustrations.mjs) ----
const sizes = JSON.parse(readFileSync(join(OUT, 'sizes.json'), 'utf8'));
for (const name of COMPLETE) {
  const { box } = await page.evaluate((s) => window.loadClean(s), b64(join(PACK, 'complete', name + '.webp')));
  const pad = 40, [x0, y0, x1, y1] = [Math.max(0, box[0] - pad), Math.max(0, box[1] - pad), Math.min(2047, box[2] + pad), Math.min(2047, box[3] + pad)];
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  for (const w of [480, 800]) {
    const h = Math.round(ch * w / cw);
    const kb = write(`${name}-${w}.webp`, await page.evaluate((a) => window.renderRegion(...a), [x0, y0, cw, ch, w, h, w === 480 ? 0.84 : 0.8]));
    if (w === 800) sizes[name] = { w, h, crop: [x0, y0, cw, ch] };
    console.log(name, w, Math.round(kb / 1024) + 'KB');
  }
}
writeFileSync(join(OUT, 'sizes.json'), JSON.stringify(sizes, null, 2) + '\n');

// ---- layered scenes ----
const out = {};
for (const [scene, def] of Object.entries(SCENES)) {
  mkdirSync(join(OUT, 'scenes', scene), { recursive: true });
  // 1) place each layer on the 2048 stage
  const placed = [];
  for (const [name, lay] of def.layers) {
    const src = join(PACK, 'layers', lay.dir, lay.file);
    const info = await page.evaluate((s) => window.loadClean(s), b64(src));
    const c = { ...(CALIB[`${scene}.${name}`] || {}) };
    const s = (lay.scale ?? 1) * (c.scale ?? 1);
    const flip = !!lay.flip_x;
    const [ax, ay] = lay.source_anchor || [0, 0];
    const [tx, ty] = lay.target_anchor || [0, 0];
    let [bx0, by0, bx1, by1] = info.box;
    if (flip) [bx0, bx1] = [info.W - 1 - bx1, info.W - 1 - bx0];          // box in mirrored source coords
    const ox = tx - ax * s + (c.dx || 0), oy = ty - ay * s + (c.dy || 0);  // where source (0,0) lands
    const box = { l: ox + bx0 * s, t: oy + by0 * s, w: (bx1 - bx0 + 1) * s, h: (by1 - by0 + 1) * s };
    const pv = lay.pivotStage ? lay.pivotStage : lay.pivot_on_source_canvas ? [ox + lay.pivot_on_source_canvas[0] * s, oy + lay.pivot_on_source_canvas[1] * s] : null;
    let start = null;
    if (lay.start_target_anchor) start = { dx: lay.start_target_anchor[0] - tx, dy: lay.start_target_anchor[1] - ty, s: lay.start_scale / s };
    placed.push({ name, calib: c, src, info, flip, box, pv, start, z: lay.z ?? placed.length + 1, opacity: c.opacity });
  }
  // 2) stage = union of the boxes (+ small margin)
  const m = 24;
  const L0 = Math.min(...placed.map((p) => p.box.l)) - m, T0 = Math.min(...placed.map((p) => p.box.t)) - m;
  const R0 = Math.max(...placed.map((p) => p.box.l + p.box.w)) + m, B0 = Math.max(...placed.map((p) => p.box.t + p.box.h)) + m;
  const SW = R0 - L0, SH = B0 - T0;
  const layers = [];
  for (const p of placed) {
    await page.evaluate((s) => window.loadClean(s), b64(p.src));
    const [bx0, by0, bx1, by1] = p.info.box;                                     // unmirrored source box (image is flipped by CSS)
    const files = {};
    for (const w of [480, 800]) {
      const f = w / SW, lw = Math.max(1, Math.round(p.box.w * f)), lh = Math.max(1, Math.round(p.box.h * f));
      write(`scenes/${scene}/${p.name}-${w}.webp`, await page.evaluate((a) => window.renderRegion(...a), [bx0, by0, bx1 - bx0 + 1, by1 - by0 + 1, lw, lh, w === 480 ? 0.84 : 0.8]));
      files[w] = [lw, lh];
    }
    const pct = (v, total) => +(v / total * 100).toFixed(3);
    layers.push({
      name: p.name, z: p.z, flip: p.flip || undefined, opacity: p.opacity,
      l: pct(p.box.l - L0, SW), t: pct(p.box.t - T0, SH), w: pct(p.box.w, SW), h: pct(p.box.h, SH),
      o: p.calib.o ? p.calib.o : p.pv ? [pct(p.pv[0] - p.box.l, p.box.w), pct(p.pv[1] - p.box.t, p.box.h)] : undefined,
      shift: p.calib.dx || p.calib.dy ? [pct(p.calib.dx || 0, p.box.w), pct(p.calib.dy || 0, p.box.h)] : undefined,
      start: p.start ? { x: pct(p.start.dx, p.box.w), y: pct(p.start.dy, p.box.h), s: +p.start.s.toFixed(3) } : undefined,
    });
  }
  out[scene] = { ar: [800, Math.round(SH / SW * 800)], fallback: def.fallback, layers };
  console.log(scene, 'stage', Math.round(SW) + 'x' + Math.round(SH), layers.map((l) => l.name).join(','));
}
await browser.close();
writeFileSync(join(ROOT, 'js/views/scenes.js'), `// GENERATED by tools/build-scenes.mjs – do not edit by hand (change CALIB there and re-run).
// Layered illustration scenes: every part as a % box of the scene stage, rotation point (o) inside the part,
// optional start pose for travelling parts. Images: assets/illustrations/scenes/<scene>/<part>-480|800.webp
export const SCENES = ${JSON.stringify(out, null, 1)};
`);
console.log('runtime bytes written:', Math.round(bytes / 1024) + 'KB');
