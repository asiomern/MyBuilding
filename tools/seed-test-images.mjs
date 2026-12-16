// Uploads FICTIONAL generated images to the TEST project only (via tests/test-target.mjs, which refuses production).
// Signs in as fictional residents; uses the normal app permissions (no service key). Idempotent (fixed names, upsert).
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../tests/test-target.mjs';

const acc = JSON.parse(readFileSync(new URL('../secrets/test-accounts.json', import.meta.url), 'utf8'));

// A real, valid PNG (solid colour + stripes) built in code: no external files.
function png(w, h, [r, g, b]) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(data.length); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([l, t, data, c]); };
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3, s = ((x + y) >> 3) & 1 ? 40 : 0; raw[o] = r - s; raw[o + 1] = g - s; raw[o + 2] = b - s; }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

let n = 0;
for (const [key, color] of [['dana', [200, 120, 80]], ['admin', [60, 150, 140]]]) {
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data: s, error } = await sb.auth.signInWithPassword({ email: acc.users[key].email, password: acc.password });
  if (error) throw error;
  const uid = s.user.id;
  const { data: m } = await sb.from('memberships').select('building_id').eq('user_id', uid).eq('status', 'approved').limit(1).single();
  const avatar = `${uid}/demo-avatar.png`;
  const up1 = await sb.storage.from('avatars').upload(avatar, png(96, 96, color), { contentType: 'image/png', upsert: true });
  if (up1.error) throw new Error('avatar: ' + up1.error.message);
  await sb.from('profiles').update({ avatar_path: avatar }).eq('id', uid);
  for (const i of [1, 2]) {
    const up = await sb.storage.from('building-media').upload(`${m.building_id}/${uid}/demo-photo-${i}.png`, png(320, 200, color.map((c) => c - i * 10)), { contentType: 'image/png', upsert: true });
    if (up.error) throw new Error('media: ' + up.error.message);
  }
  n += 3; await sb.auth.signOut();
}
console.log(`fictional images uploaded to TEST project: ${n}`);
