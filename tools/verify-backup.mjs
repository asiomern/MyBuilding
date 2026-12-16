// Verifies an encrypted backup made by tools/pre-reset-backup.mjs:
//  1. checks the sha256 against the manifest, 2. decrypts with the private key (secrets/backup-gnupg + passphrase),
//  3. checks every count, 4. RESTORES all rows into a throwaway in-memory Postgres (PGlite) built from env/test-setup.sql.
// Touches no Supabase project. Prints counts only. Plaintext is wiped at the end.
// Usage: node tools/verify-backup.mjs secrets/backups/<name>.tar.gpg
import { fileURLToPath } from 'node:url';
import { readFileSync, mkdirSync, readdirSync, statSync, rmSync, existsSync, openSync, writeSync, closeSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { setup } from '../tests/harness.mjs';
import { preflight, gpgDecrypt } from './backup-tools.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const file = resolve(process.argv[2] || '');
if (!existsSync(file)) { console.error('usage: node tools/verify-backup.mjs <backup.tar.gpg>'); process.exit(1); }
const T = preflight(ROOT, { needPrivate: true });
const mf = JSON.parse(readFileSync(file.replace(/\.tar\.gpg$/, '.manifest.json'), 'utf8'));
let fail = 0; const check = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fail++; };

check(createHash('sha256').update(readFileSync(file)).digest('hex') === mf.sha256, 'sha256 matches manifest');
const raw = readFileSync(file);
check(!raw.includes(Buffer.from('"email"')) && !raw.includes(Buffer.from('manifest.json')), 'file is not readable plaintext');

const TMP = join(ROOT, 'secrets', 'backups', '.verify-' + Date.now());
mkdirSync(TMP, { recursive: true });
try {
  const tarFile = join(TMP, 'b.tar');
  gpgDecrypt(T, file, tarFile);
  check(true, 'decrypted with private key + passphrase');
  const X = join(TMP, 'x'); mkdirSync(X); execFileSync(T.tar, ['-xf', tarFile, '-C', X], { stdio: 'pipe' });
  const inner = JSON.parse(readFileSync(join(X, 'manifest.json'), 'utf8'));
  check(JSON.stringify(inner.tables) === JSON.stringify(mf.tables), 'inner manifest = outer manifest');

  const { db } = await setup(['env/test-setup.sql']);
  const users = JSON.parse(readFileSync(join(X, 'auth_users.json'), 'utf8'));
  check(users.length === mf.auth_users, `auth users: ${users.length}`);
  check(users.every((u) => !('encrypted_password' in u)), 'auth export holds no password hashes (by API design)');
  await db.exec('set session_replication_role = replica');   // load in any order; triggers/FKs off during load (also the new-user->profile trigger)
  for (const u of users) await db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1,$2,$3)', [u.id, u.email, u.user_metadata || {}]);

  for (const [t, n] of Object.entries(mf.tables)) {
    const rows = JSON.parse(readFileSync(join(X, 'tables', `${t}.json`), 'utf8'));
    const exists = (await db.query(`select to_regclass('public.${t}') r`)).rows[0].r;
    if (!exists) { check(n === 0, `${t}: not in schema (${n} rows)`); continue; }
    if (rows.length) {   // only the columns present in the backup, so newer columns keep their defaults
      const tcols = (await db.query(`select column_name c from information_schema.columns where table_schema='public' and table_name=$1`, [t])).rows.map((r) => r.c);
      const cols = Object.keys(rows[0]).filter((c) => tcols.includes(c)).map((c) => `"${c}"`).join(',');
      await db.query(`insert into public.${t} (${cols}) overriding system value select ${cols} from json_populate_recordset(null::public.${t}, $1::json)`, [JSON.stringify(rows)]);
    }
    const c = Number((await db.query(`select count(*) c from public.${t}`)).rows[0].c);
    check(c === n, `restore ${t}: ${c}/${n}`);
  }
  await db.exec('set session_replication_role = origin');
  const orphans = (await db.query('select count(*) c from public.memberships m left join auth.users u on u.id = m.user_id where u.id is null')).rows[0].c;
  check(Number(orphans) === 0, 'every membership has a restored user');

  if (inner.file_sha256) {
    const bad = Object.entries(inner.file_sha256).filter(([p, h]) => createHash('sha256').update(readFileSync(join(X, 'storage', ...p.split('/')))).digest('hex') !== h);
    check(!bad.length, `every file identical to the original (sha256, ${Object.keys(inner.file_sha256).length} files)`);
  }
  for (const [b, s] of Object.entries(mf.storage)) {
    let files = 0, bytes = 0;
    const walk = (d) => { if (!existsSync(d)) return; for (const e of readdirSync(d)) { const p = join(d, e), st = statSync(p); st.isDirectory() ? walk(p) : (files++, bytes += st.size); } };
    walk(join(X, 'storage', b));
    check(files === s.files && bytes === s.bytes, `storage ${b}: ${files} files, ${bytes} bytes`);
  }
} catch (e) { check(false, e.message); }
finally { wipeDir(TMP); }
console.log(fail ? `\nBACKUP VERIFY FAILED (${fail})` : '\nBACKUP VERIFIED');
process.exit(fail ? 1 : 0);

function wipeDir(d) { try { for (const e of readdirSync(d)) { const p = join(d, e); if (statSync(p).isDirectory()) wipeDir(p); else { const fd = openSync(p, 'r+'); writeSync(fd, Buffer.alloc(statSync(p).size)); closeSync(fd); } } } catch {} rmSync(d, { recursive: true, force: true }); }
