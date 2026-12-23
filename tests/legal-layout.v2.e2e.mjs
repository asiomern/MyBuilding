// Layout of the consent step only (#/welcome?step=legal, v15.6), WebKit (Safari's engine). Reported on iPhone (v15.5):
// the sticky "אישור והמשך לאפליקציה" footer covered the text and the consent box. For each screen (iPhone, small
// phones, page zoom 130 % / 150 %, larger root text): every part can be scrolled into view and is then fully
// visible and NOT covered by anything (checked with elementFromPoint), in a natural order with no overlap; the
// button never sits over the box; text and tap sizes are not reduced. Read only: the fictional TEST resident noa
// (no consent records) only looks at the step – nothing is ticked or saved. Screenshots: tests/screenshots/legal-v15.6/
// usage: node tests/legal-layout.v2.e2e.mjs
import { webkit } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync, mkdirSync } from 'node:fs';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { SUPABASE_URL } from './test-target.mjs';
if (SUPABASE_URL.includes('vyldjgkmhjxfzfmfjzba')) throw new Error('refusing: production');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
execSync('node tools/publish-preview.mjs', { cwd: ROOT, stdio: 'ignore' });
const SITE = join(ROOT, '.preview'), SHOTS = join(ROOT, 'tests/screenshots/legal-v15.6'); mkdirSync(SHOTS, { recursive: true });
const acc = JSON.parse(readFileSync(join(ROOT, 'secrets/test-accounts.json'), 'utf8'));
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const srv = createServer(async (q, r) => { const p = decodeURIComponent(q.url.split('?')[0]);
  try { const b = await readFile(join(SITE, p === '/' ? 'index.html' : p)); r.writeHead(200, { 'content-type': T[extname(p)] || 'text/html', 'cache-control': 'no-store' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0);
const BASE = `http://localhost:${srv.address().port}/`;
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const SCREENS = [   // name, css viewport, root text size
  ['iphone 390x844', { width: 390, height: 844 }, null],
  ['iphone SE 375x667', { width: 375, height: 667 }, null],
  ['small 320x568', { width: 320, height: 568 }, null],
  ['zoom 130% (300x649)', { width: 300, height: 649 }, null],
  ['zoom 150% (260x562)', { width: 260, height: 562 }, null],
  ['larger text 125% (390x844)', { width: 390, height: 844 }, '125%'],
  ['larger text 125% small (320x568)', { width: 320, height: 568 }, '125%'],
];
// the parts, top to bottom, as they must appear
const PARTS = [['title', '#wizTitle'], ['text', '.step-legal .wiz-body .wiz-text'], ['links', '.step-legal .pv-notice-btns'], ['box', '.step-legal .consent-row'], ['accept', '#legalOk'], ['later', '#legalLater']];

const br = await webkit.launch();
// sign in once (noa), keep the session for every screen
const c0 = await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: IPHONE });
const p0 = await c0.newPage();
await p0.goto(BASE + '#/login'); await p0.waitForSelector('#authForm');
await p0.fill('input[name=email]', acc.users.noa.email); await p0.fill('input[name=password]', acc.users.noa.password || acc.password);
await p0.click('#authForm button[type=submit]'); await p0.waitForFunction(() => !location.hash.startsWith('#/login'), null, { timeout: 20000 });
await p0.evaluate(() => { const k = Object.keys(localStorage).find((x) => /auth-token/.test(x)); localStorage.setItem('mybuilding.onboardedV2', JSON.parse(localStorage[k]).user.id); });
const storage = await c0.storageState(); await c0.close();

for (const [name, vp, rootSize] of SCREENS) {
  const ctx = await br.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPHONE, locale: 'he-IL', storageState: storage });
  const pg = await ctx.newPage(); const tag = (m) => `[${name}] ${m}`;
  try {
    await pg.goto(BASE + '#/welcome?step=legal'); await pg.waitForSelector('.step-legal', { timeout: 20000 });
    if (rootSize) await pg.evaluate((s) => { document.documentElement.style.fontSize = s; }, rootSize);
    await pg.waitForTimeout(800);
    await pg.screenshot({ path: join(SHOTS, name.replace(/[^\w]+/g, '_') + '.png'), fullPage: true });
    // each part: scrolled into view → fully inside the screen and the topmost thing at its corners and centre
    for (const [label, sel] of PARTS) {
      const r = await pg.evaluate((s) => {
        const el = document.querySelector(s); el.scrollIntoView({ block: 'center' });
        const b = el.getBoundingClientRect(), H = innerHeight, W = innerWidth, pad = 12;   // inside rounded corners
        const pts = [[b.left + pad, b.top + pad], [b.right - pad, b.top + pad], [b.left + pad, b.bottom - pad], [b.right - pad, b.bottom - pad], [(b.left + b.right) / 2, (b.top + b.bottom) / 2]];
        const covered = pts.filter(([x, y]) => { const hit = document.elementFromPoint(x, y); return !hit || !(el === hit || el.contains(hit)); });
        return { inside: b.top >= 0 && b.bottom <= H + 0.5 && b.left >= -0.5 && b.right <= W + 0.5, covered: covered.length, h: b.height };
      }, sel);
      ok(r.inside && r.covered === 0, tag(`${label}: fully visible, nothing over it${r.inside ? '' : ' (does not fit the screen)'}${r.covered ? ` (covered at ${r.covered} points)` : ''}`));
    }
    // natural order, no overlap (page coordinates)
    const boxes = await pg.evaluate((parts) => parts.map(([, s]) => { const b = document.querySelector(s).getBoundingClientRect(); return { top: b.top + scrollY, bottom: b.bottom + scrollY }; }), PARTS);
    const order = boxes.every((b, k) => k === 0 || b.top >= boxes[k - 1].bottom - 0.5);
    ok(order, tag(`top-to-bottom order with no overlap (${PARTS.map(([l]) => l).join(' → ')})`));
    ok(boxes[4].top - boxes[3].bottom >= 8, tag(`space between the box and the button (${Math.round(boxes[4].top - boxes[3].bottom)}px)`));
    // the footer no longer floats over the content
    ok(await pg.evaluate(() => getComputedStyle(document.querySelector('.step-legal .wiz-foot')).position) === 'static', tag('buttons follow the content (not fixed/sticky)'));
    // sizes kept: text ≥ 16px, box text as on sign-up, tap targets ≥ 48px, the box itself 28px
    const s = await pg.evaluate(() => { const px = (sel, p = 'fontSize') => parseFloat(getComputedStyle(document.querySelector(sel))[p]);
      const h = (sel) => document.querySelector(sel).getBoundingClientRect().height;
      return { text: px('.step-legal .wiz-text'), row: px('.step-legal .consent-row'), chk: h('#legalChk'), ok: h('#legalOk'), later: h('#legalLater'), link: Math.min(...[...document.querySelectorAll('.step-legal .pv-notice-btns .btn')].map((a) => a.getBoundingClientRect().height)) }; });
    ok(s.text >= 16 && s.row >= 16 && s.chk >= 28 && s.ok >= 48 && s.later >= 48 && s.link >= 48, tag(`text ${s.text}px, box text ${s.row}px, box ${s.chk}px, buttons ${Math.round(s.ok)}/${Math.round(s.later)}px, links ${Math.round(s.link)}px`));
    ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag('no sideways scrolling'));
  } catch (e) { ok(false, tag('crashed: ' + e.message.split('\n')[0])); }
  await ctx.close();
}
await Promise.race([br.close(), new Promise((s) => setTimeout(s, 5000))]);
console.log(`\nlegal-layout: ${pass} passed, ${fail} failed`);
srv.close(); process.exit(fail ? 1 : 0);
