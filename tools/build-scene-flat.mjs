// Builds a complete still picture of a layered scene from its OWN generated layers, at the resting pose
// (exactly what the animation ends on). Used as the instant fallback while layers load / on slow connections,
// so the fallback matches the animated picture. Source illustration files are not read or changed.
// Usage: node tools/build-scene-flat.mjs news   → assets/illustrations/scenes/news/flat-480|800.webp
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { SCENES } = await import(pathToFileURL(join(ROOT, 'js/views/scenes.js')).href);
const scenes = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage();
for (const name of scenes) {
  const sc = SCENES[name]; if (!sc) throw new Error('no scene ' + name);
  const layers = [...sc.layers].sort((a, b) => a.z - b.z).map((l) => ({ ...l,
    src: 'data:image/webp;base64,' + readFileSync(join(ROOT, `assets/illustrations/scenes/${name}/${l.name}-800.webp`)).toString('base64') }));
  for (const W of [480, 800]) {
    const H = Math.round(W * sc.ar[1] / sc.ar[0]);
    const b64 = await page.evaluate(async ({ layers, W, H, q }) => {
      const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      for (const l of layers) {
        const im = new Image(); im.src = l.src; await im.decode();
        const bx = l.l / 100 * W, by = l.t / 100 * H, bw = l.w / 100 * W, bh = l.h / 100 * H;
        x.save(); x.globalAlpha = l.opacity ?? 1;
        if (l.flip) { x.translate(bx + bw, by); x.scale(-1, 1); x.drawImage(im, 0, 0, bw, bh); } else x.drawImage(im, bx, by, bw, bh);
        x.restore();
      }
      return c.toDataURL('image/webp', q).split(',')[1];
    }, { layers, W, H, q: W === 480 ? 0.84 : 0.8 });
    const out = `assets/illustrations/scenes/${name}/flat-${W}.webp`;
    writeFileSync(join(ROOT, out), Buffer.from(b64, 'base64'));
    console.log(out, W + 'x' + H, Math.round(Buffer.from(b64, 'base64').length / 1024) + 'KB');
  }
}
await browser.close();
