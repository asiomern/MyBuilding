// Android bug 1 (live v13, 2026-12-22): the "turn notifications on" control stayed disabled with no word.
// Root cause: enableNotifications waited on navigator.serviceWorker.ready with no limit; the worker was missing
// (its install failed when ONE shell file failed to download, or it was never reachable) or the permission
// prompt was left unanswered (Chrome's quiet prompt). Android-like Chromium: mobile UA, touch, persistent profile.
// Every scenario must end with the button usable again AND either "on" or a Hebrew explanation.
// Fails on v13 (B, D, F hang); passes on v15.   TEST project only (account 'admin'; its test subscription is removed).
// usage: node tests/notify-android.v2.e2e.mjs [siteDir=.preview] [label] [onlyScenarioLetter]
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
const DIR = process.argv[2] || '.preview', LABEL = process.argv[3] || 'current';
const acc = JSON.parse(readFileSync('secrets/test-accounts.json', 'utf8'));
const T = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.webp':'image/webp', '.svg':'image/svg+xml', '.png':'image/png', '.json':'application/json', '.woff2':'font/woff2', '.webmanifest':'application/manifest+json' };
let rule = null;   // { match: RegExp, mode: 'fail'|'delay', ms }
const srv = createServer(async (q, r) => { 
  const p = decodeURIComponent(q.url.split('?')[0]); const f = p === '/' ? 'index.html' : p;
  if (rule && rule.match.test(p) && (!rule.swOnly || q.headers['service-worker'] || !q.headers['sec-fetch-dest'] || q.headers['sec-fetch-dest'] === 'empty')) { if (rule.mode === 'fail' && (rule.left === undefined || rule.left-- > 0)) { r.writeHead(503); return r.end(); } await new Promise((s) => setTimeout(s, rule.ms)); }
  try { const b = await readFile(join(DIR, f)); r.writeHead(200, { 'content-type': T[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(0);
const BASE = `http://localhost:${srv.address().port}/`;
const UA = 'Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const b = await chromium.launch({ channel: 'msedge', headless: true });
async function scenario(name, opts) { if (ONLY && !name.startsWith(ONLY)) return { name, skipped: true }; console.error('START', name); return Promise.race([scenario0(name, opts), new Promise((r) => setTimeout(() => r({ name, NO_RESULT_AFTER_150s: 'control never finished – button left disabled, no message' }), 150000))]); }
async function scenario0(name, { perm = 'grant', setup, pendingPrompt = false, late = false }) {
  const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'mbp-')), { channel: 'msedge', headless: true, viewport: { width: 384, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2.75, userAgent: UA, locale: 'he-IL' });
  if (perm === 'grant') await ctx.grantPermissions(['notifications'], { origin: BASE.slice(0, -1) });
  // late: the resident answers "Allow" only after the app stopped waiting (30 s > 25 s), then taps again
  if (late) await ctx.addInitScript(() => { const real = Notification.requestPermission.bind(Notification); let st = 'default', first = true;
    Object.defineProperty(Notification, 'permission', { get: () => st });
    Notification.requestPermission = () => { if (!first) return real().then((p) => (st = p)); first = false; return new Promise((ok) => setTimeout(() => { st = 'granted'; ok('granted'); }, 30000)); }; });
  if (pendingPrompt) await ctx.addInitScript(() => { Notification.requestPermission = () => new Promise(() => {}); Object.defineProperty(Notification, 'permission', { get: () => 'default' }); });
  if (perm === 'deny') await ctx.addInitScript(() => { Notification.requestPermission = async () => 'denied'; Object.defineProperty(Notification, 'permission', { get: () => window.__p || 'default' }); });
  const pg = ctx.pages()[0] || await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push('console: ' + m.text().slice(0, 120)); });
  rule = null;
  await pg.goto(BASE + '#/login'); await pg.waitForSelector('#authForm');
  await pg.fill('[name=email]', acc.users.admin.email); await pg.fill('[name=password]', acc.password); await pg.click('button[type=submit]');
  await pg.waitForFunction(() => !location.hash.startsWith('#/login'), null, { timeout: 20000 });
  await pg.evaluate(() => { const k = Object.keys(localStorage).find((x) => /auth-token$/.test(x)); localStorage.setItem('mybuilding.onboardedV2', JSON.parse(localStorage.getItem(k)).user.id); });
  console.error(' signed in'); const devBefore = await pg.evaluate(async () => (await import('./js/api.js')).myPushDevices()).catch(() => null); if (setup) await setup(pg, ctx); console.error(' setup done');
  await pg.goto(BASE + '#/notify'); try { await pg.waitForSelector('#nt .nt-status', { timeout: 20000 }); } catch { const t = await pg.evaluate(() => location.hash + ' / ' + document.body.innerText.slice(0, 300)); await ctx.close(); return { name, STUCK_ON_LOAD: t, errors: errs.slice(0, 5) }; }
  console.error(' loaded notify'); const status0 = (await pg.textContent('.nt-line')).trim();
  const btn = pg.locator('[data-act=enable]');
  let out = { name, status0 };
  if (await btn.count()) {
    const hit = await btn.evaluate((el) => { const r = el.getBoundingClientRect(); const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return t === el || el.contains(t) ? 'ok' : 'COVERED by ' + (t?.className || t?.tagName); });
    console.error(' tapping'); const t0 = Date.now(); await btn.tap({ timeout: 15000 }).catch((e) => console.error(' tap failed', e.message.slice(0, 200))); console.error(' tapped'); 
    let toast = '', state = '';
    for (let i = 0; i < 80; i++) { await pg.waitForTimeout(500); toast = await pg.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.textContent).pop() || ''); state = await btn.evaluate((e) => e.disabled ? 'disabled' : 'enabled').catch(() => 'gone'); if (toast || state === 'gone') break; }
    await pg.waitForTimeout(6000); const settled = { n: await pg.evaluate(() => document.querySelectorAll('#nt').length + ' nt, ' + document.querySelectorAll('.nt-status').length + ' status, ' + document.querySelectorAll('.nt-msg').length + ' msg'), html: await pg.evaluate(() => [...document.querySelectorAll('[data-act]')].map((e) => e.outerHTML.slice(0, 120)).join(' | ')), button: await btn.evaluate((e) => e.disabled ? 'disabled' : 'enabled').catch(() => 'gone'), status: (await pg.textContent('.nt-line').catch(() => '')).trim() };
    out = { ...out, settled, hit, afterTapMs: Date.now() - t0, button: state, toast: toast || '(none – no feedback)', help: (await pg.textContent('.nt-msg').catch(() => '')).slice(0, 90), status1: (await pg.textContent('.nt-line').catch(() => '')).trim() };
  } else out.note = 'no enable button';
  if (late) {
    await pg.waitForTimeout(6000);   // the late "Allow" arrives
    const again = pg.locator('[data-act=enable]');
    if (await again.count()) { await again.tap(); await pg.locator('[data-act=enable]').waitFor({ state: 'detached', timeout: 60000 }).catch(() => {}); }
    await pg.waitForTimeout(2500);
    out.settled = { ...out.settled, status: (await pg.textContent('.nt-line').catch(() => '')).trim(), button: await pg.locator('[data-act=enable]').count() ? 'enabled' : 'gone' };
    out.devices = (await pg.evaluate(async () => (await import('./js/api.js')).myPushDevices())) - devBefore;
    out.help = ''; if (out.devices !== 1) out.settled.status = 'DUPLICATE/MISSING: this phone added ' + out.devices + ' device records';
  }
  // pref switches: tap toggles?
  const sw = pg.locator('[data-pref=help]');
  if (await sw.count()) { const before = await sw.isChecked(); await sw.tap(); await pg.waitForTimeout(800); out.switchToggles = (await sw.isChecked()) !== before; await sw.tap(); await pg.waitForTimeout(800); }
  out.errors = errs.filter((e) => !/favicon|Failed to load resource/.test(e)).slice(0, 4);
  // clean: unregister any push subscription this test made on TEST
  out.cleanup = await pg.evaluate(async () => { try { await (await import('./js/pwa.js')).forgetThisDevice(); return 'ok'; } catch (e) { return String(e); } });
  await ctx.close(); return out;
}
const R = []; const ONLY = process.argv[4];
const _push = R.push.bind(R); R.push = (o) => { console.error('RESULT', JSON.stringify(o)); return _push(o); };
R.push(await scenario('A normal, permission granted', {}));
R.push(await scenario('B weak network: one app file fails twice while the worker installs', { setup: async (pg) => {
  rule = { match: /scenes\.js$/, mode: 'fail', swOnly: true, left: 2 };
  await pg.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); });
  await pg.reload(); await pg.waitForTimeout(3000);
} }));
R.push(await scenario('C slow phone network: service worker still installing (15 s)', { setup: async (pg) => {
  await pg.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); });
  rule = { match: /supabase-2\.121\.0\.umd\.js$/, mode: 'delay', ms: 15000 };
  await pg.evaluate(() => navigator.serviceWorker.register('./sw.js'));
} }));
R.push(await scenario('F service worker file unreachable (no worker at all)', { setup: async (pg) => {
  await pg.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); });
  rule = { match: /sw\.js$/, mode: 'fail' }; await pg.reload(); await pg.waitForTimeout(2000);
} }));
R.push(await scenario('D permission prompt left open / quiet prompt (never answered)', { perm: 'none', pendingPrompt: true }));
R.push(await scenario('G Allow answered late (after the wait), then tapped again → one device record', { perm: 'grant', late: true }));
R.push(await scenario('E permission denied', { perm: 'deny' }));
let fail = 0;
for (const o of R) {
  if (o.skipped) continue;
  const good = !String(Object.keys(o)).includes('NO_RESULT') && o.hit === 'ok' && o.settled?.button !== 'disabled' && o.switchToggles !== false
    && (o.settled?.status?.includes('פעילות') || (o.help && o.help.length > 20));
  if (!good) fail++;
  console.log(`${good ? '✓' : '✗'} [${LABEL}] ${o.name}: ${good ? (o.help ? 'explained: ' + o.help.slice(0, 60) + '…' : 'notifications on') : 'control left without an answer'}`);
}
console.log(fail ? `✗ ${fail} scenario(s) failed` : '✓ every scenario ended with a usable control and a clear answer');
await b.close(); srv.close(); process.exit(fail ? 1 : 0);
