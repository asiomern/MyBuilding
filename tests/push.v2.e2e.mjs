// Real push delivery on the TEST project (fictional accounts only — never production):
// fake "phones" are registered with valid encryption keys but a push address that the push service answers
// with 404/410, exactly like a phone whose notification permission was revoked. When a real action makes the
// server send to such a phone, send-push removes it. So: removed ⇒ a real push was attempted for that resident;
// still there ⇒ nobody tried (preference off / other building / the actor). Restores everything it changes.
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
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
  const { data: m } = await sb.from('memberships').select('building_id').eq('user_id', data.user.id).eq('status', 'approved').limit(1).maybeSingle();
  return { key, sb, uid: data.user.id, bid: m?.building_id };
};
const b64u = (b) => Buffer.from(b).toString('base64url');
const fakePhone = () => {
  const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-65);     // uncompressed P-256 point
  return { endpoint: `https://updates.push.services.mozilla.com/wpush/v2/gAAAAAB-mybuilding-test-${randomBytes(12).toString('hex')}`, p256dh: b64u(raw), auth: b64u(randomBytes(16)) };
};
const devices = async (c) => (await c.sb.rpc('my_push_devices')).data;
const waitGone = async (c, ms = 20000) => { for (let t = 0; t < ms; t += 1000) { if ((await devices(c)) === 0) return true; await sleep(1000); } return false; };

const [A, N, Y, X] = [await client('avi'), await client('noa'), await client('yossi'), await client('outsider')];
ok(A.bid && A.bid === N.bid && N.bid === Y.bid && X.bid !== A.bid, 'test accounts: avi, noa, yossi in one building; outsider elsewhere');
const people = [A, N, Y, X];
const saved = {};
const created = [];
const register = async (c) => { const p = fakePhone(); const r = await c.sb.rpc('save_push_subscription', { p_endpoint: p.endpoint, p_p256dh: p.p256dh, p_auth: p.auth }); return !r.error; };
const clearDevices = async (c) => { await c.sb.from('push_subscriptions').delete().eq('user_id', c.uid); };
const before = {};

