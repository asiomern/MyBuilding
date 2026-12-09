// Stage 4: push outbox + preferences, search, feedback, avatars, onboarding. Also re-checks that
// stage 1–3 data is untouched by migration 004 (applied on top of existing rows).
import { setup, ok, done } from './harness.mjs';
import { readFileSync } from 'node:fs';
process.on('unhandledRejection', (e) => { console.error('ERROR:', e.message, e.where ?? ''); process.exit(1); });

const { db, as, denied } = await setup(['DATABASE_SCHEMA.sql', 'migrations/002_stage3.sql', 'migrations/003_fix_parking_request.sql']);
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b',
      C = '00000000-0000-0000-0000-00000000000c', D = '00000000-0000-0000-0000-00000000000d';
for (const id of [A, B, C, D]) await db.query(`insert into auth.users(id) values ($1)`, [id]);
const b1 = (await as(A, `select * from create_building('b1','','אליס','1')`)).rows[0];
const b2 = (await as(C, `select * from create_building('b2','','כרמל','9')`)).rows[0];
for (const u of [B, D]) { await as(u, `select request_join($1,'בוב','2')`, [b1.invite_code]);
  await as(A, `update memberships set status='approved' where building_id=$1 and user_id=$2`, [b1.id, u]); }
// pre-existing data (before 004)
await as(A, `insert into posts(building_id,author_id,title,body) values ($1,$2,'מעלית מושבתת','טכנאי מחר בבוקר')`, [b1.id, A]);
await as(C, `insert into posts(building_id,author_id,title,body) values ($1,$2,'מעלית בבניין אחר','סודי')`, [b2.id, C]);
const before = (await db.query(`select (select count(*) from posts) p, (select count(*) from memberships) m, (select count(*) from notifications) n`)).rows[0];

// apply migration 004 twice (idempotent)
const M4 = readFileSync(new URL('../migrations/004_stage4.sql', import.meta.url), 'utf8');
await db.exec(M4); await db.exec(M4);
ok(true, 'migration 004 applies cleanly, twice');
const after = (await db.query(`select (select count(*) from posts) p, (select count(*) from memberships) m, (select count(*) from notifications) n`)).rows[0];
ok(JSON.stringify(before) === JSON.stringify(after), 'existing posts/memberships/notifications untouched');
ok((await db.query(`select push_prefs, onboarded_at from profiles where id=$1`, [B])).rows[0].onboarded_at === null, 'existing profiles get defaults');

// ---- push subscriptions ----
const sub = (u, e) => as(u, `select save_push_subscription($1,'key','auth')`, [e]);
await sub(B, 'https://push.example/b1');
ok((await as(B, `select count(*)::int c from push_subscriptions`)).rows[0].c === 1, 'push: resident registers device');
ok((await as(A, `select count(*)::int c from push_subscriptions`)).rows[0].c === 0, 'push: others cannot see subscriptions');
ok(!!(await denied(B, `insert into push_subscriptions(user_id,endpoint,p256dh,auth) values ($1,'https://x','k','a')`, [A])), 'push: no direct insert (cannot register for someone else)');
ok(!!(await denied(B, `select save_push_subscription('javascript:alert(1)','k','a')`)), 'push: non-https endpoint rejected');
ok(!!(await denied(B, `select * from push_outbox`)), 'push: outbox hidden from clients');
ok(!!(await denied(B, `select * from push_claim(1)`)), 'push: clients cannot claim/send');

// notification for B → outbox; for A (no device) → nothing
const outbox = async () => (await db.query(`select * from push_outbox order by id`)).rows;
await as(A, `insert into posts(building_id,author_id,kind,title,body) values ($1,$2,'announcement','אסיפת דיירים','ביום ראשון')`, [b1.id, A]);
let ob = await outbox();
ok(ob.length === 1 && ob[0].user_id === B && /אסיפת/.test(ob[0].title), 'push: announcement queued only for residents with a device');

// preferences: B turns building announcements off
await as(B, `update profiles set push_prefs='{"building":false}' where id=$1`, [B]);
await as(A, `insert into posts(building_id,author_id,kind,title,body) values ($1,$2,'announcement','הודעה שנייה','x')`, [b1.id, A]);
ok((await outbox()).length === 1, 'push: category turned off → not queued');
ok((await as(B, `select count(*)::int c from notifications where title like '%הודעה שנייה%'`)).rows[0].c === 1, 'push prefs do not hide the in-app notification');
ok(!!(await denied(D, `update profiles set push_prefs='{}' where id=$1`, [B])), 'push: cannot change another resident\'s preferences');

// private message → push with sender name only
await as(A, `insert into messages(building_id,sender_id,recipient_id,body) values ($1,$2,$3,'הסיסמה לקוד היא 1234')`, [b1.id, A, B]);
ob = await outbox();
ok(ob.length === 2 && ob[1].title === 'הודעה חדשה מאליס' && !/1234/.test(JSON.stringify(ob[1])), 'push: message push shows sender only, not the text');
await as(B, `update profiles set push_prefs='{"building":false,"messages":false}' where id=$1`, [B]);
await as(A, `insert into messages(building_id,sender_id,recipient_id,body) values ($1,$2,$3,'שוב')`, [b1.id, A, B]);
ok((await outbox()).length === 2, 'push: messages category off → not queued');

