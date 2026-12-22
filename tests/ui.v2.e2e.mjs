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
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.webp': 'image/webp' };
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

// The V2 welcome guide shows once per resident. Tests must NOT mark the fictional accounts as done on the
// server (the reviewer wants to see the guide with them), so they set only this browser's local flag.
async function skipWelcomeLocally(page) {
  await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x));
    const uid = k && JSON.parse(localStorage.getItem(k))?.user?.id;
    if (uid) localStorage.setItem('mybuilding.onboardedV2', uid);
  });
}
async function login(key, opts = {}) {
  const ctx = await browser.newContext({ ...PHONE, ...opts }), page = await ctx.newPage();
  page.on('pageerror', (e) => ok(false, `${key}: page error ${e.message}`));
  await page.goto(BASE + '#/login');
  await page.getByLabel('אימייל').fill(acc.users[key].email); await page.getByLabel('סיסמה').fill(acc.password);
  await page.locator('form').getByRole('button', { name: 'כניסה' }).click();
  await page.locator('.park-card, .wiz.welcome, .tour').first().waitFor({ timeout: 20000 });
  if (await page.locator('.wiz.welcome, .tour').count()) {
    welcomeShown[key] = true;
    await skipWelcomeLocally(page); await page.goto(BASE + '#/home'); await page.locator('.park-card').waitFor({ timeout: 15000 });
  }
  return page;
}
const welcomeShown = {};
const shot = (page, name) => page.screenshot({ path: join(SHOTS, name + '.png') });
const axe = async (page, name) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  const v = r.violations.filter((x) => ['serious', 'critical'].includes(x.impact));
  ok(!v.length, `axe ${name}: ${v.length ? v.map((x) => x.id + '(' + x.nodes.length + ')').join(', ') : 'no serious issues'}`);
  for (const x of v) for (const n of x.nodes.slice(0, 3)) console.log('   ', n.target.join(' '), '|', (n.any[0]?.message || '').slice(0, 140));
};
// layout sanity: no sideways scrolling, no "vertical letters" (very narrow, very tall text boxes), no mirrored text
const layout = (page) => page.evaluate(() => {
  const out = [];
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`horizontal overflow ${document.documentElement.scrollWidth}>${innerWidth}`);
  for (const el of document.querySelectorAll('#main *, #topbar *, #tabbar *')) {
    if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 3)) continue;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const lh = parseFloat(getComputedStyle(el).lineHeight) || 24;
    if (r.width < 40 && r.height > lh * 3.5) out.push('vertical text: ' + el.textContent.trim().slice(0, 20));
    const cs = getComputedStyle(el), tx = el.textContent.trim().slice(0, 20);
    if (cs.textOverflow !== 'ellipsis' && (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') && (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2)) out.push('clipped text: ' + tx);
    if (cs.position !== 'fixed' && (r.right > innerWidth + 1 || r.left < -1)) out.push('text off screen: ' + tx);
    if (el.closest('#main') && r.top < (document.querySelector('.env-banner')?.getBoundingClientRect().bottom || 0) - 1 && scrollY === 0) out.push('text under banner: ' + tx);
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const t = getComputedStyle(e).transform;
      if (t && t !== 'none' && /^matrix\(-1/.test(t)) { out.push('mirrored text: ' + el.textContent.trim().slice(0, 20)); break; }
    }
  }
  return [...new Set(out)].slice(0, 6);
});

