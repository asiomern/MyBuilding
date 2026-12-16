// Migration 007 on a PRODUCTION-shaped DB (schema + 002-004, without 005): backup gets SELECT, nothing else changes.
import { setup, ok, done } from './harness.mjs';
import { readFileSync } from 'node:fs';

const { db } = await setup(['DATABASE_SCHEMA.sql', 'migrations/002_stage3.sql', 'migrations/003_fix_parking_request.sql', 'migrations/004_stage4.sql']);
const m007 = readFileSync(new URL('../migrations/007_backup_read_grants.sql', import.meta.url), 'utf8');
const missing = async () => (await db.query(`select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in ('r','p') and not has_table_privilege('service_role', c.oid, 'select') order by 1`)).rows.map((r) => r.relname);
const snapshot = async () => JSON.stringify((await db.query(`select table_name, grantee, privilege_type from information_schema.role_table_grants
  where table_schema='public' and grantee in ('anon','authenticated') order by 1,2,3`)).rows);
const colSnap = async () => JSON.stringify((await db.query(`select table_name, column_name, grantee, privilege_type from information_schema.column_privileges
  where table_schema='public' and grantee in ('anon','authenticated') order by 1,2,3,4`)).rows);
const rls = async () => JSON.stringify((await db.query(`select relname, relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and relkind='r' order by 1`)).rows);
const policies = async () => JSON.stringify((await db.query(`select tablename, policyname, cmd, qual, with_check from pg_policies where schemaname='public' order by 1,2`)).rows);

const before = await missing();
ok(before.includes('app_feedback'), `reproduces production: service_role cannot read ${before.join(', ')}`);
const [g0, c0, r0, p0] = [await snapshot(), await colSnap(), await rls(), await policies()];
await db.exec("insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000007', 'demo.m007@example.com')");
const rows0 = (await db.query('select count(*) c from public.profiles')).rows[0].c;

const r = await db.exec(m007);
ok(r.at(-1).rows.length === 0, "migration's own check query returns 0 rows");
ok((await missing()).length === 0, 'service_role can now SELECT every public table');
await db.exec(m007);
ok((await missing()).length === 0, 'idempotent (second run ok)');
ok(await snapshot() === g0, 'resident/visitor table privileges unchanged');
ok(await colSnap() === c0, 'resident/visitor column privileges unchanged');
ok(await rls() === r0, 'RLS enabled/disabled flags unchanged');
ok(await policies() === p0, 'RLS policies unchanged');
ok((await db.query('select count(*) c from public.profiles')).rows[0].c === rows0, 'data unchanged');
for (const priv of ['insert', 'update', 'delete'])
  ok(!(await db.query(`select has_table_privilege('service_role','public.app_feedback','${priv}') h`)).rows[0].h, `service_role got no ${priv} on app_feedback`);
await db.exec('create table public.future_t (id int)');
ok((await missing()).length === 0, 'future tables readable by backup (default privileges)');
done('migration 007');
