// Consent state belongs to the signed-in resident and the document version (v15.4 regression test for the iPhone
// report: after one resident opened the documents, another resident on the same phone no longer saw the notice –
// the "seen" mark was per phone). WebKit (Safari's engine), TEST project only, served from .preview. Read only:
// never taps "accept", creates or deletes nothing. Uses the fictional TEST residents miriam (has accepted v1, left by
// privacy.v2.e2e.mjs) and noa (no consent records – checked first on the server).
//  1 miriam: "אישרת" on the documents; signs out; noa on the same phone: the home notice IS shown and the documents
//    offer the accept button (never "אישרת")
//  2 noa taps "אחר כך" → hidden for noa only; miriam's mark never hides it for anyone else (checked via the key)
//  3 the consent check fails (network/server) → nothing is shown as accepted: no "אישרת", no notice
// usage: node tests/legal-user.v2.e2e.mjs
import { webkit } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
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

// the server, as noa: she must have no consent records, or the test means nothing
{ const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await sb.auth.signInWithPassword({ email: acc.users.noa.email, password: pw('noa') });
  const p = await sb.from('privacy_consents').select('policy_version'), t = await sb.from('terms_consents').select('terms_version');
  ok(!error && !p.error && !t.error && p.data.length === 0 && t.data.length === 0, 'server: noa has no consent records (precondition)');
  await sb.auth.signOut(); }

const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const srv = createServer(async (q, r) => { const p = decodeURIComponent(q.url.split('?')[0]);
  try { const b = await readFile(join(SITE, p === '/' ? 'index.html' : p)); r.writeHead(200, { 'content-type': T[extname(p)] || 'text/html', 'cache-control': 'no-store' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0);
const BASE = `http://localhost:${srv.address().port}/`;
const br = await webkit.launch();
const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'he-IL' });
const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
const login = async (u) => {
  await pg.goto(BASE + '#/login'); await pg.waitForSelector('#authForm');
  await pg.fill('input[name=email]', acc.users[u].email); await pg.fill('input[name=password]', pw(u)); await pg.click('#authForm button[type=submit]');
  await pg.waitForFunction(() => !location.hash.startsWith('#/login'), null, { timeout: 20000 });
  return pg.evaluate(() => { const k = Object.keys(localStorage).find((x) => /auth-token/.test(x)); const id = JSON.parse(localStorage[k]).user.id; localStorage.setItem('mybuilding.onboardedV2', id); return id; });
};
const signOut = () => pg.evaluate(async () => { await (await import('./js/api.js')).signOut(); });
const notice = async () => { await pg.goto(BASE + '#/home'); await pg.waitForSelector('.v2-hello', { timeout: 15000 }); await pg.waitForTimeout(3500); return pg.locator('.pv-notice').count(); };
const termsBox = async () => { await pg.goto(BASE + '#/terms'); await pg.waitForSelector('.pv-sec'); await pg.waitForTimeout(3500); return (await pg.locator('#pvAccept').innerText()).trim(); };

try {
  // 1. miriam (accepted) then noa on the same phone
  const mid = await login('miriam');
  ok(/אישרת/.test(await termsBox()), 'miriam (has records): the documents say "אישרת"');
  await signOut();
  const nid = await login('noa');
  ok(await notice() === 1, 'noa after miriam, same phone: the home notice IS shown (the bug: it was hidden)');
  const nb = await termsBox();
  ok(!/אישרת/.test(nb) && await pg.locator('#pvOk').count() === 1, 'noa: the documents offer the accept button, never "אישרת"');
  const keys = await pg.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('legalSeen')));
  ok(keys.every((k) => k.endsWith('.' + mid) || k.endsWith('.' + nid)) && keys.length > 0, `"seen" marks are per resident (${keys.length})`);
  // 2. "אחר כך" hides it for noa only
  await pg.evaluate((k) => localStorage.removeItem(k), keys.find((k) => k.endsWith('.' + nid)));
  ok(await notice() === 1, 'noa: notice back after clearing only her own mark (miriam\'s mark does not hide it)');
  await pg.getByRole('button', { name: 'אחר כך' }).click();
  ok(await notice() === 0, 'noa: "אחר כך" hides it for her');
  // 3. the consent check fails → never shown as accepted
  await pg.evaluate((k) => localStorage.removeItem(k), `mybuilding.legalSeen.p1.t1.${nid}`);
  await pg.evaluate(() => { window.__hits = 0; const f = window.fetch; window.__realFetch = f; window.fetch = (u, o) => /\/rest\/v1\/(privacy|terms)_consents/.test(String(u?.url || u)) ? (window.__hits++, Promise.resolve(new Response('{"message":"down"}', { status: 503, headers: { 'content-type': 'application/json' } }))) : f(u, o); });
  const fb = await termsBox(); const hits = await pg.evaluate(() => window.__hits); console.log('  (failed requests: ' + hits + ')'); ok(hits > 0, 'the failure was really simulated');
  ok(!/אישרת/.test(fb) && await pg.locator('#pvOk').count() === 0, `check fails: no "אישרת", no button ("${fb}")`);
  await pg.evaluate((k) => localStorage.removeItem(k), `mybuilding.legalSeen.p1.t1.${nid}`);
  ok(await notice() === 0, 'check fails: no notice either (nothing is claimed)');
  await pg.evaluate(() => { window.fetch = window.__realFetch; });
  await signOut();
  ok(errs.length === 0, `no page errors${errs.length ? ': ' + errs.join(' | ') : ''}`);
} catch (e) { ok(false, 'crashed: ' + e.message.split('\n')[0]); }
await Promise.race([br.close(), new Promise((s) => setTimeout(s, 5000))]);
console.log(`\nlegal-user: ${pass} passed, ${fail} failed`);
srv.close(); process.exit(fail ? 1 : 0);
