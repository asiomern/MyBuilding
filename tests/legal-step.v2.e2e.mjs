// The consent step at the end of the guide (v15.5; replaces the home-screen notice). WebKit (Safari's engine, iPhone)
// and Edge. TEST project only, served from .preview. Fictional TEST residents:
//   avi, noa – no consent records (checked on the server first); this test never accepts for them
//   miriam   – has accepted v1 (left by privacy.v2.e2e.mjs)
//   admin (WebKit), outsider (Edge) – accept here ONCE (the only records this test creates; later runs skip that part)
// Checks: the step for a resident who did the guide before (alone, once); real state with one document missing;
// unticked box + disabled button; reading a document returns to the step and is not consent; "אחר כך" is not
// consent and is per resident; user switching on one phone; save fails → no success shown, nothing recorded;
// check fails → nothing shown or claimed; the guide's last step → accept → records; the personal area still works.
// usage: node tests/legal-step.v2.e2e.mjs
import { webkit, chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './test-target.mjs';
if (SUPABASE_URL.includes('vyldjgkmhjxfzfmfjzba')) throw new Error('refusing: production');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
execSync('node tools/publish-preview.mjs', { cwd: ROOT, stdio: 'ignore' });
const SITE = join(ROOT, '.preview');
const acc = JSON.parse(readFileSync(join(ROOT, 'secrets/test-accounts.json'), 'utf8'));
const pw = (u) => acc.users[u].password || acc.password;
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };
const records = async (u) => {   // the server, as that resident (own rows only)
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  await sb.auth.signInWithPassword({ email: acc.users[u].email, password: pw(u) });
  const p = await sb.from('privacy_consents').select('policy_version'), t = await sb.from('terms_consents').select('terms_version');
  await sb.auth.signOut(); return p.error || t.error ? null : { p: p.data.length, t: t.data.length };
};
for (const u of ['avi', 'noa']) { const r = await records(u); ok(r && r.p === 0 && r.t === 0, `server: ${u} has no consent records (precondition)`); }

