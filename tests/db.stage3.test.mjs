// Stage 3 modules: runs DATABASE_SCHEMA.sql + migrations/002_stage3.sql in PGlite and checks rules.
import { setup, ok, done } from './harness.mjs';
process.on('unhandledRejection', (e) => { console.error('ERROR:', e.message, e.where ?? ''); process.exit(1); });

const { db, as, denied } = await setup(['DATABASE_SCHEMA.sql', 'migrations/002_stage3.sql']);
ok(true, 'stage 3 migration applies cleanly');
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b',
      C = '00000000-0000-0000-0000-00000000000c', D = '00000000-0000-0000-0000-00000000000d';
for (const id of [A, B, C, D]) await db.query(`insert into auth.users(id) values ($1)`, [id]);
const b1 = (await as(A, `select * from create_building('b1','','A','1')`)).rows[0];
const b2 = (await as(C, `select * from create_building('b2','','C','9')`)).rows[0];
for (const u of [B, D]) { await as(u, `select request_join($1,'u','2')`, [b1.invite_code]);
  await as(A, `update memberships set status='approved' where building_id=$1 and user_id=$2`, [b1.id, u]); }
const notifs = async (u, type) => (await as(u, `select count(*)::int c from notifications where type=$1`, [type])).rows[0].c;

// ---- parking ----
const park = (await as(A, `insert into parking_offers(building_id,owner_id,spot_label,starts_at,ends_at,status) values ($1,$2,'חניה 7',now()+interval '1 hour',now()+interval '5 hours','booked') returning *`, [b1.id, B])).rows[0];
ok(park.owner_id === A && park.status === 'available', 'parking: owner forced, starts available');
ok(!!(await denied(B, `update parking_offers set status='booked' where id=$1`, [park.id])), 'parking: resident cannot self-book without request');
await as(B, `update parking_offers set status='pending', request_note='לאורחים' where id=$1`, [park.id]);
ok((await as(A, `select requested_by from parking_offers where id=$1`, [park.id])).rows[0].requested_by === B, 'parking: B requests, requester recorded');
ok(await notifs(A, 'parking_request') === 1, 'parking: owner notified of request');
ok(!!(await denied(D, `update parking_offers set status='available' where id=$1`, [park.id])), 'parking: third resident cannot cancel B\'s request');
ok(!!(await denied(B, `update parking_offers set spot_label='x' where id=$1`, [park.id])), 'parking: requester cannot edit offer');
await as(A, `update parking_offers set status='booked' where id=$1`, [park.id]);
ok(await notifs(B, 'parking_approved') === 1, 'parking: approval notifies requester');
ok(!!(await denied(A, `insert into parking_offers(building_id,owner_id,spot_label,starts_at,ends_at) values ($1,$2,'x',now()+interval '2 hours',now())`, [b1.id, A])), 'parking: end before start rejected');
ok((await as(C, `select * from parking_offers where building_id=$1`, [b1.id])).rows.length === 0, 'parking: other building sees nothing');

const park2 = (await as(B, `insert into parking_offers(building_id,owner_id,spot_label,starts_at,ends_at) values ($1,$2,'חניה 8',now()+interval '1 hour',now()+interval '3 hours') returning *`, [b1.id, B])).rows[0];
await as(A, `update parking_offers set status='pending' where id=$1`, [park2.id]);
ok((await as(B, `select requested_by from parking_offers where id=$1`, [park2.id])).rows[0].requested_by === A, 'parking: committee member requesting is recorded as requester (regression)');
ok(!(await denied(B, `update parking_offers set status='booked' where id=$1`, [park2.id])), 'parking: owner approves committee member\'s request');

// ---- pros ----
const pro = (await as(B, `insert into pros(building_id,added_by,name,trade,phone) values ($1,$2,'יוסי','אינסטלטור','050-1234567') returning *`, [b1.id, A])).rows[0];
ok(pro.added_by === B, 'pros: added_by forced to real user');
ok(!!(await denied(B, `insert into pros(building_id,added_by,name,trade,phone) values ($1,$2,'x y','חשמלאי','<script>')`, [b1.id, B])), 'pros: invalid phone rejected');
await as(D, `update pros set notes='מומלץ מאוד' where id=$1`, [pro.id]);
ok((await as(A, `select count(*)::int c from audit_log where table_name='pros' and row_id=$1`, [pro.id])).rows[0].c === 2, 'pros: shared edit recorded in history');
await as(A, `insert into pro_reviews(pro_id,building_id,author_id,rating,body) values ($1,$2,$3,5,'מעולה')`, [pro.id, b1.id, B]);
ok((await as(A, `select author_id from pro_reviews where pro_id=$1`, [pro.id])).rows[0].author_id === A, 'reviews: author forced');
ok(!!(await denied(A, `insert into pro_reviews(pro_id,building_id,author_id,rating) values ($1,$2,$3,4)`, [pro.id, b1.id, A])), 'reviews: one review per resident');
ok(!!(await denied(A, `insert into pro_reviews(pro_id,building_id,author_id,rating) values ($1,$2,$3,6)`, [pro.id, b1.id, A])), 'reviews: rating 1-5');
ok(!!(await denied(C, `insert into pro_reviews(pro_id,building_id,author_id,rating) values ($1,$2,$3,1)`, [pro.id, b2.id, C])), 'reviews: cross-building rejected');
ok(await denied(D, `delete from pros where id=$1`, [pro.id]) === 'no-rows', 'pros: other resident cannot delete');

