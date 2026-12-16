// Browser end-to-end test (real UI, real Supabase) with Playwright driving the installed Microsoft Edge.
// 3 dummy residents: A (desktop, building admin), B (phone, resident), C (phone, other building).
// Also runs axe-core accessibility checks and mobile-layout checks, and saves screenshots to tests/screenshots/.
// Requires "Confirm email" OFF. Usage: node tests/ui.e2e.mjs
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
const SHOTS = join(ROOT, 'tests', 'screenshots');
const RUN = Date.now().toString(36);
const PW = 'Ui-' + RUN + '-pw!';
const email = (n) => `mybuilding.test.${RUN}.ui${n}@example.com`;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };

let pass = 0, fail = 0; const a11y = [];
const ok = (c, m, extra = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}${!c && extra ? '  → ' + extra : ''}`); };

// ---- static server ----
const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = join(SITE, p === '/' ? 'index.html' : p);
  if (!f.startsWith(SITE)) { res.writeHead(403).end(); return; }
  try { const b = await readFile(f); res.writeHead(200, { 'Content-Type': TYPES[extname(f)] || 'application/octet-stream' }).end(b); }
  catch { res.writeHead(404).end(); }
}).listen(0);
const BASE = `http://localhost:${server.address().port}/`;
await mkdir(SHOTS, { recursive: true });

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const DESKTOP = { viewport: { width: 1280, height: 860 }, locale: 'he-IL' };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'he-IL' };

