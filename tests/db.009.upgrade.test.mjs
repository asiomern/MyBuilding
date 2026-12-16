// Upgrade from the FIRST version of 009 (installed in TEST: column profiles.onboarded_v2_at) to the current one.
// Paths: old → 009 → 009a must equal a fresh install of the current 009 (marks kept);
//        the rollback must return to the pre-009 state from every state (old / intermediate / new).
import { setup, ok, done } from './harness.mjs';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
const norm = (s) => s.replace(/\r\n/g, '\n');
const sql = (f) => norm(readFileSync(new URL('../migrations/' + f, import.meta.url), 'utf8'));
const OLD = norm(execSync('git show 7495b31:migrations/009_v2_onboarding_push.sql', { encoding: 'utf8' }));   // the version applied in TEST
const NEW = sql('009_v2_onboarding_push.sql'), UP = sql('009a_v2_upgrade_from_first_009.sql'), RB = sql('009_v2_onboarding_push_rollback.sql');
const BASE = ['DATABASE_SCHEMA.sql', 'migrations/002_stage3.sql', 'migrations/003_fix_parking_request.sql', 'migrations/004_stage4.sql',
  'migrations/005_explicit_service_grants.sql', 'migrations/006_invite_code_privacy.sql', 'migrations/008_v2_parking_core.sql'];
const [A, B, C] = ['a', 'b', 'c'].map((k) => `00000000-0000-4000-8000-00000000000${k}`);

async function fresh() {
  const env = await setup(BASE);
  const { db, as } = env;
  await db.exec(`insert into auth.users (id, email) values ('${A}','a@example.com'),('${B}','b@example.com'),('${C}','c@example.com');`);
  const bid = (await db.query(`insert into buildings (name, created_by) values ('[דוגמה] up', '${A}') returning id`)).rows[0].id;
  for (const [u, n, r] of [[A, 'רחל', 'committee'], [B, 'דנה', 'resident'], [C, 'יוסי', 'resident']]) {
    await db.exec(`insert into memberships (building_id, user_id, display_name, apartment, status, role) values ('${bid}','${u}','${n}','1','approved','${r}')`);
  }
  await db.exec(`update profiles set onboarded_at = now(), push_prefs = '{"building":false}' where id = '${B}';
    insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ('${C}','https://push.example/c','k','a');`);
  await as(A, `insert into parking_offers (building_id, spot_label, starts_at, ends_at) values ($1,'חניה 1', now(), now()+interval '3 hours')`, [bid]);
  await as(A, `insert into posts (building_id, kind, title, body) values ($1,'announcement','מים','סגירת מים')`, [bid]);
  return { ...env, bid };
}
async function snapshot(db, { skipData = [] } = {}) {
  const q = async (s) => JSON.stringify((await db.query(s)).rows);
  const r = {
    fns: await q(`select p.oid::regprocedure::text sig, md5(pg_get_functiondef(p.oid)) def, p.prosecdef, coalesce(p.proacl::text,'') acl
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f' order by 1`),
    trg: await q(`select c.relname, t.tgname, md5(pg_get_triggerdef(t.oid)) from pg_trigger t join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and not t.tgisinternal order by 1, 2`),
    cols: await q(`select table_name, column_name, data_type, column_default, is_nullable from information_schema.columns where table_schema='public' order by 1, 2`),
    grants: await q(`select table_name, grantee, privilege_type from information_schema.role_table_grants where table_schema='public' order by 1, 2, 3`),
    pol: await q(`select tablename, policyname, cmd, roles::text, qual, with_check from pg_policies where schemaname='public' order by 1, 2`),
    rls: await q(`select relname, relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and relkind='r' order by 1`),
  };
  const tables = (await db.query(`select table_name t from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1`)).rows.map((x) => x.t);
  const data = {};
  for (const t of tables) if (!skipData.includes(t)) data[t] = (await db.query(`select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) h from public."${t}" x`)).rows[0].h;
  r.data = JSON.stringify(data);
  return r;
}
const same = (a, b, keys, label) => { const d = keys.filter((k) => a[k] !== b[k]); ok(!d.length, `${label}${d.length ? ' — differs: ' + d.join(', ') : ''}`); };
const ALL = ['fns', 'trg', 'cols', 'grants', 'pol', 'rls'];
const markCount = async (db) => (await db.query(`select count(*)::int c from onboarding_v2`)).rows[0].c;

