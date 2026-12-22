// V2 account flows on a phone viewport, against the TEST project only (served from .preview):
// signup / reset emails are answered by a stub (no mail is sent, no account is created), wrong password and
// an invalid invite code go to TEST and change nothing; then session persistence across closing the app.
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

// 1. password reset: link back to this same address with ?reset=1, same message whether or not the email exists
{
  const { ctx, page } = await fresh(); let sent = null;
  await ctx.route(/\/auth\/v1\/recover/, (r) => { sent = r.request().url(); r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); });
  await page.goto(BASE + '#/login'); await page.getByRole('button', { name: 'שכחתי סיסמה' }).click();
  await page.getByLabel('אימייל').fill('nobody@example.com'); await page.getByRole('button', { name: 'שליחת קישור' }).click();
  await page.locator('.success-box').waitFor({ timeout: 8000 });
  const back = sent && decodeURIComponent(new URL(sent).searchParams.get('redirect_to') || '');
  ok(back === BASE + '?reset=1', `reset email links back to the same app address (${back})`);
  ok(/אם הכתובת רשומה/.test(await page.locator('.success-box').textContent()), 'reset: neutral message (does not reveal who is registered)');
  await page.goto(BASE + '#/login?mode=forgot'); await page.locator('#authForm').waitFor();
  await page.getByLabel('אימייל').fill('לא-אימייל'); await page.getByRole('button', { name: 'שליחת קישור' }).click();
  ok(/לא תקינה/.test(await page.locator('.form-error').textContent()), 'reset: invalid email explained in Hebrew');
  // opening a reset link without a session (other phone / expired) → login + clear explanation
  await page.goto(BASE + '?reset=1'); await page.locator('#authForm').waitFor({ timeout: 15000 });
  ok(/הקישור לא הצליח/.test(await toastText(page)) && page.url().endsWith('#/login'), 'expired reset link: back to login with an explanation');
  await ctx.close();
}

// 2. signup: confirmation email sent back to this address; screen returns to sign-in with a clear message
{
  const { ctx, page } = await fresh(); let sent = null, body = null;
  await ctx.route(/\/auth\/v1\/signup/, (r) => { sent = r.request().url(); body = r.request().postDataJSON();
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: '00000000-0000-4000-8000-000000000999', email: body.email, aud: 'authenticated', role: '' }) }); });
  await page.goto(BASE + '#/login'); await page.getByRole('tab', { name: 'הרשמה' }).click();
  await page.getByRole('button', { name: 'יצירת חשבון' }).click();
  ok(/שם מלא/.test(await page.locator('.form-error').textContent()), 'signup: missing name explained');
  await page.getByLabel('שם מלא').fill('דייר חדש'); await page.getByLabel('אימייל').fill('new.resident@example.com'); await page.getByLabel('סיסמה').fill('123');
  await page.getByRole('button', { name: 'יצירת חשבון' }).click();
  ok(/סיסמה/.test(await page.locator('.form-error').textContent()) && !sent, 'signup: short password refused before sending');
  await page.getByLabel('סיסמה').fill('a-good-pass-1'); await page.getByRole('button', { name: 'יצירת חשבון' }).click();
  ok(/מדיניות הפרטיות/.test(await page.locator('.form-error').textContent()) && !sent, 'signup: privacy box not ticked → refused before sending');
  await page.locator('#consent').check(); await page.getByRole('button', { name: 'יצירת חשבון' }).click();
  ok(/מייל לאישור/.test(await toastText(page)), 'signup: "check your email" message');
  ok(decodeURIComponent(new URL(sent).searchParams.get('redirect_to') || '') === BASE && body?.data?.full_name === 'דייר חדש', 'signup: confirmation links back to the app, name kept');
  ok(await page.getByRole('tab', { name: 'כניסה', selected: true }).count() === 1, 'signup: back on the sign-in tab');
  await ctx.close();
}

