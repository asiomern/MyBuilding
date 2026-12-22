// Launch readiness (V1 → V2 in production), simulated locally in PGlite — never against a real server.
// 1. Builds the exact production schema state (schema + 002 + 003 + 004 + 007; 005/006/008/009 absent).
// 2. Fills it with V1-style data in every table, snapshots every row.
// 3. Applies the production plan 006 → 008 → 009 (twice) and proves no existing row changed or vanished,
//    existing logins/memberships keep working, and nobody is marked as onboarded for V2.
// 4. Sweeps every table for cross-building / pending / anonymous access, and checks committee-only rights.
import { setup, ok, done } from './harness.mjs';
import { readFileSync } from 'node:fs';
const sql = (f) => readFileSync(new URL('../migrations/' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const { db, as, denied } = await setup(['DATABASE_SCHEMA.sql', 'migrations/002_stage3.sql', 'migrations/003_fix_parking_request.sql',
  'migrations/004_stage4.sql']);   // 007 is applied below, after data exists (as it was in production)
const u = (k) => `00000000-0000-4000-8000-0000000000${k}`;
const [COM, R1, R3, PEN, R2, R4] = ['c1', 'a1', 'a3', 'b1', 'a2', 'a4'].map(u);           // building 1: committee, 2 residents, pending; R2 = building 2
await db.exec(`insert into auth.users (id, email) values ${[COM, R1, R3, PEN, R2, R4].map((x, i) => `('${x}','u${i}@mail.invalid')`).join(',')};`);
const B1 = (await db.query(`insert into buildings (name, created_by) values ('בניין סימולציה 1', '${COM}') returning id`)).rows[0].id;
const B2 = (await db.query(`insert into buildings (name, created_by) values ('בניין סימולציה 2', '${R2}') returning id`)).rows[0].id;
const mem = (b, x, n, role, st) => db.exec(`insert into memberships (building_id, user_id, display_name, apartment, role, status) values ('${b}','${x}','${n}','1','${role}','${st}')`);
await mem(B1, COM, 'ועד', 'committee', 'approved'); await mem(B1, R1, 'דנה', 'resident', 'approved');
await mem(B1, R3, 'יוסי', 'resident', 'approved'); await mem(B1, PEN, 'חדש', 'resident', 'pending');
await mem(B2, R2, 'זרה', 'committee', 'approved'); await mem(B2, R4, 'שכן זר', 'resident', 'approved');
await db.exec(`update profiles set onboarded_at = now() where id in ('${R1}','${COM}')`);   // V1 onboarding done

// V1-style content in both buildings, created by the residents themselves (guards and triggers run as in production)
const fill = async (b, a, other) => {
  const post = (k, t) => as(a, `insert into posts (building_id, kind, title, body, price) values ($1,$2,$3,'גוף',$4) returning id`, [b, k, t, k === 'give' ? 50 : null]).then((r) => r.rows[0].id);
  const p = await post('general', 'שלום לכולם'); await post('help', 'מישהו עם מקדחה?'); const g = await post('give', 'ספה למכירה'); await post('lend', 'סולם');
  await as(other, `insert into comments (building_id, post_id, body) values ($1,$2,'תגובה')`, [b, p]);
  await as(other, `insert into post_requests (building_id, post_id, message) values ($1,$2,'אשמח')`, [b, g]).catch(() => {});
  await as(a, `insert into issues (building_id, title) values ($1,'נורה שרופה')`, [b]);
  await as(a, `insert into parking_offers (building_id, spot_label, starts_at, ends_at) values ($1,'חניה 3', now(), now()+interval '5 hours')`, [b]);
  await as(a, `insert into messages (building_id, recipient_id, body) values ($1,$2,'הודעה פרטית')`, [b, other]);
  await db.exec(`insert into storage.objects (bucket_id, name, owner) values ('building-media','${b}/posts/x.webp','${a}'),('building-media','${b}/issues/private/y.webp','${a}'),('avatars','${a}/a.webp','${a}')`);
};
await fill(B1, R1, R3); await fill(B2, R2, R4);
await as(R1, `insert into app_feedback (building_id, kind, message) values ($1,'idea','רעיון טוב')`, [B1]);
await db.exec(`insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ('${R1}','https://push.example/1','k','a')`);
await db.exec(`insert into push_outbox (user_id, title, link) values ('${R1}','ישן','#/parking')`);

await db.exec(sql('007_backup_read_grants.sql'));
const TABLES = (await db.query(`select table_name t from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1`)).rows.map((r) => r.t);
const snap = async () => {
  const o = {};
  for (const t of TABLES) o[t] = JSON.stringify((await db.query(`select md5(string_agg(x::text, '|' order by x::text)) h, count(*)::int c from public."${t}" x`)).rows[0]);
  o['storage.objects'] = JSON.stringify((await db.query(`select count(*)::int c, md5(string_agg(name, '|' order by name)) h from storage.objects`)).rows[0]);
  return o;
};
const before = await snap();
const counts = Object.fromEntries(TABLES.map((t) => [t, JSON.parse(before[t]).c]));
ok(TABLES.filter((t) => counts[t] > 0).length >= 12, `V1 data seeded in ${TABLES.filter((t) => counts[t] > 0).length} tables`);

// ---- the production plan, applied twice (a second run must be harmless) ----
for (const f of ['006_invite_code_privacy.sql', '008_v2_parking_core.sql', '009_v2_onboarding_push.sql']) await db.exec(sql(f));
const after1 = await snap();
for (const f of ['006_invite_code_privacy.sql', '008_v2_parking_core.sql', '009_v2_onboarding_push.sql']) await db.exec(sql(f));
const after2 = await snap();
const changed = Object.keys(before).filter((t) => before[t] !== after1[t]);
// parking_offers gains two nullable columns (booked_at, released_at), so its row text changes: check row-by-row instead
ok(changed.every((t) => t === 'parking_offers'), `no existing row changed in any other table (changed: ${changed.join(',') || 'none'})`);
const po = (await db.query(`select count(*)::int c, count(*) filter (where booked_at is null and released_at is null)::int n from parking_offers`)).rows[0];
ok(po.c === counts.parking_offers && po.n === po.c, 'parking offers all kept, new columns empty');
ok(Object.keys(after1).every((t) => after1[t] === after2[t]), 'second run of the plan changes nothing');
ok(!('onboarding_v2' in before) && (await db.query('select count(*)::int c from onboarding_v2')).rows[0].c === 0, 'new table only; nobody marked onboarded for V2');
ok((await db.query(`select count(*)::int c from push_outbox`)).rows[0].c === 1, 'old push_outbox rows kept by migrations (must be emptied by hand before production push)');

// existing residents work unchanged: same uid, same membership, see their building's content — no re-registration
ok((await as(R1, `select count(*)::int c from memberships where user_id=$1 and status='approved'`, [R1])).rows[0].c === 1, 'existing resident: membership intact');
ok((await as(R1, `select count(*)::int c from posts where building_id=$1`, [B1])).rows[0].c === 4, 'existing resident sees existing posts');
ok((await as(R1, `select id, name from buildings`)).rows.length === 1, 'V2 explicit building columns readable');
ok(/denied|permission/.test(await denied(R1, `select * from buildings`)), 'buildings(*) refused after 006 (why V1 clients must be gone first)');

// ---- isolation sweep: every table that has building_id ----
const BT = (await db.query(`select table_name t from information_schema.columns where table_schema='public' and column_name='building_id' and table_name in (select table_name from information_schema.tables where table_type='BASE TABLE') order by 1`)).rows.map((r) => r.t);
const leaks = [];
for (const t of BT) {
  for (const [who, uid] of [['other building', R2], ['pending', PEN], ['anonymous', null]]) {
    const own = t === 'memberships' && uid ? ` and user_id <> '${uid}'` : '';   // a joiner may see their own request
    const r = await as(uid, `select count(*)::int c from public."${t}" where building_id=$1${own}`, [B1]).then((x) => x.rows[0].c, () => 0);
    if (r > 0) leaks.push(`${t}:${who}`);
  }
}
ok(leaks.length === 0, `no building-1 rows visible to other building / pending / anonymous in ${BT.length} tables (leaks: ${leaks.join(',') || 'none'})`);
ok((await as(R2, `select count(*)::int c from profiles where id=$1`, [R1])).rows[0].c === 0, 'other building cannot read a resident profile');
ok((await as(null, `select count(*)::int c from profiles`).then((x) => x.rows[0].c, () => 0)) === 0, 'anonymous reads no profiles');
ok((await as(COM, `select count(*)::int c from messages`)).rows[0].c === 0, 'private messages invisible to a third person, committee included');
ok((await as(R3, `select count(*)::int c from messages`)).rows[0].c === 1, 'recipient sees the private message');
ok((await as(R1, `select count(*)::int c from push_subscriptions`)).rows[0].c === 1 && (await as(R3, `select count(*)::int c from push_subscriptions`)).rows[0].c === 0, 'push devices: own only');
ok((await as(R1, `select count(*)::int c from push_outbox`).then((x) => x.rows[0].c, () => 0)) === 0, 'push_outbox closed to residents');
ok((await as(R1, `select count(*)::int c from app_feedback`)).rows[0].c === 0, 'feedback not readable by residents');
ok((await as(R1, `select count(*)::int c from notifications where user_id<>$1`, [R1])).rows[0].c === 0, 'notifications: own only');

// storage: pictures
const obj = (uid, n) => as(uid, `select count(*)::int c from storage.objects where name=$1`, [n]).then((x) => x.rows[0].c, () => 0);
ok(await obj(R2, `${B1}/posts/x.webp`) === 0 && await obj(PEN, `${B1}/posts/x.webp`) === 0, 'building pictures hidden from other building and pending');
ok(await obj(R3, `${B1}/posts/x.webp`) === 1, 'building pictures visible to members');
ok(await obj(R3, `${B1}/issues/private/y.webp`) === 0 && await obj(COM, `${B1}/issues/private/y.webp`) === 1, 'private issue pictures: committee only');
ok(await obj(R2, `${R1}/a.webp`) === 0 && await obj(R3, `${R1}/a.webp`) === 1, 'avatars: neighbours only');

// cross-building writes / RPCs
const off1 = (await db.query(`select id from parking_offers where building_id=$1`, [B1])).rows[0].id;
ok(!!(await denied(R2, 'select * from reserve_parking($1)', [off1])), 'other building cannot take a parking spot');
ok(!!(await denied(PEN, 'select * from reserve_parking($1)', [off1])), 'pending resident cannot take a parking spot');
ok(!!(await denied(null, 'select * from reserve_parking($1)', [off1])), 'anonymous cannot take a parking spot');
ok(!!(await denied(R2, `insert into posts (building_id, kind, title) values ($1,'help','פלישה')`, [B1])), 'other building cannot post');
ok(!!(await denied(R2, `insert into messages (building_id, recipient_id, body) values ($1,$2,'x')`, [B1, R1])), 'other building cannot message residents');
ok(!!(await denied(R2, `update posts set title='שונה' where building_id=$1`, [B1])), 'other building cannot edit posts');
ok(!!(await denied(R2, `select get_invite_code($1)`, [B1])) && !!(await denied(R1, `select get_invite_code($1)`, [B1])), 'invite code: not for residents or other buildings');
ok(!!(await as(COM, `select get_invite_code($1) c`, [B1])).rows[0].c, 'invite code: committee gets it');
ok(!!(await denied(R1, `select invite_code from buildings`)), 'invite_code column hidden from residents');

// committee vs regular resident
ok(!!(await denied(R1, `update memberships set status='approved' where user_id=$1`, [PEN])), 'resident cannot approve a joiner');
ok(!!(await denied(R1, `update memberships set role='committee' where user_id=$1`, [R1])), 'resident cannot promote self');
ok(!!(await denied(R1, `update profiles set is_platform_admin=true where id=$1`, [R1])) || !(await db.query(`select is_platform_admin a from profiles where id=$1`, [R1])).rows[0].a, 'resident cannot become platform admin');
const r3post = (await db.query(`select id from posts where building_id=$1 and kind='help'`, [B1])).rows[0].id;
ok(!!(await denied(R3, `delete from posts where id=$1`, [r3post])), 'resident cannot delete a neighbour\'s post');
ok(!(await denied(COM, `update memberships set status='approved' where user_id=$1 and building_id=$2`, [PEN, B1])), 'committee approves a joiner');
ok(!!(await denied(COM, `update memberships set status='rejected' where user_id=$1 and building_id=$2`, [R2, B2])), 'committee of building 1 has no power in building 2');

// double actions: two neighbours tap "take" — only the first wins; a second tap by the same person also fails
await as(R3, 'select * from reserve_parking($1)', [off1]);
ok(!!(await denied(PEN, 'select * from reserve_parking($1)', [off1])), 'spot taken: the next one is refused');
ok(!!(await denied(R3, 'select * from reserve_parking($1)', [off1])), 'double tap by the same resident is refused');
ok(!!(await denied(R1, 'select * from release_parking($1)', [off1])), 'only the taker can release');
ok((await db.query(`select count(*)::int c from notifications where type='parking_booked'`)).rows[0].c === 1, 'owner told exactly once');

// Push activation in production: send-push (service_role) must be able to delete dead devices
const can = async () => (await db.query(`select has_table_privilege('service_role','public.push_subscriptions','delete') d`)).rows[0].d;
ok(await can() === false, 'production state: service_role cannot delete dead push devices (reproduced)');
await db.exec(sql('010_push_cleanup_grant.sql')); await db.exec(sql('010_push_cleanup_grant.sql'));
ok(await can() === true && !(await db.query(`select has_table_privilege('service_role','public.posts','delete') d`)).rows[0].d, '010: only that one privilege added (twice-safe)');

// rollback to V1: 006 rollback restores buildings(*), and 009's rollback still applies on top of the production plan
await db.exec(sql('006_invite_code_privacy_rollback.sql')); await db.exec(sql('006_invite_code_privacy_rollback.sql'));
ok((await as(R1, `select * from buildings`)).rows.length === 1, '006 rollback: V1 buildings(*) works again (twice-safe)');
await db.exec(sql('009_v2_onboarding_push_rollback.sql'));
ok((await as(R1, `select count(*)::int c from posts where building_id=$1`, [B1])).rows[0].c === 4 && (await db.query('select count(*)::int c from messages')).rows[0].c === 2, '009 rollback after the plan keeps all content');

done('launch readiness');
