// Migration 012: privacy consent – only the person's own act creates a record; nobody can forge, edit, delete,
// back-date or write for someone else; existing residents are NOT marked as consenting; rollback is clean.
import { setup, ok, done } from './harness.mjs';
import { readFileSync } from 'node:fs';
const sql = (f) => readFileSync(new URL('../migrations/' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const { db, as, denied } = await setup(['DATABASE_SCHEMA.sql', 'migrations/002_stage3.sql', 'migrations/003_fix_parking_request.sql',
  'migrations/004_stage4.sql', 'migrations/006_invite_code_privacy.sql', 'migrations/008_v2_parking_core.sql',
  'migrations/009_v2_onboarding_push.sql', 'migrations/010_push_cleanup_grant.sql', 'migrations/011_parking_cancel_notify.sql']);
const id = (k) => `00000000-0000-4000-8000-0000000000${k}`;
const [OLD1, OLD2, NEW1, NEW2, NEW3] = [id('01'), id('02'), id('11'), id('12'), id('13')];
// existing residents before 012
await db.exec(`insert into auth.users (id, email) values ('${OLD1}','o1@example.com'),('${OLD2}','o2@example.com')`);
const count = async (w = 'true') => +(await db.query(`select count(*) n from privacy_consents where ${w}`)).rows[0].n;

// an account created BEFORE 012 that carries privacy_version in its metadata: that field can be edited by the user
// afterwards (auth.updateUser), so it is NOT reliable evidence → never recorded in hindsight; the person sees the
// one-time notice and confirms in the app. Consent is recorded only at sign-up itself (trigger) or by the person's tap.
const [GAP1, GAP0] = [id('41'), id('40')];
await db.exec(`insert into auth.users (id, email, raw_user_meta_data, created_at) values
  ('${GAP1}','g1@example.com','{"full_name":"ג","privacy_version":"1"}', now() - interval '3 hours'),
  ('${GAP0}','g0@example.com','{"full_name":"ד","privacy_version":"1"}', timestamptz '2026-12-01 10:00+00')`);
await db.exec(sql('012_privacy_consent.sql'));
ok(await count(`user_id in ('${OLD1}','${OLD2}')`) === 0, 'after 012: existing residents are NOT marked as having consented');
const g = (await db.query(`select source, accepted_at = (select created_at from auth.users where id='${GAP1}') at_signup from privacy_consents where user_id='${GAP1}'`)).rows;
ok(g.length === 0 && await count(`user_id='${GAP0}'`) === 0, 'accounts from before 012 are NOT marked from (user-editable) metadata – they will be asked in the app');
ok(await count() === 0, 'after 012: 0 records – nobody marked without their own act');
await db.exec(`delete from auth.users where id in ('${GAP1}','${GAP0}')`);
const V = (await db.query('select privacy_policy_version() v')).rows[0].v;
ok(V === '1', 'current policy version: ' + V);
const cols = (await db.query(`select string_agg(column_name, ',' order by ordinal_position) c from information_schema.columns where table_name='privacy_consents'`)).rows[0].c;
ok(cols === 'user_id,policy_version,accepted_at,source', 'consent record holds only: ' + cols + ' (no e-mail, IP or device)');

// sign-up with the box ticked (form sends the version) → recorded; without → nothing; old/wrong version → nothing
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${NEW1}','n1@example.com', '{"full_name":"א","privacy_version":"${V}","terms_version":"1"}')`);
const refuse = (q) => db.exec(q).then(() => false, (e) => /privacy_consent_required/.test(e.message));
ok(await refuse(`insert into auth.users (id, email, raw_user_meta_data) values ('${NEW2}','n2@example.com', '{"full_name":"ב"}')`), 'SERVER enforcement: account creation without consent → refused');
ok(await refuse(`insert into auth.users (id, email, raw_user_meta_data) values ('${NEW3}','n3@example.com', '{"full_name":"ג","privacy_version":"0","terms_version":"1"}')`), 'SERVER enforcement: consent to an old version → refused');
ok(await refuse(`insert into auth.users (id, email) values ('${id('14')}','n4@example.com')`), 'SERVER enforcement: no metadata at all → refused');
ok(await refuse(`insert into auth.users (id, email, raw_user_meta_data) values ('${id('15')}','n5@example.com', '{"full_name":"ה","privacy_version":"${V}"}')`), 'SERVER enforcement: privacy policy only, without the terms → refused');
ok(await refuse(`insert into auth.users (id, email, raw_user_meta_data) values ('${id('16')}','n6@example.com', '{"full_name":"ו","terms_version":"1"}')`), 'SERVER enforcement: terms only, without the privacy policy → refused');
ok(+(await db.query(`select count(*) n from auth.users where id in ('${NEW2}','${NEW3}','${id('14')}','${id('15')}','${id('16')}')`)).rows[0].n === 0, 'refused sign-ups leave no account behind');
const tv = (await db.query('select terms_version() v')).rows[0].v;
ok(tv === '1', 'current terms version: ' + tv);
const tr = (await db.query(`select source from terms_consents where user_id='${NEW1}'`)).rows;
ok(tr.length === 1 && tr[0].source === 'signup', 'sign-up with the box ticked → a SEPARATE terms record (own version and time)');
const tcols = (await db.query(`select string_agg(column_name, ',' order by ordinal_position) c from information_schema.columns where table_name='terms_consents'`)).rows[0].c;
ok(tcols === 'user_id,terms_version,accepted_at,source', 'terms record holds only: ' + tcols);
const r1 = (await db.query(`select source, accepted_at > now() - interval '1 minute' fresh from privacy_consents where user_id='${NEW1}'`)).rows;
ok(r1.length === 1 && r1[0].source === 'signup' && r1[0].fresh, 'sign-up with the box ticked → one record (source signup, server time)');
ok((await db.query(`select full_name from profiles where id='${NEW1}'`)).rows[0]?.full_name === 'א', 'profile creation at sign-up still works');

// in-app acceptance: own, current version only, idempotent, server time
const t1 = (await as(OLD1, 'select accept_privacy_policy($1) t', [V])).rows[0].t;
ok(t1 && await count(`user_id='${OLD1}' and source='in_app'`) === 1, 'existing resident taps "קראתי ואני מאשר/ת" → one record (in_app)');
const t2 = (await as(OLD1, 'select accept_privacy_policy($1) t', [V])).rows[0].t;
ok(+new Date(t1) === +new Date(t2) && await count(`user_id='${OLD1}'`) === 1, 'tapping again → still one record, original time kept');
ok(/stale/.test(await denied(OLD2, 'select accept_privacy_policy($1)', ['0'])), 'an old version cannot be accepted');
{ const d = await denied(null, 'select accept_privacy_policy($1)', [V]); ok(d && d !== 'no-rows', 'not signed in → refused: ' + d); }
ok(await count(`user_id='${OLD2}'`) === 0, 'OLD2 (did nothing) still has no record');
const tcount = async (w = 'true') => +(await db.query(`select count(*) n from terms_consents where ${w}`)).rows[0].n;
ok(await tcount(`user_id='${OLD1}'`) === 0, 'accepting only the privacy policy (older app) does not mark the terms');
const l1 = (await as(OLD1, 'select accept_legal_documents($1,$2) t', [V, '1'])).rows[0].t;
ok(l1 && await tcount(`user_id='${OLD1}' and source='in_app'`) === 1 && await count(`user_id='${OLD1}'`) === 1, 'in-app "קראתי ואני מאשר/ת" → terms recorded, privacy record kept (no duplicate)');
const pt1 = (await db.query(`select accepted_at from privacy_consents where user_id='${OLD1}'`)).rows[0].accepted_at;
await as(OLD1, 'select accept_legal_documents($1,$2)', [V, '1']);
ok(await tcount(`user_id='${OLD1}'`) === 1 && +new Date((await db.query(`select accepted_at from privacy_consents where user_id='${OLD1}'`)).rows[0].accepted_at) === +new Date(pt1), 'accepting again: no duplicates, original times kept');
ok(/stale/.test(await denied(OLD2, 'select accept_legal_documents($1,$2)', [V, '0'])), 'an old terms version cannot be accepted');
{ const d = await denied(null, 'select accept_legal_documents($1,$2)', [V, '1']); ok(d && d !== 'no-rows', 'not signed in → refused: ' + d); }
ok(!!await denied(OLD2, `insert into terms_consents (user_id, terms_version, source) values ($1,'1','in_app')`, [OLD2]), 'direct insert into terms records → refused');
ok(!!await denied(OLD1, `update terms_consents set accepted_at = now() - interval '1 year' where user_id=$1`, [OLD1]), 'back-dating a terms record → refused');
ok((await as(OLD2, 'select user_id from terms_consents')).rows.length === 0, 'a resident sees only their own terms records');

// direct writes from the app are impossible (no grants), for self or others; cannot back-date or delete
const forge = await denied(OLD2, `insert into privacy_consents (user_id, policy_version, source) values ($1,$2,'in_app')`, [OLD2, V]);
ok(forge && forge !== 'no-rows', 'direct insert (even for myself) → refused: ' + forge);
ok(!!await denied(OLD2, `insert into privacy_consents (user_id, policy_version, source) values ($1,$2,'in_app')`, [NEW2, V]), 'insert for someone else → refused');
ok(!!await denied(OLD1, `update privacy_consents set accepted_at = now() - interval '1 year' where user_id=$1`, [OLD1]), 'back-dating my own record → refused');
ok(!!await denied(OLD1, `update privacy_consents set accepted_at = now() where user_id=$1`, [NEW1]), "editing someone else's record → refused");
ok(!!await denied(OLD1, `delete from privacy_consents where user_id=$1`, [OLD1]), 'deleting a record → refused');
ok(!!await denied(null, 'select * from privacy_consents'), 'anonymous cannot read');
// reading: own rows only
const mine = (await as(OLD1, 'select user_id from privacy_consents')).rows;
ok(mine.length === 1 && mine[0].user_id === OLD1, 'a resident sees only their own record');
// accept_privacy_policy cannot be pointed at another user (it takes no user argument)
ok((await db.query(`select pronargs from pg_proc where proname='accept_privacy_policy'`)).rows[0].pronargs === 1, 'accept_privacy_policy has no user parameter (always the caller)');
const anonExec = (await db.query(`select has_function_privilege('anon','public.accept_privacy_policy(text)','execute') a`)).rows[0].a;
ok(anonExec === false, 'anonymous cannot call accept_privacy_policy');
ok((await db.query(`select has_table_privilege('service_role','public.privacy_consents','select') s`)).rows[0].s, 'weekly backup (service_role) can read the table');
// account deletion removes the person's consent rows
await db.exec(`delete from auth.users where id='${NEW1}'`);
ok(await count(`user_id='${NEW1}'`) === 0, 'deleted account → its consent record is removed');

// re-running 012 over existing records: no duplicates, nothing changed
const snap = async () => JSON.stringify([(await db.query('select user_id, policy_version, accepted_at, source from privacy_consents order by 1,2')).rows, (await db.query('select user_id, terms_version, accepted_at, source from terms_consents order by 1,2')).rows]);
const s0 = await snap(); await db.exec(sql('012_privacy_consent.sql')); await db.exec(sql('012_privacy_consent.sql'));
ok(await snap() === s0, 're-running 012 twice over existing records: no duplicates, times and sources unchanged');

// SAFE rollback (going back to an app without the consent box): pause enforcement only – records stay
const before = await count();
await db.exec(sql('012_privacy_consent_pause_enforcement.sql'));
ok(await count() === before && before > 0, `pause enforcement: all ${before} consent record(s) kept`);
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${id('31')}','p@example.com','{"full_name":"פ"}')`);
ok(await count(`user_id='${id('31')}'`) === 0, 'paused: an old-app sign-up (no consent) is accepted and NOT marked as consenting');
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${id('32')}','p2@example.com','{"full_name":"פ","privacy_version":"${V}","terms_version":"1"}')`);
ok(await count(`user_id='${id('32')}' and source='signup'`) === 1, 'paused: a sign-up with consent is still recorded');
await db.exec(sql('012_privacy_consent_resume_enforcement.sql'));
ok(await refuse(`insert into auth.users (id, email, raw_user_meta_data) values ('${id('33')}','p3@example.com','{"full_name":"פ"}')`), 'resume enforcement: sign-up without consent refused again');
ok(await count() === before + 1, 'resume: records untouched');

// rollback, then re-apply (repeatable)
await db.exec(sql('012_privacy_consent_rollback.sql'));
const gone = (await db.query(`select to_regclass('public.privacy_consents') t, (select count(*) from pg_trigger where tgname='on_auth_user_consent') g`)).rows[0];
ok(gone.t === null && +gone.g === 0, 'rollback removes table, functions and trigger');
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${id('21')}','r@example.com','{"full_name":"ר"}')`);
ok(true, 'after rollback, sign-up works again without consent (enforcement removed)');
await db.exec(sql('012_privacy_consent.sql')); await db.exec(sql('012_privacy_consent.sql'));
ok(await count() === 0, 're-applying 012 (twice) works and still marks nobody');
done('migration 012');
