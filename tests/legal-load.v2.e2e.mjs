// Legal screens must open from every entry point even when their files cannot be downloaded at that moment
// (v15.3 regression test for the iPhone bug in v15.2: the home-screen notice opened an error page because the terms
// screen was downloaded only on tap; a failed download – weak network / a site update in progress – showed
// "לא ניתן לטעון את הדף. Importing a module script failed.").
// Runs in WebKit (Safari's engine, iPhone viewport) and Edge. TEST project only, served from .preview.
// Signs in as the fictional TEST resident avi, who has NOT accepted: never taps "accept", creates/deletes nothing.
//  1 after the version is installed, every legal file request fails on the server → the notice, the personal area,
//    the login screen, the sign-up box and the "see also" links still open all three documents, no page errors
//  2 a screen that is not installed with the version fails to download → plain words + "לנסות שוב" (no raw error);
//    once the network is back, "לנסות שוב" opens the screen
// usage: node tests/legal-load.v2.e2e.mjs
import { chromium, webkit } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { SUPABASE_URL } from './test-target.mjs';
if (SUPABASE_URL.includes('vyldjgkmhjxfzfmfjzba')) throw new Error('refusing: production');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
execSync('node tools/publish-preview.mjs', { cwd: ROOT, stdio: 'ignore' });
const SITE = join(ROOT, '.preview');
const acc = JSON.parse(readFileSync(join(ROOT, 'secrets/test-accounts.json'), 'utf8'));
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
let block = null;   // RegExp: matching requests fail with 503 (the server is "down" for them)
const srv = createServer(async (q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]); const f = p === '/' ? 'index.html' : p;
  if (block && block.test(p)) { r.writeHead(503); return r.end(); }
  try { const b = await readFile(join(SITE, f)); r.writeHead(200, { 'content-type': T[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); }
  catch { r.writeHead(404); r.end(); }
}).listen(0);
const BASE = `http://localhost:${srv.address().port}/`;
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };
const LEGAL = /\/js\/views\/(legal|legal-meta|privacy|privacy-text|terms|terms-text|accessibility|accessibility-text)\.js$/;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

