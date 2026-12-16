// READ-ONLY encrypted backup through the Supabase HTTP APIs (no DB password needed).
// Copies: every public table (PostgREST), auth users (Auth Admin API), every Storage file.
// Output: secrets/backups/<target>-<timestamp>.tar.gpg (encrypted with secrets/backup-public-key.asc)
//         + a .manifest.json beside it holding only counts and the sha256 (no personal data).
//
// Usage:  node tools/pre-reset-backup.mjs --target test
//         node tools/pre-reset-backup.mjs --target production
// The service key is read from a hidden prompt (or SUPABASE_SERVICE_ROLE_KEY); it is never printed or saved.
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync, readFileSync, rmSync, readdirSync, statSync, openSync, writeSync, closeSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { preflight, gpgEncrypt } from './backup-tools.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PROD_REF = 'vyldjgkmhjxfzfmfjzba';
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const target = arg('--target');
if (!['test', 'production', 'selftest'].includes(target)) { console.error('usage: --target test|production'); process.exit(1); }

// selftest = local mock server only (tests/backup.selftest.mjs); never a real project
const cfgFile = target === 'production' ? 'js/config.js' : 'env/config.test.js';
const cfg = readFileSync(join(ROOT, cfgFile), 'utf8');
const URL_ = target === 'selftest' ? arg('--url') : cfg.match(/SUPABASE_URL\s*=\s*'([^']+)'/)[1];
if (target === 'selftest' && !/^http:\/\/127\.0\.0\.1:\d+$/.test(URL_ || '')) { console.error('selftest needs --url http://127.0.0.1:<port>'); process.exit(1); }
const env = cfg.match(/APP_ENV\s*=\s*'([^']+)'/)?.[1];
if (target === 'test' && (env !== 'test' || URL_.includes(PROD_REF))) { console.error('ABORT: test config points at production'); process.exit(1); }
if (target === 'production' && !URL_.includes(PROD_REF)) { console.error('ABORT: production config mismatch'); process.exit(1); }

const T = preflight(ROOT);   // checks gpg + tar + public key BEFORE asking for the key or reading any data

async function hiddenPrompt(q) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl._writeToOutput = (s) => { if (s.startsWith(q)) process.stdout.write(q); };
  return new Promise((res) => rl.question(q, (a) => { rl.close(); process.stdout.write('\n'); res(a.trim()); }));
}
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || await hiddenPrompt(`Service role key for ${target} (hidden): `);
if (!KEY) { console.error('no key'); process.exit(1); }
const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };

// The ONLY network function. GET everywhere; POST allowed solely for the read-only Storage list endpoint.
async function http(path, { method = 'GET', body, headers = {} } = {}) {
  if (method !== 'GET' && !(method === 'POST' && path.startsWith('/storage/v1/object/list/')))
    throw new Error('read-only guard: refused ' + method + ' ' + path);
  const r = await fetch(URL_ + path, { method, body, headers: { ...H, ...headers } });
  if (!r.ok) throw new Error(`${method} ${path.split('?')[0]} -> ${r.status}`);
  return r;
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const OUT = join(ROOT, 'secrets', 'backups');
const STAGE = join(OUT, `.stage-${target}-${stamp}`);
mkdirSync(STAGE, { recursive: true });
let tarFile = null;
const inner = {};   // per-file hashes: stored ONLY inside the encrypted archive (paths contain user ids)
const manifest = { target, created_at: new Date().toISOString(), method: 'http-api read-only', tables: {}, auth_users: 0, storage: {} };

try {
  // 1. Tables: discover from the PostgREST OpenAPI document, then page through each.
  const spec = await (await http('/rest/v1/', { headers: { Accept: 'application/openapi+json' } })).json();
  const tables = Object.keys(spec.definitions || {}).sort();
  if (!tables.length) throw new Error('no tables visible - wrong key?');
  // Access check of EVERY table (and Auth + Storage) before reading any data: report all problems at once.
  const denied = [];
  for (const t of tables) {
    const r = await fetch(`${URL_}/rest/v1/${t}?select=*&limit=0`, { headers: H });
    if (!r.ok) denied.push(`${t} (${r.status})`);
  }
  for (const [name, p] of [['auth users', '/auth/v1/admin/users?page=1&per_page=1'], ['storage', '/storage/v1/bucket']]) {
    const r = await fetch(URL_ + p, { headers: H }); if (!r.ok) denied.push(`${name} (${r.status})`);
  }
  if (denied.length) throw new Error(`no read access - nothing was backed up. Fix: migrations/007_backup_read_grants.sql\n   ${denied.length} of ${tables.length + 2}: ${denied.join(', ')}`);
  console.log(`access check ok: ${tables.length} tables + auth + storage`);
  mkdirSync(join(STAGE, 'tables'));
  for (const t of tables) {
    const rows = [];
    let total = null;
    for (let from = 0; ; from += 1000) {
      const r = await http(`/rest/v1/${t}?select=*`, { headers: { Range: `${from}-${from + 999}`, 'Range-Unit': 'items', Prefer: 'count=exact' } });
      total = Number((r.headers.get('content-range') || '').split('/')[1]);
      const page = await r.json(); rows.push(...page);
      if (page.length < 1000) break;
    }
    if (Number.isFinite(total) && total !== rows.length) throw new Error(`${t}: got ${rows.length} of ${total} rows`);
    writeFileSync(join(STAGE, 'tables', `${t}.json`), JSON.stringify(rows));
    manifest.tables[t] = rows.length;
  }

  // 2. Auth users (Auth Admin API, read-only list).
  const users = [];
  for (let page = 1; ; page++) {
    const j = await (await http(`/auth/v1/admin/users?page=${page}&per_page=1000`)).json();
    const list = j.users || []; users.push(...list);
    if (list.length < 1000) break;
  }
  writeFileSync(join(STAGE, 'auth_users.json'), JSON.stringify(users));
  manifest.auth_users = users.length;

  // 3. Storage: every file of every bucket.
  const buckets = await (await http('/storage/v1/bucket')).json();
  writeFileSync(join(STAGE, 'storage_buckets.json'), JSON.stringify(buckets));
  async function list(bucket, prefix = '') {
    const files = [];
    for (let offset = 0; ; offset += 1000) {
      const rows = await (await http(`/storage/v1/object/list/${bucket}`, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }) })).json();
      for (const o of rows) { const p = prefix ? `${prefix}/${o.name}` : o.name; if (o.id) files.push(p); else files.push(...await list(bucket, p)); }
      if (rows.length < 1000) return files;
    }
  }
  for (const b of buckets) {
    const paths = await list(b.id); let bytes = 0;
    for (const p of paths) {
      const buf = Buffer.from(await (await http(`/storage/v1/object/${b.id}/${p.split('/').map(encodeURIComponent).join('/')}`)).arrayBuffer());
      const f = join(STAGE, 'storage', b.id, p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, buf); bytes += buf.length;
      (inner.file_sha256 ||= {})[`${b.id}/${p}`] = createHash('sha256').update(buf).digest('hex');
    }
    manifest.storage[b.id] = { files: paths.length, bytes };
  }
  writeFileSync(join(STAGE, 'manifest.json'), JSON.stringify({ ...manifest, ...inner }, null, 2));

  // 4. tar + encrypt with the PUBLIC key only.
  const base = `${target}-${stamp}`;
  tarFile = join(OUT, `.${base}.tar`); const gpgFile = join(OUT, `${base}.tar.gpg`);
  execFileSync(T.tar, ['-cf', tarFile, '-C', STAGE, '.'], { stdio: 'pipe' });
  wipeDir(STAGE);
  gpgEncrypt(T, tarFile, gpgFile, join(OUT, `.gpghome-${stamp}`));
  wipe(tarFile);
  manifest.sha256 = createHash('sha256').update(readFileSync(gpgFile)).digest('hex');
  manifest.file = `${base}.tar.gpg`;
  writeFileSync(join(OUT, `${base}.manifest.json`), JSON.stringify(manifest, null, 2));

  console.log(`tables: ${Object.keys(manifest.tables).length} (${Object.values(manifest.tables).reduce((a, b) => a + b, 0)} rows)`);
  console.log(`auth users: ${manifest.auth_users}`);
  for (const [b, s] of Object.entries(manifest.storage)) console.log(`storage ${b}: ${s.files} files`);
  console.log(`encrypted: secrets/backups/${base}.tar.gpg`);
} finally {
  wipeDir(STAGE);                       // plaintext never survives, also when a step fails
  if (tarFile) wipe(tarFile);
  rmSync(join(OUT, `.gpghome-${stamp}`), { recursive: true, force: true });
}

function wipe(f) { try { const n = statSync(f).size, fd = openSync(f, 'r+'); writeSync(fd, Buffer.alloc(n)); closeSync(fd); } catch {} rmSync(f, { force: true }); }
function wipeDir(d) { try { for (const e of readdirSync(d)) { const p = join(d, e); statSync(p).isDirectory() ? wipeDir(p) : wipe(p); } } catch {} rmSync(d, { recursive: true, force: true }); }