// claim (service role) — once only
await db.exec('set role service_role');
const claim1 = (await db.query(`select * from push_claim($1)`, [ob[0].id])).rows;
const claim2 = (await db.query(`select * from push_claim($1)`, [ob[0].id])).rows;
await db.exec('reset role');
ok(claim1.length === 1 && claim1[0].endpoint === 'https://push.example/b1', 'push: service claims outbox row → B\'s device');
ok(claim2.length === 0, 'push: same row is never sent twice');
await db.query(`update push_outbox set created_at = now() - interval '1 hour'`);
await db.exec('set role service_role');
ok((await db.query(`select * from push_claim($1)`, [ob[1].id])).rows.length === 0, 'push: stale rows (>15 min) are not sent');
await db.exec('reset role');

// device moved to another user
await sub(D, 'https://push.example/b1');
ok((await db.query(`select user_id from push_subscriptions where endpoint='https://push.example/b1'`)).rows[0].user_id === D, 'push: device re-registered moves to new user');
ok(!(await denied(D, `delete from push_subscriptions where endpoint='https://push.example/b1'`)), 'push: resident can unregister own device');

// ---- search ----
const search = (u, b, q) => as(u, `select * from search_community($1,$2)`, [b, q]).then((r) => r.rows);
await as(B, `insert into pros(building_id,added_by,name,trade,phone) values ($1,$2,'יוסי כהן','אינסטלטור','050-1234567')`, [b1.id, B]);
await as(A, `insert into documents(building_id,uploaded_by,title,file_path,committee_only) values ($1,$2,'חוזה מעלית פנימי','p2',true)`, [b1.id, A]);
let r = await search(B, b1.id, 'מעלית');
ok(r.some((x) => x.kind === 'post' && x.title === 'מעלית מושבתת'), 'search: finds post by title');
ok(!r.some((x) => x.title === 'מעלית בבניין אחר'), 'search: never returns another building');
ok(!r.some((x) => x.kind === 'document'), 'search: committee-only document hidden from resident');
ok((await search(A, b1.id, 'מעלית')).some((x) => x.kind === 'document'), 'search: committee sees committee document');
ok((await search(B, b1.id, 'אינסטלטור')).some((x) => x.kind === 'pro' && x.link === '#/pros'), 'search: finds professional by trade');
ok((await search(C, b1.id, 'מעלית')).length === 0, 'search: outsider gets nothing for building 1');
ok((await search(B, b1.id, 'מ')).length === 0, 'search: 1-letter query returns nothing');
ok((await search(B, b1.id, "%' or 1=1 --")).length === 0, 'search: special characters are plain text');
ok(!(await search(B, b1.id, 'הסיסמה')).length, 'search: private messages are never searched');

// ---- feedback ----
ok(!(await denied(B, `insert into app_feedback(building_id,kind,message,page) values ($1,'bug','הכפתור לא עובד','#/home')`, [b1.id])), 'feedback: resident sends a report');
ok(!!(await denied(B, `insert into app_feedback(user_id,kind,message) values ($1,'bug','מתחזה')`, [A])), 'feedback: cannot send as someone else');
ok(!!(await denied(C, `insert into app_feedback(building_id,kind,message) values ($1,'idea','xyz')`, [b1.id])), 'feedback: cannot attach a foreign building');
ok((await as(B, `select count(*)::int c from app_feedback`)).rows[0].c === 0, 'feedback: residents cannot read reports');
await db.exec("select set_config('request.jwt.claim.sub','',false)");
await db.query(`update profiles set is_platform_admin=true where id=$1`, [C]);
ok((await as(C, `select count(*)::int c from app_feedback`)).rows[0].c === 1, 'feedback: platform admin reads reports');

// ---- avatars ----
const put = (u, name) => as(u, `insert into storage.objects(bucket_id,name,owner) values ('avatars',$1,$2)`, [name, u]);
ok(!(await denied(B, `insert into storage.objects(bucket_id,name,owner) values ('avatars',$1,$2)`, [`${B}/a.jpg`, B])), 'avatar: upload into own folder');
ok(!!(await denied(B, `insert into storage.objects(bucket_id,name,owner) values ('avatars',$1,$2)`, [`${A}/a.jpg`, B])), 'avatar: cannot upload into someone else\'s folder');
await put(C, `${C}/c.jpg`);
ok((await as(D, `select count(*)::int c from storage.objects where bucket_id='avatars' and name=$1`, [`${B}/a.jpg`])).rows[0].c === 1, 'avatar: neighbour sees picture');
ok((await as(D, `select count(*)::int c from storage.objects where bucket_id='avatars' and name=$1`, [`${C}/c.jpg`])).rows[0].c === 0, 'avatar: other building cannot see picture');
ok(!(await denied(B, `update profiles set avatar_path=$2 where id=$1`, [B, `${B}/a.jpg`])), 'avatar: path saved on profile');
ok(!!(await denied(B, `update profiles set avatar_path=$2 where id=$1`, [B, `${A}/a.jpg`])), 'avatar: cannot point profile at someone else\'s file');
ok(!(await denied(B, `update profiles set avatar_path=null where id=$1`, [B])), 'avatar: optional – can be removed');

// ---- onboarding ----
ok(!(await denied(B, `update profiles set onboarded_at=now() where id=$1`, [B])), 'onboarding: resident marks tour as seen');
done('stage 4 db');
