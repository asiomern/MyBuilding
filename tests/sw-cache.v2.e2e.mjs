// Service worker cache (v15): code is all-or-nothing, pictures/fonts are optional. Checks:
//  1 first visit, a CODE file cannot be fetched → nothing installed, no partial cache, the app still opens (network)
//  2 first visit, a code file fails twice then works (weak network) → retries → installed complete
//  3 first visit, a PICTURE cannot be fetched → installed; every code file cached; offline the app still opens
//  4 update to the next version while a code file fails → the update is NOT installed; the old version stays
//    complete and keeps working offline; nothing from the new version in the cache
//  5 update works → only the new version's cache remains, all its code is the new version (no mixing)
//  6 rollback: publishing the previous release (v13 files) over it → v13 takes over cleanly
//  7 a code file missing from the cache while offline → the loading screen offers "try again" (never a white page)
// Static files only (no sign-in, no data). usage: node tests/sw-cache.v2.e2e.mjs <v13SiteDir> [v15SiteDir=.preview]
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { cpSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const V13 = process.argv[2], V15 = process.argv[3] || join(ROOT, '.preview');
if (!V13) { console.error('usage: node tests/sw-cache.v2.e2e.mjs <v13SiteDir> [v15SiteDir]'); process.exit(2); }
// "v16": the same site with a new cache name and a marker in its code
const V16 = mkdtempSync(join(tmpdir(), 'mb16-')); cpSync(V15, V16, { recursive: true });
const cacheOf = (d) => readFileSync(join(d, 'sw.js'), 'utf8').match(/const CACHE = '([^']+)'/)[1];
const C15 = cacheOf(V15), C16 = C15 + '-next', C13 = cacheOf(V13);
writeFileSync(join(V16, 'sw.js'), readFileSync(join(V15, 'sw.js'), 'utf8').replace(C15, C16));
writeFileSync(join(V16, 'js/ui.js'), readFileSync(join(V15, 'js/ui.js'), 'utf8') + '\n/* MARK-V16 */\n');

const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
let DIR = V15, rule = null;   // rule: { re, left } → the worker's requests for matching files fail `left` times (Infinity = always)
const srv = createServer(async (q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]); const f = p === '/' ? 'index.html' : p;
  const fromWorker = q.headers['sec-fetch-dest'] === 'empty' || !q.headers['sec-fetch-dest'];
  if (rule && fromWorker && rule.re.test(p) && rule.left > 0) { rule.left--; r.writeHead(503); return r.end(); }
  try { const b = await readFile(join(DIR, f)); r.writeHead(200, { 'content-type': T[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); }
  catch { r.writeHead(404); r.end(); }
}).listen(0);
const BASE = `http://localhost:${srv.address().port}/`;
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const b = await chromium.launch({ channel: 'msedge', headless: true });

const fresh = async () => { const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'mbsw-')), { channel: 'msedge', headless: true, viewport: { width: 390, height: 800 } }); return { ctx, pg: ctx.pages()[0] || await ctx.newPage() }; };
const settle = (pg) => pg.evaluate(async () => {   // wait until any install/update attempt has finished (stable for 1.5 s)
  let calm = 0, last = '';
  for (let i = 0; i < 80 && calm < 3; i++) {
    await new Promise((s) => setTimeout(s, 500));
    const r = await navigator.serviceWorker.getRegistration(); const busy = !!(r?.installing || r?.waiting);
    const now = JSON.stringify([!!r, !!r?.active, busy, await caches.keys()]);
    calm = !busy && now === last ? calm + 1 : 0; last = now;
  }
});
const state = (pg) => pg.evaluate(async (codeRe) => {
  const r = await navigator.serviceWorker.getRegistration(); const keys = await caches.keys(); const out = { active: !!r?.active, keys, missingCode: [], marks: 0, codeCount: 0 };
  for (const k of keys) { const c = await caches.open(k); for (const req of await c.keys()) { const u = new URL(req.url).pathname; if (new RegExp(codeRe).test(u)) { out.codeCount++; if ((await (await c.match(req)).text()).includes('MARK-V16')) out.marks++; } } }
  return out;
}, '\\.(js|css|html)$');
const booted = (pg) => pg.waitForFunction(() => !document.querySelector('#boot') || document.querySelector('#boot.out'), null, { timeout: 15000 }).then(() => true, () => false);
const retry = async (f) => { for (let i = 0; ; i++) { try { return await f(); } catch (e) { if (i > 4 || !/context was destroyed|navigation/i.test(e.message)) throw e; await new Promise((s) => setTimeout(s, 1500)); } } };
// offline: the app's own page must open from the cache (never the browser's offline error / a white page). A screen
// never opened since install (its file is cached on first use, by design) shows the loading screen with "try again".
const opensOffline = async (pg) => { await pg.waitForTimeout(3500); return pg.evaluate(() => !!document.querySelector('#boot, .main') && (!!document.querySelector('#authForm') || /לנסות שוב/.test(document.body.innerText))); };
const update = async (pg) => { await retry(() => pg.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r?.update().catch(() => {}); })); await retry(() => settle(pg)); };

