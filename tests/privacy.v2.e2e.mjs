// Privacy policy (V2 v14) on a phone viewport, TEST project only (served from .preview):
// the page is open signed in and out; sign-up cannot be sent without ticking the box (stubbed – no account is
// created) and sends the policy version; existing resident sees the one-time notice and accepts in the app; the
// consent table cannot be forged, edited or deleted from the app. Leaves one consent record for miriam (fictional).
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import './test-target.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
execSync('node tools/publish-preview.mjs', { cwd: ROOT, stdio: 'ignore' });
const SITE = join(ROOT, '.preview');
const acc = JSON.parse(readFileSync(join(ROOT, 'secrets/test-accounts.json'), 'utf8'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = join(SITE, p === '/' ? 'index.html' : p);
  if (!f.startsWith(SITE)) return res.writeHead(403).end();
  let body; try { body = await readFile(f); } catch { return res.writeHead(404).end(); }
  res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' }).end(body);
}).listen(0);
const BASE = `http://localhost:${server.address().port}/`;
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'he-IL' };
const fresh = async () => { const ctx = await browser.newContext(PHONE), page = await ctx.newPage(); page.on('pageerror', (e) => ok(false, `page error ${e.message}`)); return { ctx, page }; };
const toastText = (page) => page.locator('.toast').last().textContent({ timeout: 8000 }).catch(() => '');
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './test-target.mjs';
const VERSION = (await import('../js/views/privacy-text.js')).VERSION;
const TVERSION = (await import('../js/views/terms-text.js')).VERSION;
if (SUPABASE_URL.includes('vyldjgkmhjxfzfmfjzba')) throw new Error('refusing: production');

// 1. open without signing in, from the login screen
{ const { ctx, page } = await fresh();
  await page.goto(BASE + '#/login'); await page.getByRole('link', { name: 'מדיניות פרטיות' }).click();
  await page.waitForSelector('.pv-sec');
  ok(page.url().endsWith('#/privacy'), 'signed out: "מדיניות פרטיות" from the login screen opens the policy');
  ok(await page.locator('.pv-sec').count() >= 11, `all sections shown (${await page.locator('.pv-sec').count()})`);
  ok(await page.locator('#pvOk').count() === 0, 'signed out: no accept button');
  await page.locator('.pv-jump').nth(7).click(); await page.waitForTimeout(600);
  ok(await page.evaluate(() => document.activeElement?.id === 'pv-h7'), 'contents link moves to the section (focus for screen readers)');
  await page.getByRole('link', { name: 'חזרה' }).click(); await page.waitForSelector('#authForm');
  ok(page.url().endsWith('#/login'), '"חזרה" returns to the login screen');
  await ctx.close(); }

// 2. sign-up: box not pre-ticked, required; the request carries the version only when ticked (stub: nothing created)
{ const { ctx, page } = await fresh(); const bodies = [];
  await ctx.route(/\/auth\/v1\/signup/, (r) => { bodies.push(JSON.parse(r.request().postData() || '{}')); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: '00000000-0000-4000-8000-000000000999', email: 'x@example.com' }) }); });
  await page.goto(BASE + '#/login?mode=signup'); await page.waitForSelector('#consent');
  ok(!(await page.isChecked('#consent')), 'sign-up: the consent box is NOT ticked in advance');
  ok(await page.getByRole('checkbox', { name: /מדיניות הפרטיות/ }).count() === 1, 'the box has an accessible name (screen readers)');
  const box = await page.locator('#consent').boundingBox(); ok(box.width >= 24 && box.height >= 24, `the box is large enough to tap (${Math.round(box.width)}px)`);
  await page.fill('[name=full_name]', 'בדיקה'); await page.fill('[name=email]', 'privacy-test@example.com'); await page.fill('[name=password]', 'abcdef12');
  await page.click('button[type=submit]'); await page.waitForTimeout(800);
  ok(bodies.length === 0 && /מדיניות הפרטיות/.test(await page.textContent('.form-error')), 'not ticked → nothing is sent, clear message');
  await page.check('#consent'); await page.click('button[type=submit]'); await page.waitForTimeout(1500);
  ok(bodies.length === 1 && bodies[0].data?.privacy_version === VERSION && bodies[0].data?.terms_version === TVERSION, `ticked → sign-up sends BOTH versions (privacy ${bodies[0]?.data?.privacy_version}, terms ${bodies[0]?.data?.terms_version})`);
  ok(await page.locator('a[href="#/privacy"]').first().isVisible(), 'sign-up screen links to the policy');
  await ctx.close(); }

