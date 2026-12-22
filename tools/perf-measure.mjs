// Phone-like performance measurement (TEST accounts only): 4× CPU slowdown + a mid-range mobile network.
// Usage: node tools/perf-measure.mjs <baseUrl> [label]   e.g. the published preview, or a local .preview server.
// Measures, from navigation start: page structure visible, real parking count shown, parking picture shown /
// animated, service-card pictures shown; then an in-app move home → help (structure / picture) and back;
// counts requests and duplicate requests. Prints a JSON line (median of RUNS).
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BASE = process.argv[2], LABEL = process.argv[3] || BASE, RUNS = 3;
const acc = JSON.parse(readFileSync(join(ROOT, 'secrets/test-accounts.json'), 'utf8'));
const NET = { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 };

const PROBE = () => {
  window.__t = {}; const t0 = () => performance.now();
  const mark = (k) => { if (!(k in window.__t)) window.__t[k] = Math.round(t0()); };
  const vis = (el) => el && getComputedStyle(el).visibility !== 'hidden' && el.getBoundingClientRect().height > 0;
  const shown = (ill) => vis(ill) && [...ill.querySelectorAll('img')].some((i) => i.complete && i.naturalWidth > 0)
    && getComputedStyle(ill.querySelector('.ill-stage') || ill).opacity !== '0';
  const tick = () => {
    if (document.querySelector('.park-card')) mark('structure');
    if (/\d|אין/.test(document.querySelector('#parkCount')?.textContent || '')) mark('count');
    const pa = [...document.querySelectorAll('.park-art .ill')].find((e) => vis(e));
    if (pa && shown(pa)) mark('parkPic');
    if (pa?.classList.contains('ready')) mark('parkReady');
    const tiles = [...document.querySelectorAll('.tile .ill')];
    if (tiles.length === 3 && tiles.every(shown)) mark('tilesPic');
    if (location.hash.startsWith('#/s/help')) {
      if (document.querySelector('.brz, .empty-art, .v2-head')) mark('helpStructure');
      const h = document.querySelector('.view-s .ill'); if (h && shown(h)) mark('helpPic');
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  window.addEventListener('hashchange', () => mark('hash:' + location.hash.split('?')[0]));
};

const browser = await chromium.launch({ channel: 'msedge' });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'he-IL' });
const page = await ctx.newPage();
await page.goto(BASE + '#/login');
const cfgText = await page.evaluate(() => fetch('js/config.js').then((r) => r.text()));
if (cfgText.includes('vyldjgkmhjxfzfmfjzba') || !cfgText.includes('yvvvteisnyjqidjvhjpw')) { console.error('REFUSED: not the TEST project'); process.exit(1); }
await page.getByLabel('אימייל').fill(acc.users.noa.email); await page.getByLabel('סיסמה').fill(acc.password);
await page.locator('form').getByRole('button', { name: 'כניסה' }).click();
await page.locator('.park-card, .wiz.welcome').first().waitFor({ timeout: 30000 });
await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x)); localStorage.setItem('mybuilding.onboardedV2', JSON.parse(localStorage.getItem(k)).user.id); });
await page.addInitScript(PROBE);
const cdp = await ctx.newCDPSession(page);
await cdp.send('Network.enable');
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
await cdp.send('Network.emulateNetworkConditions', NET);

