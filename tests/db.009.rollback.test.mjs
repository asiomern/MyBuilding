// Rollback of migration 009: exact restore of functions, triggers, columns, grants, policies and data;
// 009 can be applied again afterwards; other parts (parking 008, announcements, messages, push queue) keep working.
import { setup, ok, done } from './harness.mjs';
import { readFileSync } from 'node:fs';
const sql = (f) => readFileSync(new URL('../migrations/' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const { db, as, denied } = await setup(['DATABASE_SCHEMA.sql', 'migrations/002_stage3.sql', 'migrations/003_fix_parking_request.sql',
  'migrations/004_stage4.sql', 'migrations/005_explicit_service_grants.sql', 'migrations/006_invite_code_privacy.sql',
  'migrations/008_v2_parking_core.sql']);
const [A, B, C] = ['a', 'b', 'c'].map((k) => `00000000-0000-4000-8000-00000000000${k}`);
await db.exec(`insert into auth.users (id, email) values ('${A}','a@example.com'),('${B}','b@example.com'),('${C}','c@example.com');`);
const bid = (await db.query(`insert into buildings (name, created_by) values ('[דוגמה] rb', '${A}') returning id`)).rows[0].id;
for (const [u, n, r] of [[A, 'רחל', 'committee'], [B, 'דנה', 'resident'], [C, 'יוסי', 'resident']]) {
  await db.exec(`insert into memberships (building_id, user_id, display_name, apartment, status, role) values ('${bid}','${u}','${n}','1','approved','${r}')`);
}
// existing data before 009
await db.exec(`update profiles set onboarded_at = now(), push_prefs = '{"building":false}' where id = '${B}';
  insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ('${C}','https://push.example/c','k','a');`);
await as(A, `insert into parking_offers (building_id, spot_label, starts_at, ends_at) values ($1,'חניה 1', now(), now()+interval '3 hours')`, [bid]);
await as(A, `insert into posts (building_id, kind, title, body) values ($1,'announcement','מים','סגירת מים')`, [bid]);
await as(B, `insert into posts (building_id, kind, title, body) values ($1,'help','מקדחה','')`, [bid]);

const snapshot = async () => {
  const q = async (s) => JSON.stringify((await db.query(s)).rows);
  const fns = await q(`select p.oid::regprocedure::text sig, md5(pg_get_functiondef(p.oid)) def, p.prosecdef, coalesce(p.proacl::text,'') acl
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f' order by 1`);
  const trg = await q(`select c.relname, t.tgname, md5(pg_get_triggerdef(t.oid)) from pg_trigger t join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and not t.tgisinternal order by 1, 2`);
  const cols = await q(`select table_name, column_name, data_type, column_default, is_nullable from information_schema.columns where table_schema='public' order by 1, 2`);
  const grants = await q(`select table_name, grantee, privilege_type from information_schema.role_table_grants where table_schema='public' order by 1, 2, 3`);
  const pol = await q(`select tablename, policyname, cmd, roles::text, qual, with_check from pg_policies where schemaname='public' order by 1, 2`);
  const tables = (await db.query(`select table_name t from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1`)).rows.map((r) => r.t);
  const data = {};
  for (const t of tables) data[t] = (await db.query(`select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) h, count(*)::int n from public."${t}" x`)).rows[0];
  return { fns, trg, cols, grants, pol, data: JSON.stringify(data), counts: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.n])) };
};
const same = (a, b, keys, label) => {
  const diff = keys.filter((k) => a[k] !== b[k]);
  ok(!diff.length, `${label}${diff.length ? ' — differs: ' + diff.join(', ') : ''}`);
};
const S0 = await snapshot();
const def = async (f) => (await db.query(`select pg_get_functiondef('public.${f}'::regprocedure) d`)).rows[0].d;
const cat0 = await def('notif_category(text)'), queue0 = await def('queue_push(uuid,text,text,text)');