// 3. database rules from the app (avi – dana accepted by hand on 2026-12-23: no consent is created for her)
const login = async (k) => { const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email: acc.users[k].email, password: acc.password }); if (error) throw error; return { sb, uid: data.user.id }; };
const D = await login('avi'), M = await login('miriam');
const ins = await D.sb.from('privacy_consents').insert({ user_id: D.uid, policy_version: VERSION, source: 'in_app' });
ok(!!ins.error, 'direct insert of a consent (for myself) → refused');
const insO = await D.sb.from('privacy_consents').insert({ user_id: M.uid, policy_version: VERSION, source: 'in_app' });
ok(!!insO.error, 'insert of a consent for someone else → refused');
const old = await D.sb.rpc('accept_privacy_policy', { p_version: '1999-01-01' });
ok(!!old.error, 'accepting an old version → refused');
ok((await D.sb.from('privacy_consents').select('*')).data?.length === 0, 'avi still has no consent record');

// 3b. the SERVER refuses an account without consent (real sign-up call to TEST; refused → no account, no e-mail)
{ const anon = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const r1 = await anon.auth.signUp({ email: `no-consent-${Date.now()}@example.com`, password: 'abcdef12', options: { data: { full_name: 'בלי הסכמה' } } });
  ok(!!r1.error && !r1.data?.user, `server: sign-up without consent → refused (${r1.error?.status} ${r1.error?.message?.slice(0, 40)})`);
  const r2 = await anon.auth.signUp({ email: `old-consent-${Date.now()}@example.com`, password: 'abcdef12', options: { data: { full_name: 'גרסה ישנה', privacy_version: '0' } } });
  ok(!!r2.error && !r2.data?.user, 'server: sign-up with an old policy version → refused');
  const r3 = await anon.auth.signUp({ email: `no-terms-${Date.now()}@example.com`, password: 'abcdef12', options: { data: { full_name: 'בלי תנאים', privacy_version: VERSION } } });
  ok(!!r3.error && !r3.data?.user, 'server: privacy policy without the terms of use → refused'); }

// 3c. "אחר כך" (avi): the notice goes away on this phone, she is NOT counted as consenting, and can still accept later from the personal area
{ const { ctx, page } = await fresh();
  await page.goto(BASE + '#/login'); await page.fill('[name=email]', acc.users.avi.email); await page.fill('[name=password]', acc.password);
  await page.click('button[type=submit]'); await page.waitForFunction(() => !location.hash.startsWith('#/login'), null, { timeout: 15000 });
  await page.evaluate((u) => localStorage.setItem('mybuilding.onboardedV2', u), D.uid);
  await page.goto(BASE + '#/home'); await page.waitForSelector('.pv-notice', { timeout: 15000 });
  await page.getByRole('button', { name: 'אחר כך' }).click();
  ok(await page.locator('.pv-notice').count() === 0, '"אחר כך" hides the notice');
  await page.goto(BASE + '#/home'); await page.waitForTimeout(2500);
  ok(await page.locator('.pv-notice').count() === 0, 'the notice does not come back on this phone');
  ok((await D.sb.from('privacy_consents').select('*')).data?.length === 0 && (await D.sb.from('terms_consents').select('*')).data?.length === 0, '"אחר כך" is NOT recorded as consent (neither document)');
  await page.goto(BASE + '#/me'); await page.getByRole('link', { name: 'מדיניות פרטיות' }).click();
  await page.waitForSelector('#pvOk', { timeout: 10000 });
  ok(await page.locator('#pvOk').isVisible(), 'later: personal area → מדיניות פרטיות → "קראתי ואני מאשר/ת" is available (not pressed – dana stays without consent)');
  await ctx.close(); }

