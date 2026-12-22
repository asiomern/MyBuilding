// Builds web-ready copies of the owner's illustrations (assets/illustrations/original, untouched bytes):
// trims the empty transparent margin (keeping soft shadows and glow), and writes 480 / 800 px wide WebP
// with alpha, high-quality resampling. Output: assets/illustrations/<name>-480.webp, -800.webp + sizes.json.
// Uses the local Edge browser's canvas (no extra npm packages). Re-run after replacing an original.
import { chromium } from 'playwright-core';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(ROOT, 'assets/illustrations/original'), OUT = join(ROOT, 'assets/illustrations');
const files = readdirSync(SRC).filter((f) => f.endsWith('.webp')).sort();
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage();
const sizes = {};
for (const f of files) {
  const b64 = readFileSync(join(SRC, f)).toString('base64');
  const res = await page.evaluate(async ({ b64 }) => {
    const img = new Image(); img.src = 'data:image/webp;base64,' + b64; await img.decode();
    const W = img.naturalWidth, H = img.naturalHeight;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    let d = x.getImageData(0, 0, W, H).data;
    // remove the faint residual halo some sources carry (alpha 1–3 → 0, 4–11 ramps up); real glow/shadow is stronger
    const id = x.getImageData(0, 0, W, H), dd = id.data;
    for (let k = 3; k < dd.length; k += 4) { const v = dd[k]; if (v < 12) dd[k] = v < 4 ? 0 : Math.round((v - 4) * 12 / 8); }
    x.putImageData(id, 0, 0); d = dd;
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) if (d[(y * W + i) * 4 + 3] > 14) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const pad = Math.round(W * 0.02);                                   // keep the faintest glow / shadow
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1, out = {};
    for (const w of [480, 800]) {
      const tw = Math.min(w, cw), th = Math.round(ch * tw / cw);
      // two-step downscale for quality
      const mid = document.createElement('canvas'); mid.width = Math.min(cw, tw * 2); mid.height = Math.round(ch * mid.width / cw);
      const m = mid.getContext('2d'); m.imageSmoothingQuality = 'high'; m.drawImage(c, x0, y0, cw, ch, 0, 0, mid.width, mid.height);
      const t = document.createElement('canvas'); t.width = tw; t.height = th;
      const tx = t.getContext('2d'); tx.imageSmoothingQuality = 'high'; tx.drawImage(mid, 0, 0, tw, th);
      const blob = await new Promise((r) => t.toBlob(r, 'image/webp', w === 480 ? 0.84 : 0.8));
      const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (const v of buf) s += String.fromCharCode(v);
      out[w] = { w: tw, h: th, b64: btoa(s) };
    }
    return { crop: [x0, y0, cw, ch], out };
  }, { b64 });
  const name = basename(f, '.webp');
  for (const w of [480, 800]) writeFileSync(join(OUT, `${name}-${w}.webp`), Buffer.from(res.out[w].b64, 'base64'));
  sizes[name] = { w: res.out[800].w, h: res.out[800].h, crop: res.crop };
  console.log(name, 'crop', res.crop.join(','), '→', res.out[480].w + 'x' + res.out[480].h, Math.round(Buffer.from(res.out[480].b64, 'base64').length / 1024) + 'KB', '/', res.out[800].w + 'x' + res.out[800].h, Math.round(Buffer.from(res.out[800].b64, 'base64').length / 1024) + 'KB');
}
writeFileSync(join(OUT, 'sizes.json'), JSON.stringify(sizes, null, 2) + '\n');
await browser.close();