console.log('1 · first visit, a code file cannot be fetched');
{ DIR = V15; rule = { re: /js\/ui\.js$/, left: Infinity }; const { ctx, pg } = await fresh();
  await pg.goto(BASE + '#/login'); await settle(pg); const s = await state(pg);
  ok(!s.active && s.keys.length === 0, `not installed, no partial cache (caches: ${s.keys.length})`);
  ok(await booted(pg) && await pg.locator('#authForm').count() === 1, 'the app still opens normally from the network');
  rule = null; await pg.reload(); await settle(pg); const s2 = await state(pg);
  ok(s2.active && s2.keys.includes(C15), 'next visit with a working network → installed');
  await ctx.close(); }

console.log('2 · first visit, a code file fails twice then works');
{ DIR = V15; rule = { re: /js\/ui\.js$/, left: 2 }; const { ctx, pg } = await fresh();
  await pg.goto(BASE + '#/login'); await settle(pg); const s = await state(pg);
  ok(s.active && s.keys.includes(C15), 'retried and installed');
  await ctx.close(); }

console.log('3 · first visit, a picture cannot be fetched');
{ DIR = V15; rule = { re: /\.webp$/, left: Infinity }; const { ctx, pg } = await fresh();
  await pg.goto(BASE + '#/login'); await settle(pg); const s = await state(pg);
  const want = (readFileSync(join(V15, 'sw.js'), 'utf8').match(/const SHELL = \[([\s\S]*?)\];/)[1].match(/'[^']+'/g) || []).filter((u) => /\.(js|css|html)'$/.test(u)).length;
  ok(s.active, 'installed (the picture is optional)');
  ok(s.codeCount >= want, `every code file is cached (${s.codeCount}/${want})`);
  rule = null; await ctx.setOffline(true); await pg.reload().catch(() => {});   ok(await opensOffline(pg), 'offline: the app opens from the cache (screen or "try again", never a browser error/white page)');
  await ctx.setOffline(false); await ctx.close(); }

console.log('4 · update while a code file fails → old version stays complete');
const { ctx, pg } = await fresh();
{ DIR = V15; rule = null; await pg.goto(BASE + '#/login'); await settle(pg);
  DIR = V16; rule = { re: /js\/ui\.js$/, left: Infinity }; await update(pg); const s = await state(pg);
  ok(s.keys.length === 1 && s.keys[0] === C15, `only the old cache (${s.keys.join(', ')})`);
  ok(s.marks === 0, 'nothing from the new version is cached');
  await ctx.setOffline(true); await pg.reload().catch(() => {}); ok(await opensOffline(pg), 'offline: the old version still opens from its cache');
  await ctx.setOffline(false); }

console.log('5 · update works → one version only');
{ DIR = V16; rule = null; await update(pg); await pg.reload(); await settle(pg); const s = await state(pg);
  ok(s.keys.length === 1 && s.keys[0] === C16, `only the new cache (${s.keys.join(', ')})`);
  ok(s.marks === 1, 'cached code is the new version (marker found once, in the new js/ui.js)');
  ok(await booted(pg), 'the app opens'); }

console.log('6 · rollback: the previous release (v13 files) published over it');
{ DIR = V13; rule = null; await update(pg); await pg.reload(); await settle(pg); const s = await state(pg);
  ok(s.keys.length === 1 && s.keys[0] === C13, `only the v13 cache (${s.keys.join(', ')})`);
  ok(s.marks === 0, 'no newer code left behind');
  ok(await booted(pg) && await pg.locator('#authForm').count() === 1, 'v13 opens'); }

console.log('7 · a code file missing from the cache while offline → never a white page');
{ DIR = V15; await update(pg); await pg.reload(); await settle(pg);
  await pg.evaluate(async (k) => { const c = await caches.open(k); for (const r of await c.keys()) if (/js\/api\.js$/.test(r.url)) await c.delete(r); }, C15);
  await ctx.setOffline(true); await pg.reload().catch(() => {}); await pg.waitForTimeout(9000);
  const txt = await pg.evaluate(() => document.body.innerText);
  ok(/לנסות שוב/.test(txt), 'the loading screen explains and offers "try again": "' + txt.replace(/\s+/g, ' ').trim().slice(0, 60) + '"');
  await ctx.setOffline(false); }
await ctx.close();
console.log(fail ? `✗ ${fail} failed, ${pass} passed` : `✓ ${pass} service-worker cache checks passed`);
await b.close(); srv.close(); rmSync(V16, { recursive: true, force: true }); process.exit(fail ? 1 : 0);
