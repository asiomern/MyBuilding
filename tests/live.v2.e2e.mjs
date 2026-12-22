// V2 parking against the TEST project (real Supabase, fictional accounts): reserve, double-booking race,
// release, and live sync between two residents' screens. Cleans up the offers it creates.
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './test-target.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const acc = JSON.parse(readFileSync(join(ROOT, 'secrets/test-accounts.json'), 'utf8'));
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const client = async (key) => {
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email: acc.users[key].email, password: acc.password });
  if (error) throw error;
  const { data: m } = await sb.from('memberships').select('building_id').eq('user_id', data.user.id).eq('status', 'approved').limit(1).single();
  return { sb, uid: data.user.id, bid: m.building_id };
};
const created = [];
const [Y, A, N] = [await client('yossi'), await client('avi'), await client('noa')];
const offer = async (who, label, hours = 3) => {
  const { data, error } = await who.sb.from('parking_offers').insert({ building_id: who.bid, spot_label: label, note: '',
    starts_at: new Date().toISOString(), ends_at: new Date(Date.now() + hours * 3600e3).toISOString() }).select().single();
  if (error) throw error; created.push([who, data.id]); return data;
};

try {
  // 1. one-tap reservation
  const o1 = await offer(Y, '[בדיקה] חניה 91');
  const r1 = await A.sb.rpc('reserve_parking', { p_offer: o1.id });
  ok(!r1.error && r1.data.status === 'booked' && r1.data.requested_by === A.uid, 'reserve: booked for the resident who tapped');
  const n1 = await Y.sb.from('notifications').select('title').eq('type', 'parking_booked').order('created_at', { ascending: false }).limit(1);
  ok(n1.data?.[0]?.title.includes('תפס/ה את החניה שלך'), 'owner got "X took your spot" notification');

  // 2. double booking: two residents tap at the same moment, 10 rounds
  let clean = 0;
  for (let i = 0; i < 10; i++) {
    const o = await offer(Y, `[בדיקה] מרוץ ${i}`);
    const [a, n] = await Promise.all([A.sb.rpc('reserve_parking', { p_offer: o.id }), N.sb.rpc('reserve_parking', { p_offer: o.id })]);
    const winners = [a, n].filter((x) => !x.error).length, loser = [a, n].find((x) => x.error);
    if (winners === 1 && /taken/.test(loser?.error?.message || '')) clean++;
  }
  ok(clean === 10, `simultaneous taps: exactly one winner, other told "someone was faster" (${clean}/10 rounds)`);
  ok(/taken/.test((await Y.sb.rpc('reserve_parking', { p_offer: o1.id })).error?.message || ''), 'owner cannot take own spot');

  // 3. early release
  const rel = await A.sb.rpc('release_parking', { p_offer: o1.id });
  ok(!rel.error && rel.data.status === 'available' && !rel.data.requested_by, 'release with >=60 min left: spot free again');
  ok(!!(await N.sb.rpc('reserve_parking', { p_offer: o1.id })).data, 'released spot can be taken by another neighbour');
  ok(/not your/.test((await A.sb.rpc('release_parking', { p_offer: o1.id })).error?.message || ''), 'cannot release a booking that is not yours');
  const o2 = await offer(Y, '[בדיקה] קצרה', 0.5); await A.sb.rpc('reserve_parking', { p_offer: o2.id });
  ok((await A.sb.rpc('release_parking', { p_offer: o2.id })).data?.status === 'ended', 'release with <60 min left: spot ends (not re-offered)');
  ok(/48/.test((await Y.sb.from('parking_offers').insert({ building_id: Y.bid, spot_label: 'x', starts_at: new Date(Date.now() + 50 * 3600e3).toISOString(), ends_at: new Date(Date.now() + 52 * 3600e3).toISOString() })).error?.message || ''), 'more than 48h ahead refused by the server');
  const outsider = await client('outsider').catch(() => null);
  if (outsider) { const o3 = await offer(Y, '[בדיקה] זר'); ok(!!(await outsider.sb.rpc('reserve_parking', { p_offer: o3.id })).error, 'resident of another building cannot take it'); }

  // 4. live sync between two screens (browser)
  execSync('node tools/publish-preview.mjs', { cwd: ROOT, stdio: 'ignore' });
  const SITE = join(ROOT, '.preview'), T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
  const srv = createServer(async (q, r) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = join(SITE, p === '/' ? 'index.html' : p);
    try { r.writeHead(200, { 'content-type': T[extname(f)] || 'application/octet-stream' }).end(await readFile(f)); } catch { r.writeHead(404).end(); } }).listen(0);
  const BASE = `http://localhost:${srv.address().port}/`;
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const open = async (key) => {
    const p = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'he-IL' })).newPage();
    await p.goto(BASE + '#/login'); await p.getByLabel('אימייל').fill(acc.users[key].email); await p.getByLabel('סיסמה').fill(acc.password);
    await p.locator('form').getByRole('button', { name: 'כניסה' }).click();
    await p.locator('.park-card, .tour, .welcome').first().waitFor({ timeout: 20000 });
    if (await p.locator('.welcome').count()) {   // V2 guide: skip only in this browser (never mark the fictional account on the server)
      await p.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x)); const uid = k && JSON.parse(localStorage.getItem(k))?.user?.id; if (uid) localStorage.setItem('mybuilding.onboardedV2', uid); });
      await p.goto(BASE + '#/home'); await p.locator('.park-card').waitFor({ timeout: 20000 });
    }
    if (await p.locator('.tour').count()) { await p.getByRole('button', { name: 'דילוג' }).click(); await p.locator('.park-card').waitFor(); }
    return p;
  };
  const [pA, pN] = [await open('avi'), await open('noa')];
  const count = async (p) => { const t = await p.locator('#parkCount').innerText(); return t.includes('אין') ? 0 : t.includes('אחת') ? 1 : +(t.match(/\d+/)?.[0] || 0); };
  await sleep(3000);
  const before = await count(pA);
  const live = await offer(Y, '[בדיקה] חיה');
  let up = false; for (let i = 0; i < 20 && !up; i++) { await sleep(500); up = (await count(pA)) === before + 1; }
  ok(up, `new spot appears on a neighbour's home without refresh (${before} → ${before + 1})`);
  await pN.goto(BASE + '#/parking?id=' + live.id); await pN.locator(`[data-take="${live.id}"]`).waitFor();
  await pN.locator(`[data-take="${live.id}"]`).click();
  await pN.getByRole('heading', { name: 'החניה שלך!' }).waitFor({ timeout: 10000 });
  ok(true, 'neighbour takes it in the app -> "החניה שלך!"');
  let down = false; for (let i = 0; i < 20 && !down; i++) { await sleep(500); down = (await count(pA)) === before; }
  ok(down, 'taken spot disappears from the other neighbour\'s count without refresh');
  await pN.goto(BASE + '#/home'); await pN.locator('.mine').waitFor({ timeout: 10000 });
  ok(/החניה שלך/.test(await pN.locator('.mine').innerText()), 'taker\'s home shows "החניה שלך" with time left');
  // release from the app
  await pN.goto(BASE + '#/parking/mine'); await pN.locator(`[data-act="release"][data-id="${live.id}"]`).click();
  await pN.locator('dialog').getByRole('button', { name: 'כן, פיניתי' }).click();
  let back = false; for (let i = 0; i < 20 && !back; i++) { await sleep(500); back = (await count(pA)) === before + 1; }
  ok(back, 'release in the app -> spot is free again on the neighbour\'s screen');
  void live;
  await browser.close(); srv.close();
} catch (e) { ok(false, 'crashed: ' + (e.message || e)); }
finally {
  for (const [who, id] of created) await who.sb.from('parking_offers').delete().eq('id', id);
  const left = (await Y.sb.from('parking_offers').select('id').like('spot_label', '[בדיקה]%')).data?.length;
  ok(left === 0, 'test offers cleaned up');
}
console.log(`\nV2 live: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