try {
  for (const c of people) {
    before[c.key] = await devices(c);
    saved[c.key] = (await c.sb.from('profiles').select('push_prefs').eq('id', c.uid).single()).data?.push_prefs ?? null;
  }
  if (Object.values(before).some((n) => n > 0)) console.log('INFO  some test accounts had devices registered (e.g. a reviewer phone); they are kept aside and restored by re-registering is NOT possible, so this run skips those accounts:', JSON.stringify(before));
  const usable = people.filter((c) => before[c.key] === 0);
  const need = ['avi', 'noa', 'yossi', 'outsider'].filter((k) => !usable.find((c) => c.key === k));
  if (need.length) { ok(false, `accounts with real devices cannot be used for this test: ${need.join(', ')}`); throw new Error('stop'); }

  // yossi: free-spot pushes OFF (personal preference); everyone else default
  const prefRes = await Y.sb.from('profiles').update({ push_prefs: { ...(saved.yossi || {}), parking_free: false } }).eq('id', Y.uid);
  ok(!prefRes.error, 'yossi turns off "free parking" pushes in his own preferences');
  for (const c of people) ok(await register(c), `${c.key}: fake phone registered`);

  // 1. avi publishes a free spot → noa gets a real push (her fake phone is removed as revoked); yossi (pref off), outsider (other building), avi (actor) untouched
  const { data: o, error } = await A.sb.from('parking_offers').insert({ building_id: A.bid, spot_label: '[בדיקה] חניה 77', note: '',
    starts_at: new Date().toISOString(), ends_at: new Date(Date.now() + 3 * 3600e3).toISOString() }).select().single();
  if (error) throw error; created.push(o.id);
  ok(await waitGone(N), 'parking published → real push sent to noa; her revoked phone was removed automatically');
  await sleep(3000);
  ok((await devices(Y)) === 1, 'yossi (free-parking pushes off) → no push attempted');
  ok((await devices(X)) === 1, 'outsider (other building) → no push attempted');
  ok((await devices(A)) === 1, 'avi (published it himself) → no push attempted');

  // 2. yossi takes the spot → avi (owner) gets a push ("always" category); noa now has no phone
  const r = await Y.sb.rpc('reserve_parking', { p_offer: o.id });
  ok(!r.error, 'yossi takes the spot');
  ok(await waitGone(A), 'spot taken → real push to avi (owner)');
  ok((await devices(Y)) === 1 && (await devices(X)) === 1, 'taker and other building: no push');

  // 3. yossi releases early (spot becomes free again) → avi has no phone now; noa re-registers and should get "free again"
  ok(await register(N), 'noa registers a phone again');
  ok(await register(A), 'avi registers a phone again');
  const rel = await Y.sb.rpc('release_parking', { p_offer: o.id });
  ok(!rel.error, 'yossi releases the spot early');
  ok(await waitGone(A), 'released → real push to avi ("your spot was freed")');
  ok(await waitGone(N), 'released, free again → real push to noa');
  ok((await devices(Y)) === 1, 'yossi (released it himself) → no push');

  // 4. help request by noa → avi + yossi (help is on by default); outsider not
  ok(await register(N) && await register(A), 'phones registered again');
  const { data: h } = await N.sb.from('posts').insert({ building_id: N.bid, kind: 'help', title: '[בדיקה] מישהו עם מקדחה?', body: '' }).select().single();
  ok(await waitGone(A), 'help request → push to avi');
  ok(await waitGone(Y), 'help request → push to yossi');
  ok((await devices(N)) === 1 && (await devices(X)) === 1, 'author and other building: no push');
  await N.sb.from('posts').delete().eq('id', h.id);

  // 5. private message avi → noa: push to noa only
  ok(await register(A) && await register(Y), 'phones registered again');
  const { data: msg } = await A.sb.from('messages').insert({ building_id: A.bid, recipient_id: N.uid, body: '[בדיקה] שלום' }).select().single();
  ok(await waitGone(N), 'private message → push to noa');
  await sleep(2500);
  ok((await devices(A)) === 1 && (await devices(Y)) === 1, 'sender and a neighbour: no push');
  void msg;

  // 6. owner cancels a spot that was already taken → the taker (noa) gets an in-app notice + a real push, once
  ok(await register(N), 'noa registers a phone again');
  const { data: o6, error: e6 } = await A.sb.from('parking_offers').insert({ building_id: A.bid, spot_label: '[בדיקה] חניה 78', note: '',
    starts_at: new Date().toISOString(), ends_at: new Date(Date.now() + 3 * 3600e3).toISOString() }).select().single();
  if (e6) throw e6; created.push(o6.id);
  await waitGone(N);                                                    // "free spot" push to noa (scenario 1)
  ok(!(await N.sb.rpc('reserve_parking', { p_offer: o6.id })).error, 'noa takes avi\'s spot');
  await waitGone(A);                                                    // "taken" push to avi (scenario 2)
  ok(await register(N) && await register(A), 'phones registered again');
  const t6 = new Date(Date.now() - 5000).toISOString();
  const d6 = await A.sb.from('parking_offers').delete().eq('id', o6.id).select();
  ok(!d6.error && d6.data?.length === 1, 'avi cancels the booked spot (row really deleted)');
  ok(await waitGone(N), 'booked spot cancelled → real push to noa (the taker)');
  await sleep(2500);
  ok((await devices(A)) === 1 && (await devices(Y)) === 1 && (await devices(X)) === 1, 'owner, neighbour, other building: no push');
  const n6 = (await N.sb.from('notifications').select('type,title,link').eq('type', 'parking_cancelled').gte('created_at', t6)).data || [];
  ok(n6.length === 1 && n6[0].title === 'החניה שהזמנת ([בדיקה] חניה 78) בוטלה על ידי בעל החניה' && n6[0].link === '#/parking',
    `noa sees exactly one in-app notice: "${n6[0]?.title}"`);
  const y6 = (await Y.sb.from('notifications').select('id').eq('type', 'parking_cancelled').gte('created_at', t6)).data || [];
  ok(y6.length === 0, 'yossi (not the taker) got no cancel notice');
} catch (e) { if (e.message !== 'stop') { ok(false, 'error: ' + e.message); } }
finally {
  for (const id of created) await A.sb.from('parking_offers').delete().eq('id', id);
  for (const c of people) { if (before[c.key] === 0) await clearDevices(c); }
  if (saved.yossi !== undefined) await Y.sb.from('profiles').update({ push_prefs: saved.yossi }).eq('id', Y.uid);
  ok((await Promise.all(people.filter((c) => before[c.key] === 0).map(devices))).every((n) => n === 0), 'cleanup: fake phones removed, preferences restored');
}
console.log(`\npush V2 (TEST): ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