// 4. existing resident (miriam): one-time notice on home → read → accept → recorded once, server time
{ const { ctx, page } = await fresh();
  await page.goto(BASE + '#/login'); await page.fill('[name=email]', acc.users.miriam.email); await page.fill('[name=password]', acc.password);
  await page.click('button[type=submit]'); await page.waitForFunction(() => !location.hash.startsWith('#/login'), null, { timeout: 15000 });
  await page.evaluate((u) => localStorage.setItem('mybuilding.onboardedV2', u), M.uid);
  const had = (await M.sb.from('terms_consents').select('terms_version').eq('terms_version', TVERSION)).data?.length;
  await page.goto(BASE + '#/home'); await page.waitForTimeout(3000);
  if (!had) {
    ok(await page.locator('.pv-notice').count() === 1, 'existing resident without consent: the one-time notice is shown on home');
    ok(await page.locator('.tiles').isVisible(), 'the notice does not block the app');
    await page.getByRole('link', { name: 'לקריאה ואישור' }).click(); await page.waitForSelector('#pvOk', { timeout: 10000 });
    await page.click('#pvOk'); await page.waitForSelector('.pv-done', { timeout: 10000 });
    const rows = (await M.sb.from('privacy_consents').select('*').eq('policy_version', VERSION)).data;
    const trows = (await M.sb.from('terms_consents').select('*').eq('terms_version', TVERSION)).data;
    ok(rows.length === 1 && trows.length === 1 && trows[0].source === 'in_app' && Math.abs(new Date(trows[0].accepted_at) - Date.now()) < 120000,
      'tapping "קראתי ואני מאשר/ת" → one record per document, each with its version and server time (an earlier privacy record is kept, not duplicated)');
  } else ok(true, '(miriam already accepted in an earlier run – notice/accept steps skipped)');
  await page.goto(BASE + '#/home'); await page.waitForTimeout(2500);
  ok(await page.locator('.pv-notice').count() === 0, 'after accepting, the notice is gone');
  await page.goto(BASE + '#/privacy'); await page.waitForSelector('.pv-done', { timeout: 10000 });
  ok(/אישרת/.test(await page.textContent('.pv-done')), 'the policy screen shows that both documents were accepted');
  await page.goto(BASE + '#/terms'); await page.waitForSelector('.pv-done', { timeout: 10000 });
  ok(/תנאי השימוש/.test(await page.textContent('.pv-done')), 'the terms screen shows the same acceptance');
  await page.goto(BASE + '#/me'); ok(await page.locator('a[href="#/privacy"]').count() === 1 && await page.locator('a[href="#/terms"]').count() === 1 && await page.locator('a[href="#/accessibility"]').count() === 1, 'personal area links to the policy, the terms and the accessibility statement');
  await ctx.close(); }
const again = await M.sb.rpc('accept_privacy_policy', { p_version: VERSION });
const rowsM = (await M.sb.from('privacy_consents').select('*').eq('policy_version', VERSION)).data;
ok(!again.error && rowsM.length === 1, 'accepting again → still one record');
const upd = await M.sb.from('privacy_consents').update({ accepted_at: '2020-01-01T00:00:00Z' }).eq('user_id', M.uid).select();
ok(!!upd.error || !upd.data?.length, 'back-dating my own consent → refused');
const delR = await M.sb.from('privacy_consents').delete().eq('user_id', M.uid).select();
ok(!!delR.error || !delR.data?.length, 'deleting my consent → refused');
ok((await D.sb.from('privacy_consents').select('*').eq('user_id', M.uid)).data?.length === 0, "dana cannot see miriam's consent");

await browser.close(); server.close();
console.log(`\nprivacy V2 (TEST): ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