// ---- group buys ----
const gb = (await as(B, `insert into group_buys(building_id,creator_id,title) values ($1,$2,'מזגנים') returning *`, [b1.id, B])).rows[0];
await as(D, `insert into group_buy_members(group_buy_id,building_id,user_id,quantity) values ($1,$2,$3,2)`, [gb.id, b1.id, D]);
ok((await as(B, `select sum(quantity)::int s from group_buy_members where group_buy_id=$1`, [gb.id])).rows[0].s === 2, 'group buy: join with quantity');
ok(await denied(D, `update group_buys set price_note='x' where id=$1`, [gb.id]) === 'no-rows', 'group buy: non-creator cannot edit');
await as(B, `update group_buys set price_note='₪2,900 ליחידה' where id=$1`, [gb.id]);
ok(await notifs(D, 'group_buy') === 1, 'group buy: participants notified of new price');
await as(B, `update group_buys set status='closed' where id=$1`, [gb.id]);
ok(!!(await denied(A, `insert into group_buy_members(group_buy_id,building_id,user_id) values ($1,$2,$3)`, [gb.id, b1.id, A])), 'group buy: cannot join closed purchase');

// ---- polls ----
const poll = (await as(B, `insert into polls(building_id,creator_id,question,options,ends_at) values ($1,$2,'צבע ללובי?','{לבן,אפור}',now()+interval '1 day') returning *`, [b1.id, B])).rows[0];
ok(await notifs(A, 'poll') === 1, 'poll: residents notified');
await as(A, `insert into poll_votes(poll_id,building_id,user_id,option_index) values ($1,$2,$3,0)`, [poll.id, b1.id, A]);
await as(D, `insert into poll_votes(poll_id,building_id,user_id,option_index) values ($1,$2,$3,1)`, [poll.id, b1.id, D]);
await as(D, `update poll_votes set option_index=0 where poll_id=$1 and user_id=$2`, [poll.id, D]);
ok(JSON.stringify((await as(B, `select tally from polls where id=$1`, [poll.id])).rows[0].tally) === '[2,0]', 'poll: live tally correct after vote change');
ok((await as(B, `select * from poll_votes where poll_id=$1`, [poll.id])).rows.length === 0, 'poll: individual votes are private');
ok(!!(await denied(A, `insert into poll_votes(poll_id,building_id,user_id,option_index) values ($1,$2,$3,0)`, [poll.id, b1.id, A])), 'poll: one vote per resident');
ok(!!(await denied(B, `update polls set tally='{99,0}' where id=$1`, [poll.id])), 'poll: tally cannot be forged');
ok(!!(await denied(B, `insert into poll_votes(poll_id,building_id,user_id,option_index) values ($1,$2,$3,5)`, [poll.id, b1.id, B])), 'poll: invalid option rejected');
ok(!!(await denied(B, `insert into polls(building_id,creator_id,question,options,kind,ends_at) values ($1,$2,'רשמי?','{כן,לא}','official',now()+interval '1 day')`, [b1.id, B])), 'official vote: resident cannot open');
const off = (await as(A, `insert into polls(building_id,creator_id,question,options,kind,ends_at) values ($1,$2,'שיפוץ חזית?','{בעד,נגד}','official',now()+interval '1 day') returning *`, [b1.id, A])).rows[0];
ok(!!(await denied(B, `insert into poll_votes(poll_id,building_id,user_id,option_index) values ($1,$2,$3,0)`, [off.id, b1.id, B])), 'official vote: non-owner cannot vote');
ok(!!(await denied(B, `update memberships set is_owner=true where building_id=$1 and user_id=$2`, [b1.id, B])), 'official vote: resident cannot mark self as owner');
await as(A, `update memberships set is_owner=true where building_id=$1 and user_id=$2`, [b1.id, B]);
ok(!(await denied(B, `insert into poll_votes(poll_id,building_id,user_id,option_index) values ($1,$2,$3,0)`, [off.id, b1.id, B])), 'official vote: owner can vote');
await db.exec(`update polls set ends_at = now() - interval '1 minute' where id = '${poll.id}'`);
ok(!!(await denied(B, `insert into poll_votes(poll_id,building_id,user_id,option_index) values ($1,$2,$3,1)`, [poll.id, b1.id, B])), 'poll: closed after end date');