async function run(name) {
  const opts = { viewport: { width: 390, height: 844 }, locale: 'he-IL' };
  let browser, ctx;
  if (name === 'webkit') { browser = await webkit.launch(); ctx = await browser.newContext({ ...opts, isMobile: true, hasTouch: true, userAgent: IPHONE }); }
  else ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'mbl-')), { channel: 'msedge', headless: true, ...opts });
  const pg = ctx.pages()[0] || await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  const tag = (m) => `[${name}] ${m}`;
  const doc = async (title) => { try { await pg.waitForSelector('.pv-sec', { timeout: 8000 }); } catch { /* checked below */ }
    return (await pg.locator('.error-card').count()) === 0 && (await pg.locator('.v2-head h1').innerText().catch(() => '')) === title; };
  const open = async (sel, title, m) => { await pg.locator(sel).first().click(); ok(await doc(title), tag(m)); };
  try {
    block = null;
    await pg.goto(BASE + '#/login'); await pg.waitForSelector('#authForm');
    // the version is installed (service worker active, its cache complete) before anything is blocked
    await pg.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active && (await caches.keys()).length > 0, null, { timeout: 30000 });
    await pg.waitForTimeout(1500);
    const cached = await pg.evaluate(async () => { const c = await caches.open((await caches.keys())[0]); return (await c.keys()).map((r) => new URL(r.url).pathname); });
    ok(['legal', 'legal-meta', 'privacy', 'privacy-text', 'terms', 'terms-text', 'accessibility', 'accessibility-text'].every((f) => cached.some((u) => u.endsWith(`/js/views/${f}.js`))), tag('all legal files are installed with the version'));
    if (!(await pg.evaluate(() => !!navigator.serviceWorker.controller))) { await pg.reload(); await pg.waitForSelector('#authForm'); }

    block = LEGAL;   // from here every legal file request to the server fails
    // signed out: the login screen links + the sign-up box links
    await open('a[href="#/terms"]', 'תנאי שימוש', 'login screen → terms (server down for legal files)');
    await open('a[href="#/privacy"]', 'מדיניות פרטיות', '"see also" in terms → privacy');
    await pg.goto(BASE + '#/login'); await pg.waitForSelector('#authForm');
    await open('a[href="#/accessibility"]', 'הצהרת נגישות', 'login screen → accessibility');
    await pg.goto(BASE + '#/login'); await pg.waitForSelector('#authForm');
    await pg.click('[data-mode=signup]'); await pg.waitForSelector('#authForm a[href="#/terms"]', { timeout: 5000 }).catch(() => {});
    await open('#authForm a[href="#/terms"]', 'תנאי שימוש', 'sign-up box → terms');

    // signed in (avi has not accepted): the one-time notice on the home screen, then the personal area
    await pg.goto(BASE + '#/login'); await pg.waitForSelector('#authForm');
    await pg.fill('input[name=email]', acc.users.avi.email); await pg.fill('input[name=password]', acc.users.avi.password || acc.password);
    await pg.click('#authForm button[type=submit]');
    await pg.waitForFunction(() => !location.hash.startsWith('#/login'), null, { timeout: 20000 });
    await pg.evaluate(() => { const k = Object.keys(localStorage).find((x) => /auth-token/.test(x)); localStorage.setItem('mybuilding.onboardedV2', JSON.parse(localStorage[k]).user.id);
      Object.keys(localStorage).filter((x) => x.startsWith('mybuilding.legalSeen')).forEach((x) => localStorage.removeItem(x)); });
    await pg.goto(BASE + '#/home'); await pg.waitForSelector('.step-legal a[href="#/terms"]', { timeout: 20000 });
    if (name === 'webkit') await pg.tap('.step-legal a[href="#/terms"]'); else await pg.click('.step-legal a[href="#/terms"]');
    ok(await doc('תנאי שימוש'), tag('consent step "תנאי השימוש" → terms (the v15.2 iPhone bug)'));
    await pg.click('.v2-head .back-btn'); await pg.waitForSelector('.step-legal a[href="#/privacy"]', { timeout: 8000 });
    await open('.step-legal a[href="#/privacy"]', 'מדיניות פרטיות', 'consent step "מדיניות הפרטיות" → privacy');
    ok(await pg.waitForSelector('#pvOk', { timeout: 10000 }).then(() => true, () => false), tag('signed in, not accepted: the accept button is shown (not tapped)'));
    for (const [h, t] of [['#/terms', 'תנאי שימוש'], ['#/privacy', 'מדיניות פרטיות'], ['#/accessibility', 'הצהרת נגישות']]) {
      await pg.goto(BASE + '#/me'); await pg.waitForSelector(`a[href="${h}"]`, { timeout: 15000 });
      await open(`a[href="${h}"]`, t, `personal area → ${t}`);
    }

    // 2. a screen that is not installed with the version, download fails → plain words + "לנסות שוב"
    block = /\/js\/views\/feedback\.js$/;
    await pg.evaluate(() => { location.hash = '#/feedback'; });
    await pg.waitForSelector('.error-card', { timeout: 10000 }).catch(() => {});
    const card = await pg.locator('.error-card').innerText().catch(() => '');
    ok(/בדקו את החיבור/.test(card) && !/Importing|Failed to fetch|module/i.test(card), tag(`download failed → plain words, no raw error ("${card.replace(/\s+/g, ' ').trim()}")`));
    ok(await pg.locator('#errRetry').count() === 1, tag('"לנסות שוב" button shown'));
    block = null;
    await pg.click('#errRetry'); await pg.waitForTimeout(5000);
    ok((await pg.locator('.error-card').count()) === 0 && pg.url().endsWith('#/feedback'), tag('network back → "לנסות שוב" opens the screen'));
    const real = errs.filter((e) => !/WebSocket|Importing a module script failed|Failed to fetch dynamically imported module/.test(e));
    ok(real.length === 0, tag(`no page errors${real.length ? ': ' + real.join(' | ') : ''}`));
  } catch (e) { ok(false, tag('crashed: ' + e.message.split('\n')[0])); }
  finally { await Promise.race([ctx.close(), new Promise((s) => setTimeout(s, 5000))]); if (browser) await Promise.race([browser.close(), new Promise((s) => setTimeout(s, 5000))]); }
}

await run('webkit');
await run('edge');
console.log(`\nlegal-load: ${pass} passed, ${fail} failed`);
srv.close(); process.exit(fail ? 1 : 0);