// reference: a fresh install of the CURRENT 009
const R = await fresh();
const before = await snapshot(R.db);
await R.db.exec(NEW);
const target = await snapshot(R.db, { skipData: ['notifications'] });

// ---- path 1: old installed (like TEST now) → 009 → 009a ----
{
  const { db, as } = await fresh();
  const pre = await snapshot(db, { skipData: ['notifications'] });
  await db.exec(OLD);
  ok((await db.query(`select count(*)::int c from information_schema.columns where table_name='profiles' and column_name='onboarded_v2_at'`)).rows[0].c === 1
    && !(await db.query(`select to_regclass('public.onboarding_v2') r`)).rows[0].r, 'state like TEST: old column, no new table');
  await as(B, `update profiles set onboarded_v2_at = '2026-12-16 15:30+00' where id = $1`, [B]);   // a mark made with the old version
  ok(/run the current 009/.test(await db.exec(UP).then(() => '', async (e) => { await db.exec('rollback'); return e.message; })), '009a before 009: refused, nothing changed');
  ok((await db.query(`select onboarded_v2_at from profiles where id=$1`, [B])).rows[0].onboarded_v2_at, '…the old mark is still there');
  await db.exec(NEW);
  ok(true, 'current 009 runs on top of the old one');
  ok((await db.query(`select count(*)::int c from information_schema.columns where table_name='profiles' and column_name='onboarded_v2_at'`)).rows[0].c === 1, 'intermediate: column still there (nothing lost yet)');
  await db.exec(UP);
  ok(await markCount(db) === 1 && (await db.query(`select done_at from onboarding_v2 where user_id=$1`, [B])).rows[0].done_at.toISOString() === '2026-12-16T15:30:00.000Z',
    '009a moved the existing mark, with its original time');
  await db.exec(UP);
  ok(await markCount(db) === 1, '009a twice: harmless');
  await db.exec(`delete from onboarding_v2`);   // compare structure + other data with the fresh install
  const s = await snapshot(db, { skipData: ['notifications'] });
  const sRows = await snapshot(db, { skipData: ['notifications', 'onboarding_v2'] });
  same(target, s, ALL, 'after upgrade: structure identical to a fresh install of the current 009 (functions, triggers, columns, permissions, policies, RLS)');
  same(pre, sRows, ['data'], 'after upgrade: every existing row identical to before the old 009 (profiles included)');
  // rollback from the new structure
  await db.exec(RB);
  same(before, await snapshot(db, { skipData: ['notifications'] }), ALL, 'rollback after the upgrade → original state');
  await db.exec(NEW); ok(true, '009 can be applied again after that');
}
// ---- path 2: rollback straight from the old installed version ----
{
  const { db } = await fresh();
  const b = await snapshot(db);
  await db.exec(OLD);
  await db.exec(RB);
  same(b, await snapshot(db), [...ALL, 'data'], 'rollback from the OLD version → original state, data identical');
}
// ---- path 3: rollback from the intermediate state (009 run, 009a not yet) ----
{
  const { db } = await fresh();
  const b = await snapshot(db);
  await db.exec(OLD); await db.exec(NEW);
  await db.exec(RB);
  same(b, await snapshot(db), [...ALL, 'data'], 'rollback from the intermediate state → original state, data identical');
  await db.exec(RB); same(b, await snapshot(db), ALL, 'rollback twice: harmless');
}
// ---- path 4: 009a on a fresh current install does nothing ----
{
  const { db } = await fresh();
  await db.exec(NEW); const s0 = await snapshot(db);
  await db.exec(UP);
  same(s0, await snapshot(db), [...ALL, 'data'], '009a on a database that never had the old column: no change');
}
// ---- lock rules in the files ----
const strip = (s) => s.replace(/--.*$/gm, '');
ok(!/access exclusive/i.test(strip(NEW)) && !/drop\s+trigger/i.test(strip(NEW)), '009: no ACCESS EXCLUSIVE, no DROP TRIGGER');
ok((strip(UP).match(/lock table/gi) || []).length === 1 && /nowait/i.test(strip(UP)), '009a: a single lock (profiles), NOWAIT');
done('009 upgrade from the first version');
