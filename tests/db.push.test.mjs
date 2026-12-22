// Every action that notifies (as defined today), on the full production schema stack, locally in PGlite:
// who gets the in-app notification, who gets a push (device + personal preference), who must not
// (the actor, other buildings, pending joiners), Hebrew title, a link that opens a live V2 screen,
// exactly one per recipient, a push item can be claimed once, a revoked device can be removed.
import { setup, ok, done } from './harness.mjs';
import { readFileSync } from 'node:fs';

const { db, as } = await setup(['DATABASE_SCHEMA.sql', 'migrations/002_stage3.sql', 'migrations/003_fix_parking_request.sql',
  'migrations/004_stage4.sql', 'migrations/006_invite_code_privacy.sql', 'migrations/008_v2_parking_core.sql',
  'migrations/009_v2_onboarding_push.sql', 'migrations/010_push_cleanup_grant.sql', 'migrations/011_parking_cancel_notify.sql']);

// V2 screens a notification may open: the router table minus retired routes
const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const routes = [...app.slice(app.indexOf('const ROUTES'), app.indexOf('];', app.indexOf('const ROUTES'))).matchAll(/\['(\/[a-z/:-]*)'/g)].map((m) => m[1]);
const retired = [...app.matchAll(/'(\/[a-z/-]+)': '#\//g)].map((m) => m[1]);
const live = routes.filter((r) => !retired.includes(r));
const opens = (link) => { const p = (link || '').replace(/^#/, '').split('?')[0]; return live.some((r) => new RegExp('^' + r.replace(/:[a-z]+/g, '[^/]+') + '$').test(p)); };
ok(live.length > 10 && live.includes('/parking') && !live.includes('/board'), `router read: ${live.length} live screens`);

const id = (k) => `00000000-0000-4000-8000-0000000000${k}`;
const U = { A: id('a1'), N: id('a2'), Y: id('a3'), C: id('c1'), P: id('b1'), X: id('d1') };   // A owner, N/Y neighbours, C committee, P pending, X other building
const name = Object.fromEntries(Object.entries(U).map(([k, v]) => [v, k]));
await db.exec('grant usage on schema public to service_role; grant select on all tables in schema public to service_role;');   // production has these (007)
await db.exec(`insert into auth.users (id, email) values ${Object.values(U).map((u, i) => `('${u}','p${i}@example.com')`).join(',')};`);
const B1 = (await db.query(`insert into buildings (name, created_by) values ('[דוגמה] 1', '${U.C}') returning id`)).rows[0].id;
const B2 = (await db.query(`insert into buildings (name, created_by) values ('[דוגמה] 2', '${U.X}') returning id`)).rows[0].id;
const mem = (b, u, n, role = 'resident', st = 'approved') => db.exec(`insert into memberships (building_id, user_id, display_name, apartment, role, status) values ('${b}','${u}','${n}','1','${role}','${st}')`);
await mem(B1, U.C, 'ועד', 'committee'); await mem(B1, U.A, 'אבי'); await mem(B1, U.N, 'נועה'); await mem(B1, U.Y, 'יוסי'); await mem(B2, U.X, 'זר', 'committee');
for (const u of Object.values(U)) await db.exec(`insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ('${u}','https://push.example/${u}','k','a')`);
await db.exec(`update profiles set push_prefs = '{"parking_free": false}' where id='${U.Y}'`);   // Y: no push for free spots
await db.exec(`update profiles set push_prefs = '{"give": true}' where id='${U.N}'`);            // N: opted IN to give/sell (default OFF)
await db.exec(`update profiles set push_prefs = '{"messages": false}' where id='${U.C}'`);       // C: no push for private messages

const reset = () => db.exec('delete from notifications; delete from push_outbox;');
const got = async () => {
  const n = (await db.query('select user_id, type, title, link from notifications order by user_id')).rows;
  const o = (await db.query('select user_id, title, link from push_outbox order by user_id')).rows;
  return { n, o, inApp: n.map((r) => name[r.user_id]).sort().join(''), push: o.map((r) => name[r.user_id]).sort().join('') };
};
const table = [];
const check = async (action, actor, expIn, expPush, fn, extra = () => true) => {
  await reset(); await fn(); const g = await got();
  const types = [...new Set(g.n.map((r) => r.type))].join(',');
  const heb = g.n.every((r) => /[א-ת]/.test(r.title)) && g.o.every((r) => /[א-ת]/.test(r.title));
  const links = g.n.every((r) => opens(r.link)) && g.o.every((r) => opens(r.link));
  const once = new Set(g.n.map((r) => r.user_id + r.type)).size === g.n.length && new Set(g.o.map((r) => r.user_id + r.link)).size === g.o.length;
  const safe = !g.inApp.includes(actor) && !g.inApp.includes('X') && !g.inApp.includes('P') || action.startsWith('join') || action.startsWith('test');
  const pass = g.inApp === expIn && g.push === expPush && heb && links && once && safe && extra(g);
  ok(pass, `${action}: in-app [${g.inApp || '-'}] push [${g.push || '-'}] (expected [${expIn || '-'}] / [${expPush || '-'}]) type=${types || '-'}${heb ? '' : ' NOT-HEBREW'}${links ? '' : ' BAD-LINK ' + g.n.map((r) => r.link).join(' ')}${once ? '' : ' DUPLICATE'}`);
  table.push([action, expIn || '-', expPush || '-', pass ? 'PASS' : 'FAIL', g.n[0]?.title || g.o[0]?.title || '', g.n[0]?.link || g.o[0]?.link || '']);
  return g;
};

// ---- parking ----
let offer;
await check('parking published', 'A', 'CNY', 'CN', async () => {
  offer = (await as(U.A, `insert into parking_offers (building_id, spot_label, starts_at, ends_at) values ($1,'חניה 7', now(), now()+interval '4 hours') returning id`, [B1])).rows[0].id;
});
await check('parking taken', 'N', 'A', 'A', () => as(U.N, 'select reserve_parking($1)', [offer]));
await check('parking released early', 'N', 'ACY', 'AC', () => as(U.N, 'select release_parking($1)', [offer]),
  (g) => g.n.some((r) => r.type === 'parking_released' && name[r.user_id] === 'A'));
await as(U.Y, 'select reserve_parking($1)', [offer]);
// booked spot cancelled (deleted) by its owner -> the taker only, once, even with parking_free off (Y)
await check('booked spot cancelled by owner', 'A', 'Y', 'Y', () => as(U.A, 'delete from parking_offers where id=$1', [offer]),
  (g) => g.n.length === 1 && g.n[0].type === 'parking_cancelled' && g.n[0].title === 'החניה שהזמנת (חניה 7) בוטלה על ידי בעל החניה');
await check('same cancel again (row already gone)', 'A', '', '', () => as(U.A, 'delete from parking_offers where id=$1', [offer]));
const mk = async (label, hrs = 4) => (await as(U.A, `insert into parking_offers (building_id, spot_label, starts_at, ends_at) values ($1,$2, now(), now()+interval '${hrs} hours') returning id`, [B1, label])).rows[0].id;
let o2 = await mk('חניה 8'); await as(U.N, 'select reserve_parking($1)', [o2]);
await check('booked spot: stranger tries to delete (refused by RLS)', 'Y', '', '', () => as(U.Y, 'delete from parking_offers where id=$1', [o2]),
  async () => (await db.query('select status from parking_offers where id=$1', [o2])).rows[0]?.status === 'booked');
await check('booked spot cancelled by committee', 'C', 'N', 'N', () => as(U.C, 'delete from parking_offers where id=$1', [o2]),
  (g) => g.n[0]?.title.endsWith('בוטלה על ידי ועד הבית'));
o2 = await mk('חניה 9');
await check('available (not booked) spot cancelled', 'A', '', '', () => as(U.A, 'delete from parking_offers where id=$1', [o2]));
await db.exec(`set session_replication_role = replica`); o2 = (await db.query(`insert into parking_offers (building_id, owner_id, spot_label, starts_at, ends_at, status, requested_by) values ($1,$2,'חניה 10', now()-interval '3 hours', now()-interval '1 minute','booked',$3) returning id`, [B1, U.A, U.N])).rows[0].id; await db.exec(`set session_replication_role = origin`); await reset();
await check('expired booked spot deleted (nothing to tell)', 'A', '', '', () => as(U.A, 'delete from parking_offers where id=$1', [o2]));
o2 = await mk('חניה 11'); await as(U.N, 'select reserve_parking($1)', [o2]);
await check('system/maintenance delete (no signed-in user)', '-', '', '', () => db.query('delete from parking_offers where id=$1', [o2]));
o2 = await mk('חניה 12'); await as(U.N, 'select reserve_parking($1)', [o2]);
await check('failed cancel (transaction rolled back)', 'A', '', '', async () => {
  await db.exec('begin'); await as(U.A, 'delete from parking_offers where id=$1', [o2]); await db.exec('rollback');
}, async () => (await db.query('select status from parking_offers where id=$1', [o2])).rows[0]?.status === 'booked');
await as(U.A, 'delete from parking_offers where id=$1', [o2]); await reset();
// ---- help / give / announcements ----
let help;
await check('help request', 'Y', 'ACN', 'ACN', async () => { help = (await as(U.Y, `insert into posts (building_id, kind, title) values ($1,'help','מישהו עם מקדחה?') returning id`, [B1])).rows[0].id; });
await check('give / sell item', 'Y', 'ACN', 'N', () => as(U.Y, `insert into posts (building_id, kind, title, price) values ($1,'give','ספה',100)`, [B1]));
await check('committee announcement', 'C', 'ANY', 'ANY', () => as(U.C, `insert into posts (building_id, kind, title) values ($1,'announcement','מים יופסקו מחר')`, [B1]));
await check('general post (no notification defined)', 'A', '', '', () => as(U.A, `insert into posts (building_id, kind, title) values ($1,'general','שלום')`, [B1]));
// ---- private messages (push only; sender name, never the text) ----
await check('private message', 'A', '', 'N', () => as(U.A, `insert into messages (building_id, recipient_id, body) values ($1,$2,'הסוד שלי 1234')`, [B1, U.N]),
  (g) => g.o.every((r) => !r.title.includes('1234') && r.title.includes('אבי')));
await check('private message, recipient turned messages off', 'A', '', '', () => as(U.A, `insert into messages (building_id, recipient_id, body) values ($1,$2,'שלום')`, [B1, U.C]));
// ---- comments ----
await check('comment on my post', 'N', 'Y', 'Y', () => as(U.N, `insert into comments (building_id, post_id, body) values ($1,$2,'יש לי')`, [B1, help]));
await check('comment on my own post', 'Y', '', '', () => as(U.Y, `insert into comments (building_id, post_id, body) values ($1,$2,'תודה')`, [B1, help]));
// ---- join requests ----
await check('join request (committee only)', 'P', 'C', 'C', () => mem(B1, U.P, 'חדש', 'resident', 'pending'),
  (g) => g.n.every((r) => r.link === '#/admin'));
await check('join approved', 'C', 'P', 'P', () => as(U.C, `update memberships set status='approved' where user_id=$1 and building_id=$2`, [U.P, B1]));
// ---- building issue (V1 data; V2 has no issue screen) ----
const iss = (await as(U.A, `insert into issues (building_id, title) values ($1,'נורה שרופה') returning id`, [B1])).rows[0].id;
await check('issue status changed by committee', 'C', 'A', 'A', () => as(U.C, `update issues set status='in_progress' where id=$1`, [iss]));
await check('issue reported (no notification defined)', 'A', '', '', () => as(U.A, `insert into issues (building_id, title) values ($1,'דלת תקועה')`, [B1]));
await check('app feedback "דיווח על בעיה" (no notification defined)', 'A', '', '', () => as(U.A, `insert into app_feedback (building_id, kind, message) values ($1,'bug','משהו לא עובד')`, [B1]));
// ---- test push: only me ----
await check('test notification', 'N', 'N', 'N', () => as(U.N, 'select send_test_push()'));

// ---- other building never hears about building 1 ----
await reset();
await as(U.X, `insert into parking_offers (building_id, spot_label, starts_at, ends_at) values ($1,'B2', now(), now()+interval '2 hours')`, [B2]);
ok((await got()).inApp === '', 'building 2 (alone): its spot notifies nobody in building 1');

// ---- delivery mechanics ----
await reset();
await as(U.Y, `insert into posts (building_id, kind, title) values ($1,'help','עוד בקשה')`, [B1]);
const items = (await db.query('select id from push_outbox order by id')).rows.map((r) => r.id);
const claim = async (i) => (await db.query('set role service_role; select * from push_claim($1); ', [i]).catch(async () => { await db.exec('reset role'); return { rows: [] }; })).rows;
await db.exec('set role service_role');
const first = (await db.query('select * from push_claim($1)', [items[0]])).rows, second = (await db.query('select * from push_claim($1)', [items[0]])).rows;
await db.exec('reset role');
ok(first.length === 1 && second.length === 0, 'a push item is handed out once (second claim gets nothing → no double send)');
ok(first[0] && /^https:\/\//.test(first[0].endpoint) && first[0].link.startsWith('#/s/help?id='), 'claim returns only that resident\'s device + link');
await db.exec('set role service_role');
const del = await db.query(`delete from push_subscriptions where endpoint = 'https://push.example/${U.A}'`).then((r) => r.affectedRows, (e) => e.message);
await db.exec('reset role');
ok(del === 1, 'revoked device (Apple/Google answer 404/410) can be removed by the function (010)');
await reset(); await as(U.Y, `insert into posts (building_id, kind, title) values ($1,'help','שוב')`, [B1]);
ok((await got()).push === 'CNP', 'after removal: no push queued for the resident without a device (in-app still)');
ok((await got()).inApp === 'ACNP', '…while the in-app notification still arrives');
void claim;

console.log('\nTABLE');
for (const r of table) console.log(r.join(' | '));
done('push routing');
