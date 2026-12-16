// Stage 3 browser E2E (real UI, real Supabase, Microsoft Edge via Playwright).
// A = building admin (desktop), B = resident (phone), C = resident of ANOTHER building (phone).
// Covers parking, pros, group buys, polls/official votes, calendar, committee, private messages, PWA, a11y & phone layout.
// Requires "Confirm email" OFF and migrations/002_stage3.sql applied. Usage: node tests/ui.stage3.e2e.mjs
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
const SHOTS = join(ROOT, 'tests', 'screenshots', 'stage3');
const RUN = Date.now().toString(36);
const PW = 'S3-' + RUN + '-pw!';
const email = (n) => `mybuilding.test.${RUN}.s3${n}@example.com`;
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
async function signUp(p, name) {
  await go(p, '#/login?mode=signup');
  await p.getByLabel('שם מלא').fill(name); await p.getByLabel('אימייל').fill(email(p.tag)); await p.getByLabel('סיסמה').fill(PW);
  await p.getByRole('button', { name: 'יצירת חשבון' }).click();
  await p.waitForURL(/#\/onboarding/, { timeout: 20000 });
  // stage 4: the welcome tour is covered in ui.stage4.e2e.mjs – mark it seen here (own profile, own permissions)
  await p.evaluate(async () => {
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
const openAdd = async (p, label) => { await p.locator('summary', { hasText: label }).click(); };

let A, B, C;
try {
  A = await user(DESKTOP, 'A'); B = await user(PHONE, 'B'); C = await user(PHONE, 'C');
  // ---------- setup: 3 users, 2 buildings ----------
  await signUp(A, 'אליס בדיקה'); await createBuilding(A, '[TEST] בניין שלב 3', '1');
  const code = (await A.locator('code.code').innerText()).trim();
  await signUp(B, 'בני בדיקה');
  await B.getByLabel('קוד הזמנה לבניין').fill(code); await B.getByLabel('מספר דירה').fill('4');
  await B.getByRole('button', { name: 'שליחת בקשת הצטרפות' }).click();
  await A.getByRole('button', { name: 'אישור' }).click();
  await B.waitForURL(/#\/home/, { timeout: 20000 });
  await signUp(C, 'כרמית בדיקה'); await createBuilding(C, '[TEST] בניין אחר', '9');
  ok(true, 'setup: A (admin) + B (resident) in building 1, C in building 2');

  // ---------- home stays clean; hub lists every service ----------
  await go(B, '#/home'); await B.getByRole('heading', { name: /בני בדיקה/ }).waitFor();
  ok(await B.locator('.quick-btn').count() === 4, 'home: only 4 quick actions (uncluttered)');
  await check(B, 'home'); await shot(B, '01-home');
  await go(B, '#/community'); await B.getByRole('heading', { name: 'קהילה' }).waitFor();
  const services = await B.locator('.service b').allInnerTexts();
  for (const s of ['שיתוף חניות', 'בעלי מקצוע', 'רכישות קבוצתיות', 'סקרים והצבעות', 'לוח שנה', 'אבדות ומציאות', 'ועד הבית', 'הודעות פרטיות'])
    ok(services.includes(s), `hub lists "${s}"`);
  await check(B, 'hub'); await shot(B, '02-hub');

  // ---------- parking: B offers → A requests → B approves (all live) ----------
  await go(A, '#/parking'); await A.getByRole('heading', { name: /שיתוף חניות/ }).waitFor();
  await go(B, '#/parking?add=1');
  ok(await seen(B.locator('details.add-card[open]')), 'quick "?add=1" opens the form directly');
  await B.getByLabel('איזו חניה?').fill('חניה 12');
  await B.getByRole('button', { name: 'פרסום', exact: true }).click();
  ok(await seen(A.getByRole('heading', { name: /חניה 12/ })), 'REALTIME parking: A sees B\'s free spot');
  await A.getByRole('button', { name: 'אני רוצה את החניה' }).click();
  ok(await seen(B.getByRole('button', { name: /אישור/ })), 'REALTIME parking: B sees A\'s request');
  await B.getByRole('button', { name: /אישור/ }).click();
  const approved = await seen(A.locator('.chip', { hasText: 'תפוסה' }));
  ok(approved, 'REALTIME parking: A sees "תפוסה" after approval', approved ? '' : 'B toasts: ' + (await B.locator('.toast').allInnerTexts()).join(' | ') + ' / B chip: ' + (await B.locator('.item .chip').allInnerTexts()).join(','));
  await check(B, 'parking'); await shot(B, '03-parking');

  // ---------- pros: A adds, B rates, A sees rating live ----------
  await go(B, '#/pros'); await B.getByRole('heading', { name: /בעלי מקצוע/ }).waitFor();
  await go(A, '#/pros'); await openAdd(A, 'הוספת בעל/ת מקצוע');
  await A.getByLabel('שם', { exact: true }).fill('יוסי האינסטלטור'); await A.getByLabel('טלפון').fill('050-1234567');
  await A.getByRole('button', { name: 'הוספה', exact: true }).click();
  ok(await seen(B.getByRole('heading', { name: 'יוסי האינסטלטור' })), 'REALTIME pros: B sees new professional');
  ok(await B.getByRole('link', { name: /התקשרות/ }).getAttribute('href') === 'tel:0501234567', 'pros: one-tap call link');
  await B.getByText('דירוג וחוות דעת').click();
  await B.getByText('5 ★').click(); await B.getByLabel('כמה מילים (לא חובה)').fill('הגיע מהר, מחיר הוגן');
  await B.getByRole('button', { name: 'שמירת הדירוג' }).click();
  ok(await seen(A.getByText('5.0 · 1 חוות דעת')), 'REALTIME pros: A sees B\'s 5-star review');
  await check(B, 'pros'); await shot(B, '04-pros');

  // ---------- group buy: A opens, B joins (+1), A updates price → B notified ----------
  await go(B, '#/group-buys'); await B.getByRole('heading', { name: /רכישות קבוצתיות/ }).waitFor();
  await go(A, '#/group-buys'); await openAdd(A, 'פתיחת רכישה משותפת');
  await A.getByLabel('מה קונים?').fill('[TEST] מסנני מים'); await A.getByRole('button', { name: 'פתיחה', exact: true }).click();
  ok(await seen(B.getByRole('heading', { name: '[TEST] מסנני מים' })), 'REALTIME group buy: B sees initiative');
  await B.getByRole('button', { name: /אני מצטרף/ }).click();
  await B.getByRole('button', { name: 'הוספת יחידה' }).click();
  ok(await seen(A.locator('.stat-line', { hasText: '2 יחידות' })), 'REALTIME group buy: A sees B joined with 2 units');
  await A.getByText('עדכון הצעת מחיר / סגירה').click();
  await A.locator('form[data-price] input').fill('₪120 ליחידה'); await A.getByRole('button', { name: 'עדכון', exact: true }).click();
  ok(await seen(B.locator('.price', { hasText: '₪120 ליחידה' })), 'REALTIME group buy: new price shown to B');
  ok(await seen(B.locator('.toast', { hasText: 'עדכון מחיר' })), 'notification: B alerted about price update');
  await check(B, 'group-buys'); await shot(B, '05-group-buys');

  // ---------- polls: B creates, A votes, B sees live tally; official vote limited to owners ----------
  await go(A, '#/polls'); await A.getByRole('heading', { name: /סקרים/ }).waitFor();
  await go(B, '#/polls'); await openAdd(B, 'סקר חדש');
  await B.getByLabel('השאלה').fill('[TEST] צבע ללובי?');
  await B.getByLabel('אפשרות 1').fill('לבן'); await B.getByLabel('אפשרות 2').fill('אפור');
  ok(await B.getByLabel(/הצבעה רשמית/).count() === 0, 'polls: resident has no "official vote" option');
  await B.getByRole('button', { name: 'פרסום הסקר' }).click();
  ok(await seen(A.getByRole('heading', { name: '[TEST] צבע ללובי?' })), 'REALTIME polls: A sees new poll');
  await A.locator('.poll', { hasText: 'צבע ללובי' }).getByRole('button', { name: /אפור/ }).click();
  ok(await seen(B.locator('.poll', { hasText: 'צבע ללובי' }).getByText('1 הצביעו')), 'REALTIME polls: B sees vote count update');
  await B.locator('.poll', { hasText: 'צבע ללובי' }).getByRole('button', { name: /לבן/ }).click();
  ok(await seen(A.locator('.poll', { hasText: 'צבע ללובי' }).getByText('50% (1)')), 'REALTIME polls: A sees 50/50 tally');
  await openAdd(A, 'סקר חדש');
  await A.getByLabel('השאלה').fill('[TEST] שיפוץ חזית?'); await A.getByLabel(/הצבעה רשמית/).check();
  await A.getByRole('button', { name: 'פרסום הסקר' }).click();
  const off = B.locator('.poll', { hasText: 'שיפוץ חזית' });
  ok(await seen(off.getByText('רק בעלי דירות רשאים להצביע')), 'official vote: non-owner B sees explanation');
  ok(await off.getByRole('button').count() === 0, 'official vote: B has no vote buttons');
  await go(A, '#/admin');
  await A.locator('li', { hasText: 'בני בדיקה' }).getByLabel(/בעל\/ת דירה/).check();
  await A.locator('.toast', { hasText: 'סומן' }).first().waitFor();
  await go(B, '#/polls');
  ok(await seen(B.locator('.poll', { hasText: 'שיפוץ חזית' }).getByRole('button', { name: /בעד/ })), 'official vote: after being marked owner, B can vote');
  await check(B, 'polls'); await shot(B, '06-polls');

  // ---------- calendar: A schedules water outage → B notified; B can't add outages ----------
  await go(B, '#/calendar'); await B.getByRole('heading', { name: /לוח שנה/ }).waitFor();
  await openAdd(B, 'הוספת אירוע');
  ok(await B.locator('select[name=kind]').count() === 0, 'calendar: resident cannot choose outage/maintenance');
  await go(A, '#/calendar'); await openAdd(A, 'הוספת אירוע');
  await A.locator('select[name=kind]').selectOption('outage');
  await A.getByLabel('מה?').fill('[TEST] הפסקת מים');
  await A.getByRole('button', { name: 'הוספה ללוח' }).click();
  ok(await seen(B.getByRole('heading', { name: '[TEST] הפסקת מים' })), 'REALTIME calendar: B sees outage');
  ok(await seen(B.locator('.toast', { hasText: 'הפסקה מתוכננת' })), 'notification: B alerted about outage');
  await check(B, 'calendar'); await shot(B, '07-calendar');
  await go(B, '#/home');
  ok(await seen(B.locator('.now-item', { hasText: '[TEST] הפסקת מים' })), 'home "what\'s happening" shows the outage');

  // ---------- committee: docs (public + committee-only), finance transparency ----------
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
  await go(A, '#/committee?tab=docs'); await openAdd(A, 'העלאת מסמך');
  await A.getByLabel('שם המסמך').fill('[TEST] פרוטוקול אסיפה'); await A.locator('select[name=category]').selectOption('protocol');
  await A.locator('input[name=file]').setInputFiles({ name: 'p.pdf', mimeType: 'application/pdf', buffer: pdf });
  await A.getByRole('button', { name: 'העלאה', exact: true }).click();
  await A.getByRole('heading', { name: '[TEST] פרוטוקול אסיפה' }).waitFor({ timeout: 15000 });
  await openAdd(A, 'העלאת מסמך');
  await A.getByLabel('שם המסמך').fill('[TEST] חוזה פנימי'); await A.getByLabel('לעיני הוועד בלבד').check();
  await A.locator('input[name=file]').setInputFiles({ name: 'c.pdf', mimeType: 'application/pdf', buffer: pdf });
  await A.getByRole('button', { name: 'העלאה', exact: true }).click();
  await A.getByRole('heading', { name: '[TEST] חוזה פנימי' }).waitFor({ timeout: 15000 });
  await go(B, '#/committee?tab=docs');
  ok(await seen(B.getByRole('heading', { name: '[TEST] פרוטוקול אסיפה' })), 'committee: resident sees public document');
  ok(await B.getByText('[TEST] חוזה פנימי').count() === 0, 'committee: resident does NOT see committee-only document');
  ok(await B.locator('summary', { hasText: 'העלאת מסמך' }).count() === 0, 'committee: resident has no upload form');
  const [popup] = await Promise.all([B.context().waitForEvent('page', { timeout: 15000 }), B.getByRole('button', { name: /פתיחה/ }).first().click()]);
  await popup.waitForLoadState().catch(() => {});
  ok(await popup.waitForURL(/token=/, { timeout: 15000 }).then(() => true, () => false), 'committee: document opens via signed URL');
  await popup.close();
  await check(B, 'committee-docs'); await shot(B, '08-committee-docs');
  await go(B, '#/committee?tab=finance');
  ok(await seen(B.getByText('ועד הבית לא פרסם נתונים כספיים')), 'finance: hidden from residents by default');
  await go(A, '#/committee?tab=finance'); await openAdd(A, 'רישום הכנסה / הוצאה');
  await A.getByLabel('סכום (₪)').fill('350'); await A.getByLabel('תיאור').fill('[TEST] ניקיון חדר מדרגות');
  await A.getByRole('button', { name: 'שמירה', exact: true }).click();
  await A.getByText('[TEST] ניקיון חדר מדרגות').waitFor();
  await A.getByLabel(/שקיפות/).check();
  await A.locator('.toast', { hasText: 'גלויים לכל' }).waitFor();
  await go(B, '#/committee?tab=finance');
  ok(await seen(B.getByText('[TEST] ניקיון חדר מדרגות')), 'finance: visible to residents after transparency enabled');
  ok(await B.locator('summary', { hasText: 'רישום הכנסה' }).count() === 0, 'finance: resident cannot add entries');
  await check(B, 'committee-finance'); await check(A, 'committee-finance-admin', false); await shot(B, '09-finance');

  // ---------- private messages: B → A (badge + toast), A replies, B sees reply & read receipt ----------
  await go(A, '#/home'); await A.getByRole('heading', { name: /אליס/ }).waitFor();
  await go(B, '#/messages');
  const aliceId = await B.locator('#newTo option', { hasText: 'אליס' }).getAttribute('value');
  await B.locator('#newTo').selectOption(aliceId);
  await B.waitForURL(/#\/messages\//);
  await B.locator('#msgBody').fill('שלום, אפשר לשאול על החניה?'); await B.getByRole('button', { name: 'שליחה' }).click();
  ok(await seen(A.locator('.msg-btn .badge')), 'REALTIME messages: unread badge appears for A');
  ok(await seen(A.locator('.toast', { hasText: 'הודעה מבני' })), 'REALTIME messages: A gets a toast');
  await A.locator('.msg-btn').click(); await A.locator('.notif.unread').first().click();
  ok(await seen(A.getByText('שלום, אפשר לשאול על החניה?')), 'messages: A reads thread');
  await A.locator('#msgBody').fill('בטח!'); await A.getByRole('button', { name: 'שליחה' }).click();
  ok(await seen(B.locator('.msg.in', { hasText: 'בטח!' })), 'REALTIME messages: B sees A\'s reply');
  ok(await seen(B.locator('.msg.out', { hasText: 'נקרא' })), 'REALTIME messages: B sees read receipt');
  ok(await A.locator('.msg-btn .badge').count() === 0, 'messages: badge cleared after reading');
  await check(B, 'chat'); await shot(B, '10-chat');

  // ---------- isolation: C sees nothing from building 1 ----------
  for (const [h, txt] of [['#/parking', 'חניה 12'], ['#/pros', 'יוסי האינסטלטור'], ['#/group-buys', 'מסנני מים'], ['#/polls', 'צבע ללובי'], ['#/calendar', '[TEST] הפסקת מים'], ['#/committee?tab=docs', '[TEST] פרוטוקול']]) {
    await go(C, h); await C.locator('.page').waitFor(); await C.waitForTimeout(1200);
    ok(await C.getByText(txt).count() === 0, `isolation: C does not see "${txt}" (${h})`);
  }
  await go(C, '#/messages'); await C.locator('#newTo').waitFor();
  ok(await C.locator('#newTo option', { hasText: 'אליס' }).count() === 0, 'isolation: C cannot pick residents of building 1');

  // ---------- notifications page & PWA ----------
  await go(B, '#/notifications'); await B.locator('.notif').first().waitFor();
  const texts = await B.locator('.notif').allInnerTexts();
  ok(texts.some((t) => t.includes('הפסקה מתוכננת')) && texts.some((t) => t.includes('לחניה')) && texts.some((t) => t.includes('עדכון מחיר')), 'notifications list includes stage-3 events');
  await check(B, 'notifications');
  const man = await (await fetch(BASE + 'manifest.webmanifest')).json();
  ok(man.icons.some((i) => i.sizes === '192x192') && man.icons.some((i) => i.sizes === '512x512') && man.display === 'standalone', 'PWA: manifest has 192/512 icons and standalone display');
  ok(await A.evaluate(() => Promise.race([navigator.serviceWorker.ready.then((r) => !!r.active), new Promise((r) => setTimeout(() => r(false), 8000))])), 'PWA: service worker active');
  await go(B, '#/profile'); await B.getByRole('heading', { name: /בני בדיקה/ }).waitFor();
  ok(await seen(B.getByText('התראות לטלפון')), 'profile: device notifications setting shown');
  await check(B, 'profile');

  for (const p of [A, B, C]) ok(!p.errors.length, `no JS console errors: ${p.tag}`, p.errors.slice(0, 3).join(' | '));
} catch (e) {
  fail++; console.log('FAIL  aborted:', e.message.split('\n').slice(0, 3).join(' | '));
  for (const p of [A, B, C].filter(Boolean)) { await shot(p, 'zz-failure').catch(() => {}); if (p.errors.length) console.log(`   ${p.tag} errors:`, p.errors.slice(0, 3)); }
} finally {
  if (A) await A.evaluate(async () => {
    const { sb } = await import('./js/supabase.js'); const { state } = await import('./js/state.js');
    if (!state.building) return;
    for (const sub of ['docs', 'private']) {
      const dir = `${state.building.id}/${state.user.id}/${sub}`;
      const { data } = await sb.storage.from('building-media').list(dir);
      if (data?.length) await sb.storage.from('building-media').remove(data.map((f) => `${dir}/${f.name}`));
    }
  }).catch(() => {});
  if (a11y.length) { console.log('\naccessibility findings (all impacts):'); a11y.forEach((l) => console.log('  ' + l)); }
  console.log(`\nstage 3 ui e2e: ${pass} passed, ${fail} failed  (run ${RUN}; screenshots in tests/screenshots/stage3)`);
  await browser.close(); server.close();
  process.exit(fail ? 1 : 0);
}
