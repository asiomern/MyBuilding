// V2 text layout audit (TEST project only, served from .preview): every screen, both roles, 5 widths,
// the app's big-text mode and the phone's system text size (simulated as a larger root font).
// Flags: a word split across two lines, text cut off (ellipsis / overflow hidden), text sticking out of its
// box or the screen, a button label on more lines than it has words. Prints a summary; exits 1 on findings.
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
  try { res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' }).end(await readFile(f)); } catch { res.writeHead(404).end(); }
}).listen(0);
const BASE = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const IOS_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';

const audit = (page) => page.evaluate(() => {
  const out = [], seen = new Set();
  const add = (kind, el, txt) => { const k = kind + '|' + txt; if (!seen.has(k)) { seen.add(k); out.push(`${kind}: "${txt}"`); } };
  const visible = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !el.closest('.sr-only, [aria-hidden="true"] .sr-only, #boot, .skip'); };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) {
    const el = n.parentElement; if (!el || !n.textContent.trim() || !visible(el) || el.closest('script,style,.toast')) continue;
    const lh = parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.3;
    // 1. a word split over two lines
    const re = /\S{2,}/g; let m;
    while ((m = re.exec(n.textContent))) {
      const rg = document.createRange(); rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length);
      const tops = [...rg.getClientRects()].filter((r) => r.width > 0.5).map((r) => r.top);
      if (tops.length > 1 && Math.max(...tops) - Math.min(...tops) > lh * 0.5) add('word split', el, m[0]);
    }
  }
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el) || el.closest('#boot, .sr-only, .skip, .ph-run')) continue;   // .ph-run: the gliding placeholder is wider than its window on purpose (clipped)
    const own = [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim().length > 1); if (!own) continue;
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(), tx = el.textContent.trim().replace(/\s+/g, ' ').slice(0, 30);
    // 2. cut off
    if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1 && !el.matches('.mk-url')) add('cut off (…)', el, tx);
    if ((cs.overflowX !== 'visible' || cs.overflowY !== 'visible') && cs.textOverflow !== 'ellipsis' && !el.matches('.mk-url') && (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2)) add('clipped', el, tx);
    if (+cs.webkitLineClamp > 0 && el.scrollHeight > el.clientHeight + 2) add('clamped', el, tx);
    // 3. out of the screen / out of its button or card
    if (cs.position !== 'fixed' && (r.right > innerWidth + 1 || r.left < -1)) add('off screen', el, tx);
    const box = el.closest('.btn, button, .tile, .pick, .card, .chip, .count-pill');
    if (box && box !== el) { const b = box.getBoundingClientRect(); if (r.right > b.right + 2 || r.left < b.left - 2) add('sticks out of its box', el, tx); }
    // 4. a short button label broken on more lines than it has words (e.g. "סימון הכול" on 3 lines)
    if (el.closest('button, .btn') && el.textContent.trim().length < 40) {
      const words = (el.innerText || el.textContent).trim().split(/\s+/).length, rg = document.createRange(); rg.selectNodeContents(el);
      const tops = [...rg.getClientRects()].filter((q) => q.width > 0.5 && q.height > 4).map((q) => q.top).sort((x, y) => x - y);
      const lh2 = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3; let lines = 0, last = -1e9;
      for (const t of tops) if (t - last > lh2 * 0.5) { lines++; last = t; }
      if (lines > Math.max(words, 1)) add('button label over-wrapped', el, tx);
    }
  }
  // 5. placeholder that does not fit its field (unless the app shows it in full another way: .ph-run / .ph-full)
  const cv = document.createElement('canvas').getContext('2d');
  for (const el of document.querySelectorAll('input[placeholder]')) {
    if (!visible(el) || el.value || !el.placeholder) continue;
    const cs = getComputedStyle(el); cv.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const avail = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const handled = el.parentElement?.querySelector('.ph-run, .ph-full') || el.closest('.ph-wrap')?.querySelector('.ph-run, .ph-full');
    if (cv.measureText(el.placeholder).width > avail + 1 && !handled) add('placeholder cut off', el, el.placeholder);
  }
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`page scrolls sideways (${document.documentElement.scrollWidth}>${innerWidth})`);
  return out;
});