const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const srv = createServer(async (q, r) => { const p = decodeURIComponent(q.url.split('?')[0]);
  try { const b = await readFile(join(SITE, p === '/' ? 'index.html' : p)); r.writeHead(200, { 'content-type': T[extname(p)] || 'text/html', 'cache-control': 'no-store' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0);
const BASE = `http://localhost:${srv.address().port}/`;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

async function run(name) {
  const tag = (m) => `[${name}] ${m}`;
  const opts = { viewport: { width: 390, height: 844 }, locale: 'he-IL' };
  let br, ctx;
  if (name === 'webkit') { br = await webkit.launch(); ctx = await br.newContext({ ...opts, isMobile: true, hasTouch: true, userAgent: IPHONE }); }
  else { br = await chromium.launch({ channel: 'msedge', headless: true }); ctx = await br.newContext(opts); }
  const pg = await ctx.newPage();
  // WebKit reports requests cancelled by the test's quick sign-out/navigation as 'access control checks': not app errors
  const errs = []; pg.on('pageerror', (e) => { if (!/due to access control checks/.test(e.message)) errs.push(e.message); });
  const login = async (u, guideDone = true) => {
    await pg.goto(BASE + '#/login'); await pg.waitForSelector('#authForm');
    await pg.fill('input[name=email]', acc.users[u].email); await pg.fill('input[name=password]', pw(u)); await pg.click('#authForm button[type=submit]');
    await pg.waitForFunction(() => !location.hash.startsWith('#/login'), null, { timeout: 20000 });
    return pg.evaluate((g) => { const k = Object.keys(localStorage).find((x) => /auth-token/.test(x)); const id = JSON.parse(localStorage[k]).user.id; if (g) localStorage.setItem('mybuilding.onboardedV2', id); return id; }, guideDone);
  };
  const signOut = () => pg.evaluate(async () => { await (await import('./js/api.js')).signOut(); localStorage.removeItem('mybuilding.onboardedV2'); });
  // open home; returns 'step' if taken to the consent step, else 'home'
  const home = async () => { await pg.goto(BASE + '#/home'); await pg.waitForSelector('.v2-hello, .step-legal', { timeout: 15000 });
    return pg.waitForSelector('.step-legal', { timeout: 10000 }).then(() => 'step', () => 'home'); };   // the server check may take a few seconds
  const failFetch = (re) => pg.evaluate((src) => { const r = new RegExp(src); window.__hits = 0; window.__real ||= window.fetch;
    window.fetch = (u, o) => r.test(String(u?.url || u)) ? (window.__hits++, Promise.resolve(new Response('{"message":"down"}', { status: 503, headers: { 'content-type': 'application/json' } }))) : window.__real(u, o); }, re.source);
  const fakeFetch = (re, body) => pg.evaluate(([src, b]) => { const r = new RegExp(src); window.__hits = 0; window.__real ||= window.fetch;
    window.fetch = (u, o) => r.test(String(u?.url || u)) ? (window.__hits++, Promise.resolve(new Response(b, { status: 200, headers: { 'content-type': 'application/json' } }))) : window.__real(u, o); }, [re.source, body]);
  const realFetch = () => pg.evaluate(() => { if (window.__real) window.fetch = window.__real; });
  const tap = (sel) => name === 'webkit' ? pg.tap(sel) : pg.click(sel);
  try {
    // A. avi did the guide before, has not accepted → home takes her to the step, alone
    const aid = await login('avi');
    ok(await home() === 'step' && pg.url().endsWith('#/welcome?step=legal'), tag('avi (guide done, not accepted): home → the consent step only'));
    ok((await pg.locator('#wizTitle').innerText()) === 'הפרטיות שלכם חשובה לנו', tag('title "הפרטיות שלכם חשובה לנו"'));
    ok(await pg.locator('.step-legal a[href="#/terms"]').innerText() === 'תנאי השימוש' && await pg.locator('.step-legal a[href="#/privacy"]').innerText() === 'מדיניות הפרטיות', tag('two links: "תנאי השימוש", "מדיניות הפרטיות"'));
    ok(!(await pg.locator('#legalChk').isChecked()) && await pg.locator('#legalOk').isDisabled(), tag('box not ticked, "אישור והמשך לאפליקציה" disabled until ticked'));
    ok(/אישור והמשך לאפליקציה/.test(await pg.locator('#legalOk').innerText()) && await pg.locator('#legalLater').innerText() === 'אחר כך', tag('main button + "אחר כך"'));
    ok(await pg.locator('#wizBack, #wizCancel, #wizSkip').count() === 0, tag('last step: no back / skip (no loop through home)'));
    await tap('.step-legal a[href="#/terms"]'); await pg.waitForSelector('.pv-sec');
    ok(await pg.locator('.v2-head h1').innerText() === 'תנאי שימוש', tag('"תנאי השימוש" opens the terms'));
    await pg.click('.v2-head .back-btn'); await pg.waitForSelector('.step-legal', { timeout: 8000 }).catch(() => {});
    ok(pg.url().endsWith('#/welcome?step=legal'), tag('"חזרה" from the document returns to the step'));
    ok(await home() === 'step', tag('reading a document does not hide the step'));
    // E. save fails → no success, still on the step, nothing recorded
    await pg.check('#legalChk'); ok(await pg.locator('#legalOk').isEnabled(), tag('ticking enables the button'));
    await failFetch(/\/rpc\/accept_legal_documents/);
    await tap('#legalOk'); await pg.waitForTimeout(2500);
    ok(await pg.evaluate(() => window.__hits) > 0, tag('save failure really simulated'));
    ok(/לא הצלחנו לשמור/.test(await pg.locator('#legalErr').innerText()) && pg.url().endsWith('#/welcome?step=legal') && !(await pg.locator('.toast').allInnerTexts()).some((t) => /נשמר/.test(t)), tag('save fails: error shown, stays on the step, no "saved"'));
    await realFetch();
    const ra = await records('avi'); ok(ra && ra.p === 0 && ra.t === 0, tag('save fails: avi still has no records on the server'));
    // B. "אחר כך" → home, not consent, not shown again for avi
    await tap('#legalLater'); await pg.waitForTimeout(1500);
    ok(pg.url().endsWith('#/home'), tag('"אחר כך" → home'));
    ok(await home() === 'home', tag('"אחר כך": not shown again for avi'));
    const rb = await records('avi'); ok(rb && rb.p === 0 && rb.t === 0, tag('"אחר כך" is not consent (server: 0 records)'));
    await pg.goto(BASE + '#/me'); await pg.click('a[href="#/terms"]'); await pg.waitForSelector('#pvOk', { timeout: 10000 }).catch(() => {});
    ok(await pg.locator('#pvOk').count() === 1, tag('personal area → terms still offers "קראתי ואני מאשר/ת" (not pressed)'));
    await signOut();
    // C. user switching on the same phone
    await login('miriam');
    ok(await home() === 'home', tag('miriam (accepted both): no step'));
    await signOut();
    const nid = await login('noa');
    ok(await home() === 'step', tag("noa after avi and miriam on this phone: the step IS shown (others' marks don't count)"));
    await pg.goto(BASE + '#/me'); await pg.waitForTimeout(1000);
    ok(await home() === 'step', tag('noa did not answer (left the screen): shown again – leaving is not an answer'));
    ok(await pg.evaluate((id) => Object.keys(localStorage).filter((k) => k.includes('legalSeen')).every((k) => !k.endsWith('.' + id)), nid), tag('noa has no "answered" mark'));
    // G. check fails → nothing shown or claimed
    await failFetch(/\/rest\/v1\/(privacy|terms)_consents/);
    await pg.evaluate(() => { location.hash = '#/home'; }); await pg.waitForFunction(() => window.__hits >= 2, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(15000);   // the client retries a 503 a few times
    ok(!pg.url().includes('step=legal'), tag('check fails: home does not open the step'));
    await pg.evaluate(() => { location.hash = '#/welcome?step=legal'; }); await pg.waitForFunction(() => !location.hash.includes('step=legal'), null, { timeout: 30000 }).catch(() => {});
    ok(!pg.url().includes('step=legal') && await pg.locator('.step-legal').count() === 0, tag('check fails: the step itself does not open (nothing claimed)'));
    await pg.evaluate(() => { location.hash = '#/terms'; }); await pg.waitForSelector('.pv-sec'); await pg.waitForTimeout(15000);
    ok(!/אישרת/.test(await pg.locator('#pvAccept').innerText()), tag('check fails: the document never says "אישרת"'));
    await realFetch();
    await signOut();
    // D. one document already accepted → the real state (miriam, terms answer faked as missing; read only)
    await login('miriam');
    await fakeFetch(/\/rest\/v1\/terms_consents/, '[]');
    await pg.evaluate(() => { location.hash = '#/welcome?step=legal'; }); await pg.waitForSelector('.step-legal', { timeout: 8000 }).catch(() => {});
    ok(/מדיניות הפרטיות כבר אישרת. נשאר לאשר את תנאי השימוש/.test(await pg.locator('.step-legal').innerText()) && /מסכים\/ה לתנאי השימוש$/.test((await pg.locator('.consent-row').innerText()).trim()), tag('one missing: says which is accepted and asks only for the other'));
    await realFetch();
    await signOut();
    // F. the guide's last step → accept → recorded (outsider, once)
    const acceptor = name === 'webkit' ? 'admin' : 'outsider';
    const ro = await records(acceptor);
    if (ro && ro.p === 0 && ro.t === 0) {
      await login(acceptor, false);
      await pg.evaluate(() => { location.hash = '#/welcome?step=0'; }); await pg.waitForSelector('#wizSkip', { timeout: 15000 });
      await pg.click('#wizSkip'); await pg.waitForSelector('.step-legal', { timeout: 15000 }).catch(() => {});
      ok(pg.url().endsWith('#/welcome?step=legal'), tag('the guide ends with the consent step'));
      await pg.check('#legalChk'); await tap('#legalOk');
      await pg.waitForFunction(() => location.hash === '#/home', null, { timeout: 10000 }).catch(() => {});
      ok(pg.url().endsWith('#/home'), tag('"אישור והמשך לאפליקציה" → home'));
      const rr = await records(acceptor); ok(rr && rr.p === 1 && rr.t === 1, tag('accepted: one record in each table on the server'));
      ok(await home() === 'home', tag('accepted: the step is not shown again'));
      await signOut();
    } else console.log(tag(`(${acceptor} already accepted in an earlier run – accept part skipped)`));
    ok(errs.length === 0, tag(`no page errors${errs.length ? ': ' + errs.join(' | ') : ''}`));
  } catch (e) { ok(false, tag('crashed: ' + e.message.split('\n')[0])); }
  await Promise.race([br.close(), new Promise((s) => setTimeout(s, 5000))]);
}

await run('webkit');
await run('edge');
console.log(`\nlegal-step: ${pass} passed, ${fail} failed`);
srv.close(); process.exit(fail ? 1 : 0);
