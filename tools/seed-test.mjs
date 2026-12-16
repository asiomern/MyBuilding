// Seeds the TEST project with a fictional building, residents and content (parking first).
// Never touches production: the target comes from tests/test-target.mjs, which refuses the production project.
// Re-running is safe: existing demo accounts are reused, and content is only added if the building has none.
// Demo logins are written to secrets/test-accounts.json (gitignored).
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../tests/test-target.mjs';

const ACC = 'secrets/test-accounts.json';
const accounts = existsSync(ACC) ? JSON.parse(readFileSync(ACC, 'utf8')) : { password: 'Demo-' + randomBytes(5).toString('hex') + '!', users: {} };
const PEOPLE = [   // fictional residents only
  ['admin', 'רחל לוי (ועד)', '1', true], ['dana', 'דנה כהן', '4'], ['yossi', 'יוסי מזרחי', '7'], ['miriam', 'מרים אברהם', '12'],
  ['avi', 'אבי פרץ', '15'], ['noa', 'נועה שפירא', '21'], ['outsider', 'גל זר (בניין אחר)', '3'],
];
const cli = () => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const must = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };
const S = {};

for (const [key, name] of PEOPLE) {
  const email = `demo.${key}@example.com`, sb = cli();
  let r = await sb.auth.signInWithPassword({ email, password: accounts.password });
  if (r.error) r = await sb.auth.signUp({ email, password: accounts.password, options: { data: { full_name: name } } });
  const user = must(r, 'auth ' + key).user; if (!user) throw new Error('no session for ' + key + ' (is Confirm email OFF in the TEST project?)');
  S[key] = { sb, id: user.id, name }; accounts.users[key] = { email, name };
}
const at = (h, m = 0) => { const d = new Date(); d.setHours(d.getHours() + h, m, 0, 0); return d.toISOString(); };

// buildings
const mine = async (k) => must(await S[k].sb.from('memberships').select('building_id, building:buildings(name, invite_code)').eq('user_id', S[k].id), 'mem');
let b1 = (await mine('admin'))[0];
if (!b1) { must(await S.admin.sb.rpc('create_building', { p_name: '[דוגמה] בית הדקל 12', p_address: 'רחוב הדקל 12 (כתובת בדויה)', p_display_name: 'רחל לוי (ועד)', p_apartment: '1' }), 'building'); b1 = (await mine('admin'))[0]; }
const B1 = b1.building_id, code = b1.building.invite_code;
for (const [key, name, apt] of PEOPLE.slice(1, 6)) {
  if (!(await mine(key)).length) must(await S[key].sb.rpc('request_join', { p_code: code, p_display_name: name, p_apartment: apt }), 'join ' + key);
  must(await S.admin.sb.from('memberships').update({ status: 'approved' }).eq('building_id', B1).eq('user_id', S[key].id), 'approve ' + key);
}
if (!(await mine('outsider')).length) must(await S.outsider.sb.rpc('create_building', { p_name: '[דוגמה] בניין אחר', p_address: 'בדוי', p_display_name: 'גל זר', p_apartment: '3' }), 'b2');

// content (only once)
const existing = must(await S.admin.sb.from('parking_offers').select('id').eq('building_id', B1), 'check');
if (!existing.length) {
  const park = (k, spot, s, e, note = '') => S[k].sb.from('parking_offers').insert({ building_id: B1, owner_id: S[k].id, spot_label: spot, starts_at: s, ends_at: e, note }).select().single();
  must(await park('dana', 'חניה 4', at(0), at(3), 'מקורה, ליד המעלית'), 'p1');
  must(await park('yossi', 'חניה 7', at(1), at(6)), 'p2');
  must(await park('miriam', 'חניה 12', at(0, 30), at(2, 30), 'רק לרכב קטן'), 'p3');
  must(await park('avi', 'חניה 15', at(20), at(26)), 'p4');                       // tomorrow
  const booked = must(await park('noa', 'חניה 21', at(0), at(4)), 'p5');          // taken by Dana (old approval model)
  must(await S.dana.sb.from('parking_offers').update({ status: 'pending', request_note: 'לאורחים' }).eq('id', booked.id), 'req');
  must(await S.noa.sb.from('parking_offers').update({ status: 'booked' }).eq('id', booked.id), 'approve');

  const post = (k, row) => S[k].sb.from('posts').insert({ building_id: B1, author_id: S[k].id, ...row }).select().single();
  must(await post('admin', { kind: 'announcement', title: 'ניקוי חניון ביום שלישי', body: 'ביום שלישי בין 08:00 ל-12:00 ינוקה החניון. נא לפנות רכבים.', pinned: true }), 'ann');
  must(await post('yossi', { kind: 'general', title: 'מישהו מכיר חשמלאי טוב?', body: 'צריך להחליף שקע במטבח.' }), 'gen');
  must(await post('miriam', { kind: 'help', category: 'packages', title: 'מישהו יכול לקבל חבילה מחר?', body: 'השליח יגיע בין 10 ל-14, אני בעבודה.' }), 'help');
  must(await post('avi', { kind: 'lend', title: 'סולם 6 שלבים להשאלה', body: 'אפשר לקחת מדירה 15.' }), 'lend');
  must(await post('noa', { kind: 'give', category: 'give', title: 'עגלת תינוק במצב טוב', body: 'למסירה חינם.' }), 'give');
  must(await post('dana', { kind: 'give', category: 'sale', title: 'שולחן כתיבה', body: 'עץ מלא, 120×60.', price: 150 }), 'sale');
  must(await S.yossi.sb.from('issues').insert({ building_id: B1, reporter_id: S.yossi.id, title: 'נורה שרופה בלובי', location: 'לובי, ליד תיבות הדואר', description: 'חשוך מאוד בערב.' }), 'issue');
}
writeFileSync(ACC, JSON.stringify(accounts, null, 2));
console.log(`✓ TEST project seeded (${SUPABASE_URL})\n  building: [דוגמה] בית הדקל 12 · invite code ${code}\n  accounts: ${Object.keys(accounts.users).length} (logins in ${ACC})`);
process.exit(0);
