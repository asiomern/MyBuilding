// Downloads every file from every Storage bucket into <outDir>/<bucket>/<path>. No dependencies (Node 20+).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const [outDir = 'storage'] = process.argv.slice(2);
const URL = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !KEY) { console.error('missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const api = (p, init = {}) => fetch(`${URL}/storage/v1/${p}`, { ...init, headers: { ...H, ...(init.headers || {}) } });

async function list(bucket, prefix = '') {
  const files = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await api(`object/list/${bucket}`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }) });
    if (!r.ok) throw new Error(`list ${bucket}/${prefix}: ${r.status}`);
    const rows = await r.json();
    for (const o of rows) {
      const path = prefix ? `${prefix}/${o.name}` : o.name;
      if (o.id) files.push(path); else files.push(...await list(bucket, path));   // no id = folder
    }
    if (rows.length < 1000) return files;
  }
}

const buckets = await (await api('bucket')).json();
let total = 0;
for (const b of buckets) {
  const paths = await list(b.id);
  for (const p of paths) {
    const r = await api(`object/${b.id}/${p.split('/').map(encodeURIComponent).join('/')}`);
    if (!r.ok) throw new Error(`download ${b.id}/${p}: ${r.status}`);
    const file = join(outDir, b.id, p);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  }
  console.log(`${b.id}: ${paths.length} files`); total += paths.length;
}
writeFileSync(join(outDir, 'MANIFEST.txt'), `files: ${total}\n`);
console.log(`storage total: ${total} files`);
