// Shared PGlite harness: Supabase auth/storage stubs + helpers to run SQL as a given user.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const STUB = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}', created_at timestamptz default now());   -- as in Supabase
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'),1)-1] $$;
grant usage on schema public, auth, storage to anon, authenticated;
grant all on storage.objects to authenticated;
create function gen_random_bytes(n int) returns bytea language sql as
  $$ select decode(substr(md5(random()::text) || md5(random()::text), 1, n*2), 'hex') $$;
`;
export async function setup(files) {
  const db = new PGlite();
  await db.exec(STUB);
  for (const f of files) {
    const sql = readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/create extension if not exists pgcrypto;/, '');
    await db.exec(sql);
  }
  const as = async (uid, sql, params = []) => {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false);`);
    await db.exec(uid ? 'set role authenticated' : 'set role anon');
    try { return await db.query(sql, params); } finally { await db.exec('reset role'); }
  };
  const denied = async (uid, sql, params = []) => {
    try { const r = await as(uid, sql, params); return r.affectedRows === 0 && !r.rows.length ? 'no-rows' : false; }
    catch (e) { return e.message; }
  };
  return { db, as, denied };
}
let pass = 0, fail = 0;
export const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };
export const done = (label) => { console.log(`\n${label}: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); };
