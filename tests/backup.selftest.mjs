// End-to-end self-test of the backup + verify scripts against a LOCAL mock of the Supabase APIs (no network, no real project).
// Runs node with a PowerShell-like PATH (no Git usr/bin) to prove gpg/tar are found on Windows.
// Fictional data only. Removes its own output at the end.
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'secrets', 'backups');
const KEY = 'selftest-key';
const U1 = '00000000-0000-4000-8000-000000000001', B1 = '00000000-0000-4000-8000-0000000000b1';
const tables = readFileSync(join(ROOT, 'env', 'test-setup.sql'), 'utf8').match(/create table if not exists public\.[a-z_]+/g).map((s) => s.split('.')[1]);
const data = Object.fromEntries(tables.map((t) => [t, []]));
data.profiles = [{ id: U1, full_name: 'דיירת לדוגמה', is_platform_admin: false, created_at: new Date().toISOString() }];
data.audit_log = [{ id: 7, building_id: B1, actor_id: U1, table_name: 'buildings', row_id: B1, action: 'selftest', created_at: new Date().toISOString() }];
data.buildings = [{ id: B1, name: '[דוגמה] בדיקה', address: '', invite_code: 'SELFTEST', created_by: U1, created_at: new Date().toISOString() }];
data.memberships = [{ building_id: B1, user_id: U1, role: 'admin', status: 'approved', display_name: 'דיירת לדוגמה', apartment: '1', created_at: new Date().toISOString() }];
const files = { avatars: { [`${U1}/a.jpg`]: Buffer.from('fake-jpeg-ä') }, 'building-media': { [`${B1}/posts/p 1.png`]: Buffer.alloc(3000, 7) } };
let writes = 0;

const srv = createServer((req, res) => {
  if (req.headers.apikey !== KEY) { res.writeHead(401); return res.end(); }
  const u = new URL(req.url, 'http://x'), p = decodeURIComponent(u.pathname);
  const json = (o, h = {}) => { res.writeHead(200, { 'content-type': 'application/json', ...h }); res.end(JSON.stringify(o)); };
  if (req.method !== 'GET' && !p.startsWith('/storage/v1/object/list/')) { writes++; res.writeHead(405); return res.end(); }
  if (p === '/rest/v1/') return json({ definitions: Object.fromEntries(tables.map((t) => [t, {}])) });
  if (p.startsWith('/rest/v1/')) { const rows = data[p.slice(9)] || []; return json(rows, { 'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}` }); }
  if (p === '/auth/v1/admin/users') return json({ users: u.searchParams.get('page') === '1' ? [{ id: U1, email: 'demo.selftest@example.com', user_metadata: { full_name: 'דיירת לדוגמה' } }] : [] });
  if (p === '/storage/v1/bucket') return json(Object.keys(files).map((id) => ({ id, name: id, public: false })));
  if (p.startsWith('/storage/v1/object/list/')) {
    let body = ''; req.on('data', (c) => (body += c)); return req.on('end', () => {
      const b = p.split('/')[5], { prefix } = JSON.parse(body), out = new Map();
      for (const k of Object.keys(files[b])) { if (prefix && !k.startsWith(prefix + '/')) continue; const rest = (prefix ? k.slice(prefix.length + 1) : k).split('/');
        out.set(rest[0], rest.length === 1 ? { name: rest[0], id: 'x' } : { name: rest[0], id: null }); }
      json([...out.values()]);
    });
  }
  if (p.startsWith('/storage/v1/object/')) { const [b, ...k] = p.slice(19).split('/'); const f = files[b]?.[k.join('/')]; if (!f) { res.writeHead(404); return res.end(); } res.writeHead(200); return res.end(f); }
  res.writeHead(404); res.end();
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;

// PowerShell-like PATH: drop Git's usr/bin so gpg/tar must be located by backup-tools.mjs
const PATH = (process.env.PATH || '').split(';').filter((d) => !/\\Git\\usr\\bin|\/usr\/bin/i.test(d)).join(';');
const before = new Set(existsSync(OUT) ? readdirSync(OUT) : []);
let ok = true;
const run = (args, env = {}) => new Promise((resolve) => {
  import('node:child_process').then(({ spawn }) => {
    const c = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, PATH, ...env } });
    let out = ''; c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d));
    c.on('close', (code) => resolve({ code, out }));
  });
});
try {
  const b = await run(['tools/pre-reset-backup.mjs', '--target', 'selftest', '--url', `http://127.0.0.1:${port}`], { SUPABASE_SERVICE_ROLE_KEY: KEY });
  console.log(b.out.trim());
  if (b.code) throw new Error('backup failed');
  const made = readdirSync(OUT).filter((f) => !before.has(f));
  const gpgFile = made.find((f) => f.endsWith('.tar.gpg'));
  const leftovers = made.filter((f) => !f.endsWith('.tar.gpg') && !f.endsWith('.manifest.json'));
  console.log(leftovers.length ? `FAIL  leftover plaintext: ${leftovers}` : 'PASS  no unencrypted leftovers'); if (leftovers.length) ok = false;
  console.log(writes ? `FAIL  ${writes} write requests` : 'PASS  zero write requests (read-only)'); if (writes) ok = false;
  const v = await run(['tools/verify-backup.mjs', join(OUT, gpgFile)]);
  console.log(v.out.trim()); if (v.code) ok = false;
  const after = readdirSync(OUT).filter((f) => !before.has(f) && !made.includes(f));
  console.log(after.length ? `FAIL  verify left files: ${after}` : 'PASS  verify left no files'); if (after.length) ok = false;
  // a wrong key must leave nothing behind
  const w = await run(['tools/pre-reset-backup.mjs', '--target', 'selftest', '--url', `http://127.0.0.1:${port}`], { SUPABASE_SERVICE_ROLE_KEY: 'wrong' });
  const left2 = readdirSync(OUT).filter((f) => !before.has(f) && !made.includes(f));
  const okW = w.code !== 0 && !left2.length; console.log(okW ? 'PASS  failed run leaves nothing behind' : 'FAIL  failed run left: ' + left2); if (!okW) ok = false;
  for (const f of made) rmSync(join(OUT, f), { force: true });
} catch (e) { console.log('FAIL ', e.message); ok = false; }
srv.close();
console.log(ok ? '\nBACKUP SELFTEST PASSED' : '\nBACKUP SELFTEST FAILED');
process.exit(ok ? 0 : 1);
