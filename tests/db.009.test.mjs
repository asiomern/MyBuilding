// Migration 009: onboarding table, categories, parking_free / help_new / give_new, test push, dispatch no-op.
import { setup, ok, done } from './harness.mjs';
import { readFileSync } from 'node:fs';
const sql = (f) => readFileSync(new URL('../migrations/' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const { db, as, denied } = await setup(['DATABASE_SCHEMA.sql', 'migrations/002_stage3.sql', 'migrations/003_fix_parking_request.sql',
  'migrations/004_stage4.sql', 'migrations/005_explicit_service_grants.sql', 'migrations/006_invite_code_privacy.sql',
  'migrations/008_v2_parking_core.sql']);
const [A, B, C] = ['a', 'b', 'c'].map((k) => `00000000-0000-4000-8000-00000000000${k}`);
await db.exec(`insert into auth.users (id, email) values ('${A}','a@example.com'),('${B}','b@example.com'),('${C}','c@example.com');`);
const bid = (await db.query(`insert into buildings (name, created_by) values ('[דוגמה] 009', '${A}') returning id`)).rows[0].id;
for (const [u, n] of [[A, 'רחל'], [B, 'דנה'], [C, 'יוסי']]) {
  await db.exec(`insert into memberships (building_id, user_id, display_name, apartment, status) values ('${bid}','${u}','${n}','1','approved')`);
}
await db.exec(`update profiles set onboarded_at = now() where id = '${A}'`);
const before = JSON.stringify((await db.query('select id, onboarded_at, push_prefs from profiles order by id')).rows);

await db.exec(sql('009_v2_onboarding_push.sql'));
await db.exec(sql('009_v2_onboarding_push.sql'));
ok(true, 'applies twice');
ok(JSON.stringify((await db.query('select id, onboarded_at, push_prefs from profiles order by id')).rows) === before, 'existing profiles unchanged');
ok((await db.query('select count(*) c from onboarding_v2')).rows[0].c == 0, 'nobody marked as onboarded for V2');
ok((await db.query(`select count(*)::int c from information_schema.columns where table_name='profiles' and column_name like 'onboarded_v2%'`)).rows[0].c === 0, 'profiles table not altered');
const cat = async (t) => (await db.query('select notif_category($1) c', [t])).rows[0].c;
ok(await cat('parking_booked') === 'always' && await cat('test_push') === 'always', 'my-parking and test = always');
ok(await cat('parking_free') === 'parking_free' && await cat('help_new') === 'help' && await cat('give_new') === 'give', 'new categories');
ok(await cat('announcement') === 'building' && await cat('message') === 'messages', 'old categories kept');

// own onboarding marker only
await as(B, 'insert into onboarding_v2 (user_id) values ($1)', [B]);
ok((await db.query('select count(*)::int c from onboarding_v2 where user_id=$1', [B])).rows[0].c === 1, 'resident marks own V2 onboarding');
ok(/row-level|policy|denied/.test(await denied(B, 'insert into onboarding_v2 (user_id) values ($1)', [C])), 'cannot mark someone else');
ok((await as(C, 'select count(*)::int c from onboarding_v2')).rows[0].c === 0, 'cannot see others\' marks');
await as(B, 'update onboarding_v2 set done_at = now() where user_id = $1', [B]).then(() => ok(false, 'update should be refused'), () => ok(true, 'resident cannot update the mark'));
await as(B, 'delete from onboarding_v2 where user_id = $1', [B]).then(() => ok(false, 'delete should be refused'), () => ok(true, 'resident cannot delete the mark'));
ok((await db.query(`select relrowsecurity r from pg_class where relname='onboarding_v2'`)).rows[0].r === true, 'RLS enabled on onboarding_v2');
ok(JSON.stringify((await db.query(`select grantee, privilege_type p from information_schema.role_table_grants where table_name='onboarding_v2' and grantee in ('anon','authenticated') order by 1,2`)).rows)
  === JSON.stringify([{ grantee: 'authenticated', p: 'INSERT' }, { grantee: 'authenticated', p: 'SELECT' }]), 'grants: residents select+insert only, anonymous nothing');
// no lock that blocks readers: the script never asks for ACCESS EXCLUSIVE on an existing table
const src = sql('009_v2_onboarding_push.sql').replace(/--.*$/gm, '');
ok(!/alter\s+table\s+public\.(profiles|parking_offers|posts|push_outbox)/i.test(src) && !/drop\s+trigger/i.test(src) && !/access exclusive/i.test(src), 'no ALTER/DROP TRIGGER/ACCESS EXCLUSIVE on existing tables');

// spot became available -> neighbours, not the owner
await as(A, `insert into parking_offers (building_id, spot_label, starts_at, ends_at) values ($1,'חניה 7', now(), now()+interval '3 hours')`, [bid]);
const free = (await db.query(`select user_id from notifications where type='parking_free' order by user_id`)).rows.map((r) => r.user_id);
ok(free.length === 2 && !free.includes(A), 'parking_free to the 2 neighbours, not the owner');

// release back to available: not to the releaser
const o = (await db.query(`select id from parking_offers limit 1`)).rows[0].id;
await as(B, 'select * from reserve_parking($1)', [o]);
await db.exec(`delete from notifications`);
await as(B, 'select * from release_parking($1)', [o]);
const free2 = (await db.query(`select user_id from notifications where type='parking_free'`)).rows.map((r) => r.user_id);
ok(free2.length === 1 && free2[0] === C, 'released spot: only C told (not owner, not releaser)');

// help / give posts
await db.exec(`delete from notifications`);
await as(B, `insert into posts (building_id, kind, title, body) values ($1,'help','מישהו עם מקדחה?','')`, [bid]);
await as(B, `insert into posts (building_id, kind, title, body) values ($1,'give','ספה','')`, [bid]);
await as(B, `insert into posts (building_id, kind, title, body) values ($1,'general','שלום','')`, [bid]);
const types = (await db.query(`select type, count(*)::int c from notifications group by type order by type`)).rows;
ok(JSON.stringify(types) === JSON.stringify([{ type: 'give_new', c: 2 }, { type: 'help_new', c: 2 }]), 'help_new + give_new to 2 neighbours each, nothing for general');

// push queue respects preferences; give is OFF by default
await db.exec(`delete from notifications; delete from push_outbox;
  insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ('${C}','https://push.example/c','k','a')`);
await as(B, `insert into posts (building_id, kind, title, body) values ($1,'give','שולחן','')`, [bid]);
ok((await db.query('select count(*)::int c from push_outbox')).rows[0].c === 0, 'give: no push by default');
await as(B, `insert into posts (building_id, kind, title, body) values ($1,'help','עזרה','')`, [bid]);
ok((await db.query('select count(*)::int c from push_outbox')).rows[0].c === 1, 'help: push by default');
await db.exec(`update profiles set push_prefs='{"help":false,"give":true}' where id='${C}'`);
await as(B, `insert into posts (building_id, kind, title, body) values ($1,'help','עזרה 2','')`, [bid]);
await as(B, `insert into posts (building_id, kind, title, body) values ($1,'give','כיסא','')`, [bid]);
ok((await db.query(`select string_agg(title, ',') t from push_outbox`)).rows[0].t.includes('כיסא') &&
   (await db.query('select count(*)::int c from push_outbox')).rows[0].c === 2, 'preferences honoured (help off, give on)');

// test push
ok((await as(B, 'select send_test_push() r')).rows[0].r === 'no_device', 'test push without a device: no_device');
ok((await as(C, 'select send_test_push() r')).rows[0].r === 'queued', 'test push queued');
ok((await as(C, 'select send_test_push() r')).rows[0].r === 'too_soon', 'test push rate-limited');
ok((await db.query(`select count(*)::int c from notifications where type='test_push'`)).rows[0].c === 1, 'only to myself, once');
await db.exec(`update profiles set push_prefs='{"personal":false,"parking_free":false}' where id='${C}'`);
ok((await as(C, 'select my_push_devices() n')).rows[0].n === 1 && (await as(B, 'select my_push_devices() n')).rows[0].n === 0, 'my_push_devices counts only mine');
ok(/permission|denied/.test(await denied(B, `select queue_push('${C}','x','y','z')`)), 'residents cannot call queue_push');
ok(/permission|denied/.test(await denied(B, `insert into push_outbox (user_id, title) values ('${C}','spam')`)), 'residents cannot write the outbox');
done('migration 009');
