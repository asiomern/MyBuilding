// Migration 007 + rollback on a PRODUCTION-shaped DB (schema + 002-004, without 005/006).
import { setup, ok, done } from './harness.mjs';
import { readFileSync } from 'node:fs';

const PROD = ['DATABASE_SCHEMA.sql', 'migrations/002_stage3.sql', 'migrations/003_fix_parking_request.sql', 'migrations/004_stage4.sql'];
const m007 = readFileSync(new URL('../migrations/007_backup_read_grants.sql', import.meta.url), 'utf8');
const rb = readFileSync(new URL('../migrations/007_backup_read_grants_rollback.sql', import.meta.url), 'utf8');
const U = '00000000-0000-4000-8000-000000000007';

const q = async (db, s) => (await db.query(s)).rows;
const unreadable = async (db) => (await q(db, `select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind='r' and not has_table_privilege('service_role', c.oid, 'select') order by 1`)).map((r) => r.relname);
const svc = async (db) => JSON.stringify(await q(db, `select table_name, privilege_type from information_schema.role_table_grants
  where table_schema='public' and grantee='service_role' order by 1,2`));
const residents = async (db) => JSON.stringify([
  await q(db, `select table_name, grantee, privilege_type from information_schema.role_table_grants where table_schema='public' and grantee in ('anon','authenticated') order by 1,2,3`),
  await q(db, `select table_name, column_name, grantee, privilege_type from information_schema.column_privileges where table_schema='public' and grantee in ('anon','authenticated') order by 1,2,3,4`),
  await q(db, `select relname, relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and relkind='r' order by 1`),
  await q(db, `select tablename, policyname, cmd, qual, with_check from pg_policies where schemaname='public' order by 1,2`)]);
const aborts = async (db, sql) => { try { await db.exec(sql); return false; } catch (e) { await db.exec('rollback').catch(() => {}); return e.message; } };

// --- production-shaped DB, where service_role already had SELECT on one table before 007 ---
{
  const { db } = await setup(PROD);
  await db.exec(`insert into auth.users (id, email) values ('${U}', 'resident.one@realmail.co.il');
    insert into public.buildings (name, created_by) values ('בניין אמיתי לבדיקה', '${U}');
    grant select on public.buildings to service_role;
    revoke usage on schema public from public;`);   // so service_role lacks USAGE, to exercise that path
  const svc0 = await svc(db), res0 = await residents(db), count0 = (await q(db, 'select count(*) c from public.buildings'))[0].c;
  ok((await unreadable(db)).includes('app_feedback'), 'reproduces production: app_feedback unreadable by backup');

  const out = await db.exec(m007);
  const res = out.at(-1).rows[0];
  ok(/ok: all 24/.test(res.result), 'result: all 24 readable');
  ok(Number(res.tables_granted_now) === 23, `granted only the missing: ${res.tables_granted_now} (24 minus the 1 that already had it)`);
  ok(Number(res.schema_usage_added) === 1, 'USAGE on schema was missing -> added and recorded');
  ok((await unreadable(db)).length === 0, 'all 24 tables readable by backup');
  ok(await residents(db) === res0, 'residents/visitors: table + column privileges, RLS flags and policies unchanged');
  ok((await q(db, 'select count(*) c from public.buildings'))[0].c === count0, 'data unchanged');
  for (const p of ['insert', 'update', 'delete', 'truncate'])
    ok(!(await q(db, `select has_table_privilege('service_role','public.posts','${p}') h`))[0].h, `service_role got no ${p}`);
  ok(!(await q(db, "select has_schema_privilege('authenticated','backup_meta','usage') h"))[0].h, 'bookkeeping schema closed to residents');
  await db.exec('create table public.future_t (id int)');
  ok((await unreadable(db)).includes('future_t'), 'no automatic grant on future tables');
  await db.exec('drop table public.future_t');

  ok(/already applied/.test(await aborts(db, m007)), 'second run aborts (already applied), nothing changed');

  await db.exec(rb);
  ok(await svc(db) === svc0, 'rollback: service_role privileges exactly as before 007 (pre-existing SELECT kept)');
  ok(await residents(db) === res0, 'rollback: residents unchanged');
  ok(!(await q(db, "select 1 from pg_namespace where nspname='backup_meta'")).length, 'rollback: bookkeeping removed');
  ok(!(await q(db, "select has_schema_privilege('service_role','public','usage') h"))[0].h, 'rollback: USAGE (added by 007) removed again');
  ok(/not applied/.test(await aborts(db, rb)), 'rollback twice aborts safely');
  await db.exec(m007);
  ok((await unreadable(db)).length === 0, 'can be applied again after rollback');
}

// --- guards: wrong projects are refused and left untouched ---
{
  const { db } = await setup(PROD);
  await db.exec(`insert into auth.users (id, email) values ('${U}', 'demo.m007@example.com');
    insert into public.buildings (name, created_by) values ('[דוגמה] בית הדקל 12', '${U}');`);
  const s0 = await svc(db);
  ok(/no real resident|fictional/.test(await aborts(db, m007)), 'refused on TEST data ([דוגמה] building)');
  ok(await svc(db) === s0 && !(await q(db, "select 1 from pg_namespace where nspname='backup_meta'")).length, '...and nothing changed');
}
{
  const { db } = await setup([...PROD, 'migrations/005_explicit_service_grants.sql', 'migrations/006_invite_code_privacy.sql']);
  ok(/006 is present/.test(await aborts(db, m007)), 'refused where migration 006 exists (TEST project)');
}
{
  const { db } = await setup([]);
  ok(/missing tables/.test(await aborts(db, m007)), 'refused on an empty / unrelated database');
}
{ // USAGE already present -> not recorded, and rollback keeps it
  const { db } = await setup(PROD);
  await db.exec(`insert into auth.users (id, email) values ('${U}', 'resident.one@realmail.co.il'); grant usage on schema public to service_role;`);
  const r = (await db.exec(m007)).at(-1).rows[0];
  ok(Number(r.schema_usage_added) === 0, 'existing USAGE detected, not recorded');
  await db.exec(rb);
  ok((await q(db, "select has_schema_privilege('service_role','public','usage') h"))[0].h, 'rollback keeps pre-existing USAGE');
}
{ // final check before COMMIT: if grants did not take effect, everything is undone
  const { db } = await setup(PROD);
  await db.exec(`insert into auth.users (id, email) values ('${U}', 'resident.one@realmail.co.il');`);
  const broken = m007.replace(/do \$grant\$[\s\S]*?end \$grant\$;/, 'select 1;');
  ok(/still unreadable after grant/.test(await aborts(db, broken)), 'final check aborts when tables stay unreadable');
  ok(!(await q(db, "select 1 from pg_namespace where nspname='backup_meta'")).length, '...and the whole transaction was rolled back');
}
{ // TEST-project shape: 005 grants present (no 006, no [דוגמה])
  const { db } = await setup([...PROD, 'migrations/005_explicit_service_grants.sql']);
  await db.exec(`insert into auth.users (id, email) values ('${U}', 'resident.one@realmail.co.il');`);
  ok(/migration 005/.test(await aborts(db, m007)), 'refused where service_role has write grants (005 = TEST)');
}
{ // only fictional accounts
  const { db } = await setup(PROD);
  await db.exec(`insert into auth.users (id, email) values ('${U}', 'demo.x@example.com');`);
  ok(/no real resident/.test(await aborts(db, m007)), 'refused when all accounts are @example.com');
}
done('migration 007');
