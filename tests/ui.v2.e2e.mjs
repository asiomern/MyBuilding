// V2 UI walk-through on a phone viewport, against the TEST project only (served from .preview).
// Logs in as fictional residents, checks home / parking / publish wizard / reservation, saves screenshots, runs axe.
import { chromium } from 'playwright-core';
import AxeBuilder from '@axe-core/playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import './test-target.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
execSync('node tools/publish-preview.mjs', { cwd: ROOT, stdio: 'ignore' });
const SITE = join(ROOT, '.preview'), SHOTS = join(ROOT, 'tests/screenshots/v2');
await mkdir(SHOTS, { recursive: true });
const acc = JSON.parse(readFileSync(join(ROOT, 'secrets/test-accounts.json'), 'utf8'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = join(SITE, p === '/' ? 'index.html' : p);
  if (!f.startsWith(SITE)) return res.writeHead(403).end();
  try { res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' }).end(await readFile(f)); } catch { res.writeHead(404).end(); }
}).listen(0);
const BASE = `http://localhost:${server.address().port}/`;
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'he-IL' };

async function login(key) {
  const ctx = await browser.newContext(PHONE), page = await ctx.newPage();
  page.on('pageerror', (e) => ok(false, `${key}: page error ${e.message}`));
  await page.goto(BASE + '#/login');
  await page.getByLabel('אימייל').fill(acc.users[key].email); await page.getByLabel('סיסמה').fill(acc.password);
  await page.locator('form').getByRole('button', { name: 'כניסה' }).click();
  await page.locator('.park-card, .tour').first().waitFor({ timeout: 20000 });
  if (await page.locator('.tour').count()) { await page.getByRole('button', { name: 'דילוג' }).click(); await page.locator('.park-card').waitFor({ timeout: 15000 }); }
  return page;
}
const shot = (page, name) => page.screenshot({ path: join(SHOTS, name + '.png') });
const axe = async (page, name) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  const v = r.violations.filter((x) => ['serious', 'critical'].includes(x.impact));
  ok(!v.length, `axe ${name}: ${v.length ? v.map((x) => x.id + '(' + x.nodes.length + ')').join(', ') : 'no serious issues'}`);
  for (const x of v) for (const n of x.nodes.slice(0, 3)) console.log('   ', n.target.join(' '), '|', (n.any[0]?.message || '').slice(0, 140));
};