async function signedIn(key, ua) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'he-IL', userAgent: ua });
  const page = await ctx.newPage();
  await page.goto(BASE + '#/login');
  await page.getByLabel('אימייל').fill(acc.users[key].email); await page.getByLabel('סיסמה').fill(acc.password);
  await page.locator('form').getByRole('button', { name: 'כניסה' }).click();
  await page.locator('.park-card, .wiz.welcome, .tour').first().waitFor({ timeout: 20000 });
  await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x)); localStorage.setItem('mybuilding.onboardedV2', JSON.parse(localStorage.getItem(k)).user.id); });
  return page;
}
const links = async (page, hash, sel) => { await page.goto(BASE + hash); await page.waitForTimeout(1200); return page.$$eval(sel, (as) => [...new Set(as.map((a) => a.getAttribute('href')))].slice(0, 2)); };

const STATIC = ['#/home', '#/parking', '#/parking/mine', '#/me', '#/profile', '#/notifications', '#/notify', '#/how', '#/feedback', '#/privacy', '#/terms', '#/accessibility', '#/messages',
  '#/s/help', '#/s/give', '#/s/news', '#/install',
  ...[0, 1, 2, 3].flatMap((s) => [`#/install?dev=ios&step=${s}`, `#/install?dev=android&step=${s}`]), '#/install?dev=desktop&step=0', '#/install?dev=desktop&step=1',
  ...[0, 1, 2, 3, 4, 5, 6].map((s) => `#/welcome?step=${s}`),
  ...[0, 1, 2, 3].map((s) => `#/parking/new?step=${s}`),
  ...[0, 1, 2, 3].flatMap((s) => [`#/s/help/new?step=${s}`, `#/s/give/new?step=${s}`])];
const findings = new Map();   // "screen | problem" → [contexts]
const note = (ctx, hash, list) => { for (const p of list) { const k = `${hash.replace(/[0-9a-f-]{36}/, ':id')}  →  ${p}`; if (!findings.has(k)) findings.set(k, []); findings.get(k).push(ctx); } };

for (const [who, ua, os] of [['admin', IOS_UA, 'iPhone'], ['noa', ANDROID_UA, 'Android']]) {
  const page = await signedIn(who, ua);
  const dyn = [...await links(page, '#/s/news', 'a[href^="#/post/"]'), ...await links(page, '#/s/help', 'a[href^="#/post/"]'), ...await links(page, '#/s/give', 'a[href^="#/post/"]'),
    ...await links(page, '#/messages', 'a[href^="#/messages/"]'), ...(who === 'admin' ? ['#/s/news/new?step=0', '#/s/news/new?step=1', '#/admin'] : [])];
  const screens = [...STATIC, ...dyn];
  const modes = [[320, ''], [360, ''], [390, ''], [414, ''], [430, ''], [360, 'big'], [390, 'os']];
  for (const [w, mode] of modes) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.evaluate((m) => {
      document.documentElement.classList.toggle('big-text', m === 'big'); localStorage.setItem('mybuilding.bigText', m === 'big' ? '1' : '0');
      localStorage.setItem('audit.os', m === 'os' ? '1' : '0');
    }, mode);
    for (const hash of screens) {
      await page.goto(BASE + hash); await page.waitForTimeout(650);
      await page.evaluate(() => { if (localStorage.getItem('audit.os') === '1') document.documentElement.style.fontSize = '130%'; });
      await page.waitForTimeout(150);
      note(`${os} ${w}px${mode ? ' ' + (mode === 'big' ? 'big-text' : 'system text 130%') : ''}`, hash, await audit(page));
    }
  }
  await page.context().close();
}
// signed out: login / signup / reset
{
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, locale: 'he-IL' });
  const page = await ctx.newPage();
  for (const w of [320, 390]) for (const hash of ['#/login', '#/login?mode=signup', '#/login?mode=forgot', '#/privacy', '#/terms', '#/accessibility']) {
    await page.setViewportSize({ width: w, height: 700 }); await page.goto(BASE + hash); await page.reload(); await page.locator(/privacy|terms|accessibility/.test(hash) ? '.pv-sec' : '#authForm').first().waitFor();
    note(`${w}px`, hash, await audit(page));
  }
  await ctx.close();
}
await browser.close(); server.close();
for (const [k, v] of findings) console.log(`FIND  ${k}   [${v.length}× e.g. ${v.slice(0, 3).join(', ')}]`);
console.log(`\ntext audit: ${findings.size} distinct findings`);
process.exit(findings.size ? 1 : 0);
