// LIVE end-to-end test against the TEST Supabase project (env/config.test.js) – never production.
// Creates 3 dummy users (A: admin of building 1, B: resident of building 1, C: admin of building 2),
// exercises auth, join flow, posts, comments, realtime, shared editing, storage, persistence and
// permission boundaries, then deletes the content it created.
// Requires "Confirm email" to be OFF. Usage: node tests/live.e2e.mjs
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './test-target.mjs';   // TEST project only

const RUN = Date.now().toString(36);
const PASSWORD = 'Test-' + RUN + '-pw!';
const email = (n) => `mybuilding.test.${RUN}.${n}@example.com`;
const T = '[TEST] ';
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}${!c && extra ? '  → ' + extra : ''}`); };
const client = () => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** subscribe and collect events; resolves when SUBSCRIBED */
function listen(sb, name, table, filter, event = '*') {
  const events = [];
  return new Promise((resolve) => {
    const ch = sb.channel(name + RUN).on('postgres_changes', { event, schema: 'public', table, ...(filter ? { filter } : {}) },
      (p) => events.push(p)).subscribe((s) => { if (s === 'SUBSCRIBED') setTimeout(() => resolve({ ch, events }), 1500); });
    setTimeout(() => resolve({ ch, events, timeout: true }), 10000);
  });
}
async function waitFor(fn, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(200); } return false; }

const U = { A: client(), B: client(), C: client() };
const ids = {};
const created = { posts: [], issues: [], files: [] };

try {
  // ---------- 1. sign-up ----------
  for (const [k, name] of [['A', 'אליס בדיקה'], ['B', 'בוב בדיקה'], ['C', 'כרמל בדיקה']]) {
    const { data, error } = await U[k].auth.signUp({ email: email(k), password: PASSWORD, options: { data: { full_name: T + name } } });
    ok(!error && data.session, `signup ${k}`, error?.message || 'no session (is "Confirm email" off?)');
    if (!data?.session) throw new Error('signup without session – turn off email confirmation and retry');
    ids[k] = data.user.id;
  }
  const prof = await U.A.from('profiles').select('*').eq('id', ids.A).single();
  ok(prof.data?.full_name?.includes('אליס'), 'profile auto-created with full name', prof.error?.message);

  // ---------- 2. buildings & join ----------
  const b1 = (await U.A.rpc('create_building', { p_name: T + 'בניין 1', p_address: 'רחוב הבדיקה 1', p_display_name: 'אליס', p_apartment: '1' }));
  ok(!b1.error && b1.data?.invite_code, 'A creates building 1', b1.error?.message);
  const b2 = (await U.C.rpc('create_building', { p_name: T + 'בניין 2', p_address: 'רחוב אחר 2', p_display_name: 'כרמל', p_apartment: '9' }));
  ok(!b2.error, 'C creates building 2', b2.error?.message);
  ids.b1 = b1.data.id; ids.b2 = b2.data.id;

  const bad = await U.B.rpc('request_join', { p_code: 'ZZZZZZZZ', p_display_name: 'בוב', p_apartment: '2' });
  ok(!!bad.error, 'wrong invite code rejected');
  const myMembership = await listen(U.B, 'bm', 'memberships', `user_id=eq.${ids.B}`);
  const adminNotif = await listen(U.A, 'an', 'notifications', `user_id=eq.${ids.A}`);
  const join = await U.B.rpc('request_join', { p_code: b1.data.invite_code.toLowerCase(), p_display_name: 'בוב', p_apartment: '2' });
  ok(!join.error && join.data?.includes('בניין 1'), 'B requests to join (code is case-insensitive)', join.error?.message);
  ok(await waitFor(() => adminNotif.events.some((e) => e.new?.type === 'join_request')), 'REALTIME: A notified of join request');
  const prePosts = await U.B.from('posts').select('id').eq('building_id', ids.b1);
  ok(prePosts.data?.length === 0, 'pending B sees no building content');
  const selfApprove = await U.B.from('memberships').update({ status: 'approved' }).eq('building_id', ids.b1).eq('user_id', ids.B).select();
  ok(!!selfApprove.error || !selfApprove.data?.length, 'B cannot self-approve');
  const appr = await U.A.from('memberships').update({ status: 'approved' }).eq('building_id', ids.b1).eq('user_id', ids.B).select();
  ok(!appr.error && appr.data?.[0]?.status === 'approved', 'A approves B', appr.error?.message);
  ok(await waitFor(() => myMembership.events.some((e) => e.new?.status === 'approved')), 'REALTIME: B sees approval live (no refresh)');

  // ---------- 3. posts & realtime ----------
  const bPosts = await listen(U.B, 'bp', 'posts', `building_id=eq.${ids.b1}`);
  const cPosts = await listen(U.C, 'cp', 'posts', null);
  const p1 = await U.A.from('posts').insert({ building_id: ids.b1, author_id: ids.A, kind: 'general', title: T + 'שלום שכנים', body: 'הודעת בדיקה' }).select().single();
  ok(!p1.error, 'A publishes a post', p1.error?.message);
  created.posts.push(p1.data.id);
  ok(await waitFor(() => bPosts.events.some((e) => e.eventType === 'INSERT' && e.new.id === p1.data.id)), 'REALTIME: B receives A\'s post without refresh');
  await sleep(1500);
  ok(!cPosts.events.some((e) => e.new?.id === p1.data.id), 'REALTIME: C (other building) does NOT receive it');

  // comments + notification
  const aNotif2 = adminNotif.events.length;
  const cm = await U.B.from('comments').insert({ building_id: ids.b1, post_id: p1.data.id, author_id: ids.B, body: 'תגובת בדיקה' }).select().single();
  ok(!cm.error, 'B comments', cm.error?.message);
  ok(await waitFor(() => adminNotif.events.slice(aNotif2).some((e) => e.new?.type === 'comment')), 'REALTIME: A notified of comment');

  // permissions on personal post
  const hack = await U.B.from('posts').update({ title: 'hacked' }).eq('id', p1.data.id).select();
  ok(!hack.data?.length, 'B cannot edit A\'s personal post');
  const hackDel = await U.B.from('posts').delete().eq('id', p1.data.id).select();
  ok(!hackDel.data?.length, 'B cannot delete A\'s personal post');
  const pin = await U.B.from('posts').insert({ building_id: ids.b1, author_id: ids.B, title: T + 'נעוץ', pinned: true });
  ok(!!pin.error, 'resident cannot pin');
  const ann = await U.B.from('posts').insert({ building_id: ids.b1, author_id: ids.B, kind: 'announcement', title: T + 'רשמי' });
  ok(!!ann.error, 'resident cannot publish official announcement');

  // shared editing + realtime update + history
  const aWatch = await listen(U.A, 'ap', 'posts', `id=eq.${p1.data.id}`);
  await U.A.from('posts').update({ is_shared: true }).eq('id', p1.data.id);
  const ed = await U.B.from('posts').update({ body: 'עודכן ע"י בוב' }).eq('id', p1.data.id).select().single();
  ok(!ed.error && ed.data.updated_by === ids.B, 'B edits SHARED post; updated_by = B', ed.error?.message);
  ok(await waitFor(() => aWatch.events.some((e) => e.new?.body === 'עודכן ע"י בוב')), 'REALTIME: A sees B\'s edit live');
  const hist = await U.A.from('audit_log').select('action, actor_id').eq('table_name', 'posts').eq('row_id', p1.data.id).order('id');
  ok(hist.data?.length >= 3 && hist.data.at(-1).actor_id === ids.B, 'change history records who edited', JSON.stringify(hist.error || hist.data));

  // ---------- 4. building isolation ----------
  ok((await U.C.from('posts').select('id').eq('building_id', ids.b1)).data?.length === 0, 'C cannot read building 1 posts');
  ok((await U.C.from('buildings').select('id').eq('id', ids.b1)).data?.length === 0, 'C cannot read building 1');
  ok((await U.C.from('memberships').select('user_id').eq('building_id', ids.b1)).data?.length === 0, 'C cannot list building 1 residents');
  ok((await U.C.from('profiles').select('id').eq('id', ids.A)).data?.length === 0, 'C cannot read A\'s profile');
  ok(!!(await U.C.from('posts').insert({ building_id: ids.b1, author_id: ids.C, title: T + 'פריצה' })).error, 'C cannot post into building 1');
  ok(!!(await U.C.from('comments').insert({ building_id: ids.b1, post_id: p1.data.id, author_id: ids.C, body: 'x' })).error, 'C cannot comment in building 1');
  ok((await U.C.from('notifications').select('id').eq('user_id', ids.A)).data?.length === 0, 'C cannot read A\'s notifications');

  // ---------- 5. storage ----------
  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
  const path = `${ids.b1}/${ids.B}/test-${RUN}.png`;
  const up = await U.B.storage.from('building-media').upload(path, png, { contentType: 'image/png' });
  ok(!up.error, 'B uploads image to building 1', up.error?.message);
  created.files.push([U.B, path]);
  const sA = await U.A.storage.from('building-media').createSignedUrl(path, 60);
  const fetched = sA.data?.signedUrl ? await fetch(sA.data.signedUrl) : null;
  ok(fetched?.status === 200, 'A (same building) can view the image', sA.error?.message);
  const sC = await U.C.storage.from('building-media').createSignedUrl(path, 60);
  ok(!!sC.error || !sC.data?.signedUrl, 'C (other building) cannot view the image');
  const upBad = await U.B.storage.from('building-media').upload(`${ids.b1}/${ids.A}/x-${RUN}.png`, png, { contentType: 'image/png' });
  ok(!!upBad.error, 'B cannot upload into A\'s folder');
  const upC = await U.C.storage.from('building-media').upload(`${ids.b1}/${ids.C}/x-${RUN}.png`, png, { contentType: 'image/png' });
  ok(!!upC.error, 'C cannot upload into building 1');
  const pImg = await U.B.from('posts').insert({ building_id: ids.b1, author_id: ids.B, kind: 'give', category: 'free', title: T + 'כיסא למסירה', image_paths: [path] }).select().single();
  ok(!pImg.error, 'B publishes give-away post with image', pImg.error?.message);
  created.posts.push(pImg.data?.id);

  // ---------- 6. lending ----------
  const lend = await U.A.from('posts').insert({ building_id: ids.b1, author_id: ids.A, kind: 'lend', title: T + 'מקדחה', status: 'available' }).select().single();
  created.posts.push(lend.data.id);
  const rq = await U.B.from('post_requests').insert({ building_id: ids.b1, post_id: lend.data.id, requester_id: ids.B, from_date: '2027-01-01', to_date: '2027-01-02', message: 'בדיקה' }).select().single();
  ok(!rq.error, 'B requests to borrow', rq.error?.message);
  ok(!!(await U.B.from('post_requests').update({ status: 'approved' }).eq('id', rq.data.id).select()).error, 'B cannot approve own request');
  await U.A.from('post_requests').update({ status: 'approved' }).eq('id', rq.data.id);
  ok((await U.B.from('posts').select('status').eq('id', lend.data.id).single()).data?.status === 'lent', 'item marked as lent');
  await U.A.from('post_requests').update({ status: 'returned' }).eq('id', rq.data.id);
  ok((await U.B.from('posts').select('status').eq('id', lend.data.id).single()).data?.status === 'available', 'item available again after return');

  // ---------- 7. issues ----------
  const is = await U.B.from('issues').insert({ building_id: ids.b1, reporter_id: ids.B, title: T + 'נורה שרופה', location: 'קומה 3' }).select().single();
  ok(!is.error && is.data.status === 'new', 'B reports fault', is.error?.message);
  created.issues.push(is.data.id);
  ok(!!(await U.B.from('issues').update({ status: 'done' }).eq('id', is.data.id).select()).error, 'resident cannot change fault status');
  ok(!(await U.A.from('issues').update({ status: 'in_progress' }).eq('id', is.data.id)).error, 'committee/admin updates fault status');
  ok((await U.B.from('notifications').select('type').eq('type', 'issue_status')).data?.length === 1, 'reporter notified of status change');

  // ---------- 8. persistence across sign-out ----------
  await U.B.auth.signOut();
  ok((await U.B.from('posts').select('id').eq('building_id', ids.b1)).data?.length === 0 ||
     !!(await U.B.from('posts').select('id')).error, 'after sign-out B sees nothing');
  const re = await U.B.auth.signInWithPassword({ email: email('B'), password: PASSWORD });
  ok(!re.error, 'B signs in again', re.error?.message);
  const after = await U.B.from('posts').select('id, body').eq('id', p1.data.id).single();
  ok(after.data?.body === 'עודכן ע"י בוב', 'data persisted after sign-out/sign-in');
  const wrong = await client().auth.signInWithPassword({ email: email('B'), password: 'wrong-password' });
  ok(!!wrong.error, 'wrong password rejected');

  // ---------- 9. admin safety ----------
  ok(!!(await U.A.from('memberships').update({ role: 'resident' }).eq('building_id', ids.b1).eq('user_id', ids.A).select()).error, 'last admin cannot demote self');
  ok(!!(await U.B.from('profiles').update({ is_platform_admin: true }).eq('id', ids.B).select()).error, 'user cannot make self platform admin');
} catch (e) {
  fail++; console.log('FAIL  aborted:', e.message);
} finally {
  // ---------- cleanup of content (users/buildings need the SQL cleanup script) ----------
  for (const [c, p] of created.files) await c.storage.from('building-media').remove([p]).catch(() => {});
  for (const id of created.issues) await U.A.from('issues').delete().eq('id', id);
  for (const id of created.posts.filter(Boolean)) await U.A.from('posts').delete().eq('id', id);
  for (const c of Object.values(U)) { c.removeAllChannels(); await c.auth.signOut().catch(() => {}); }
  console.log(`\nlive e2e: ${pass} passed, ${fail} failed  (run id ${RUN})`);
  process.exit(fail ? 1 : 0);
}