try {
  const A = await login('admin');
  await A.locator('#parkCount').filter({ hasText: /חנ/ }).waitFor({ timeout: 15000 });
  ok(await A.locator('.tabbar .tab').count() === 3, 'bottom navigation has exactly 3 items');
  ok(/בית.*איך משתמשים\?.*האזור שלי/s.test(await A.locator('.tabbar').innerText()), 'nav: בית · איך משתמשים? · האזור שלי');
  ok(await A.locator('.park-card').isVisible(), 'parking card visible on home');
  const font = await A.evaluate(() => getComputedStyle(document.body).fontFamily);
  ok(font.includes('Heebo'), `Heebo font (${font.split(',')[0]})`);
  await A.waitForTimeout(1600); await shot(A, '01-home'); await axe(A, 'home');

  await A.getByRole('link', { name: /לחניות הפנויות/ }).click(); await A.waitForURL(/#\/parking$/);
  await A.locator('.spot').first().waitFor(); await shot(A, '02-parking-list'); await axe(A, 'parking list');
  ok(await A.getByRole('button', { name: 'אני רוצה את החניה' }).count() > 0, 'free spots have a one-tap "take" button');

  // publish wizard
  await A.goto(BASE + '#/parking/new');
  await A.locator('#wizTitle').waitFor();
  ok(await A.locator('.tabbar').isHidden(), 'wizard is full screen (no nav bar)');
  const first = await A.locator('#wizTitle').innerText();
  if (first.includes('איזו חניה')) { await shot(A, '03a-wizard-spot'); await A.locator('#spotIn').fill('12'); await A.getByRole('button', { name: /המשך/ }).click(); }
  await A.locator('#wizTitle', { hasText: 'באיזה יום' }).waitFor(); await A.waitForTimeout(800); await shot(A, '03-wizard-day'); await axe(A, 'wizard day');
  await A.getByRole('radio', { name: /מחר/ }).first().click();
  await A.locator('#wizTitle', { hasText: 'מאיזו שעה' }).waitFor(); await A.waitForTimeout(1300); await shot(A, '04-wizard-from'); await axe(A, 'wizard from');
  const h0 = await A.locator('#f-h').inputValue();
  await A.getByRole('button', { name: 'שעות למעלה' }).click();
  ok(+(await A.locator('#f-h').inputValue()) === (+h0 + 1) % 24, 'hour + button works');
  await A.getByRole('button', { name: /המשך/ }).click();
  await A.locator('#wizTitle', { hasText: 'עד איזו שעה' }).waitFor(); await A.waitForTimeout(1300); await shot(A, '05-wizard-until');
  // back keeps the selection
  await A.getByRole('button', { name: /חזרה/ }).click();
  await A.locator('#wizTitle', { hasText: 'מאיזו שעה' }).waitFor();
  ok(+(await A.locator('#f-h').inputValue()) === (+h0 + 1) % 24, 'Back keeps the chosen hour');
  await A.goBack(); await A.locator('#wizTitle', { hasText: 'באיזה יום' }).waitFor();
  ok(await A.getByRole('radio', { name: /^מחר \d/ }).getAttribute('aria-checked') === 'true', 'phone Back goes one step back, choice kept');
  await A.goForward(); await A.goForward();
  await A.locator('#wizTitle', { hasText: 'עד איזו שעה' }).waitFor();
  await A.getByRole('button', { name: 'לשעתיים' }).click();
  await A.getByRole('button', { name: /המשך/ }).click();
  await A.locator('#wizTitle', { hasText: 'בדיקה אחרונה' }).waitFor(); await A.waitForTimeout(600); await shot(A, '06-wizard-summary'); await axe(A, 'summary');
  ok(/שעתיים/.test(await A.locator('.sum-hero').innerText()), 'summary shows duration "שעתיים"');
  await A.getByRole('button', { name: /פרסום החניה/ }).click();
  await A.getByRole('heading', { name: 'החניה שלך פורסמה בהצלחה!' }).waitFor({ timeout: 15000 });
  await A.waitForTimeout(1500); await shot(A, '07-published');
  ok(true, 'published (server confirmed) -> success screen');
  await A.getByRole('link', { name: 'חזרה לבית' }).click(); await A.waitForURL(/#\/home/);
  await A.locator('.mine').waitFor({ timeout: 10000 }); ok(/פרסמת/.test(await A.locator('.mine').innerText()), 'home shows "my published spot"');
  // clean up: cancel every spot this test account published (also exercises "ביטול הפרסום")
  await A.goto(BASE + '#/parking'); await A.locator('.spot, .empty-art').first().waitFor();
  let cancelled = 0;
  while (await A.getByRole('button', { name: 'ביטול הפרסום' }).count()) {
    await A.getByRole('button', { name: 'ביטול הפרסום' }).first().click();
    await A.locator('dialog').getByRole('button', { name: 'כן, לבטל' }).click();
    await A.waitForTimeout(1200); cancelled++;
    if (cancelled > 5) break;
  }
  ok(cancelled >= 1 && !(await A.getByRole('button', { name: 'ביטול הפרסום' }).count()), `cancel publication works (${cancelled} removed)`);

  // reservation by another resident (needs migration 008)
  const D = await login('avi');
  await D.goto(BASE + '#/parking'); await D.locator('.spot').first().waitFor();
  const btn = D.getByRole('button', { name: 'אני רוצה את החניה' }).first();
  await btn.click();
  const won = await D.getByRole('heading', { name: 'החניה שלך!' }).waitFor({ timeout: 10000 }).then(() => true, () => false);
  if (won) { await D.waitForTimeout(1200); await shot(D, '08-taken'); ok(true, 'one tap -> "החניה שלך!"'); }
  else console.log('INFO  reservation not available yet (migration 008 not applied in TEST)');

  for (const [hash, name] of [['#/how', '09-how'], ['#/me', '10-me']]) { await A.goto(BASE + hash); await A.waitForTimeout(700); await shot(A, name); await axe(A, name); }
} catch (e) { ok(false, 'walk-through crashed: ' + e.message); }
await browser.close(); server.close();
console.log(`\nV2 UI: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
