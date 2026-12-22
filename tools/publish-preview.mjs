// Builds the PREVIEW site (connected to the TEST Supabase project only) and optionally publishes it.
//   node tools/publish-preview.mjs            → build into .preview/ only (safe, local)
//   node tools/publish-preview.mjs --publish  → build + push to github.com/asiomern/MyBuilding-preview (Pages)
// Refuses to run if the test config points at production or is not marked APP_ENV='test'.
import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, '.preview');
const PROD_REF = 'vyldjgkmhjxfzfmfjzba';
const REPO = 'asiomern/MyBuilding-preview';
const SITE = ['index.html', 'manifest.webmanifest', 'sw.js', '.nojekyll', 'css', 'js', 'assets'];

const testCfgPath = join(ROOT, 'env', 'config.test.js');
if (!existsSync(testCfgPath)) { console.error('✖ env/config.test.js is missing'); process.exit(1); }
const testCfg = readFileSync(testCfgPath, 'utf8');
if (testCfg.includes(PROD_REF)) { console.error('✖ REFUSED: test config points at the PRODUCTION project'); process.exit(1); }
if (!/APP_ENV\s*=\s*'test'/.test(testCfg)) { console.error("✖ REFUSED: test config must set APP_ENV = 'test'"); process.exit(1); }
if (/sb_secret_|service_role/i.test(testCfg)) { console.error('✖ REFUSED: a secret key is in the test config'); process.exit(1); }

if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true });   // build folder only (gitignored)
mkdirSync(OUT);
for (const f of SITE) if (existsSync(join(ROOT, f))) cpSync(join(ROOT, f), join(OUT, f), { recursive: true });
writeFileSync(join(OUT, 'js', 'config.js'), testCfg);
// separate cache name so the preview never shares a cached shell with production
const sw = join(OUT, 'sw.js');
writeFileSync(sw, readFileSync(sw, 'utf8').replace(/mybuilding-shell-v(\d+)/, 'mybuilding-preview-v$1'));
const man = join(OUT, 'manifest.webmanifest');
writeFileSync(man, readFileSync(man, 'utf8').replace('"short_name": "הבניין שלי"', '"short_name": "בדיקה – הבניין"'));

// final safety scan of everything that would be published
let leak = '';
try { leak = execSync(`git grep --no-index -l -e ${PROD_REF} -e "sb_secret_[A-Za-z0-9]" -- .`, { cwd: OUT, encoding: 'utf8' }).trim(); } catch { /* exit 1 = no match = good */ }
if (leak) { console.error('✖ REFUSED: production reference or secret found in:', leak); process.exit(1); }
console.log('✓ preview built in .preview/ (test project only)');

if (process.argv.includes('--publish')) {
  const sh = (c) => execSync(c, { cwd: OUT, stdio: 'inherit' });
  sh('git init -q -b main'); sh('git add -A');
  sh('git -c user.name="MyBuilding preview" -c user.email="preview@users.noreply.github.com" commit -q -m "preview build"');
  sh(`git push -q -f https://github.com/${REPO}.git main`);
  console.log(`✓ published → https://asiomern.github.io/MyBuilding-preview/`);
}
