// iPhone launch screens (apple-touch-startup-image): a photo of the app's own start screen (index.html #boot,
// without the moving bar/text) at each iPhone size, so the OS launch screen → start screen → app has no white
// flash and no jump. Android builds its launch screen from manifest background_color + icon (same colour).
// Re-run after changing the start screen. Output: assets/splash/*.jpg + the <link> tags printed for index.html.
import { chromium } from 'playwright-core';
import { readFileSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'assets/splash'); mkdirSync(OUT, { recursive: true });
// [css width, css height, pixel ratio] – portrait iPhones in use
const DEV = [[430, 932, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3], [375, 812, 3], [414, 896, 3], [414, 896, 2], [375, 667, 2], [360, 780, 3], [414, 736, 3], [402, 874, 3], [440, 956, 3]];
const index = readFileSync(join(ROOT, 'index.html'), 'utf8');
const style = index.match(/<style>([\s\S]*?)<\/style>/)[1];
const boot = index.match(/<div id="boot"[\s\S]*?<\/button>\s*<\/div>\s*<\/div>/)[0];
const img = pathToFileURL(join(ROOT, 'assets/illustrations/11-building-welcome-480.webp')).href;
const font = pathToFileURL(join(ROOT, 'assets/fonts/rubik-hebrew.woff2')).href;
const html = `<!doctype html><html lang="he" dir="rtl"><head><style>@font-face{font-family:Rubik;src:url(${font});font-weight:300 800}${style}
#boot .bbar, #boot .bmsg, #boot .bretry { visibility: hidden; } #boot .bimg img { animation: none !important; }</style></head>
<body style="margin:0">${boot.replace(/src="assets\/illustrations\/11-building-welcome-480\.webp"/, `src="${img}"`)}</body></html>`;
const TMP = join(ROOT, '.splash-tmp.html'); writeFileSync(TMP, html);
const b = await chromium.launch({ channel: 'msedge' });
const links = [];
for (const [w, h, r] of DEV) {
  const pg = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: r });
  await pg.goto(pathToFileURL(TMP).href); await pg.evaluate(() => document.fonts.ready); await pg.waitForFunction(() => document.querySelector('#boot img').complete);
  const name = `splash-${w * r}x${h * r}.jpg`;
  await pg.screenshot({ path: join(OUT, name), type: 'jpeg', quality: 82 });
  links.push(`<link rel="apple-touch-startup-image" href="assets/splash/${name}" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)">`);
  await pg.close();
}
await b.close(); rmSync(TMP);
console.log(links.join('\n'));
