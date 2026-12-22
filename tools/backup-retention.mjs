// Local backup retention (privacy policy: local encrypted copies are kept up to 90 days).
//   node tools/backup-retention.mjs                 → DRY RUN: prints what would be kept / deleted. Changes nothing.
//   node tools/backup-retention.mjs --delete=YES    → deletes only the files listed as "delete" in the dry run.
// Safety: never touches anything outside secrets/backups; always keeps the newest PRODUCTION backup even if it
// is older than 90 days (there must always be one restore point); keys/passphrases are never touched.
import { readdirSync, statSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIR = join(ROOT, 'secrets', 'backups');
const DAYS = 90, now = Date.now(), DEL = process.argv.includes('--delete=YES');
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(DIR).filter((p) => /\.(gpg|json)$/.test(p)).map((p) => {
  const rel = relative(DIR, p).replace(/\\/g, '/');
  const m = rel.match(/(\d{4}-\d{2}-\d{2})/); const date = m ? new Date(m[1] + 'T00:00:00Z') : statSync(p).mtime;
  const kind = /^test-/.test(rel) ? 'test' : /push_outbox/.test(rel) ? 'push-queue' : 'production';
  return { p, rel, date, kind, age: Math.floor((now - date) / 864e5) };
});
const newestProd = files.filter((f) => f.kind === 'production' && /\.gpg$/.test(f.rel)).sort((a, b) => b.date - a.date)[0];
const plan = files.map((f) => {
  const keepNewest = newestProd && (f.p === newestProd.p || (f.kind === 'production' && f.rel.replace(/\.(manifest\.json|tar\.gpg)$/, '') === newestProd.rel.replace(/\.(manifest\.json|tar\.gpg)$/, '')));
  return { ...f, action: f.age <= DAYS ? 'keep' : keepNewest ? 'keep (newest restore point)' : 'delete' };
}).sort((a, b) => a.date - b.date);
console.log(`Local backups in secrets/backups (retention ${DAYS} days) – ${DEL ? 'DELETING' : 'DRY RUN, nothing changed'}`);
for (const f of plan) console.log(`${f.action.padEnd(28)} ${String(f.age).padStart(4)}d  ${f.kind.padEnd(11)} ${f.rel}`);
const del = plan.filter((f) => f.action === 'delete');
console.log(`\n${del.length} file(s) older than ${DAYS} days${DEL ? ' deleted' : ' would be deleted (run with --delete=YES, only with approval)'}.`);
if (DEL) for (const f of del) rmSync(f.p);