// 3. wrong password (real TEST server, nothing changes) → Hebrew error, button usable again; double submit = one request
{
  const { ctx, page } = await fresh(); let n = 0;
  ctx.on('request', (r) => { if (/\/auth\/v1\/token/.test(r.url())) n++; });
  await page.goto(BASE + '#/login');
  await page.getByLabel('אימייל').fill(acc.users.dana.email); await page.getByLabel('סיסמה').fill('wrong-password-x');
  const btn = page.locator('form').getByRole('button', { name: 'כניסה' });
  await btn.dblclick();
  await page.locator('.form-error:not(:empty)').waitFor({ timeout: 10000 });
  const msg = await page.locator('.form-error').textContent();
  ok(/[א-ת]/.test(msg) && !/invalid login/i.test(msg), `wrong password: Hebrew message ("${msg.trim()}")`);
  ok(n === 1, `double tap on "כניסה" sends one request (${n})`);
  ok(await btn.isEnabled(), 'button usable again after an error');
  await ctx.close();
}

// 4. a signed-in user without a building: join screen; an invalid code is refused with a message (nothing created)
{
  const { ctx, page } = await fresh();
  await page.goto(BASE + '#/login');
  await page.getByLabel('אימייל').fill(acc.users.outsider.email); await page.getByLabel('סיסמה').fill(acc.password);
  await page.locator('form').getByRole('button', { name: 'כניסה' }).click();
  const where = await Promise.race([page.locator('#obForm').waitFor({ timeout: 20000 }).then(() => 'join'),
    page.locator('.park-card, .wiz.welcome, .pending, .tour').first().waitFor({ timeout: 20000 }).then(() => 'other')]).catch(() => 'none');
  if (where === 'join') {
    ok(true, 'user without a building sees the join / create screen');
    await page.getByRole('button', { name: 'יש לי קוד הזמנה' }).click().catch(() => {});
    await page.locator('input[name=code]').fill('ZZZZ0000'); await page.locator('input[name=display_name]').fill('בודק');
    const apt = page.locator('input[name=apartment]'); if (await apt.count()) await apt.fill('1');
    await page.locator('#obForm button[type=submit]').click();
    await page.locator('.form-error:not(:empty), .toast').first().waitFor({ timeout: 10000 });
    const m = ((await page.locator('.form-error').textContent().catch(() => '')) + (await page.locator('.toast').last().textContent().catch(() => ''))).trim();
    ok(/[א-ת]/.test(m) && (await page.locator('#obForm').count()) === 1, `invalid invite code refused in Hebrew ("${m.slice(0, 60)}")`);
  } else console.log(`INFO  outsider account is not building-less in TEST (${where}); join screen not exercised`);
  await ctx.close();
}

// 5. session persistence: close the app (page), open again in the same browser → still signed in, no login screen
{
  const { ctx, page } = await fresh();
  await page.goto(BASE + '#/login');
  await page.getByLabel('אימייל').fill(acc.users.noa.email); await page.getByLabel('סיסמה').fill(acc.password);
  await page.locator('form').getByRole('button', { name: 'כניסה' }).click();
  await page.locator('.park-card, .wiz.welcome, .tour').first().waitFor({ timeout: 20000 });
  const key = await page.evaluate(() => Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x)));
  ok(!!key, `session kept in the standard supabase key (${key}) — the same key V1 uses, so live residents stay signed in`);
  await page.close();
  const again = await ctx.newPage(); await again.goto(BASE);
  await again.locator('.park-card, .wiz.welcome, .tour, #authForm').first().waitFor({ timeout: 20000 });
  ok(await again.locator('#authForm').count() === 0, 'reopening the app: still signed in');
  // expired access token: supabase refreshes with the refresh token, still signed in
  await again.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.expires_at = Math.floor(Date.now() / 1000) - 60; localStorage.setItem(k, JSON.stringify(s)); }, key);
  await again.reload(); await again.locator('.park-card, .wiz.welcome, .tour, #authForm').first().waitFor({ timeout: 20000 });
  ok(await again.locator('#authForm').count() === 0, 'expired access token: refreshed silently, still signed in');
  await ctx.close();
}

await browser.close(); server.close();
console.log(`\nauth V2: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
