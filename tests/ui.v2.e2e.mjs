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
  const u = new URL(req.url, 'http://x'), p = decodeURIComponent(u.pathname), f = join(SITE, p === '/' ? 'index.html' : p);
  if (u.searchParams.get('delay')) await new Promise((res) => setTimeout(res, +u.searchParams.get('delay')));   // tests: a slow file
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
    if (el.closest('.sr-only')) continue;   // screen-reader-only text is visually hidden on purpose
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
  // the bell is part of the top of the screen: it scrolls with the page and never floats over cards or text
  const overlapsWhileScrolling = await A.evaluate(async () => {
    const hits = [];
    for (const y of [120, 300, 600]) {
      scrollTo(0, y); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const b = document.querySelector('.bell').getBoundingClientRect(); if (b.bottom <= 0) continue;
      for (const el of document.querySelectorAll('#main .park-card, #main .tile, #main h1, #main p, #main .btn')) {
        const r = el.getBoundingClientRect(); if (r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top && el.offsetParent) hits.push(el.className || el.tagName);
      }
    }
    scrollTo(0, 0); return hits;
  });
  ok(!overlapsWhileScrolling.length, `bell never covers cards, text or buttons while scrolling${overlapsWhileScrolling.length ? ': ' + overlapsWhileScrolling.slice(0, 3).join(', ') : ''}`);
  await A.waitForTimeout(200);
  const bell2 = await A.locator('.bell').boundingBox();
  ok(Math.abs(bell2.y - bell.y) < 2, 'bell back in its place at the top');
  await A.evaluate(() => scrollTo(0, 0));
  const font = await A.evaluate(() => getComputedStyle(document.body).fontFamily);
  ok(font.includes('Rubik'), `Rubik font (${font.split(',')[0]})`);
  await A.waitForTimeout(1600); await shot(A, '01-home'); await axe(A, 'home');
  // owner's illustrations: all load; the parking picture matches the real count (01 has a baked check: only when free)
  const ill = await A.evaluate(async () => {
    const files = ['01-parking-available', '02-offer-parking', '03-find-parking', '04-neighbor-help', '05-give-sell', '06-building-announcements', '07-notifications', '08-calendar', '09-clock', '10-install-app', '11-building-welcome', '12-success', '13-report-problem', '14-parking-neutral'];
    const okAll = (await Promise.all(files.flatMap((f) => [480, 800].map((w) => fetch(`assets/illustrations/${f}-${w}.webp`).then((r) => r.ok && r.headers.get('content-type')?.includes('webp')))))).every(Boolean);
    const vis = (sel) => { const e = document.querySelector(sel); return !!e && getComputedStyle(e).display !== 'none' && e.querySelector('img')?.naturalWidth > 0; };
    const noneNow = /אין/.test(document.querySelector('#parkCount').textContent);
    const checkOnlyWhenFree = (noneNow ? !!document.querySelector('.pa-no .sc-find .p-magnifier') && !document.querySelector('.pa-yes') : !!document.querySelector('.pa-yes .sc-parkFree .p-check') && !document.querySelector('.pa-no')) && !document.querySelector('.pa-no .p-check');   // only the truthful picture is even fetched
    const none = /אין/.test(document.querySelector('#parkCount').textContent);
    const tilesLoaded = [...document.querySelectorAll('.tile .ill img')].every((i) => i.naturalWidth > 0);
    const noFocus = [...document.querySelectorAll('.ill')].every((e) => e.getAttribute('aria-hidden') === 'true' && getComputedStyle(e.querySelector('img')).pointerEvents === 'none');
    return { okAll, none, yes: vis('.pa-yes'), no: vis('.pa-no'), tilesLoaded, noFocus, checkOnlyWhenFree };
  });
  ok(ill.okAll, 'all 14 complete illustrations (480 + 800) are served as WebP');
  ok(ill.checkOnlyWhenFree, 'layered parking: only the truthful picture is fetched – ✓ only in the free-now scene, the search scene has the magnifier and no ✓');
  ok(ill.none ? (ill.no && !ill.yes) : (ill.yes && !ill.no), `parking picture is truthful (${ill.none ? 'none free → search picture' : 'free now → picture with check'})`);
  ok(ill.tilesLoaded && ill.noFocus, 'service-card pictures loaded, decorative (aria-hidden, not tappable)');
  ok(await A.evaluate(() => !document.querySelector('.bell img') && /\d|9\+/.test(document.querySelector('.bell .badge')?.textContent || '0')), 'header bell is the real icon with the live count (no picture with a baked dot)');
  await A.emulateMedia({ reducedMotion: 'reduce' }); await A.goto(BASE + '#/s/give'); await A.waitForTimeout(700);
  ok(await A.evaluate(() => [...document.querySelectorAll('.ill-stage')].every((e) => getComputedStyle(e).animationName === 'none')), 'reduced motion: illustrations do not move');
  // layered scenes (pack2): every scene builds from its parts, plays once, final pose under reduced motion, falls back on a broken part
  const sceneBox = (opts = '') => A.evaluate(async (opts) => {
    const { illus } = await import('./js/views/illus.js');
    window.__routeAt = performance.now();   // as if the screen just opened
    const box = document.createElement('div'); box.id = 'sceneTest'; box.style.cssText = 'position:fixed;inset:0;z-index:99;background:#fff;display:flex;flex-wrap:wrap';
    box.innerHTML = ['parking', 'offer', 'find', 'clock', 'bell', 'news', 'success', 'install'].map((k) => `<div style="width:160px">${illus(k, opts).s}</div>`).join('');
    document.body.append(box);
  }, opts);
  const sceneState = () => A.evaluate(() => [...document.querySelectorAll('#sceneTest .ill-scene')].map((e) => ({ k: [...e.classList].find((c) => c.startsWith('sc-')), ready: e.classList.contains('ready'), failed: e.classList.contains('ill-failed'),
    parts: e.querySelectorAll('.ill-part').length, loaded: [...e.querySelectorAll('.ill-pimg')].every((i) => i.naturalWidth > 0), anim: [...e.querySelectorAll('.ill-part')].map((p) => getComputedStyle(p).animationName),
    dot: !!e.querySelector('.p-dot, [class*=notification]'), layers: e.classList.contains('mode-layers'), w: e.getBoundingClientRect().width, h: e.getBoundingClientRect().height,
    transient: [...e.querySelectorAll('.p-confetti, .sc-bell .p-waves, .sc-install .p-arrow')].map((p) => getComputedStyle(p).opacity) })));
  await A.emulateMedia({ reducedMotion: 'no-preference' }); await sceneBox(); await A.waitForFunction(() => document.querySelectorAll('#sceneTest .ill-scene.ready').length === 8, null, { timeout: 8000 }).catch(() => {});
  let sc = await sceneState();
  ok(sc.length === 8 && sc.every((x) => x.ready && x.loaded && x.parts >= 3 && x.h > 60), `8 layered scenes: all parts ready → the layered picture (${sc.map((x) => x.k + ':' + x.parts).join(' ')})`);
  ok(sc.every((x) => x.layers && x.anim.some((a) => a !== 'none')), 'every scene moves its parts on entry (once, after loading)');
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
  const fb = await A.evaluate(() => [...document.querySelectorAll('#sceneTest .ill-scene')].map((e) => e.classList.contains('mode-flat')
    && e.querySelector('img.ill-flat')?.naturalWidth > 0 && getComputedStyle(e.querySelector('.ill-flat')).opacity === '1' && getComputedStyle(e.querySelector('.ill-layers')).visibility === 'hidden'));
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
  await V.goto(BASE + '#/parking?id=' + target[0]); await V.locator(`[data-take="${target[0]}"]`).waitFor();
  let takeCalls = 0; V.on('request', (q) => { if (/\/rpc\/.*(reserve|take|book)/i.test(q.url())) takeCalls++; });
  await V.locator(`[data-take="${target[0]}"]`).dblclick();   // an excited double tap
  await V.getByRole('heading', { name: 'החניה שלך!' }).waitFor({ timeout: 10000 }); ok(true, 'Avi takes it in one tap');
  ok(takeCalls === 1, `a quick double tap sends the request once (${takeCalls})`);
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

  const openFullV9 = async (hash, sel) => { await A.goto(BASE + '?o=' + Date.now() + hash); await A.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 10000 }).catch(() => {}); await A.locator(sel).first().waitFor({ timeout: 10000 }).catch(() => {}); };
  // ---- v9: start screen, instant structure, truthful loading, errors, retired screens, touch, comfort ----
  await A.setViewportSize({ width: 414, height: 896 });
  await A.route('**/rest/v1/**', async (r) => { await new Promise((res) => setTimeout(res, 1200)); r.continue().catch(() => {}); });   // slow server → the start screen stays long enough to photograph
  await A.goto(BASE + '?loader=' + Date.now() + '#/home', { waitUntil: 'domcontentloaded' }); await A.waitForTimeout(500); await shot(A, '00-start-screen');
  await A.unroute('**/rest/v1/**'); await A.locator('.park-card').waitFor({ timeout: 15000 });
  await A.emulateMedia({ colorScheme: 'light' });
  await A.goto(BASE + '?fresh=' + Date.now() + '#/home');
  ok(await A.evaluate(() => { const b = document.getElementById('boot'); if (!b) return true; const r = b.querySelector('.bx').getBoundingClientRect(); return Math.abs((r.left + r.right) / 2 - innerWidth / 2) < 3; }), 'start screen content is centred');
  await A.locator('.park-card').waitFor(); await A.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 8000 }).catch(() => {});
  ok(!(await A.locator('#boot').count()), 'start screen leaves as soon as the first screen is drawn');
  ok(await A.evaluate(() => ['html', '.tile', '.btn', '.tab', 'body'].every((sel) => { const e = document.querySelector(sel); return !e || getComputedStyle(e).touchAction === 'manipulation'; })), 'double-tap zoom off (touch-action: manipulation on page, cards, buttons, tabs)');
  ok(await A.evaluate(() => !/user-scalable=no|maximum-scale=1/.test(document.querySelector('meta[name=viewport]').content)), 'pinch-zoom still allowed (viewport not locked)');
  await A.locator('.v2-hello h1').tap(); await A.locator('.v2-hello h1').tap();
  ok(await A.evaluate(() => (window.visualViewport?.scale || 1) === 1), 'two quick taps do not zoom the page');
  ok(await A.evaluate(() => [...document.querySelectorAll('.tile')].every((t) => t.tagName === 'A' && t.getAttribute('href') && !t.querySelector('.tile-go, .go-chev') && t.textContent.trim().length > 4)), 'home cards: whole card is the link, no arrow circle, readable name');
  // the parking count is never shown before the server answers
  await A.route('**/rest/v1/parking_offers*', async (r) => { await new Promise((res) => setTimeout(res, 1800)); r.continue().catch(() => {}); });
  await A.goto(BASE + '?slow=' + Date.now() + '#/home'); await A.locator('.park-card').waitFor(); await A.waitForTimeout(400);
  const wait = await A.evaluate(() => ({ loading: document.querySelector('.park-card').classList.contains('loading'), digits: /\d/.test(document.querySelector('#parkCount').textContent),
    actions: document.querySelectorAll('#parkActions a, #parkActions button').length, skel: document.querySelectorAll('.park-card .skel').length, tiles: document.querySelectorAll('.tile').length,
    title: !!document.querySelector('.v2-hello h1')?.textContent.trim(), neutral: !!document.querySelector('.pa-wait .ill-neutral') }));
  ok(wait.loading && !wait.digits && !wait.actions && wait.skel >= 3 && wait.neutral, 'while checking parking: skeleton + neutral picture, no number, no actions (nothing guessed)');
  ok(wait.tiles === 3 && wait.title, 'the rest of the home screen is there at once (greeting, service cards)');
  await A.locator('#parkCount').filter({ hasText: /\d|אין/ }).waitFor({ timeout: 10000 });
  ok(await A.locator('#parkActions a').count() > 0, 'the real answer arrives → count and actions');
  await A.unroute('**/rest/v1/parking_offers*');
  // a failed request → a clear message and "try again"
  await A.route('**/rest/v1/parking_offers*', (r) => r.abort());
  await A.goto(BASE + '?fail=' + Date.now() + '#/home'); await A.locator('#parkRetry').waitFor({ timeout: 10000 }).catch(() => {});
  ok(await A.evaluate(() => document.querySelector('.park-card').classList.contains('failed') && /לא הצלחנו/.test(document.querySelector('#parkCount').textContent) && !/\d/.test(document.querySelector('#parkCount').textContent)), 'parking request fails → clear message, no number');
  await A.unroute('**/rest/v1/parking_offers*');
  await A.locator('#parkRetry').click(); await A.locator('#parkCount').filter({ hasText: /\d|אין/ }).waitFor({ timeout: 10000 }).catch(() => {});
  ok(await A.evaluate(() => !document.querySelector('.park-card').classList.contains('failed') && document.querySelectorAll('#parkActions a').length > 0), '"try again" loads the real answer');
  // pictures: late animation layers → the approved still picture stays, nothing moves after the screen is in use
  const lateScene = () => A.evaluate(async () => {
    const { illus } = await import('./js/views/illus.js');
    window.__routeAt = performance.now();
    const box = document.createElement('div'); box.id = 'lateTest'; box.style.cssText = 'position:fixed;inset:0;z-index:99;background:#fff';
    box.innerHTML = `<div style="width:200px">${illus('parking').s.replace(/(scenes\/parkFree\/[\w-]+-\d+\.webp)/g, '$1?delay=2500&x=' + Date.now())}</div>`;
    document.body.append(box);
  });
  await lateScene(); await A.waitForTimeout(900);
  const lateArt = await A.evaluate(() => { const e = document.querySelector('#lateTest .ill-scene'); return { flat: e.classList.contains('mode-flat'), shown: getComputedStyle(e.querySelector('.ill-flat')).opacity === '1' }; });
  ok(lateArt.flat && lateArt.shown, 'animation layers late → the complete still picture is shown at once (no waiting, no late animation)');
  await A.waitForFunction(() => [...document.querySelectorAll('#lateTest .ill-pimg')].every((i) => i.complete), null, { timeout: 12000 }).catch(() => {}); await A.waitForTimeout(300);
  ok(await A.evaluate(() => { const e = document.querySelector('#lateTest .ill-scene'); return e.classList.contains('mode-flat') && !e.classList.contains('mode-layers') && [...e.querySelectorAll('.ill-pimg')].every((i) => i.complete); }), 'when the late layers arrive, the picture does not swap or replay');
  await A.evaluate(() => document.getElementById('lateTest').remove());
  // keyboard open → the bottom bar steps aside (never covers the field or its button)
  await openFullV9('#/feedback', 'textarea');
  await A.locator('textarea').first().focus(); await A.waitForTimeout(150);
  const kb = await A.evaluate(() => getComputedStyle(document.querySelector('.tabbar')).display);
  await A.locator('textarea').first().blur(); await A.waitForTimeout(150);
  ok(kb === 'none' && await A.evaluate(() => getComputedStyle(document.querySelector('.tabbar')).display) !== 'none', 'typing: the bottom bar hides while the keyboard is up and returns after');
  // back from the background: the screen re-reads its real data in place (no redraw)
  await openFullV9('#/home', '.park-card:not(.loading)'); await A.waitForTimeout(800);
  const resumed = await A.evaluate(async () => {
    const setVis = (v) => { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); };
    const card = document.querySelector('.park-card'); setVis('hidden'); const real = Date.now; Date.now = () => real() + 60000;
    const n0 = performance.getEntriesByType('resource').filter((e) => e.name.includes('parking_offers')).length; setVis('visible'); Date.now = real;
    for (let i = 0; i < 100; i++) { await new Promise((r) => setTimeout(r, 50)); if (performance.getEntriesByType('resource').filter((e) => e.name.includes('parking_offers')).length > n0) break; }
    await new Promise((r) => setTimeout(r, 300));
    return { refreshed: performance.getEntriesByType('resource').filter((e) => e.name.includes('parking_offers')).length > n0, same: document.querySelector('.park-card') === card };
  });
  ok(resumed.refreshed && resumed.same, 'back from the background: real parking data re-read, same screen (no reload, no replayed animation)');
  // old / frozen screens: every way in lands on a live V2 screen
  for (const [from, to] of [['#/community', '#/home'], ['#/board', '#/s/news'], ['#/tour', '#/welcome'], ['#/polls', '#/home'], ['#/pros', '#/home'], ['#/group-buys', '#/home'], ['#/calendar', '#/home'], ['#/committee', '#/home'], ['#/search', '#/home'], ['#/new', '#/home'], ['#/issues', '#/s/news'], ['#/polls?add=1', '#/home']]) {
    await A.goto(BASE + from); await A.waitForFunction((f) => location.hash !== f && !document.getElementById('boot'), from, { timeout: 8000 }).catch(() => {}); await A.waitForTimeout(300);
    const h = await A.evaluate(() => location.hash);
    ok(h.startsWith(to) && !(await A.locator('.view-community, .view-polls, .view-pros, .view-board, .view-tour, .view-calendar, .view-committee, .view-group-buys, .view-search, .view-issues, .view-new').count()), `old address ${from} → ${h.split('?')[0]}`);
  }
  const openFull = async (hash, sel) => { await A.goto(BASE + hash); await A.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 10000 }).catch(() => {}); await A.locator(sel).first().waitFor({ timeout: 10000 }).catch(() => {}); await A.waitForTimeout(300); };
  await openFull('#/profile', '#memberForm'); await shot(A, '23-profile'); await axe(A, 'my details');
  const prof = await A.evaluate(() => ({ tour: !!document.querySelector('a[href="#/tour"]'), back: !!document.querySelector('.back-btn[href="#/me"]'), polls: /סקרים|רכישות קבוצתיות/.test(document.body.innerText), dupBig: !!document.querySelector('#bigText') }));
  ok(!prof.tour && prof.back && !prof.polls && !prof.dupBig, `${JSON.stringify(prof)} "הפרטים שלי": back to "האזור שלי", no old guide, no polls/group-buys text, no duplicate settings`);
  await openFull('#/messages', '.back'); await shot(A, '24-messages');
  ok(await A.evaluate(() => !document.querySelector('a[href="#/community"]') && !/קהילה/.test(document.querySelector('.back')?.textContent || '')), 'private messages: no "קהילה" link to the old community screen');
  // the bottom bar never covers the end of a screen
  for (const hash of ['#/home', '#/me', '#/notify', '#/how', '#/profile']) {
    await A.goto(BASE + hash); await A.waitForTimeout(600); await A.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await A.waitForTimeout(400);
    const cover = await A.evaluate(() => { const bar = document.querySelector('.tabbar')?.getBoundingClientRect(); if (!bar || !bar.height) return null;
      const els = [...document.querySelectorAll('#main a, #main button, #main p, #main h2, #main li')].filter((e) => e.offsetParent && e.getBoundingClientRect().height);
      const last = els.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0]; return last ? last.getBoundingClientRect().bottom - bar.top : null; });
    ok(cover === null || cover <= 1, `${hash}: the end of the screen is above the bottom bar (${cover === null ? 'no bar' : Math.round(cover) + 'px'})`);
  }
  // offline after a visit: the app still opens (cached shell) and says what is going on
  await A.goto(BASE + '#/home'); await A.locator('#parkCount').filter({ hasText: /\d|אין/ }).waitFor({ timeout: 10000 }); await A.waitForTimeout(1500);
  if (await A.evaluate(() => !!navigator.serviceWorker?.controller)) {
    await A.context().setOffline(true);
    await A.reload().catch(() => {}); await A.waitForTimeout(4000);
    await A.waitForFunction(() => /אין חיבור|לא הצלחנו|לנסות שוב/.test(document.body.innerText), null, { timeout: 12000 }).catch(() => {});
    const off = await A.evaluate(() => ({ shell: !!document.querySelector('#main'), msg: /אין חיבור|לא הצלחנו|לנסות שוב/.test(document.body.innerText), home: !!document.querySelector('.park-card.failed #parkRetry') }));
    console.log('INFO  offline result:', off.home ? 'home opened from cache, parking card says it could not check + "try again"' : 'start screen says there is no connection + "try again"');
    ok(off.shell && off.msg, 'offline: the app opens from its cache and says it cannot reach the server (with "try again")');
    await A.context().setOffline(false); await A.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 15000 }).catch(() => {});
    ok(!(await A.locator('#boot').count()), 'back online → the app starts by itself');
  } else ok(true, 'offline: skipped (no service worker on this test origin)');
  await A.goto(BASE + '#/home'); await A.locator('.park-card').waitFor();
  await A.setViewportSize({ width: 390, height: 844 });

  // ---- responsive: several widths + big text ----
  const views = [[320, 640], [390, 844], [414, 896], [430, 932], [768, 1024], [1280, 800]];
  for (const [w, h] of views) {
    await A.setViewportSize({ width: w, height: h });
    for (const hash of ['#/home', '#/parking', '#/me', '#/profile', '#/notifications', '#/parking/mine', '#/s/help', '#/s/give', '#/feedback', '#/notify', '#/s/news', '#/welcome?step=1', '#/parking/new?step=0', '#/install', '#/install?dev=ios&step=0', '#/install?dev=ios&step=1', '#/install?dev=ios&step=2', '#/install?dev=ios&step=3', '#/install?dev=android&step=0', '#/install?dev=android&step=1', '#/install?dev=android&step=2', '#/install?dev=android&step=3', '#/how', '#/welcome?step=5']) {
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
