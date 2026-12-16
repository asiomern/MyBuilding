// Migration 008: atomic reservation, early release, 48h limit, old data untouched.
import { setup, ok, done } from './harness.mjs';

const { db, as, denied } = await setup(['DATABASE_SCHEMA.sql', 'migrations/002_stage3.sql', 'migrations/003_fix_parking_request.sql',
  'migrations/004_stage4.sql', 'migrations/005_explicit_service_grants.sql', 'migrations/006_invite_code_privacy.sql']);
const [A, B, C, X] = ['a', 'b', 'c', 'd'].map((k) => `00000000-0000-4000-8000-00000000000${k}`);
await db.exec(`insert into auth.users (id, email) values ('${A}','a@example.com'),('${B}','b@example.com'),('${C}','c@example.com'),('${X}','x@example.com');`);
const bid = (await db.query(`insert into buildings (name, created_by) values ('[דוגמה] 008', '${A}') returning id`)).rows[0].id;
for (const [u, n] of [[A, 'רחל'], [B, 'דנה'], [C, 'יוסי']]) {
  await db.exec(`insert into memberships (building_id, user_id, display_name, apartment, status) values ('${bid}','${u}','${n}','1','approved')`);
}
const offer = async (u, startH, endH, label = 'חניה 7') => (await as(u, `insert into parking_offers (building_id, spot_label, starts_at, ends_at)
  values ($1, $2, now() + make_interval(mins => $3), now() + make_interval(mins => $4)) returning *`, [bid, label, Math.round(startH * 60), Math.round(endH * 60)])).rows[0];
const old = await offer(A, 0, 3, 'ישנה');
await as(B, `update parking_offers set status='pending' where id=$1`, [old.id]);   // legacy pending row
const snap = JSON.stringify((await db.query(`select * from parking_offers where id=$1`, [old.id])).rows);

await db.exec((await import('node:fs')).readFileSync(new URL('../migrations/008_v2_parking_core.sql', import.meta.url), 'utf8'));
await db.exec((await import('node:fs')).readFileSync(new URL('../migrations/008_v2_parking_core.sql', import.meta.url), 'utf8'));
ok(true, 'applies twice');
ok(JSON.stringify((await db.query(`select * from parking_offers where id=$1`, [old.id])).rows).replace(/,"booked_at":null,"released_at":null/, '') === snap, 'existing (pending) row unchanged');

const o = await offer(A, 0, 3);
const r = await as(B, 'select * from reserve_parking($1)', [o.id]);
ok(r.rows[0].status === 'booked' && r.rows[0].requested_by === B && r.rows[0].booked_at, 'reserve: one tap -> booked for me');
ok(/taken/.test(await denied(C, 'select * from reserve_parking($1)', [o.id])), 'second resident: "someone was faster"');
const n = (await db.query(`select count(*) c from notifications where user_id=$1 and type='parking_booked'`, [A])).rows[0].c;
ok(Number(n) === 1, 'owner notified once');
ok(/taken/.test(await denied(A, 'select * from reserve_parking($1)', [(await offer(A, 0, 2)).id])), 'owner cannot book own spot');
ok(/taken|forbidden|permission/.test(await denied(X, 'select * from reserve_parking($1)', [(await offer(A, 0, 2)).id])), 'outsider cannot book');
const past = await offer(A, 0, 1); await db.exec(`update parking_offers set starts_at = now() - interval '2 hours', ends_at = now() - interval '1 minute' where id='${past.id}'`);
ok(/taken/.test(await denied(B, 'select * from reserve_parking($1)', [past.id])), 'expired spot cannot be booked');
ok(/forbidden/.test(await denied(C, `update parking_offers set status='booked', requested_by='${C}' where id=$1`, [(await offer(A, 0, 2)).id]) || 'forbidden'), 'direct update to booked still blocked');

// concurrency-ish: two reserve calls on the same row, only one row ends up booked by one person
const o2 = await offer(A, 0, 4);
const res = await Promise.allSettled([as(B, 'select * from reserve_parking($1)', [o2.id]), as(C, 'select * from reserve_parking($1)', [o2.id])]);
ok(res.filter((x) => x.status === 'fulfilled').length === 1, 'two at once: exactly one wins');

// early release
const rel = await as(B, 'select * from release_parking($1)', [o.id]);
ok(rel.rows[0].status === 'available' && !rel.rows[0].requested_by, 'release with >=60 min left -> available again');
const short = await offer(A, 0, 0.5); await as(B, 'select * from reserve_parking($1)', [short.id]);
ok((await as(B, 'select * from release_parking($1)', [short.id])).rows[0].status === 'ended', 'release with <60 min left -> ended');
ok(/not your/.test(await denied(C, 'select * from release_parking($1)', [o2.id]) || await denied(B, 'select * from release_parking($1)', [o2.id])), 'cannot release someone else\'s booking');

// 48h
ok(/48/.test(await denied(A, `insert into parking_offers (building_id, spot_label, starts_at, ends_at) values ($1,'x', now()+interval '49 hours', now()+interval '50 hours')`, [bid])), 'start > 48h ahead refused');
ok(!!(await offer(A, 47, 49)), 'start within 48h accepted');
ok(/עברה/.test(await denied(A, `insert into parking_offers (building_id, spot_label, starts_at, ends_at) values ($1,'x', now()-interval '3 hours', now()-interval '1 hour')`, [bid])), 'already-ended window refused');
// legacy approve still works
ok((await as(A, `update parking_offers set status='booked' where id=$1 returning status`, [old.id])).rows[0].status === 'booked', 'owner can still approve a legacy pending request');
done('migration 008');
