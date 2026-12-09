// Static + unit checks for the frontend (no browser needed):
// 1. every JS file parses; 2. every relative import resolves to an existing named export;
// 3. pure helpers behave (escaping, validation, time formatting).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; if (!c || process.env.VERBOSE) console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = [...walk(join(ROOT, 'js')), join(ROOT, 'sw.js')].filter((f) => f.endsWith('.js'));

for (const f of files) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); ok(true, `parses: ${relative(ROOT, f)}`); }
  catch (e) { ok(false, `parses: ${relative(ROOT, f)}\n${e.stderr}`); }
}

const exportsOf = (src) => new Set([
  ...[...src.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([\w$]+)/g)].map((m) => m[1]),
  ...[...src.matchAll(/export\s*\{([^}]+)\}/g)].flatMap((m) => m[1].split(',').map((s) => s.trim().split(/\s+as\s+/).pop())),
]);
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/import\s+(?:\{([^}]*)\}|\*\s+as\s+\w+)\s+from\s+'(\.[^']+)'/g)) {
    const target = resolve(dirname(f), m[2]);
    let tsrc; try { tsrc = readFileSync(target, 'utf8'); } catch { ok(false, `${relative(ROOT, f)} imports missing file ${m[2]}`); continue; }
    if (!m[1]) { ok(true, 'ns import'); continue; }
    const ex = exportsOf(tsrc);
    for (const name of m[1].split(',').map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean))
      ok(ex.has(name), `${relative(ROOT, f)}: '${name}' exported by ${m[2]}`);
  }
  // api.X / namespace usages must exist
  for (const m of src.matchAll(/\bapi\.(\w+)\(/g)) {
    ok(exportsOf(readFileSync(join(ROOT, 'js/api.js'), 'utf8')).has(m[1]), `${relative(ROOT, f)}: api.${m[1]} exists`);
  }
}

// HTML references
const index = readFileSync(join(ROOT, 'index.html'), 'utf8');
for (const m of index.matchAll(/(?:href|src)="((?!https?:|#)[^"]+)"/g))
  ok((() => { try { statSync(join(ROOT, m[1])); return true; } catch { return false; } })(), `index.html asset exists: ${m[1]}`);

// Unit tests for pure helpers
const F = await import('../js/lib/format.js');
ok(F.html`<p>${'<img src=x onerror=alert(1)>'}</p>`.s === '<p>&lt;img src=x onerror=alert(1)&gt;</p>', 'html`` escapes user content (XSS)');
ok(F.html`<a title="${'" onmouseover="x'}">`.s.includes('&quot; onmouseover=&quot;x'), 'html`` escapes attribute quotes');
ok(F.html`${F.html`<b>${'&'}</b>`}`.s === '<b>&amp;</b>', 'nested html`` not double-escaped');
ok(F.html`${['a', '<b>']}${null}${false}${0}`.s === 'a&lt;b&gt;0', 'arrays/null/false/0 handled');
const now = new Date('2026-12-09T12:00:00Z');
ok(F.timeAgo(new Date(now - 10e3), now) === 'עכשיו', 'timeAgo: now');
ok(F.timeAgo(new Date(now - 5 * 60e3), now) === 'לפני 5 דקות', 'timeAgo: minutes');
ok(F.timeAgo(new Date(now - 2 * 3600e3), now) === 'לפני שעתיים', 'timeAgo: two hours');
ok(F.timeAgo(new Date(now - 26 * 3600e3), now) === 'אתמול', 'timeAgo: yesterday');
const v1 = F.validate({ title: '  hi  ', price: '' }, { title: { label: 'כותרת', required: true, min: 2 }, price: { label: 'מחיר', number: true } });
ok(v1.values?.title === 'hi' && v1.values.price === null, 'validate trims and nulls empty numbers');
ok(!!F.validate({ title: ' ' }, { title: { label: 'כותרת', required: true } }).error, 'validate: required');
ok(!!F.validate({ p: '-3' }, { p: { label: 'מחיר', number: true } }).error, 'validate: negative number rejected');
ok(!!F.validate({ t: 'x'.repeat(121) }, { t: { label: 't', max: 120 } }).error, 'validate: max length');
ok(F.friendlyError({ message: 'new row violates row-level security policy' }) === 'אין לך הרשאה לבצע פעולה זו', 'friendlyError: RLS');
ok(F.categoryLabel('help', 'pets') === 'חיות מחמד' && F.closedLabel('give', 'sale') === 'נמכר', 'labels');

console.log(`\nfrontend: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