const reqs = []; page.on('request', (r) => reqs.push(r.url()));
async function once(cold) {
  if (cold) {
    await cdp.send('Network.clearBrowserCache');
    await page.evaluate(async () => { for (const r of await navigator.serviceWorker?.getRegistrations?.() || []) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); });
  }
  reqs.length = 0;
  await page.goto(BASE + '?run=' + Date.now() + '#/home', { waitUntil: 'commit' });   // a real document load (not a hash change)
  await page.waitForFunction(() => window.__t?.count && window.__t?.tilesPic, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const load = await page.evaluate(() => window.__t);
  const n = reqs.length, dup = reqs.length - new Set(reqs).size;
  const dupList = [...new Set(reqs.filter((u, i) => reqs.indexOf(u) !== i))].map((u) => u.replace(/^https?:\/\/[^/]+/, '').slice(0, 80));
  // in-app move home → help
  const s = await page.evaluate(() => performance.now());
  await page.locator('a.tile.help').click();
  await page.waitForFunction(() => window.__t?.helpStructure && window.__t?.helpPic, null, { timeout: 30000 }).catch(() => {});
  const nav = await page.evaluate((s) => ({ helpStructure: window.__t.helpStructure - s, helpPic: window.__t.helpPic - s }), s);
  return { ...load, ...Object.fromEntries(Object.entries(nav).map(([k, v]) => [k, Math.round(v)])), requests: n, duplicates: dup, dupList };
}
const med = (arr, k) => { const v = arr.map((x) => x[k]).filter((x) => typeof x === 'number').sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
const out = { label: LABEL };
for (const cold of [true, false]) {
  const runs = []; for (let i = 0; i < RUNS; i++) runs.push(await once(cold));
  const keys = ['structure', 'count', 'parkPic', 'parkReady', 'tilesPic', 'helpStructure', 'helpPic', 'requests', 'duplicates'];
  out[cold ? 'cold' : 'warm'] = Object.fromEntries(keys.map((k) => [k, med(runs, k)]));
  out[cold ? 'coldDup' : 'warmDup'] = runs[0].dupList;
}
// moving between screens (cache warm): time from the tap to the screen's structure, and to its real data
const NAV = [['#/parking', '.v2-head, .brz-head, h1', '.brz, .empty-art'], ['#/home', '.park-card', '#parkCount b, .park-card.none:not(.loading)'],
  ['#/s/help', 'h1', '.brz, .empty-art'], ['#/home', '.park-card', '#parkCount b, .park-card.none:not(.loading)'], ['#/me', '.menu', '.menu'], ['#/profile', '#memberForm', '#memberForm'],
  ['#/notifications', '#nf', '#nf #list > *'], ['#/how', '.how-big', '.how-big'], ['#/parking/mine', '#pm', '#pm .empty-art, #pm .btn, #pm .card'], ['#/parking/new', '.wiz', '.wiz'], ['#/home', '.park-card', '#parkCount b, .park-card.none:not(.loading)']];
const navRuns = [];
for (let run = 0; run < 2; run++) {
  await page.goto(BASE + '?nav=' + Date.now() + '#/home'); await page.locator('.park-card:not(.loading)').waitFor({ timeout: 30000 }); await page.waitForTimeout(2500);
  const r = {};
  for (const [hash, structure, data] of NAV) {
    const t = await page.evaluate(async ([hash, structure, data]) => {
      const t0 = performance.now(); location.hash = hash; let ts = null, td = null;
      while (performance.now() - t0 < 15000 && (ts === null || td === null)) {
        await new Promise((res) => requestAnimationFrame(res));
        if (ts === null && document.querySelector(structure)) ts = performance.now() - t0;
        if (td === null && document.querySelector(data)) td = performance.now() - t0;
      }
      return [Math.round(ts), Math.round(td)];
    }, [hash, structure, data]);
    r[hash + (r[hash] ? '·again' : '')] = t;
    await page.waitForTimeout(400);
  }
  navRuns.push(r);
}
out.nav = Object.fromEntries(Object.keys(navRuns[0]).map((k) => [k, navRuns.map((x) => x[k]).sort((a, b) => a[1] - b[1])[0]]));
// back from the background (simulated visibility change after the app was hidden): time until the home screen re-read its real data
await page.goto(BASE + '?bg=' + Date.now() + '#/home'); await page.locator('.park-card:not(.loading)').waitFor({ timeout: 30000 }); await page.waitForTimeout(1500);
out.resume = await page.evaluate(async () => {
  const setVis = (v) => { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); };
  setVis('hidden');
  const realNow = Date.now; Date.now = () => realNow() + 60000;   // as if a minute passed in the background
  const before = performance.getEntriesByType('resource').filter((e) => e.name.includes('parking_offers')).length;
  const t0 = performance.now(); setVis('visible'); Date.now = realNow;
  while (performance.now() - t0 < 15000) { await new Promise((r) => setTimeout(r, 20)); if (performance.getEntriesByType('resource').filter((e) => e.name.includes('parking_offers')).length > before) return { refreshedAfterMs: Math.round(performance.now() - t0), screenStayed: !!document.querySelector('.park-card:not(.loading)') }; }
  return { refreshedAfterMs: null, screenStayed: !!document.querySelector('.park-card:not(.loading)') };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
