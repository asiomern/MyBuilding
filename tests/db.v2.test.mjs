// V2 migrations (005+): applied on top of stages 1–4 with existing data. Local PGlite only.
import { setup, ok, done } from './harness.mjs';
import { readdirSync } from 'node:fs';
process.on('unhandledRejection', (e) => { console.error('ERROR:', e.message); process.exit(1); });
const pre = ['DATABASE_SCHEMA.sql', 'migrations/002_stage3.sql', 'migrations/003_fix_parking_request.sql', 'migrations/004_stage4.sql'];
const { db, as, denied } = await setup(pre);
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b', C = '00000000-0000-0000-0000-00000000000c';
for (const id of [A, B, C]) await db.query(`insert into auth.users(id) values ($1)`, [id]);
const b1 = (await as(A, `select * from create_building('b1','רחוב','A','1')`)).rows[0];
await as(B, `select request_join($1,'B','2')`, [b1.invite_code]);
await as(A, `update memberships set status='approved' where user_id=$1`, [B]);
const before = (await db.query(`select (select count(*) from buildings) b, (select count(*) from memberships) m, (select string_agg(invite_code, ',') from buildings) codes`)).rows[0];

// apply every V2 migration twice
// 007 is production-only (it refuses to run where 005/006 exist, by design) and has its own test.
const v2 = readdirSync('migrations').filter((f) => f >= '005' && f.endsWith('.sql') && !f.startsWith('007') && !f.includes('rollback')).sort();
const { readFileSync } = await import('node:fs');
for (let i = 0; i < 2; i++) for (const f of v2) await db.exec(readFileSync('migrations/' + f, 'utf8'));
ok(true, `V2 migrations apply cleanly twice: ${v2.join(', ')}`);
const after = (await db.query(`select (select count(*) from buildings) b, (select count(*) from memberships) m, (select string_agg(invite_code, ',') from buildings) codes`)).rows[0];
ok(JSON.stringify(before) === JSON.stringify(after), 'existing buildings, memberships and invite codes unchanged');

// 006 – invite code privacy
ok(!!(await denied(B, `select invite_code from buildings where id=$1`, [b1.id])), 'resident cannot read invite_code via the API');
ok(!!(await denied(B, `select * from buildings where id=$1`, [b1.id])), 'resident cannot select * (would include invite_code)');
ok((await as(B, `select name, finance_public from buildings where id=$1`, [b1.id])).rows[0]?.name === 'b1', 'resident still reads building name/settings');
ok(!!(await denied(B, `select get_invite_code($1)`, [b1.id])), 'resident cannot call get_invite_code');
ok((await as(A, `select get_invite_code($1) c`, [b1.id])).rows[0].c === b1.invite_code, 'admin gets the invite code');
ok(!!(await denied(C, `select get_invite_code($1)`, [b1.id])), 'outsider cannot get the invite code');
ok(!!(await denied(null, `select get_invite_code($1)`, [b1.id])), 'anonymous cannot get the invite code');
await as(C, `select request_join($1,'C','9')`, [b1.invite_code]);
ok((await as(A, `select count(*)::int c from memberships where building_id=$1 and status='pending'`, [b1.id])).rows[0].c === 1, 'joining with the code still works');
ok(!(await denied(A, `update buildings set finance_public=true where id=$1`, [b1.id])), 'admin can still change building settings');
const codeNew = (await as(A, `select regenerate_invite_code($1) c`, [b1.id])).rows[0].c;
ok(codeNew && codeNew !== b1.invite_code, 'admin can still regenerate the code');
// 005 – service role
await db.exec('set role service_role');
ok((await db.query(`select count(*)::int c from push_outbox`)).rows.length === 1, 'service role can read push_outbox (005)');
await db.exec('reset role');
done('V2 db');