async function newUser(opts, tag) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) page.errors.push(m.text()); });
  page.tag = tag;
  return page;
}
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${page.tag}-${name}.png`), fullPage: true });
async function audit(page, name) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  const serious = r.violations.filter((v) => ['serious', 'critical'].includes(v.impact));
  r.violations.forEach((v) => a11y.push(`${page.tag}/${name}: [${v.impact}] ${v.id} – ${v.help} (${v.nodes.length}) e.g. ${v.nodes[0]?.target}`));
  ok(serious.length === 0, `a11y (axe, WCAG AA) no serious issues: ${page.tag}/${name}`, serious.map((v) => v.id).join(', '));
}
async function mobileLayout(page, name) {
  const m = await page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth > window.innerWidth + 1 ||
      [...document.querySelectorAll('body *')].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > window.innerWidth + 1) && !e.closest('.filters'); });
    const small = [...document.querySelectorAll('a, button, input, select, textarea')]
      .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; })
      .filter((e) => { const r = e.getBoundingClientRect(); return (r.height < 32 || r.width < 32) && !e.closest('.byline, p, .muted') && !(e.matches('input') && e.closest('label')); })
      .map((e) => (e.textContent || e.getAttribute('aria-label') || e.name || e.tagName).trim().slice(0, 25));
    const fs = parseFloat(getComputedStyle(document.body).fontSize);
    return { overflow, small, fs, dir: document.documentElement.dir };
  });
  ok(!m.overflow, `phone: no horizontal scroll: ${page.tag}/${name}`);
  ok(m.small.length === 0, `phone: tap targets ≥32px: ${page.tag}/${name}`, m.small.join(' | '));
  ok(m.fs >= 16 && m.dir === 'rtl', `readable base font (${m.fs}px) & RTL: ${page.tag}/${name}`);
}
const go = (page, hash) => page.goto(BASE + hash);

async function signUp(page, name) {
  await go(page, '#/login?mode=signup');
  await page.getByLabel('שם מלא').fill(name);
  await page.getByLabel('אימייל').fill(email(page.tag));
  await page.getByLabel('סיסמה').fill(PW);
  await page.getByRole('button', { name: 'יצירת חשבון' }).click();
  await page.waitForURL(/#\/onboarding/, { timeout: 15000 });
  // stage 4: the welcome tour is covered in ui.stage4.e2e.mjs – mark it seen here (own profile, own permissions)
  await page.evaluate(async () => {
    const { sb } = await import('./js/supabase.js'); const { state } = await import('./js/state.js');
    await sb.from('profiles').update({ onboarded_at: new Date().toISOString() }).eq('id', state.user.id);
    if (state.profile) state.profile.onboarded_at = new Date().toISOString();
  });
}

let A, B, C;
try {
  A = await newUser(DESKTOP, 'A'); B = await newUser(PHONE, 'B'); C = await newUser(PHONE, 'C');

  // ---- login screen ----
  await go(B, '#/login');
  await B.getByRole('button', { name: 'כניסה' }).last().waitFor();
  await shot(B, '01-login'); await audit(B, 'login'); await mobileLayout(B, 'login');
  await B.getByLabel('אימייל').fill('nobody@example.com'); await B.getByLabel('סיסמה').fill('wrongpass');
  await B.locator('form').getByRole('button', { name: 'כניסה' }).click();
  ok(await B.getByRole('alert').filter({ hasText: 'שגויים' }).waitFor({ timeout: 10000 }).then(() => true, () => false), 'wrong login shows Hebrew error');

  // ---- A signs up & creates building ----
  await signUp(A, '[TEST] אליס');
  ok(true, 'A signed up via UI');
  await A.getByRole('button', { name: 'רישום בניין חדש' }).click();
  await A.getByLabel('שם הבניין').fill('[TEST] בניין הבדיקות');
  await A.getByLabel('כתובת').fill('רחוב הבדיקה 1, תל אביב');
  await A.getByLabel('מספר דירה').fill('1');
  await A.getByRole('button', { name: 'יצירת הבניין' }).click();
  await A.waitForURL(/#\/admin/, { timeout: 15000 });
  const code = (await A.locator('code.code').innerText()).trim();
  ok(/^[A-F0-9]{8}$/.test(code), `A created building, invite code shown (${code})`);
  await shot(A, '02-admin'); await audit(A, 'admin');

  // ---- B signs up & joins ----
  await signUp(B, '[TEST] בוב');
  await shot(B, '03-onboarding'); await audit(B, 'onboarding'); await mobileLayout(B, 'onboarding');
  await B.getByLabel('קוד הזמנה לבניין').fill(code.toLowerCase());
  await B.getByLabel('מספר דירה').fill('2');
  await B.getByRole('button', { name: 'שליחת בקשת הצטרפות' }).click();
  ok(await B.getByText('הבקשה שלך ממתינה לאישור').waitFor({ timeout: 10000 }).then(() => true, () => false), 'B sees pending state');

  // A approves (live list – no reload)
  const approveBtn = A.getByRole('button', { name: 'אישור' });
  ok(await approveBtn.waitFor({ timeout: 10000 }).then(() => true, () => false), 'REALTIME: join request appears in A\'s admin screen without reload');
  await approveBtn.click();
  ok(await B.waitForURL(/#\/home/, { timeout: 15000 }).then(() => true, () => false), 'REALTIME: B moved to home automatically after approval');
  await B.getByRole('heading', { name: /בוב/ }).waitFor();
  await shot(B, '04-home-empty'); await audit(B, 'home'); await mobileLayout(B, 'home');

  // ---- C: other building ----
  await signUp(C, '[TEST] כרמל');
  await C.getByRole('button', { name: 'רישום בניין חדש' }).click();
  await C.getByLabel('שם הבניין').fill('[TEST] בניין אחר');
  await C.getByLabel('מספר דירה').fill('9');
  await C.getByRole('button', { name: 'יצירת הבניין' }).click();
  await C.waitForURL(/#\/admin/, { timeout: 15000 });

  // ---- A posts; B sees it live ----
  await go(B, '#/board');
  await B.getByRole('heading', { name: 'לוח ההודעות' }).waitFor();
  await go(A, '#/new');
  await shot(A, '05-chooser'); await audit(A, 'chooser');
  await A.getByRole('link', { name: /הודעה לשכנים/ }).click();
  await A.getByLabel('כותרת').fill('[TEST] אסיפת דיירים ביום ראשון');
  await A.getByLabel('פרטים').fill('נפגשים בלובי בשעה 20:00. <script>alert(1)</script>');
  await A.getByLabel(/מידע שיתופי/).check();
  await A.getByRole('button', { name: 'פרסום' }).click();
  await A.waitForURL(/#\/post\//, { timeout: 15000 });
  const postUrl = A.url();
  ok(await B.getByText('[TEST] אסיפת דיירים ביום ראשון').waitFor({ timeout: 10000 }).then(() => true, () => false), 'REALTIME: B sees A\'s new post on board without refresh');
  await shot(B, '06-board'); await audit(B, 'community'); await mobileLayout(B, 'community');

  // ---- B comments; A sees comment & notification badge live ----
  await B.getByText('[TEST] אסיפת דיירים ביום ראשון').click();
  await B.waitForURL(/#\/post\//);
  await B.locator('.post-full .body').waitFor();
  ok(await B.evaluate(() => document.querySelector('.post-full .body').textContent.includes('<script>alert(1)</script>') && !document.querySelector('.post-full script')),
     'user HTML shown as text, not executed (XSS-safe)');
  await B.getByLabel('תגובה').fill('אגיע, תודה!');
  await B.getByRole('button', { name: 'שליחה' }).click();
  ok(await A.getByText('אגיע, תודה!').waitFor({ timeout: 10000 }).then(() => true, () => false), 'REALTIME: A sees B\'s comment without refresh');
  ok(await A.locator('.badge').waitFor({ timeout: 10000 }).then(() => true, () => false), 'REALTIME: notification badge appears for A');

  // ---- shared editing: B edits, A sees update live ----
  ok(await B.getByRole('link', { name: 'עריכה' }).count() === 1, 'B can edit the SHARED post');
  await B.getByRole('link', { name: 'עריכה' }).click();
  await B.getByLabel('פרטים').fill('עדכון: האסיפה עברה לשעה 20:30');
  await B.getByRole('button', { name: 'שמירה' }).click();
  await B.waitForURL(/#\/post\//);
  ok(await A.getByText('עדכון: האסיפה עברה לשעה 20:30').waitFor({ timeout: 10000 }).then(() => true, () => false), 'REALTIME: shared edit appears for A without refresh');
  await A.getByRole('button', { name: /היסטוריה/ }).click();
  ok(await A.locator('.history').getByText(/בוב/).first().waitFor({ timeout: 8000 }).then(() => true, () => false), 'history shows who edited');
  ok(await B.getByRole('button', { name: 'מחיקה' }).count() === 0, 'B has no delete button on A\'s post');
  await shot(A, '07-post-detail'); await audit(A, 'post');
  await shot(B, '07-post-detail'); await audit(B, 'post'); await mobileLayout(B, 'post');

  // ---- personal post: B posts give-away with image; A cannot edit ----
  await go(B, '#/new?kind=give');
  await B.getByLabel('כותרת').fill('[TEST] כיסא למסירה');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await B.locator('#fileIn').setInputFiles({ name: 'chair.png', mimeType: 'image/png', buffer: png });
  ok(await B.locator('.thumb img').count() === 1, 'image preview shown before upload');
  await shot(B, '08-compose'); await audit(B, 'compose'); await mobileLayout(B, 'compose');
  await B.getByRole('button', { name: 'פרסום' }).click();
  await B.waitForURL(/#\/post\//, { timeout: 20000 });
  const imgPost = B.url().split('#')[1];
  await go(A, '#' + imgPost);
  const img = A.locator('.gallery img').first();
  ok(await img.waitFor({ timeout: 10000 }).then(async () => {
    await A.waitForFunction(() => { const i = document.querySelector('.gallery img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 10000 });
    return true; }, () => false), 'uploaded image visible to A (signed URL)');
  ok(await A.getByRole('link', { name: 'עריכה' }).count() === 1, 'A (building admin) may moderate B\'s post');

  // A as admin can; but a plain resident can't edit another resident's personal post – checked via B on A's lend post
  await go(A, '#/new?kind=lend');
  await A.getByLabel('שם החפץ').fill('[TEST] מקדחה');
  await A.getByRole('button', { name: 'פרסום' }).click();
  await A.waitForURL(/#\/post\//, { timeout: 15000 });
  const lendUrl = A.url().split('#')[1];
  await go(B, '#' + lendUrl);
  await B.getByRole('heading', { name: '[TEST] מקדחה' }).waitFor();
  ok(await B.getByRole('link', { name: 'עריכה' }).count() === 0 && await B.getByRole('button', { name: 'מחיקה' }).count() === 0, 'B cannot edit/delete A\'s personal post (no buttons)');
  const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  await B.getByLabel('מתאריך').fill(tomorrow); await B.getByLabel('עד תאריך').fill(tomorrow);
  await B.getByRole('button', { name: 'בקשה לשאול' }).last().click();
  ok(await B.getByText('ממתין').waitFor({ timeout: 10000 }).then(() => true, () => false), 'B sends borrow request');
  ok(await A.getByRole('button', { name: 'אישור' }).waitFor({ timeout: 10000 }).then(() => true, () => false), 'REALTIME: request appears for A');
  await A.getByRole('button', { name: 'אישור' }).click();
  ok(await B.getByText('מושאל').first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'REALTIME: B sees item status "מושאל"');

  // ---- fault report ----
  await go(B, '#/new?type=issue');
  await B.getByLabel('מה התקלה?').fill('[TEST] נורה שרופה');
  await B.getByLabel('מיקום בבניין').fill('קומה 3');
  await B.getByRole('button', { name: 'שליחת הדיווח' }).click();
  await B.waitForURL(/#\/issue\//, { timeout: 15000 });
  ok(await B.getByRole('button', { name: 'בטיפול' }).count() === 0, 'resident has no status controls');
  await go(A, '#' + B.url().split('#')[1]);
  await A.getByRole('button', { name: 'בטיפול' }).click();
  ok(await B.locator('.chip.st-in_progress').waitFor({ timeout: 10000 }).then(() => true, () => false), 'REALTIME: B sees fault status change');
  await shot(B, '09-issue'); await audit(B, 'issue'); await mobileLayout(B, 'issue');

  // ---- notifications & profile pages ----
  await go(B, '#/notifications'); await B.locator('.notif').first().waitFor();
  await shot(B, '10-notifications'); await audit(B, 'notifications'); await mobileLayout(B, 'notifications');
  await go(B, '#/profile'); await B.getByRole('heading', { name: /בוב/ }).waitFor();
  await audit(B, 'profile'); await mobileLayout(B, 'profile');
  await go(B, '#/home'); await B.getByText('[TEST] כיסא למסירה').waitFor();
  await shot(B, '11-home-full'); await shot(A, '11-desktop-home').catch(() => {});
  await go(A, '#/home'); await A.getByText('[TEST] כיסא למסירה').waitFor(); await shot(A, '11-home'); await audit(A, 'home');

  // ---- isolation: C sees nothing of building 1 ----
  await go(C, '#/board');
  await C.getByRole('heading', { name: 'לוח ההודעות' }).waitFor(); await C.waitForTimeout(1500);
  ok(await C.getByText('[TEST] אסיפת דיירים').count() === 0, 'C (other building) does not see building 1 posts');
  await go(C, '#' + postUrl.split('#')[1]);
  ok(await C.getByText('הפרסום לא נמצא').waitFor({ timeout: 10000 }).then(() => true, () => false), 'C opening building-1 post link gets "not found"');
  await go(C, '#/admin');
  ok(!(await C.locator('code.code').innerText()).includes(code), 'C sees only own invite code');

  // ---- persistence: B logs out and back in ----
  await go(B, '#/profile');
  await B.getByRole('button', { name: /התנתקות/ }).click();
  await B.locator('dialog').getByRole('button', { name: 'התנתקות' }).click();
  await B.waitForURL(/#\/login/, { timeout: 10000 });
  await B.getByLabel('אימייל').fill(email('B')); await B.getByLabel('סיסמה').fill(PW);
  await B.locator('form').getByRole('button', { name: 'כניסה' }).click();
  await B.waitForURL(/#\/home/, { timeout: 15000 });
  ok(await B.getByText('[TEST] אסיפת דיירים ביום ראשון').waitFor({ timeout: 10000 }).then(() => true, () => false), 'data persisted after logout/login');
  await B.reload();
  ok(await B.getByText('[TEST] אסיפת דיירים ביום ראשון').waitFor({ timeout: 10000 }).then(() => true, () => false), 'session & data survive page reload');

  for (const p of [A, B, C]) ok(p.errors.length === 0, `no JS errors in console: ${p.tag}`, p.errors.slice(0, 3).join(' | '));
} catch (e) {
  fail++; console.log('FAIL  aborted:', e.message.split('\n')[0]);
  for (const p of [A, B, C].filter(Boolean)) { await shot(p, 'zz-failure').catch(() => {}); if (p.errors.length) console.log(`   ${p.tag} errors:`, p.errors.slice(0, 3)); }
} finally {
  // remove uploaded images via UI owner session (posts/buildings removed by cleanup SQL)
  if (B) await B.evaluate(async () => {
    const { sb } = await import('./js/supabase.js'); const { state } = await import('./js/state.js');
    if (!state.building) return;
    const { data } = await sb.storage.from('building-media').list(`${state.building.id}/${state.user.id}`);
    if (data?.length) await sb.storage.from('building-media').remove(data.map((f) => `${state.building.id}/${state.user.id}/${f.name}`));
  }).catch(() => {});
  if (a11y.length) { console.log('\naccessibility findings (all impacts):'); a11y.forEach((l) => console.log('  ' + l)); }
  console.log(`\nui e2e: ${pass} passed, ${fail} failed  (run id ${RUN}; screenshots in tests/screenshots)`);
  await browser.close(); server.close();
  process.exit(fail ? 1 : 0);
}
