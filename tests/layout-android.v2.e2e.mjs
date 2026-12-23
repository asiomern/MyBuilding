// Android bug 2 (live v13, 2026-12-22): "the top of the app is cut off".
// Every screen, at scroll 0, in Android-like set-ups: Chrome tab; installed app drawn edge-to-edge under the
// status bar (env(safe-area-inset-top) > 0, Chrome on Android 15+ with viewport-fit=cover); Android text/page
// zoom 130% and 150% (Chrome follows the system font size by zooming the page = a narrower CSS viewport);
// a small phone. Nothing that carries meaning (headings, buttons, pictures, the bell, inputs) may start above
// the safe area, sit under another element, or be clipped by a parent. TEST project only, read-only.
// usage: node tests/layout-android.v2.e2e.mjs [siteDir=.preview] [label]
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync, mkdirSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = process.argv[2] || join(ROOT, '.preview'), LABEL = process.argv[3] || 'current';
const SHOTS = process.env.SHOTS;   // folder for screenshots (optional)
const acc = JSON.parse(readFileSync(join(ROOT, 'secrets/test-accounts.json'), 'utf8'));
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const srv = createServer(async (q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]); const f = p === '/' ? 'index.html' : p;
  try { const b = await readFile(join(DIR, f)); r.writeHead(200, { 'content-type': T[extname(f)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(0);
const BASE = `http://localhost:${srv.address().port}/`;
const UA = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

// name, css viewport, dpr, safe-area insets (CSS px), standalone
// LIVE look: the preview runs on TEST and shows a banner that itself absorbs the status bar; the live site has none
const LIVE_LOOK = [false, true];
const SETUPS = [
  ['chrome-tab 412', { width: 412, height: 780 }, 2.625, { top: 0, bottom: 0 }, false],
  ['app edge-to-edge 412', { width: 412, height: 915 }, 2.625, { top: 40, bottom: 24 }, true],
  ['app zoom130 (317)', { width: 317, height: 704 }, 3.41, { top: 31, bottom: 19 }, true],
  ['tab zoom150 (275)', { width: 275, height: 520 }, 3.94, { top: 0, bottom: 0 }, false],
  ['small 360x640 app', { width: 360, height: 640 }, 2, { top: 24, bottom: 16 }, true],
  ['iPhone-like 390 home-screen app', { width: 390, height: 844 }, 3, { top: 59, bottom: 34 }, true],
];
const SIGNED_OUT = ['#/login', '#/login?signup', '#/privacy', '#/terms', '#/accessibility'];
const SIGNED_IN = ['#/home', '#/parking', '#/parking/new', '#/parking/mine', '#/community', '#/board', '#/me', '#/notify',
  '#/notifications', '#/messages', '#/install', '#/how', '#/privacy', '#/terms', '#/accessibility', '#/feedback', '#/calendar', '#/welcome'];

const probe = (safeTop) => {
  const out = []; const vh = innerHeight;
  const sel = 'h1, h2, .btn, button, a.back-btn, input:not([type=hidden]), select, textarea, img, .ill-scene, .still, .art, .tile, .park-card, .topbar a, .topbar button, .wiz-text, .v2-bld, .consent-row, .seg, .tab';
  const name = (e) => (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '') || e.tagName;
  for (const e of document.querySelectorAll(sel)) {
    if (e.closest('.sr-only, .skip, [hidden], .toasts, .tabbar') && !e.matches('.tab')) continue;
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
    const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.top >= vh || r.bottom <= 0) continue;
    if (r.left > innerWidth || r.right < 0) continue;   // horizontal carousels off to the side
    const label = `${e.tagName.toLowerCase()} ${name(e)} "${(e.textContent || e.alt || '').trim().slice(0, 24)}"`;
    if (r.top < safeTop - 1) out.push(`under status bar/cut: ${label} top=${Math.round(r.top)} < ${safeTop}`);
    // clipped by an ancestor that hides overflow
    for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
      const s = getComputedStyle(a); if (s.overflowY === 'visible' && s.overflow === 'visible') continue;
      const ar = a.getBoundingClientRect(); if (r.top < ar.top - 2 && !e.matches('img, .ill-scene')) out.push(`clipped by ${name(a)}: ${label}`); break;
    }
    // covered: sample points inside the visible part of the element
    const y = Math.max(r.top, safeTop) + Math.min(10, (r.bottom - Math.max(r.top, safeTop)) / 2);
    if (y >= vh - 1) continue;
    for (const x of [r.left + r.width / 2, r.left + Math.min(12, r.width / 2), r.right - Math.min(12, r.width / 2)]) {
      const t = document.elementFromPoint(Math.min(Math.max(x, 1), innerWidth - 1), y);
      if (!t || t === e || e.contains(t) || t.contains(e)) continue;
      if (t.closest('.toasts')) continue;
      // only an overlay counts (fixed / sticky / absolute layer that is not part of the element's own card);
      // bottom bars over content lower down are normal: the page scrolls it into view above them
      let ov = null; for (let a = t; a && a !== document.body; a = a.parentElement) { const ps = getComputedStyle(a).position; if (ps === 'fixed' || ps === 'sticky' || ps === 'absolute') { ov = a; break; } }
      if (!ov || ov.contains(e) || ov.parentElement?.contains(e) && ov.closest('a, button, label') === e.closest('a, button, label') && ov.closest('a, button, label')) continue;
      if (ov.closest('.tabbar, .wiz-foot, .chat-form') && y > vh / 2) continue;
      if (getComputedStyle(e).pointerEvents === 'none' && e.matches('img, .ill-scene, .still, .art')) {
        // decorative picture: only a real overlay (not its own text/card) counts
        if (!t.closest('.topbar, .env-banner, .tabbar')) continue;
      }
      if (e.matches('img, .ill-scene, .still, .art, .tile, .park-card') && !t.closest('.topbar, .env-banner, .tabbar')) continue;
      out.push(`covered by ${name(t)}: ${label}`); break;
    }
  }
  if (document.scrollingElement.scrollWidth > innerWidth + 1) out.push(`page wider than screen: ${document.scrollingElement.scrollWidth} > ${innerWidth}`);
  return [...new Set(out)];
};

const b = await chromium.launch({ channel: 'msedge', headless: true });
let problems = 0, checks = 0;
for (const live of LIVE_LOOK) for (const [sname0, vp, dpr, inset, standalone] of SETUPS) {
  const sname = sname0 + (live ? ' LIVE-look' : '');
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: dpr, isMobile: true, hasTouch: true, userAgent: UA, locale: 'he-IL', serviceWorkers: 'block' });
  const pg = await ctx.newPage();
  if (live) await pg.addInitScript(() => { const clean = () => { const h = document.documentElement; if (h.classList.contains('env-test')) h.classList.remove('env-test'); document.querySelector('.env-banner')?.remove(); }; new MutationObserver(clean).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] }); });
  const cdp = await ctx.newCDPSession(pg);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: inset.top, topMax: inset.top, bottom: inset.bottom, bottomMax: inset.bottom, left: 0, leftMax: 0, right: 0, rightMax: 0 } });
  if (standalone) await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'display-mode', value: 'standalone' }] }).catch(() => {});
  const visit = async (h) => {
    await pg.goto(BASE + h.replace('?signup', '')); await pg.waitForTimeout(300);
    if (h.endsWith('?signup')) await pg.locator('[data-mode=signup], #toSignup, text=הרשמה').first().click().catch(() => {});
    await pg.waitForFunction(() => !document.querySelector('.main .muted:only-child') && document.querySelector('.main h1, .main h2, .wiz h1, .wiz h2'), null, { timeout: 15000 }).catch(() => {});
    await pg.waitForTimeout(900);
    await pg.evaluate(() => scrollTo(0, 0));
    const safeTop = await pg.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;top:env(safe-area-inset-top);height:0'; document.body.append(d); const t = d.getBoundingClientRect().top; d.remove(); return t; });
    const found = await pg.evaluate(probe, safeTop); checks++;
    if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await pg.screenshot({ path: join(SHOTS, `${LABEL}_${sname.replace(/\W+/g, '-')}_${h.replace(/\W+/g, '-')}.png`) }); }
    if (found.length) { problems += found.length; console.log(`✗ [${LABEL}] ${sname} ${h} (safe top ${safeTop}):\n    ` + found.slice(0, 8).join('\n    ')); }
  };
  for (const h of SIGNED_OUT) await visit(h);
  await pg.goto(BASE + '#/login'); await pg.waitForSelector('#authForm');
  await pg.fill('[name=email]', acc.users.admin.email); await pg.fill('[name=password]', acc.password); await pg.click('button[type=submit]');
  await pg.waitForFunction(() => !location.hash.startsWith('#/login'), null, { timeout: 20000 });
  await pg.evaluate(() => { const k = Object.keys(localStorage).find((x) => /auth-token$/.test(x)); localStorage.setItem('mybuilding.onboardedV2', JSON.parse(localStorage.getItem(k)).user.id); });
  for (const h of SIGNED_IN) await visit(h);
  // Back (Android back gesture / button): the previous screen must open at its top, not part-scrolled with
  // its heading and bell above the screen (v13: the browser restored a stale, clamped scroll position)
  if (!live) for (const [from, to, down] of [['#/home', '#/s/help', 900], ['#/me', '#/notify', 400], ['#/home', '#/parking', 300]]) {
    await pg.goto(BASE + from); await pg.waitForTimeout(1800); await pg.evaluate((n) => scrollTo(0, n), down);
    await pg.evaluate((h) => { location.hash = h; }, to); await pg.waitForTimeout(1800);
    await pg.goBack(); await pg.waitForTimeout(2500); checks++;
    const at = await pg.evaluate(() => ({ y: Math.round(scrollY), h: Math.round(document.querySelector('.main h1, .main h2')?.getBoundingClientRect().top ?? 0) }));
    if (at.y > 0 || at.h < 0) { problems++; console.log(`✗ [${LABEL}] ${sname} back ${to} → ${from}: opened scrolled ${at.y}px, heading top ${at.h}px (cut off)`); }
  }
  await ctx.close();
}
console.log(problems ? `✗ ${problems} layout problem(s) in ${checks} screen checks` : `✓ ${checks} screen checks: nothing cut off, covered or clipped at the top`);
await b.close(); srv.close(); process.exit(problems ? 1 : 0);
