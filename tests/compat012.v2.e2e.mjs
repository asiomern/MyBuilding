// Migration 012 (privacy consent) – publish-order compatibility. TEST project only.
//  S2  new client (v15) + database WITHOUT 012 (the live state between publishing v15 and running 012):
//      simulated by answering the 012 endpoints the way PostgREST does when they do not exist.
//      → home, personal area, policy, notifications work; no notice, no accept button, no page errors;
//        sign-up still sends privacy_version (harmless metadata before 012).
//  S4  old cached client (v13) + database WITH 012 (a phone that has not updated yet after 012 ran):
//      → a sign-up WITHOUT consent is refused by the server and no account is created (checked with a
//        throw-away example.com address that never receives mail); existing residents sign in normally.
//  S3  new client + database with 012 is covered by tests/privacy.v2.e2e.mjs; S1 (v13 + no 012) is live today.
// usage: node tests/compat012.v2.e2e.mjs <v13SiteDir> [v15SiteDir=.preview]
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const V13 = process.argv[2], V15 = process.argv[3] || join(ROOT, '.preview');
if (!V13) { console.error('usage: node tests/compat012.v2.e2e.mjs <v13SiteDir> [v15SiteDir]'); process.exit(2); }
const acc = JSON.parse(readFileSync(join(ROOT, 'secrets/test-accounts.json'), 'utf8'));
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const serve = (dir) => new Promise((res) => { const s = createServer(async (q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]); const f = p === '/' ? 'index.html' : p;
  try { const b = await readFile(join(dir, f)); r.writeHead(200, { 'content-type': T[extname(f)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(0, () => res(s)); });
const cfg = readFileSync(join(V15, 'js/config.js'), 'utf8');
if (!/yvvvteisnyjqidjvhjpw/.test(cfg)) { console.error('✗ refusing: the site is not connected to the TEST project'); process.exit(2); }
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const b = await chromium.launch({ channel: 'msedge', headless: true });
const signIn = async (pg, base, who = 'admin') => {
  await pg.goto(base + '#/login'); await pg.waitForSelector('#authForm');
  await pg.fill('[name=email]', acc.users[who].email); await pg.fill('[name=password]', acc.password); await pg.click('button[type=submit]');
  await pg.waitForFunction(() => !location.hash.startsWith('#/login'), null, { timeout: 20000 });
  await pg.evaluate(() => { const k = Object.keys(localStorage).find((x) => /auth-token$/.test(x)); localStorage.setItem('mybuilding.onboardedV2', JSON.parse(localStorage.getItem(k)).user.id); });
};

console.log('S2 · new client + database without 012');
{
  const s = await serve(V15); const base = `http://localhost:${s.address().port}/`;
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  let consentAsked = 0, signupBody = null;
  await ctx.route(/\/rest\/v1\/(privacy|terms)_consents/, (r) => { consentAsked++; r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST205', message: "Could not find the table 'public.privacy_consents' in the schema cache" }) }); });
  await ctx.route(/\/rest\/v1\/rpc\/(accept_privacy_policy|accept_legal_documents|privacy_policy_version|terms_version)/, (r) => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: 'Could not find the function' }) }));
  await ctx.route(/\/auth\/v1\/signup/, (r) => { signupBody = JSON.parse(r.request().postData() || '{}'); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: '00000000-0000-0000-0000-000000000000', email: signupBody.email, user_metadata: signupBody.data, identities: [] }) }); });
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  // sign-up (stubbed: no account is created) – before 012 the metadata is simply stored
  await pg.goto(base + '#/login'); await pg.waitForSelector('#authForm');
  await pg.locator('[data-mode=signup], #toSignup, button:has-text("הרשמה"), a:has-text("הרשמה")').first().click();
  await pg.waitForSelector('#consent');
  await pg.fill('[name=full_name]', 'בדיקה תאימות').catch(() => {});
  await pg.fill('[name=email]', `compat-s2-${Date.now()}@example.com`); await pg.fill('[name=password]', 'Compat-Test-2026!');
  await pg.check('#consent'); await pg.click('button[type=submit]'); await pg.waitForTimeout(1500);
  ok(signupBody?.data?.privacy_version === '1' && signupBody?.data?.terms_version === '1', 'sign-up sends both versions (ignored by a database without 012)');
  await signIn(pg, base);
  await pg.goto(base + '#/home'); await pg.waitForSelector('.v2-hello, .hello-row', { timeout: 15000 }); await pg.waitForTimeout(2500);
  ok(consentAsked > 0, 'the app asked for the consent record (and got "no such table")');
  ok(await pg.locator('.step-legal').count() === 0 && !pg.url().includes('step=legal'), 'home: no consent step when the server cannot record consent');
  await pg.goto(base + '#/privacy'); await pg.waitForSelector('.pv-sec'); await pg.waitForTimeout(1200);
  ok(await pg.locator('#pvOk').count() === 0, 'policy page: no accept button without 012 (nothing that would fail)');
  await pg.goto(base + '#/me'); await pg.waitForSelector('a[href="#/privacy"]', { timeout: 15000 });
  ok(true, 'personal area loads, with the policy link');
  await pg.goto(base + '#/notify'); await pg.waitForSelector('.nt-status', { timeout: 20000 });
  ok(true, 'notification settings load');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ').slice(0, 200) : ''));
  await ctx.close(); s.close();
}

console.log('S4 · old cached client (v13) + database with 012 (TEST)');
{
  const s = await serve(V13); const base = `http://localhost:${s.address().port}/`;
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const pg = await ctx.newPage(); let status = 0, created = null;
  pg.on('response', async (r) => { if (/\/auth\/v1\/signup/.test(r.url())) { status = r.status(); created = await r.json().catch(() => null); } });
  await pg.goto(base + '#/login'); await pg.waitForSelector('#authForm');
  await pg.locator('[data-mode=signup], #toSignup, button:has-text("הרשמה"), a:has-text("הרשמה")').first().click();
  await pg.waitForTimeout(500);
  ok(await pg.locator('#consent').count() === 0, 'v13 has no consent box (as expected for the old version)');
  await pg.fill('[name=full_name]', 'בדיקה תאימות').catch(() => {});
  await pg.fill('[name=email]', `compat-v13-${Date.now()}@example.com`); await pg.fill('[name=password]', 'Compat-Test-2026!');
  await pg.click('button[type=submit]'); await pg.waitForTimeout(4000);
  ok(status >= 400, `the server refuses the v13 sign-up without consent (HTTP ${status})`);
  ok(!created?.id && !created?.user?.id, 'no account was created');
  const msg = (await pg.locator('.form-error').first().textContent().catch(() => '')).trim();
  ok(msg.length > 0, `v13 shows an error instead of silently failing: "${msg.slice(0, 70)}"`);
  await pg.goto('about:blank');   // leave the sign-up form
  await signIn(pg, base);
  await pg.goto(base + '#/home'); await pg.waitForSelector('.v2-hello, .hello-row', { timeout: 15000 });
  ok(true, 'an existing resident signs in and uses v13 normally after 012');
  await ctx.close(); s.close();
}
console.log(fail ? `✗ ${fail} failed, ${pass} passed` : `✓ ${pass} compatibility checks passed`);
await b.close(); process.exit(fail ? 1 : 0);