// 1) apply 009 then roll back, with no activity in between -> everything identical
await db.exec(sql('009_v2_onboarding_push.sql'));
ok((await db.query(`select count(*)::int c from pg_proc where proname in ('send_test_push','notify_parking_free','push_dispatch')`)).rows[0].c === 3, '009 applied');
await db.exec(sql('009_v2_onboarding_push_rollback.sql'));
const S1 = await snapshot();
ok(await def('notif_category(text)') === cat0, 'notif_category restored exactly (same text as 004)');
ok(await def('queue_push(uuid,text,text,text)') === queue0, 'queue_push restored exactly (same text as 004)');
same(S0, S1, ['fns'], 'all functions identical (definitions, security definer, permissions)');
same(S0, S1, ['trg'], 'all triggers identical');
same(S0, S1, ['cols'], 'all columns identical (onboarding_v2 removed, nothing else)');
same(S0, S1, ['grants'], 'table permissions identical');
same(S0, S1, ['pol'], 'RLS policies identical');
same(S0, S1, ['data'], 'all data in all tables identical (row by row)');

// 2) rollback twice is harmless
await db.exec(sql('009_v2_onboarding_push_rollback.sql'));
same(S0, await snapshot(), ['fns', 'trg', 'cols', 'grants', 'pol', 'data'], 'rollback can run twice, still identical');

// 3) 009 again after rollback, and it works
await db.exec(sql('009_v2_onboarding_push.sql'));
await db.exec(sql('009_v2_onboarding_push.sql'));
ok(true, '009 runs again after the rollback (twice)');
await as(B, `insert into parking_offers (building_id, spot_label, starts_at, ends_at) values ($1,'חניה 9', now(), now()+interval '3 hours')`, [bid]);
ok((await db.query(`select count(*)::int c from notifications where type='parking_free'`)).rows[0].c === 2, 're-applied 009 works (parking_free sent)');
ok((await as(C, 'select send_test_push() r')).rows[0].r === 'queued', 're-applied 009 works (test push)');
await as(B, 'insert into onboarding_v2 (user_id) values ($1)', [B]);
const during = (await db.query(`select count(*)::int c from notifications`)).rows[0].c;
const offers = (await db.query(`select count(*)::int c from parking_offers`)).rows[0].c;

// 4) roll back again after activity: schema back to S0, activity rows kept
await db.exec(sql('009_v2_onboarding_push_rollback.sql'));
const S2 = await snapshot();
same(S0, S2, ['fns', 'trg', 'cols', 'grants', 'pol'], 'after activity: functions, triggers, columns, permissions, policies back to the original');
ok((await db.query(`select count(*)::int c from notifications`)).rows[0].c === during, 'rows created while 009 was active are kept');
ok((await db.query(`select count(*)::int c from parking_offers`)).rows[0].c === offers, 'parking offers kept');
ok(JSON.stringify((await db.query(`select id, onboarded_at, push_prefs from profiles order by id`)).rows.map((r) => [r.id, !!r.onboarded_at, r.push_prefs]))
  === JSON.stringify([[A, false, {}], [B, true, { building: false }], [C, false, {}]]), 'original profile data (v1 onboarding flag, preferences) unchanged');

// 5) the rest of the system still works after the rollback
const o = (await as(A, `insert into parking_offers (building_id, spot_label, starts_at, ends_at) values ($1,'חניה 3', now(), now()+interval '3 hours') returning id`, [bid])).rows[0].id;
ok((await as(B, 'select status from reserve_parking($1)', [o])).rows[0].status === 'booked', 'parking reservation (008) still works');
ok((await as(B, 'select status from release_parking($1)', [o])).rows[0].status === 'available', 'parking release (008) still works');
await db.exec('delete from push_outbox');
await as(A, `insert into posts (building_id, kind, title, body) values ($1,'announcement','מעלית','תחזוקה')`, [bid]);
ok((await db.query(`select count(*)::int c from notifications where type='announcement' and title like '%מעלית%'`)).rows[0].c >= 2, 'announcement notifications (002) still work');
ok((await db.query(`select count(*)::int c from push_outbox where user_id=$1`, [C])).rows[0].c >= 1, 'push queue (004) still fills for a subscribed resident');
ok(/permission|denied/.test(await denied(B, `select queue_push('${C}','x','y','z')`)), 'residents still cannot call queue_push');
ok(/permission|denied/.test(await denied(B, `insert into push_outbox (user_id, title) values ('${C}','spam')`)), 'residents still cannot write the push queue');
ok(/does not exist|function/.test(await denied(C, 'select send_test_push()')), 'send_test_push is gone after rollback');
done('migration 009 rollback');
