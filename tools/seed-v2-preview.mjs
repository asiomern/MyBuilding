// Fresh FICTIONAL parking content for the V2 preview, relative to "now". TEST project only (tests/test-target.mjs refuses production).
// Signs in as fictional residents with normal app permissions. Safe to re-run: skips a resident who already has a live offer.
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../tests/test-target.mjs';

const acc = JSON.parse(readFileSync(new URL('../secrets/test-accounts.json', import.meta.url), 'utf8'));
const H = 3600e3, now = Date.now();
const atLocal = (dayOffset, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() + dayOffset); d.setHours(h, m, 0, 0); return d; };
const q = (t) => new Date(Math.round(t / (15 * 60e3)) * 15 * 60e3);   // round to a quarter hour

const PLAN = [
  ['yossi', 'חניה 7', q(now - 0.25 * H), q(now + 3 * H)],
  ['miriam', 'חניה 15', q(now - 0.5 * H), q(now + 2 * H)],
  ['avi', 'חניה 3', q(now + 2 * H), q(now + 6 * H)],
  ['noa', 'חניה 21', atLocal(1, 8), atLocal(1, 13)],
];

const client = async (key) => {
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email: acc.users[key].email, password: acc.password });
  if (error) throw new Error(`${key}: ${error.message}`);
  const { data: m } = await sb.from('memberships').select('building_id').eq('user_id', data.user.id).eq('status', 'approved').limit(1).single();
  return { sb, uid: data.user.id, bid: m.building_id };
};

let made = 0;
const offers = {};
for (const [key, label, s, e] of PLAN) {
  const { sb, uid, bid } = await client(key);
  const { data: live } = await sb.from('parking_offers').select('id').eq('owner_id', uid).gt('ends_at', new Date().toISOString()).in('status', ['available', 'booked']);
  if (live.length) { console.log(`${key}: already has a live offer, skipped`); offers[key] = live[0].id; await sb.auth.signOut(); continue; }
  const { data, error } = await sb.from('parking_offers').insert({ building_id: bid, spot_label: label, starts_at: s.toISOString(), ends_at: e.toISOString(), note: '' }).select().single();
  if (error) throw new Error(`${key}: ${error.message}`);
  offers[key] = data.id; made++;
  await sb.auth.signOut();
}

// Dana takes Miriam's spot, so the preview also shows a booked spot ("taken by").
{
  const { sb } = await client('dana');
  const { error } = await sb.rpc('reserve_parking', { p_offer: offers.miriam });
  console.log(error ? `dana booking skipped (${error.message.includes('function') ? 'migration 008 not applied yet' : error.message})` : 'dana booked חניה 15');
  await sb.auth.signOut();
}
console.log(`fictional parking offers created: ${made}`);