try {
  const A = await login('admin');
  await A.locator('#parkCount').filter({ hasText: /חנ/ }).waitFor({ timeout: 15000 });
  ok(await A.locator('.tabbar .tab').count() === 3, 'bottom navigation has exactly 3 items');
  ok(/בית.*איך משתמשים\?.*האזור שלי/s.test(await A.locator('.tabbar').innerText()), 'nav: בית · איך משתמשים? · האזור שלי');
  ok(await A.locator('.park-card').isVisible(), 'parking card visible on home');
  ok(/,\s*\S+/.test(await A.locator('.v2-hello h1').innerText()) && (await A.locator('.v2-bld').innerText()).includes('בית הדקל'), 'greeting with first name, building name below it');
  ok(!(await A.locator('#topbar a[href="#/home"], .top-title:visible').count()), 'header has no clickable title');
  const bell = await A.locator('.bell').boundingBox(), h1 = await A.locator('.v2-hello h1').boundingBox();
  ok(bell && h1 && (bell.x + bell.width <= h1.x + 2 || bell.x >= h1.x + h1.width - 2 || bell.y >= h1.y + h1.height), 'bell does not cover the greeting');
  await A.evaluate(() => scrollTo(0, 400)); await A.waitForTimeout(200);
  const bell2 = await A.locator('.bell').boundingBox();
  ok(Math.abs(bell2.y - bell.y) < 2 && bell2.y >= 0, 'bell stays fixed and fully visible while scrolling');
  await A.evaluate(() => scrollTo(0, 0));
  const font = await A.evaluate(() => getComputedStyle(document.body).fontFamily);
  ok(font.includes('Rubik'), `Rubik font (${font.split(',')[0]})`);
  await A.waitForTimeout(1600); await shot(A, '01-home'); await axe(A, 'home');
  // owner's illustrations: all load; the parking picture matches the real count (01 has a baked check: only when free)
  const ill = await A.evaluate(async () => {
    const files = ['01-parking-available', '02-offer-parking', '03-find-parking', '04-neighbor-help', '05-give-sell', '06-building-announcements', '07-notifications', '08-calendar', '09-clock', '10-install-app', '11-building-welcome', '12-success', '13-report-problem', '14-parking-neutral'];
    const okAll = (await Promise.all(files.flatMap((f) => [480, 800].map((w) => fetch(`assets/illustrations/${f}-${w}.webp`).then((r) => r.ok && r.headers.get('content-type')?.includes('webp')))))).every(Boolean);
    const vis = (sel) => { const e = document.querySelector(sel); return !!e && getComputedStyle(e).display !== 'none' && e.querySelector('img')?.naturalWidth > 0; };
    const checkOnlyWhenFree = !!document.querySelector('.pa-yes .sc-parkFree .p-check') && !document.querySelector('.pa-no .p-check') && !!document.querySelector('.pa-no .sc-find .p-magnifier');
    const none = /אין/.test(document.querySelector('#parkCount').textContent);
    const tilesLoaded = [...document.querySelectorAll('.tile .ill img')].every((i) => i.naturalWidth > 0);
    const noFocus = [...document.querySelectorAll('.ill')].every((e) => e.getAttribute('aria-hidden') === 'true' && getComputedStyle(e.querySelector('img')).pointerEvents === 'none');
    return { okAll, none, yes: vis('.pa-yes'), no: vis('.pa-no'), tilesLoaded, noFocus, checkOnlyWhenFree };
  });
  ok(ill.okAll, 'all 14 complete illustrations (480 + 800) are served as WebP');
  ok(ill.checkOnlyWhenFree, 'layered parking: the ✓ part exists only in the free-now scene, the search scene has the magnifier and no ✓');
  ok(ill.none ? (ill.no && !ill.yes) : (ill.yes && !ill.no), `parking picture is truthful (${ill.none ? 'none free → search picture' : 'free now → picture with check'})`);
  ok(ill.tilesLoaded && ill.noFocus, 'service-card pictures loaded, decorative (aria-hidden, not tappable)');
  ok(await A.evaluate(() => !document.querySelector('.bell img') && /\d|9\+/.test(document.querySelector('.bell .badge')?.textContent || '0')), 'header bell is the real icon with the live count (no picture with a baked dot)');
  await A.emulateMedia({ reducedMotion: 'reduce' }); await A.goto(BASE + '#/s/give'); await A.waitForTimeout(700);
  ok(await A.evaluate(() => [...document.querySelectorAll('.ill-stage')].every((e) => getComputedStyle(e).animationName === 'none')), 'reduced motion: illustrations do not move');
  // layered scenes (pack2): every scene builds from its parts, plays once, final pose under reduced motion, falls back on a broken part
  const sceneBox = (opts = '') => A.evaluate(async (opts) => {
    const { illus } = await import('./js/views/illus.js');
    const box = document.createElement('div'); box.id = 'sceneTest'; box.style.cssText = 'position:fixed;inset:0;z-index:99;background:#fff;display:flex;flex-wrap:wrap';
    box.innerHTML = ['parking', 'offer', 'find', 'clock', 'bell', 'news', 'success', 'install'].map((k) => `<div style="width:160px">${illus(k, opts).s}</div>`).join('');
    document.body.append(box);
  }, opts);
  const sceneState = () => A.evaluate(() => [...document.querySelectorAll('#sceneTest .ill-scene')].map((e) => ({ k: [...e.classList].find((c) => c.startsWith('sc-')), ready: e.classList.contains('ready'), failed: e.classList.contains('ill-failed'),
    parts: e.querySelectorAll('.ill-part').length, loaded: [...e.querySelectorAll('.ill-pimg')].every((i) => i.naturalWidth > 0), anim: [...e.querySelectorAll('.ill-part')].map((p) => getComputedStyle(p).animationName),
    dot: !!e.querySelector('.p-dot, [class*=notification]'), w: e.getBoundingClientRect().width, h: e.getBoundingClientRect().height,
    transient: [...e.querySelectorAll('.p-confetti, .sc-bell .p-waves, .sc-install .p-arrow')].map((p) => getComputedStyle(p).opacity) })));
  await A.emulateMedia({ reducedMotion: 'no-preference' }); await sceneBox(); await A.waitForFunction(() => document.querySelectorAll('#sceneTest .ill-scene.ready').length === 8, null, { timeout: 8000 }).catch(() => {});
  let sc = await sceneState();
  ok(sc.length === 8 && sc.every((x) => x.ready && x.loaded && !x.failed && x.parts >= 3 && x.h > 60), `8 layered scenes load all their parts before showing (${sc.map((x) => x.k + ':' + x.parts).join(' ')})`);
  ok(sc.every((x) => x.anim.some((a) => a !== 'none')), 'every scene moves its parts on entry (once, after loading)');
  ok(!sc.find((x) => x.k === 'sc-bell').dot, 'decorative bell has no red dot');
  await A.waitForTimeout(1600); sc = await sceneState();
  ok(sc.every((x) => x.transient.every((o) => o === '0')), 'confetti, bell waves and install arrow are gone after the motion (no loops)');
  await A.evaluate(() => document.getElementById('sceneTest').remove());
  await A.emulateMedia({ reducedMotion: 'reduce' }); await sceneBox(); await A.waitForTimeout(900); sc = await sceneState();
  ok(sc.every((x) => x.ready && x.anim.every((a) => a === 'none') && x.transient.every((o) => o === '0')), 'reduced motion: final still pose at once, no confetti');
  await A.evaluate(() => document.getElementById('sceneTest').remove());
  await A.emulateMedia({ reducedMotion: 'no-preference' });
  await A.evaluate(async () => { const { illus } = await import('./js/views/illus.js'); const box = document.createElement('div'); box.id = 'sceneTest';
    box.innerHTML = illus('clock').s.replace(/scenes\/clock\/minute-/g, 'scenes/clock/missing-') + illus('success').s.replace(/scenes\/success\/check-/g, 'scenes/success/missing-'); document.body.append(box); });   // a part that cannot load
  await A.waitForTimeout(1500);
  const fb = await A.evaluate(() => [...document.querySelectorAll('#sceneTest .ill-scene')].map((e) => e.classList.contains('ill-failed') && e.querySelector('img.ill-base')?.naturalWidth > 0 && !e.querySelector('.ill-part')));
  ok(fb.length === 2 && fb.every(Boolean), 'a broken part → the approved complete picture replaces the whole scene (09 clock, 12 success)');
  await A.evaluate(() => document.getElementById('sceneTest').remove());
  await A.emulateMedia({ reducedMotion: 'no-preference' }); await A.goto(BASE + '#/home'); await A.locator('#parkCount').filter({ hasText: /חנ/ }).waitFor();

  // ---- parking: one spot per screen ----
  await A.getByRole('link', { name: /לחניות הפנויות/ }).click(); await A.waitForURL(/#\/parking$/);
  await A.locator('.brz-pos, .empty-art').first().waitFor();
  const pos = await A.locator('.brz-pos').innerText().catch(() => '');
  ok(/^חניה 1 מתוך \d+$/.test(pos), `position indicator: "${pos}"`);
  ok(await A.locator('.brz-item').count() === 1, 'exactly one spot on screen');
  ok(await A.getByRole('button', { name: /אני רוצה את החניה/ }).count() === 1, 'one action: "אני רוצה את החניה"');
  await shot(A, '02-parking-one'); await axe(A, 'parking browse');
  const n = +(pos.match(/מתוך (\d+)/)?.[1] || 0);
  if (n > 1) {
    const firstSpot = await A.locator('.spot-big b').innerText();
    await A.getByRole('button', { name: 'החניה הבאה' }).click();
    ok(await A.locator('.brz-pos').innerText() === `חניה 2 מתוך ${n}`, "next spot button works");
    await shot(A, '02b-parking-next');
    await A.getByRole('button', { name: 'החניה הקודמת' }).click();
    ok(await A.locator('.brz-pos').innerText() === `חניה 1 מתוך ${n}`, 'previous spot button works');
  }

  // publish wizard
  await A.goto(BASE + '#/parking/new');
  await A.locator('#wizTitle').waitFor();
  ok(await A.locator('.tabbar').isHidden() && await A.locator('.bell').isHidden(), 'wizard is full screen (no nav bar, no bell)');
  const first = await A.locator('#wizTitle').innerText();
  if (first.includes('איזו חניה')) { await shot(A, '03a-wizard-spot'); await A.locator('#spotIn').fill('12'); await A.getByRole('button', { name: /המשך/ }).click(); }
  await A.locator('#wizTitle', { hasText: 'באיזה יום' }).waitFor(); await A.waitForTimeout(800); await shot(A, '03-wizard-day'); await axe(A, 'wizard day');
  await A.getByRole('radio', { name: /^היום/ }).first().click();
  await A.locator('#wizTitle', { hasText: 'מאיזו שעה' }).waitFor(); await A.waitForTimeout(1300); await shot(A, '04-wizard-from'); await axe(A, 'wizard from');
  // time picker is one centred unit, digits LTR
  const tp = await A.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    const box = r('.tp'), H = r('#f-h'), M = r('#f-m'), C = r('.tp-colon');
    const mid = (x) => x.left + x.width / 2;
    return { centred: Math.abs(mid(box) - document.documentElement.clientWidth / 2) < 6, hoursLeft: H.left < M.left, colonBetween: C.left > H.right - 2 && C.right < M.left + 2,
      sameTop: Math.abs(H.top - M.top) < 1, align: getComputedStyle(document.querySelector('#f-h')).textAlign,
      ctx: parseFloat(getComputedStyle(document.querySelector('.ctx')).fontSize) };
  });
  ok(tp.centred && tp.hoursLeft && tp.colonBetween && tp.sameTop && tp.align === 'center', `time picker centred, HH:MM left-to-right (${JSON.stringify(tp)})`);
  ok(tp.ctx >= 22, `context text is large (${tp.ctx}px)`);
  const h0 = await A.locator('#f-h').inputValue();
  await A.getByRole('button', { name: 'שעות למעלה' }).click();
  ok(+(await A.locator('#f-h').inputValue()) === (+h0 + 1) % 24, 'hour + button works');
  await A.getByRole('button', { name: /המשך/ }).click();
  await A.locator('#wizTitle', { hasText: 'עד איזו שעה' }).waitFor(); await A.waitForTimeout(1300); await shot(A, '05-wizard-until');
  await A.getByRole('button', { name: /חזרה/ }).click();
  await A.locator('#wizTitle', { hasText: 'מאיזו שעה' }).waitFor();
  ok(+(await A.locator('#f-h').inputValue()) === (+h0 + 1) % 24, 'Back keeps the chosen hour');
  await A.goBack(); await A.locator('#wizTitle', { hasText: 'באיזה יום' }).waitFor();
  ok(await A.getByRole('radio', { name: /^היום/ }).getAttribute('aria-checked') === 'true', 'phone Back goes one step back, choice kept');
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

  // ---- realtime: the spot on screen gets taken by someone else ----
  const N = await login('noa'), V = await login('avi');
  await N.goto(BASE + '#/parking'); await N.locator('[data-take]').first().waitFor({ timeout: 10000 });
  // open the admin's new spot on Noa's screen
  const ids = await N.evaluate(async () => (await import('./js/api.js')).listParking().then((r) => r.filter((o) => o.status === 'available').map((o) => [o.id, o.spot_label])));
  const target = ids.find(([, l]) => /12/.test(l)) || ids[0];
  await N.goto(BASE + '#/parking?id=' + target[0]); await N.locator(`[data-take="${target[0]}"]`).waitFor();
  const posBefore = await N.locator('.brz-pos').innerText();
  await V.goto(BASE + '#/parking?id=' + target[0]); await V.locator(`[data-take="${target[0]}"]`).click();
  await V.getByRole('heading', { name: 'החניה שלך!' }).waitFor({ timeout: 10000 }); ok(true, 'Avi takes it in one tap');
  await V.waitForTimeout(1200); await shot(V, '08-taken');
  const gone = await N.locator('.gone-box').waitFor({ timeout: 12000 }).then(() => true, () => false);
  ok(gone, 'Noa (same spot on screen) is told clearly that it was taken, without refreshing');
  ok(gone && await N.locator('.brz-item button.primary').isDisabled(), 'the action is disabled on the taken spot');
  ok(gone && await N.locator('.spot-big b').innerText() === (target[1].match(/\d+/)?.[0] || ''), 'content was not replaced while reading');
  await shot(N, '08b-taken-elsewhere');
  console.log('INFO  position before/after:', posBefore, '→', await N.locator('.brz-pos').innerText());
  // Avi releases it from "החניות שלי"
  await V.goto(BASE + '#/parking/mine'); await V.locator(`[data-act="release"][data-id="${target[0]}"]`).click();
  await V.locator('dialog').getByRole('button', { name: 'כן, פיניתי' }).click(); await V.waitForTimeout(1200);
  await shot(V, '09-mine'); await axe(V, 'my parking');

  // clean up: cancel every spot the admin published
  await A.goto(BASE + '#/parking/mine'); await A.locator('.spot, .empty-art').first().waitFor();
  let cancelled = 0;
  while (await A.getByRole('button', { name: 'ביטול הפרסום' }).count()) {
    await A.getByRole('button', { name: 'ביטול הפרסום' }).first().click();
    await A.locator('dialog').getByRole('button', { name: 'כן, לבטל' }).click();
    await A.waitForTimeout(1200); cancelled++;
    if (cancelled > 5) break;
  }
  ok(cancelled >= 1 && !(await A.getByRole('button', { name: 'ביטול הפרסום' }).count()), `cancel publication works (${cancelled} removed)`);

  // ---- services: one item per screen ----
  for (const [svc, noun] of [['help', 'בקשה'], ['give', 'פריט'], ['news', 'הודעה']]) {
    await A.goto(BASE + '#/s/' + svc); await A.locator('.brz-pos, .empty-art').first().waitFor({ timeout: 10000 });
    const p = await A.locator('.brz-pos').innerText().catch(() => '(ריק)');
    ok(p === '(ריק)' || new RegExp(`^${noun} 1 מתוך \\d+$`).test(p), `${svc}: one per screen, "${p}"`);
    await A.waitForTimeout(600); await shot(A, '10-' + svc); await axe(A, 'service ' + svc);
  }
  // give wizard: למסור → מה → תמונה → סיכום → הצלחה, then remove it
  await A.goto(BASE + '#/s/give/new'); await A.locator('#wizTitle', { hasText: 'למסור או למכור' }).waitFor();
  await A.waitForTimeout(600); await shot(A, '11a-give-mode'); await axe(A, 'give wizard');
  await A.getByRole('radio', { name: /למכור/ }).click();
  await A.locator('#tIn').fill('[בדיקה] כיסא עץ'); await A.getByRole('button', { name: /המשך/ }).click();
  await A.locator('#wizTitle', { hasText: 'תמונה' }).waitFor(); await shot(A, '11b-give-photo');
  await A.getByRole('button', { name: /בלי תמונה/ }).click();
  await A.locator('#wizTitle', { hasText: 'מחיר' }).waitFor(); await A.locator('#prIn').fill('50'); await A.getByRole('button', { name: /המשך/ }).click();
  await A.locator('#wizTitle', { hasText: 'בדיקה אחרונה' }).waitFor(); await shot(A, '11c-give-summary');
  ok(/50 ₪/.test(await A.locator('.sum-list').innerText()), 'give summary shows the price');
  await A.getByRole('button', { name: /פרסום/ }).click();
  await A.getByRole('heading', { name: 'הפריט פורסם!' }).waitFor({ timeout: 15000 }); await A.waitForTimeout(1200); await shot(A, '11d-give-done');
  await A.getByRole('link', { name: /לצפייה/ }).click(); await A.locator('.brz-title', { hasText: '[בדיקה] כיסא עץ' }).waitFor({ timeout: 10000 });
  ok(/למכירה/.test(await A.locator('.price-tag').innerText()), 'listing shows "for sale" and the price');
  await A.getByRole('button', { name: /נמסר \/ נמכר/ }).click(); await A.locator('dialog').getByRole('button', { name: 'כן' }).click();
  await A.locator('.gone-box, .empty-art').first().waitFor({ timeout: 10000 }); ok(true, 'own listing can be taken down');

  // ---- welcome guide (viewing only; never marks the account as done) ----
  await A.goto(BASE + '#/welcome?step=0'); await A.locator('.wiz.welcome').waitFor();
  let steps = 0;
  for (;;) {
    steps++; await A.waitForTimeout(500);
    const title = await A.locator('#wizTitle').innerText();
    await shot(A, `12-welcome-${steps}`);
    if (steps === 1) { await axe(A, 'welcome'); ok(await A.locator('[role=progressbar]').getAttribute('aria-valuemax') >= '6', 'welcome has a progress indicator'); }
    if (/זהו/.test(title) || steps > 10) break;
    const nextBtn = A.locator('#next');
    if (!(await nextBtn.count())) break;
    await nextBtn.click();
  }
  ok(steps >= 7, `welcome guide walks through ${steps} screens`);
  ok(await A.getByRole('button', { name: 'חזרה' }).count() === 1, 'welcome has Back');

  for (const [hash, name] of [['#/install?dev=ios&step=0', '13-install-ios'], ['#/install?dev=android&step=0', '13b-install-android'], ['#/notify', '14-notify'],
    ['#/notifications', '15-notifications'], ['#/feedback', '16-feedback'], ['#/how', '17-how'], ['#/me', '18-me']]) {
    await A.goto(BASE + hash); await A.waitForTimeout(900); await shot(A, name); await axe(A, name);
  }
  await A.goto(BASE + '#/notify'); await A.locator('.nt-line').waitFor();
  ok(!/פעילות/.test(await A.locator('.nt-line').innerText()), 'notifications not claimed as active without permission + subscription');
  await A.goto(BASE + '#/feedback'); await A.locator('.pick').first().waitFor();
  ok((await A.locator('.pick').first().boundingBox()).width > 250, 'report screen: choices are full width (no vertical letters)');

  // ---- responsive: several widths + big text ----
  const views = [[320, 640], [390, 844], [414, 896], [430, 932], [768, 1024], [1280, 800]];
  for (const [w, h] of views) {
    await A.setViewportSize({ width: w, height: h });
    for (const hash of ['#/home', '#/parking', '#/me', '#/feedback', '#/notify', '#/s/news', '#/welcome?step=1', '#/parking/new?step=0', '#/install', '#/install?dev=ios&step=0', '#/install?dev=ios&step=1', '#/install?dev=ios&step=2', '#/install?dev=ios&step=3', '#/install?dev=android&step=0', '#/install?dev=android&step=1', '#/install?dev=android&step=2', '#/install?dev=android&step=3', '#/how', '#/welcome?step=5']) {
      await A.goto(BASE + hash); await A.waitForTimeout(700);
      const bad = await layout(A);
      if (bad.length) ok(false, `layout ${w}px ${hash}: ${bad.join('; ')}`);
    }
    await A.goto(BASE + '#/home'); await A.waitForTimeout(800); await shot(A, `20-home-${w}`);
  }
  await A.setViewportSize({ width: 360, height: 740 });
  await A.evaluate(() => { document.documentElement.classList.add('big-text'); localStorage.setItem('mybuilding.bigText', '1'); });
  for (const hash of ['#/home', '#/parking', '#/me', '#/feedback', '#/parking/new?step=2', '#/s/give', '#/install', '#/install?dev=ios&step=0', '#/install?dev=ios&step=1', '#/install?dev=ios&step=2', '#/install?dev=ios&step=3', '#/install?dev=android&step=0', '#/install?dev=android&step=1', '#/install?dev=android&step=2', '#/install?dev=android&step=3', '#/how', '#/welcome?step=5']) {
    await A.goto(BASE + hash); await A.waitForTimeout(800);
    const bad = await layout(A); if (bad.length) ok(false, `layout big text ${hash}: ${bad.join('; ')}`);
  }
  await A.goto(BASE + '#/home'); await A.waitForTimeout(800); await shot(A, '21-home-bigtext');
  await A.goto(BASE + '#/me'); await A.waitForTimeout(800); await shot(A, '21b-me-bigtext');
  for (const [k, st] of [['ios', 1], ['ios', 2], ['android', 1], ['android', 2]]) { await A.goto(BASE + `#/install?dev=${k}&step=${st}`); await A.waitForTimeout(700); await shot(A, `22-install-${k}-${st}-bigtext`); }
  await A.evaluate(() => localStorage.setItem('mybuilding.bigText', '0'));
  ok(true, 'responsive pass finished (failures listed above, if any)');
  console.log('INFO  welcome shown automatically on login for:', Object.keys(welcomeShown).join(', ') || 'nobody (migration 009 not applied yet)');
} catch (e) { ok(false, 'walk-through crashed: ' + e.message); }
await browser.close(); server.close();
console.log(`\nV2 UI: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
