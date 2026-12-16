// Stage 4 browser E2E (real UI, real Supabase, Microsoft Edge via Playwright).
// A = building admin (desktop), B = resident (phone), C = resident of ANOTHER building (phone).
// Covers welcome tour, search, profile picture, notification preferences, feedback, large text + regressions.
// Requires "Confirm email" OFF and migrations/002–004 applied. Usage: node tests/ui.stage3.e2e.mjs
import { chromium } from 'playwright-core';
import AxeBuilder from '@axe-core/playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Serve the PREVIEW build (env/config.test.js → TEST project). Never the repo root, which holds the PRODUCTION config.
import { execSync } from 'node:child_process';
import './test-target.mjs';
execSync('node tools/publish-preview.mjs', { cwd: ROOT, stdio: 'inherit' });
const SITE = join(ROOT, '.preview');
const SHOTS = join(ROOT, 'tests', 'screenshots', 'stage4');
const RUN = Date.now().toString(36);
const PW = 'S4-' + RUN + '-pw!';
const email = (n) => `mybuilding.test.${RUN}.s4${n}@example.com`;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
let pass = 0, fail = 0; const a11y = [];
const ok = (c, m, extra = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}${!c && extra ? '  → ' + extra : ''}`); };
const seen = (loc, ms = 12000) => loc.first().waitFor({ timeout: ms }).then(() => true, () => false);

const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = join(SITE, p === '/' ? 'index.html' : p);
  if (!f.startsWith(SITE)) { res.writeHead(403).end(); return; }
  try { res.writeHead(200, { 'Content-Type': TYPES[extname(f)] || 'application/octet-stream' }).end(await readFile(f)); }
  catch { res.writeHead(404).end(); }
}).listen(0);
const BASE = `http://localhost:${server.address().port}/`;
await mkdir(SHOTS, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const DESKTOP = { viewport: { width: 1280, height: 860 }, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' };

async function user(opts, tag) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage(); page.tag = tag; page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) page.errors.push(m.text()); });
  return page;
}
const go = (p, h) => p.goto(BASE + h);
const shot = (p, n) => p.screenshot({ path: join(SHOTS, `${p.tag}-${n}.png`), fullPage: true });
async function check(p, name, phone = p.tag !== 'A') {
  await p.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 5000 }).catch(() => {});  // fading toast = transient
  const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  const serious = r.violations.filter((v) => ['serious', 'critical'].includes(v.impact));
  r.violations.forEach((v) => a11y.push(`${p.tag}/${name}: [${v.impact}] ${v.id} (${v.nodes.length}) e.g. ${v.nodes[0]?.target}`));
  ok(!serious.length, `a11y WCAG AA: ${p.tag}/${name}`, serious.map((v) => v.id).join(', '));
  if (!phone) return;
  const m = await p.evaluate(() => {
    const W = window.innerWidth;
    const overflow = [...document.querySelectorAll('body *')].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > W + 1) && !e.closest('.filters'); });
    const small = [...document.querySelectorAll('a, button, input, select, textarea, summary')]
      .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 32 || r.width < 32); })
      .filter((e) => !e.closest('.byline, p, .muted') && !(e.matches('input') && e.closest('label')) && !e.closest('.star-pick'))
      .map((e) => (e.textContent || e.getAttribute('aria-label') || e.name || e.tagName).trim().slice(0, 20));
    return { overflow, small };
  });
  ok(!m.overflow, `phone: no sideways overflow: ${p.tag}/${name}`);
  ok(!m.small.length, `phone: tap targets ≥32px: ${p.tag}/${name}`, m.small.join(' | '));
}
async function signUp(p, name, skipTour = true) {
  await go(p, '#/login?mode=signup');
  await p.getByLabel('שם מלא').fill(name); await p.getByLabel('אימייל').fill(email(p.tag)); await p.getByLabel('סיסמה').fill(PW);
  await p.getByRole('button', { name: 'יצירת חשבון' }).click();
  await p.waitForURL(/#\/onboarding/, { timeout: 20000 });
  if (skipTour) await p.evaluate(async () => {
    const { sb } = await import('./js/supabase.js'); const { state } = await import('./js/state.js');
    await sb.from('profiles').update({ onboarded_at: new Date().toISOString() }).eq('id', state.user.id);
    if (state.profile) state.profile.onboarded_at = new Date().toISOString();
  });
}
async function createBuilding(p, name, apt) {
  await p.getByRole('button', { name: 'רישום בניין חדש' }).click();
  await p.getByLabel('שם הבניין').fill(name); await p.getByLabel('מספר דירה').fill(apt);
  await p.getByRole('button', { name: 'יצירת הבניין' }).click();
  await p.waitForURL(/#\/admin/, { timeout: 20000 });
}
const q = (p, fn, arg) => p.evaluate(fn, arg);   // run code inside the app, as that signed-in resident

let A, B, C;
try {
  A = await user(DESKTOP, 'A'); B = await user(PHONE, 'B'); C = await user(PHONE, 'C');
  // ---------- setup ----------
  await signUp(A, 'אליס בדיקה'); await createBuilding(A, '[TEST] בניין שלב 4', '1');
  const code = (await A.locator('code.code').innerText()).trim();
  await signUp(B, 'בני בדיקה', false);            // B is a NEW resident → sees the tour
  await B.getByLabel('קוד הזמנה לבניין').fill(code); await B.getByLabel('מספר דירה').fill('4');
  await B.getByRole('button', { name: 'שליחת בקשת הצטרפות' }).click();
  await A.getByRole('button', { name: 'אישור' }).click();
  await signUp(C, 'כרמית בדיקה'); await createBuilding(C, '[TEST] בניין אחר', '9');

  // ---------- 1. welcome tour ----------
  ok(await B.waitForURL(/#\/tour/, { timeout: 20000 }).then(() => true, () => false), 'tour: new resident sees the welcome tour after approval');
  ok(await seen(B.getByText('שלב 1 מתוך 4')), 'tour: 4 short steps, progress shown');
  await check(B, 'tour'); await shot(B, '01-tour');
  await B.getByRole('button', { name: 'הבא' }).click();
  ok(await seen(B.getByRole('heading', { name: 'מסך הבית' })), 'tour: "next" moves forward');
  await B.getByRole('button', { name: 'הקודם' }).click();
  ok(await seen(B.getByRole('heading', { name: 'ברוכים הבאים לבניין!' })), 'tour: "previous" goes back');
  await B.getByRole('button', { name: 'דילוג' }).click();
  ok(await B.waitForURL(/#\/home/, { timeout: 10000 }).then(() => true, () => false), 'tour: "skip" goes straight to home');
  await B.reload(); await B.getByRole('heading', { name: /בני בדיקה/ }).waitFor();
  ok(!B.url().includes('#/tour'), 'tour: shown only once (saved on the server)');

  // ---------- 2. home stays uncluttered + search ----------
  ok(await B.locator('.quick-btn').count() === 4, 'home: still only 4 quick actions');
  ok(await B.getByRole('searchbox', { name: 'חיפוש בבניין' }).isVisible(), 'home: search box visible on home screen');
  await check(B, 'home'); await shot(B, '02-home');
  await go(A, '#/new?kind=general');
  await A.getByLabel('כותרת').fill('[TEST] המעלית תושבת ביום שלישי'); await A.getByLabel(/תוכן|פרטים/).first().fill('טכנאי יגיע בבוקר');
  await A.getByRole('button', { name: /פרסום/ }).last().click(); await A.waitForURL(/#\/post\//, { timeout: 15000 });
  await q(C, async () => { const { insert } = await import('./js/api.js');
    await insert('posts', { author_id: (await import('./js/state.js')).state.user.id, title: '[TEST] מעלית סודית של בניין אחר', body: 'x' }); });
  await B.getByRole('searchbox', { name: 'חיפוש בבניין' }).fill('מעלית'); await B.keyboard.press('Enter');
  ok(await B.waitForURL(/#\/search\?q=/, { timeout: 8000 }).then(() => true, () => false), 'search: Enter on home opens results');
  ok(await seen(B.locator('.result', { hasText: '[TEST] המעלית תושבת ביום שלישי' })), 'search: finds the neighbour\'s post');
  ok(!(await B.locator('.result', { hasText: 'מעלית סודית' }).count()), 'search: never shows another building\'s data');
  await check(B, 'search'); await shot(B, '03-search');
  await B.locator('.result', { hasText: '[TEST] המעלית תושבת' }).click();
  ok(await B.waitForURL(/#\/post\//, { timeout: 8000 }).then(() => true, () => false), 'search: tapping a result opens it');
  await go(B, '#/search?q=' + encodeURIComponent('zzzלא קייםzzz'));
  ok(await seen(B.getByText(/לא נמצא דבר/)), 'search: friendly "nothing found" message');

  // ---------- 3. profile picture (optional) ----------
  await go(B, '#/profile'); await B.getByRole('heading', { name: /בני בדיקה/ }).waitFor();
  ok(await seen(B.getByText('הוספת תמונה (לא חובה)')), 'avatar: clearly optional');
  ok(await B.locator('.profile-head .avatar:not(.has-img)').count() === 1, 'avatar: initials shown when no picture');
  await B.locator('#avatarFile').setInputFiles(join(ROOT, 'assets', 'icon-512.png'));
  ok(await seen(B.locator('.profile-head .avatar.has-img img')), 'avatar: picture uploaded and shown');
  const bPath = await q(B, async () => (await import('./js/state.js')).state.profile.avatar_path);
  await A.reload(); await go(A, '#/admin'); await A.getByText('בני בדיקה').first().waitFor();
  ok(await seen(A.locator('.avatar.has-img img')), 'avatar: neighbour (admin) sees B\'s picture');
  const cCan = await q(C, async (path) => { const { sb } = await import('./js/supabase.js');
    const { data } = await sb.storage.from('avatars').createSignedUrl(path, 60); return !!data?.signedUrl; }, bPath);
  ok(!cCan, 'avatar: resident of another building cannot open the picture');
  await check(B, 'profile-with-picture'); await shot(B, '04-profile');
  await B.getByRole('button', { name: 'הסרה' }).click(); await B.getByRole('dialog').getByRole('button', { name: 'הסרה' }).click();
  ok(await seen(B.getByText('הוספת תמונה (לא חובה)')), 'avatar: picture can be removed');

  // ---------- 4. notifications: on/off + choose what to receive ----------
  await B.context().grantPermissions(['notifications'], { origin: BASE });
  await B.getByLabel('לקבל התראה לטלפון על דברים חדשים').check();
  ok(await seen(B.getByRole('group', { name: 'על מה לקבל התראה?' })), 'notifications: preferences appear when turned on');
  ok(await B.locator('#prefs input:checked').count() === 4, 'notifications: all 4 categories on by default');
  await B.getByLabel('סקרים ורכישות קבוצתיות').uncheck(); await B.getByText('נשמר').first().waitFor();
  const prefs = await q(B, async () => { const { sb } = await import('./js/supabase.js'); const { state } = await import('./js/state.js');
    return (await sb.from('profiles').select('push_prefs').eq('id', state.user.id).single()).data.push_prefs; });
  ok(prefs.community === false, 'notifications: choice saved on the server (respected by push)');
  const subs = await q(B, async () => { const { sb } = await import('./js/supabase.js'); return (await sb.from('push_subscriptions').select('id')).data?.length ?? -1; });
  console.log(`INFO  push subscription in headless Edge: ${subs > 0 ? 'registered' : 'not available (expected in headless – needs a real browser push service)'}`);
  await check(B, 'profile-notifications');
  await B.getByLabel('לקבל התראה לטלפון על דברים חדשים').uncheck();
  ok(await B.locator('#prefs').waitFor({ state: 'hidden', timeout: 8000 }).then(() => true, () => false), 'notifications: turning off hides the choices');

  // ---------- 5. large text ----------
  const fs0 = await B.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  await B.getByLabel('טקסט גדול יותר').check();
  const fs1 = await B.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  ok(fs1 > fs0, `large text: font grows (${fs0}px → ${fs1}px)`);
  await go(B, '#/home'); await B.getByRole('heading', { name: /בני בדיקה/ }).waitFor();
  await check(B, 'home-large-text'); await shot(B, '05-home-large');
  await go(B, '#/community'); await B.getByRole('heading', { name: 'קהילה' }).waitFor(); await check(B, 'community-large-text');
  await go(B, '#/profile'); await B.getByLabel('טקסט גדול יותר').uncheck();

  // ---------- 6. feedback ----------
  await B.getByRole('link', { name: /דיווח על בעיה באפליקציה/ }).click();
  await B.waitForURL(/#\/feedback/);
  await B.locator('.toast').first().waitFor({ state: 'detached', timeout: 6000 }).catch(() => {});
  await check(B, 'feedback'); await shot(B, '06-feedback');
  await B.getByRole('button', { name: 'שליחה' }).click();
  ok(await seen(B.getByText('נא לכתוב כמה מילים')), 'feedback: empty message gets a simple hint');
  await B.getByText('רעיון לשיפור').click();
  await B.getByLabel('ספרו לנו במילים פשוטות').fill('[TEST] היה נחמד לקבל תזכורת לפני אסיפה');
  await B.getByRole('button', { name: 'שליחה' }).click();
  ok(await seen(B.getByText('תודה! הפנייה נשלחה')), 'feedback: sent in 2 taps + text');
  const fbVisible = await q(B, async () => { const { sb } = await import('./js/supabase.js'); return (await sb.from('app_feedback').select('id')).data?.length ?? 0; });
  ok(fbVisible === 0, 'feedback: residents cannot read reports (only platform admins)');

  // ---------- 6b. forgot password ----------
  const D = await user(PHONE, 'D');
  await go(D, '#/login'); await D.getByRole('button', { name: 'שכחתי סיסמה' }).click();
  ok(await seen(D.getByRole('heading', { name: 'איפוס סיסמה' })), 'password: "forgot password" screen opens');
  ok(await D.getByLabel('סיסמה').count() === 0, 'password: reset form asks for email only');
  await check(D, 'forgot-password');
  await D.getByLabel('אימייל').fill(email('B')); await D.getByRole('button', { name: 'שליחת קישור' }).click();
  const sentOk = await seen(D.getByText(/אם הכתובת רשומה/), 10000);
  const sentErr = sentOk ? '' : await D.locator('.form-error').innerText().catch(() => '');
  console.log(`INFO  reset email request: ${sentOk ? 'accepted by Supabase' : 'not sent → ' + sentErr} (delivery itself depends on the project's SMTP)`);
  ok(sentOk || /מייל|אימייל|נסו|יותר/.test(sentErr), 'password: request accepted or a clear Hebrew message shown');
  await D.context().close();
  await go(B, '#/new-password'); await B.getByRole('heading', { name: 'בחירת סיסמה חדשה' }).waitFor();
  await check(B, 'new-password');
  await B.getByLabel(/סיסמה חדשה/).fill('NewPass-' + RUN); await B.getByLabel('שוב, לאימות').fill('Different-1');
  await B.getByRole('button', { name: 'שמירת הסיסמה' }).click();
  ok(await seen(B.getByText('שתי הסיסמאות אינן זהות')), 'password: mismatch caught in plain Hebrew');
  await B.getByLabel('שוב, לאימות').fill('NewPass-' + RUN); await B.getByRole('button', { name: 'שמירת הסיסמה' }).click();
  ok(await seen(B.getByText('הסיסמה עודכנה')), 'password: new password saved');
  await q(B, async () => { const { sb } = await import('./js/supabase.js'); await sb.auth.signOut(); });
  await B.waitForURL(/#\/login/, { timeout: 10000 });
  await B.getByLabel('אימייל').fill(email('B')); await B.getByLabel('סיסמה').fill('NewPass-' + RUN);
  await B.getByRole('button', { name: 'כניסה', exact: true }).click();
  ok(await B.waitForURL(/#\/home/, { timeout: 15000 }).then(() => true, () => false), 'password: sign-in works with the new password');

  // ---------- 7. regressions on existing modules ----------
  for (const [h, title] of [['#/board', 'לוח ההודעות'], ['#/issues', 'תקלות'], ['#/calendar', 'לוח שנה'], ['#/polls', 'סקרים'], ['#/parking', 'חניות'],
    ['#/pros', 'בעלי מקצוע'], ['#/group-buys', 'רכישות'], ['#/committee', 'ועד'], ['#/messages', 'הודעות'], ['#/notifications', 'התראות'], ['#/board?kind=lost_found', 'לוח ההודעות']]) {
    await go(B, h);
    ok(await seen(B.getByRole('heading', { level: 1 }).filter({ hasText: title })), `regression: ${h} still opens`);
  }
  await q(A, async () => { const { sendMessage } = await import('./js/api.js'); const { state } = await import('./js/state.js');
    const b = [...state.members.values()].find((m) => m.display_name === 'בני בדיקה'); await sendMessage(b.user_id, 'בדיקת הודעה'); });
  await go(B, '#/messages'); ok(await seen(B.getByText('בדיקת הודעה')), 'regression: private messages still arrive');

  for (const p of [A, B, C]) p.errors = p.errors.filter((e) => !/Push API in incognito/.test(e));
  for (const p of [A, B, C]) ok(!p.errors.length, `no JS console errors: ${p.tag}`, p.errors.slice(0, 3).join(' | '));
} catch (e) {
  fail++; console.log('FAIL  aborted:', e.message.split('\n').slice(0, 3).join(' | '));
  for (const p of [A, B, C].filter(Boolean)) { await shot(p, 'zz-failure').catch(() => {}); if (p.errors.length) console.log(`   ${p.tag} errors:`, p.errors.slice(0, 3)); }
} finally {
  if (B) await B.evaluate(async () => {   // remove any test picture left behind
    const { sb } = await import('./js/supabase.js'); const { state } = await import('./js/state.js');
    const { data } = await sb.storage.from('avatars').list(state.user.id);
    if (data?.length) await sb.storage.from('avatars').remove(data.map((f) => `${state.user.id}/${f.name}`));
  }).catch(() => {});
  if (a11y.length) { console.log('\naccessibility findings (all impacts):'); a11y.forEach((l) => console.log('  ' + l)); }
  console.log(`\nstage 4 ui e2e: ${pass} passed, ${fail} failed  (run ${RUN}; screenshots in tests/screenshots/stage4)`);
  await browser.close(); server.close();
  process.exit(fail ? 1 : 0);
}
