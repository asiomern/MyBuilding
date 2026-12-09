// Runs DATABASE_SCHEMA.sql inside PGlite (real Postgres in WASM) on top of a
// minimal stub of Supabase's auth/storage schemas, then checks RLS & triggers
// as different users. Usage: node tests/db.test.mjs
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
process.on('unhandledRejection', e => { console.error('ERROR:', e.message, e.position ? `(pos ${e.position})` : '', e.where ?? ''); process.exit(1); });

const schema = readFileSync(new URL('../DATABASE_SCHEMA.sql', import.meta.url), 'utf8');
const db = new PGlite();

const SUPABASE_STUB = `
create role anon nologin; create role authenticated nologin;
create schema auth; create schema storage;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean,
  file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(),
  bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'),1)-1] $$;
grant usage on schema public, auth, storage to anon, authenticated;
grant all on storage.objects to authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
`;

let pass = 0, fail = 0;
const ok = (cond, msg) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); };

async function as(uid, sql, params = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false);`);
  await db.exec(uid ? 'set role authenticated' : 'set role anon');
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); }
}
async function denied(uid, sql, params = []) {
  try { const r = await as(uid, sql, params); return r.affectedRows === 0 ? 'no-rows' : false; }
  catch (e) { return e.message; }
}

await db.exec(SUPABASE_STUB);
// pgcrypto may not be bundled in PGlite: provide gen_random_bytes if missing
let schemaToRun = schema;
try { await db.exec('create extension if not exists pgcrypto'); }
catch {
  schemaToRun = schema.replace(/create extension if not exists pgcrypto;/, () =>
    `create function gen_random_bytes(n int) returns bytea language sql as
     $$ select decode(substr(md5(random()::text) || md5(random()::text), 1, n*2), 'hex') $$;`);
}
await db.exec(schemaToRun);
ok(true, 'schema applied without errors');

const A = '00000000-0000-0000-0000-00000000000a';   // building 1 admin
const B = '00000000-0000-0000-0000-00000000000b';   // building 1 resident
const C = '00000000-0000-0000-0000-00000000000c';   // building 2 admin (outsider)
for (const [id, n] of [[A, 'Alice'], [B, 'Bob'], [C, 'Carol']])
  await db.query(`insert into auth.users(id, raw_user_meta_data) values ($1, jsonb_build_object('full_name', $2::text))`, [id, n]);
ok((await db.query('select count(*)::int c from profiles')).rows[0].c === 3, 'profiles auto-created on signup');

const b1 = (await as(A, `select * from create_building('בניין א','רחוב 1','אליס','1')`)).rows[0];
const b2 = (await as(C, `select * from create_building('בניין ב','רחוב 2','קרול','9')`)).rows[0];
ok(b1.invite_code?.length === 8, 'create_building returns invite code');

// Join flow
ok(!!(await denied(B, `insert into memberships(building_id,user_id,display_name,apartment) values ($1,$2,'x','1')`, [b1.id, B])),
   'direct insert into memberships is blocked (must use RPC)');
ok(!!(await denied(B, `select request_join('WRONG123','בוב','2')`)), 'wrong invite code rejected');
await as(B, `select request_join($1,'בוב','2')`, [b1.invite_code]);
ok((await as(B, `select * from posts where building_id=$1`, [b1.id])).rows.length === 0, 'pending member sees no posts');
ok((await as(A, `select count(*)::int c from notifications where type='join_request'`)).rows[0].c === 1, 'admin notified of join request');
ok(!!(await denied(B, `update memberships set status='approved' where building_id=$1 and user_id=$2`, [b1.id, B])),
   'pending member cannot self-approve');
ok(!!(await denied(B, `update memberships set role='admin' where building_id=$1 and user_id=$2`, [b1.id, B])),
   'member cannot self-promote');
await as(A, `update memberships set status='approved' where building_id=$1 and user_id=$2`, [b1.id, B]);
ok((await as(B, `select status from memberships where building_id=$1 and user_id=$2`, [b1.id, B])).rows[0].status === 'approved', 'admin approves member');

// Posts
const pA = (await as(A, `insert into posts(building_id,author_id,title,body) values ($1,$2,'שלום לכולם','תוכן') returning *`, [b1.id, A])).rows[0];
ok((await as(B, `select * from posts where id=$1`, [pA.id])).rows.length === 1, 'B sees A post in same building');
ok((await as(C, `select * from posts where id=$1`, [pA.id])).rows.length === 0, 'C (other building) cannot see A post');
ok((await as(C, `select * from buildings where id=$1`, [b1.id])).rows.length === 0, 'C cannot read building 1');
ok((await as(C, `select * from memberships where building_id=$1`, [b1.id])).rows.length === 0, 'C cannot read building 1 members');
ok(!!(await denied(C, `insert into posts(building_id,author_id,title) values ($1,$2,'פריצה')`, [b1.id, C])), 'C cannot post into building 1');
ok(await denied(B, `update posts set title='hacked' where id=$1`, [pA.id]) === 'no-rows', 'B cannot edit A personal post');
ok(await denied(B, `delete from posts where id=$1`, [pA.id]) === 'no-rows', 'B cannot delete A personal post');
ok(!!(await denied(B, `insert into posts(building_id,author_id,title,kind) values ($1,$2,'רשמי','announcement')`, [b1.id, B])), 'resident cannot publish announcement');
ok(!!(await denied(B, `insert into posts(building_id,author_id,title,pinned) values ($1,$2,'נעוץ',true)`, [b1.id, B])), 'resident cannot pin');
const spoof = (await as(B, `insert into posts(building_id,author_id,title) values ($1,$2,'מתחזה') returning author_id`, [b1.id, A])).rows[0];
ok(spoof.author_id === B, 'author_id is forced to the real user (no impersonation)');
await as(A, `update posts set is_shared=true where id=$1`, [pA.id]);
const edited = await as(B, `update posts set body='עודכן ע"י בוב' where id=$1 returning updated_by`, [pA.id]);
ok(edited.rows[0]?.updated_by === B, 'B can edit a SHARED post; updated_by recorded');
ok(!!(await denied(B, `update posts set pinned=true where id=$1`, [pA.id])), 'B cannot pin a shared post');
const hist = await as(B, `select action from audit_log where table_name='posts' and row_id=$1 order by id`, [pA.id]);
ok(hist.rows.map(r => r.action).join(',') === 'insert,update,update', 'post change history recorded');
ok((await as(C, `select * from audit_log where building_id=$1`, [b1.id])).rows.length === 0, 'C cannot read building 1 history');

// Comments + notifications
await as(B, `insert into comments(building_id,post_id,author_id,body) values ($1,$2,$3,'תגובה')`, [b1.id, pA.id, B]);
ok((await as(A, `select count(*)::int c from notifications where type='comment'`)).rows[0].c === 1, 'post author notified of comment');
ok((await as(B, `select count(*)::int c from notifications where user_id=$1`, [A])).rows[0].c === 0, 'B cannot read A notifications');
ok(!!(await denied(C, `insert into comments(building_id,post_id,author_id,body) values ($1,$2,$3,'x')`, [b2.id, pA.id, C])), 'cross-building comment rejected');

// Lending flow
const lend = (await as(A, `insert into posts(building_id,author_id,kind,title,status) values ($1,$2,'lend','מקדחה','available') returning *`, [b1.id, A])).rows[0];
const req = (await as(B, `insert into post_requests(building_id,post_id,requester_id,message,from_date,to_date) values ($1,$2,$3,'אפשר?','2026-12-10','2026-12-11') returning *`, [b1.id, lend.id, B])).rows[0];
ok(!!(await denied(B, `update post_requests set status='approved' where id=$1`, [req.id])), 'requester cannot approve own request');
await as(A, `update post_requests set status='approved' where id=$1`, [req.id]);
ok((await as(B, `select status from posts where id=$1`, [lend.id])).rows[0].status === 'lent', 'approval marks item as lent');
await as(A, `update post_requests set status='returned' where id=$1`, [req.id]);
ok((await as(B, `select status from posts where id=$1`, [lend.id])).rows[0].status === 'available', 'return marks item available');
ok((await as(B, `select count(*)::int c from notifications where type='request_approved'`)).rows[0].c === 1, 'requester notified of approval');

// Issues
const iss = (await as(B, `insert into issues(building_id,reporter_id,title,location,status) values ($1,$2,'נזילה','חדר מדרגות','done') returning *`, [b1.id, B])).rows[0];
ok(iss.status === 'new', 'new issue always starts as "new"');
ok(!!(await denied(B, `update issues set status='done' where id=$1`, [iss.id])), 'resident cannot change issue status');
await as(A, `update issues set status='in_progress' where id=$1`, [iss.id]);
ok((await as(B, `select count(*)::int c from notifications where type='issue_status'`)).rows[0].c === 1, 'reporter notified of status change');
ok(await denied(B, `delete from issues where id=$1`, [iss.id]) === 'no-rows', 'resident cannot delete issue');

// Storage
ok(!(await denied(B, `insert into storage.objects(bucket_id,name) values ('building-media',$1)`, [`${b1.id}/${B}/a.jpg`])), 'member can upload to own folder');
ok(!!(await denied(B, `insert into storage.objects(bucket_id,name) values ('building-media',$1)`, [`${b1.id}/${A}/a.jpg`])), 'member cannot upload into another user folder');
ok(!!(await denied(C, `insert into storage.objects(bucket_id,name) values ('building-media',$1)`, [`${b1.id}/${C}/a.jpg`])), 'outsider cannot upload to building 1');
ok((await as(C, `select * from storage.objects where name like $1`, [`${b1.id}/%`])).rows.length === 0, 'outsider cannot list building 1 files');

// Admin safety
ok(!!(await denied(A, `update memberships set role='resident' where building_id=$1 and user_id=$2`, [b1.id, A])), 'last admin cannot demote self');
ok(!!(await denied(B, `update profiles set is_platform_admin=true where id=$1`, [B])), 'user cannot make self platform admin');
ok((await as(null, `select * from posts`).catch(() => ({ rows: [] }))).rows.length === 0, 'anonymous sees nothing');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
