// Visual calibration aid: every layered scene (final pose, .still) beside the approved complete picture,
// on light and dark card backgrounds. Writes tests/screenshots/scenes-calibration.png (and -anim-*.png mid-motion).
import { chromium } from 'playwright-core';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const T = { '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.html': 'text/html', '.json': 'application/json' };
const PAGE = `<!doctype html><html><head><link rel="stylesheet" href="css/styles.css"><link rel="stylesheet" href="css/v2.css"><link rel="stylesheet" href="css/v3.css">
<style>body{margin:0;padding:12px;background:#fff;display:grid;grid-template-columns:repeat(4,240px);gap:10px}.c{padding:8px;border-radius:14px}.c .ill{width:220px}.d{background:#0f5c4f}.l{background:#fff3e6}p{margin:0;font:12px sans-serif}</style></head>
<body><script type="module">
import { illus, ILLUS } from './js/views/illus.js';
const pairs=[['parking','01-parking-available'],['offer','02-offer-parking'],['find','03-find-parking'],['clock','09-clock'],['bell','07-notifications'],['news','06-building-announcements'],['success','12-success'],['install','10-install-app']];
const still = location.search.includes('anim') ? '' : 'still';
document.body.innerHTML = pairs.map(([k,f])=>'<div class="c l"><p>'+k+' layered</p>'+illus(k,still).s+'</div><div class="c l"><p>'+f+'</p><img src="assets/illustrations/'+f+'-480.webp" style="width:220px"></div>').join('')
 + pairs.slice(0,4).map(([k])=>'<div class="c d">'+illus(k,still).s+'</div>').join('');
</script></body></html>`;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/' ) { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(PAGE); }
  const p = join(ROOT, u); if (!existsSync(p)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': T[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p));
}).listen(0);
const port = srv.address().port;
const b = await chromium.launch({ channel: 'msedge' }); const pg = await b.newPage({ viewport: { width: 1010, height: 1000 } });
await pg.goto(`http://localhost:${port}/`); await pg.waitForTimeout(1500);
await pg.screenshot({ path: join(ROOT, 'tests/screenshots/scenes-calibration.png'), fullPage: true });
for (const t of [250, 500]) { await pg.goto(`http://localhost:${port}/?anim`); await pg.waitForFunction(() => document.querySelectorAll('.ill-scene.ready').length >= 12); await pg.waitForTimeout(t); await pg.screenshot({ path: join(ROOT, `tests/screenshots/scenes-anim-${t}.png`), fullPage: true }); }
await b.close(); srv.close();
