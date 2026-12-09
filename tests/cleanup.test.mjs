// Proves tests/cleanup_test_data.sql deletes only test data and aborts on any doubt.
import { readFileSync } from 'node:fs';
import { setup, ok, done } from './harness.mjs';

const CLEAN = readFileSync(new URL('./cleanup_test_data.sql', import.meta.url), 'utf8');
const PREVIEW = readFileSync(new URL('./cleanup_preview.sql', import.meta.url), 'utf8');
const files = ['DATABASE_SCHEMA.sql', 'migrations/002_stage3.sql', 'migrations/003_fix_parking_request.sql', 'migrations/004_stage4.sql'];

async function world() {
  const env = await setup(files);
  const { db, as } = env;
  const U = (n) => `00000000-0000-0000-0000-0000000000${n}`;
  const users = {
    real: [U('a1'), 'resident.real@gmail.com'],
    lookalike: [U('a2'), 'mybuilding.test.fake@gmail.com'],           // similar, but not a test address
    tricky: [U('a3'), 'x.mybuilding.test.r1.a@example.com'],          // prefix trick
    t1: [U('b1'), 'mybuilding.test.run1.admin@example.com'],
    t2: [U('b2'), 'mybuilding.test.run1.res@example.com'],
  };
  for (const [id, email] of Object.values(users))
    await db.query(`insert into auth.users(id,email,raw_user_meta_data) values ($1,$2,'{"full_name":"x"}')`, [id, email]);
  const realB = (await as(users.real[0], `select * from create_building('בניין אמיתי','רח 1','אפרת','1')`)).rows[0];
  const testB = (await as(users.t1[0], `select * from create_building('[TEST] בניין','רח 2','בדיקה','2')`)).rows[0];
  await as(users.t2[0], `select request_join($1,'בדיקה2','3')`, [testB.invite_code]);
  await as(users.t1[0], `update memberships set status='approved' where user_id=$1`, [users.t2[0]]);
  await as(users.real[0], `insert into posts(building_id,kind,title,body) values ($1,'announcement','אמיתי','תוכן')`, [realB.id]);
  await as(users.t1[0], `insert into posts(building_id,kind,title,body) values ($1,'announcement','בדיקה','תוכן')`, [testB.id]);
  return { ...env, users, realB, testB };
}
const count = async (db, sql, p = []) => (await db.query(sql, p)).rows[0].c;

// 0. Preview: read-only, lists what would go, flags problems
{
  const { db, as, users, realB } = await world();
  const snap = async () => JSON.stringify((await db.query(`select (select count(*) from auth.users) u, (select count(*) from buildings) b, (select count(*) from posts) p`)).rows);
  const s0 = await snap();
  const rows = (await db.query(PREVIEW)).rows;
  ok(await snap() === s0, 'preview deletes nothing');
  ok(rows.filter((r) => r.what.includes('משתמש בדיקה שיימחק')).length === 2, 'preview lists exactly the 2 test users');
  ok(rows.filter((r) => r.what.includes('בניין בדיקה שיימחק')).length === 1, 'preview lists exactly the 1 test building');
  ok(!rows.some((r) => r.what.includes('עצירה')), 'preview: no warnings on clean data');
  await as(users.t2[0], `select request_join($1,'x','7')`, [realB.invite_code]);
  ok((await db.query(PREVIEW)).rows.some((r) => r.what.includes('עצירה')), 'preview warns when the real script would abort');
}
// 1. Normal run: only test data disappears
{
  const { db, users, realB, testB } = await world();
  await db.exec(CLEAN);
  ok(await count(db, `select count(*)::int c from auth.users where id=$1`, [users.real[0]]) === 1, 'real user survives');
  ok(await count(db, `select count(*)::int c from auth.users where id=$1`, [users.lookalike[0]]) === 1, 'look-alike email (gmail) survives');
  ok(await count(db, `select count(*)::int c from auth.users where id=$1`, [users.tricky[0]]) === 1, 'prefixed email survives');
  ok(await count(db, `select count(*)::int c from buildings where id=$1`, [realB.id]) === 1, 'real building survives');
  ok(await count(db, `select count(*)::int c from posts where building_id=$1`, [realB.id]) === 1, 'real post survives');
  ok(await count(db, `select count(*)::int c from memberships where building_id=$1`, [realB.id]) === 1, 'real membership survives');
  ok(await count(db, `select count(*)::int c from buildings where id=$1`, [testB.id]) === 0, 'test building deleted');
  ok(await count(db, `select count(*)::int c from auth.users where email like 'mybuilding.test.run1.%'`) === 0, 'test users deleted');
}
// 2. Real person joined a test building -> abort, nothing deleted
{
  const { db, as, users, testB } = await world();
  await as(users.real[0], `select request_join($1,'אמיתי','5')`, [testB.invite_code]);
  let err = ''; try { await db.exec(CLEAN); } catch (e) { err = e.message; } finally { await db.exec('rollback').catch(() => {}); }
  ok(/ABORT/.test(err), 'aborts when a real member is in a test building');
  ok(await count(db, `select count(*)::int c from auth.users`) === 5, 'abort: no user deleted');
  ok(await count(db, `select count(*)::int c from buildings`) === 2, 'abort: no building deleted');
}
// 3. Test user created a non-[TEST] building -> abort
{
  const { db, as, users } = await world();
  await as(users.t2[0], `select * from create_building('בניין רגיל','רח 3','x','1')`);
  let err = ''; try { await db.exec(CLEAN); } catch (e) { err = e.message; } finally { await db.exec('rollback').catch(() => {}); }
  ok(/ABORT/.test(err), 'aborts when a test user owns a non-[TEST] building');
  ok(await count(db, `select count(*)::int c from buildings`) === 3, 'abort: buildings untouched');
}
// 4. Test user is a member of a real building -> abort
{
  const { db, as, users, realB } = await world();
  await as(users.t2[0], `select request_join($1,'x','7')`, [realB.invite_code]);
  let err = ''; try { await db.exec(CLEAN); } catch (e) { err = e.message; } finally { await db.exec('rollback').catch(() => {}); }
  ok(/ABORT/.test(err), 'aborts when a test user is inside a real building');
  ok(await count(db, `select count(*)::int c from auth.users`) === 5, 'abort: users untouched');
}
done('cleanup safety');