// ---- events ----
ok(!(await denied(B, `insert into events(building_id,creator_id,title,starts_at) values ($1,$2,'מסיבת חנוכה',now()+interval '3 days')`, [b1.id, B])), 'events: resident adds community event');
ok(!!(await denied(B, `insert into events(building_id,creator_id,title,kind,starts_at) values ($1,$2,'הפסקת מים','outage',now())`, [b1.id, B])), 'events: resident cannot schedule outage');
await as(A, `insert into events(building_id,creator_id,title,kind,starts_at) values ($1,$2,'הפסקת מים','outage',now()+interval '1 day')`, [b1.id, A]);
ok(await notifs(B, 'event_outage') === 1 && await notifs(A, 'event_outage') === 0, 'events: outage notifies residents (not the creator)');

// ---- committee ----
ok(!!(await denied(B, `insert into documents(building_id,uploaded_by,title,file_path) values ($1,$2,'x','p')`, [b1.id, B])), 'documents: resident cannot upload');
await as(A, `insert into documents(building_id,uploaded_by,title,category,file_path) values ($1,$2,'פרוטוקול','protocol','p1')`, [b1.id, A]);
await as(A, `insert into documents(building_id,uploaded_by,title,file_path,committee_only) values ($1,$2,'חוזה פנימי','p2',true)`, [b1.id, A]);
ok((await as(B, `select title from documents`)).rows.map((r) => r.title).join() === 'פרוטוקול', 'documents: resident sees public docs only');
ok(await notifs(B, 'document') === 1, 'documents: committee-only upload does not notify residents');
await as(A, `insert into finance_entries(building_id,created_by,kind,amount,description) values ($1,$2,'expense',350,'ניקיון')`, [b1.id, A]);
ok((await as(B, `select * from finance_entries`)).rows.length === 0, 'finance: hidden from residents by default');
await as(A, `update buildings set finance_public=true where id=$1`, [b1.id]);
ok((await as(B, `select * from finance_entries`)).rows.length === 1, 'finance: visible after committee enables transparency');
ok(!!(await denied(B, `insert into finance_entries(building_id,created_by,kind,amount,description) values ($1,$2,'income',1,'xx')`, [b1.id, B])), 'finance: resident cannot add');
await as(A, `insert into committee_tasks(building_id,created_by,title) values ($1,$2,'להחליף נורות')`, [b1.id, A]);
await as(A, `insert into committee_tasks(building_id,created_by,kind,title) values ($1,$2,'decision','אושר שיפוץ לובי')`, [b1.id, A]);
ok((await as(B, `select kind from committee_tasks`)).rows.map((r) => r.kind).join() === 'decision', 'tasks: residents see decisions only');

// ---- messages ----
const msg = (await as(B, `insert into messages(building_id,sender_id,recipient_id,body) values ($1,$2,$3,'היי') returning *`, [b1.id, A, D])).rows[0];
ok(msg.sender_id === B, 'messages: sender forced');
ok((await as(A, `select * from messages`)).rows.length === 0, 'messages: third party cannot read');
ok((await as(D, `select * from messages`)).rows.length === 1, 'messages: recipient reads');
ok(!!(await denied(C, `insert into messages(building_id,sender_id,recipient_id,body) values ($1,$2,$3,'x')`, [b1.id, C, B])), 'messages: outsider cannot message building 1');
ok(!!(await denied(B, `insert into messages(building_id,sender_id,recipient_id,body) values ($1,$2,$3,'x')`, [b1.id, B, C])), 'messages: cannot message someone outside the building');
ok(!!(await denied(D, `update messages set body='זיוף' where id=$1`, [msg.id])), 'messages: recipient cannot alter text');
ok(!(await denied(D, `update messages set read_at=now() where id=$1`, [msg.id])), 'messages: recipient marks as read');

// ---- storage: committee-only docs ----
await as(A, `insert into storage.objects(bucket_id,name) values ('building-media',$1)`, [`${b1.id}/${A}/private/doc.pdf`]);
ok((await as(B, `select * from storage.objects where name like '%private%'`)).rows.length === 0, 'storage: residents cannot read committee-only files');
ok((await as(A, `select * from storage.objects where name like '%private%'`)).rows.length === 1, 'storage: committee reads committee-only files');

// announcement notifies everyone
await as(A, `insert into posts(building_id,author_id,kind,title) values ($1,$2,'announcement','מעלית מושבתת')`, [b1.id, A]);
ok(await notifs(B, 'announcement') === 1 && await notifs(D, 'announcement') === 1, 'announcements notify all residents');
done('stage 3 db');
