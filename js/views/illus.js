// The owner's 3D illustrations (sources untouched in art-src/, web copies made by tools/build-illustrations.mjs
// and tools/build-scenes.mjs). Two kinds, one renderer:
//
//  * complete pictures (ILLUS): one flattened image
//      <span class="art ill ill-KEY m-MOTION"><span class="ill-shadow"/><span class="ill-stage"><img class="ill-base"/></span><span class="ill-fx"/></span>
//  * layered scenes (SCENES, generated from scene-layouts.json): every part is its own transparent image in a
//    % box of the stage, with its own rotation point, so parts move separately (car, clock hands, bell, waves…)
//      <span class="art ill ill-scene sc-NAME ill-KEY"><span class="ill-shadow"/><span class="ill-stage">
//        <span class="ill-part p-car" style="left/top/width/height; transform-origin; z-index"><img/></span> …
//      </span></span>
//    The scene stays invisible until EVERY part has loaded (then .ready starts the motion). If a part fails,
//    the approved complete picture replaces the whole scene (never a half-built picture).
//
// Motion plays once on entry (0.4–0.8s, transform/opacity), never on re-renders; .still or prefers-reduced-motion
// shows the final pose at once. All pictures are decorative (alt="", aria-hidden): the meaning is in the text.
import { raw } from '../lib/format.js';
import { SCENES } from './scenes.js';

const DIR = 'assets/illustrations/';
// w/h = the 800px copy (aspect ratio, reserves space: no layout jump). fx = decorative twinkles [x%, y%, size px].
// scene = the layered version used instead of the flat picture (the flat one stays the fallback).
export const ILLUS = {
  parking:  { file: '01-parking-available',      w: 800, h: 762, motion: 'park',  scene: 'parkFree' },
  offer:    { file: '02-offer-parking',          w: 800, h: 762, motion: 'offer', scene: 'parkOut' },
  find:     { file: '03-find-parking',           w: 800, h: 747, motion: 'search', scene: 'find' },
  help:     { file: '04-neighbor-help',          w: 779, h: 918, motion: 'lift',  fx: [[50, 8, 12]] },
  give:     { file: '05-give-sell',              w: 800, h: 695, motion: 'pop',   fx: [[30, 12, 12], [92, 36, 9]] },
  news:     { file: '06-building-announcements', w: 800, h: 712, motion: 'mega',  scene: 'news' },
  bellDot:  { file: '07-notifications',          w: 794, h: 708, motion: 'ring' },          // baked red dot: examples only
  bell:     { file: null, motion: 'ring', scene: 'bell' },                                   // no dot (layers body+clapper)
  calendar: { file: '08-calendar',               w: 800, h: 788, motion: 'flip',  fx: [[90, 14, 10]] },
  clock:    { file: '09-clock',                  w: 800, h: 864, motion: 'tick',  scene: 'clock' },
  install:  { file: '10-install-app',            w: 797, h: 870, motion: 'rise',  scene: 'install' },
  welcome:  { file: '11-building-welcome',       w: 800, h: 800, motion: 'pop' },
  success:  { file: '12-success',                w: 800, h: 771, motion: 'pop',   scene: 'success' },
  report:   { file: '13-report-problem',         w: 800, h: 793, motion: 'lift' },
  neutral:  { file: '14-parking-neutral',        w: 800, h: 652, motion: 'pop' },
};

export const illusSrc = (key, size = 480) => `${DIR}${ILLUS[key].file}-${size}.webp`;

const img = (file, w, h, cls) => `<img class="ill-layer ${cls}" src="${DIR}${file}-480.webp" srcset="${DIR}${file}-480.webp 480w, ${DIR}${file}-800.webp ${w}w" sizes="(min-width: 700px) 380px, 72vw" width="${w}" height="${h}" alt="" decoding="async" draggable="false">`;
const fxHtml = (fx = []) => fx.length ? `<span class="ill-fx">${fx.map(([x, y, s], i) => `<i style="--x:${x}%;--y:${y}%;--s:${s}px;--d:${i * 160}ms"></i>`).join('')}</span>` : '';

function sceneHtml(key, name, cls) {
  const sc = SCENES[name];
  const [W, H] = sc.ar;
  const parts = sc.layers.map((l) => {
    const st = [`left:${l.l}%`, `top:${l.t}%`, `width:${l.w}%`, `height:${l.h}%`, `z-index:${l.z}`];
    if (l.o) st.push(`transform-origin:${l.o[0]}% ${l.o[1]}%`);
    if (l.shift) st.push(`--bx:${-l.shift[0]}%`, `--by:${-l.shift[1]}%`);
    if (l.start) st.push(`--sx:${l.start.x}%`, `--sy:${l.start.y}%`, `--ss:${l.start.s}`);
    const f = `${DIR}scenes/${name}/${l.name}`;
    return `<span class="ill-part p-${l.name}" style="${st.join(';')}"><img class="ill-pimg${l.flip ? ' flip' : ''}" src="${f}-480.webp" srcset="${f}-480.webp 1x, ${f}-800.webp 2x" alt="" decoding="async" draggable="false"></span>`;
  }).join('');
  return `<span class="art ill ill-scene sc-${name} ill-${key} ${cls}" style="--ar:${W}/${H}" data-parts="${sc.layers.length}" data-fallback="${sc.fallback || ''}" aria-hidden="true">`
    + `<span class="ill-shadow"></span><span class="ill-stage">${parts}</span></span>`;
}

export function illus(key, cls = '') {
  const a = ILLUS[key];
  if (!a) return raw('');
  if (a.scene && SCENES[a.scene]) return raw(sceneHtml(key, a.scene, cls));
  return raw(`<span class="art ill ill-${key} m-${a.motion} ${cls}" style="--ar:${a.w}/${a.h}" aria-hidden="true">`
    + `<span class="ill-shadow"></span><span class="ill-stage">${img(a.file, a.w, a.h, 'ill-base')}</span>` + fxHtml(a.fx) + '</span>');
}

// a scene part failed: show the approved complete picture instead (or nothing, if there is none)
function fallback(box) {
  if (box.classList.contains('ill-failed')) return;
  box.classList.add('ill-failed');
  const file = box.dataset.fallback;
  const stage = box.querySelector('.ill-stage');
  const fb = Object.values(ILLUS).find((x) => x.file === file);
  stage.innerHTML = fb ? img(fb.file, fb.w, fb.h, 'ill-base') : '';
  if (fb) box.style.setProperty('--ar', `${fb.w}/${fb.h}`);
}

// start the entrance only once the picture is really there (no animating an empty / half-loaded box)
const onLoad = (e) => {
  const t = e.target;
  if (!t?.classList) return;
  if (t.classList.contains('ill-base')) { t.closest('.ill')?.classList.add('ready'); return; }
  if (!t.classList.contains('ill-pimg')) return;
  const box = t.closest('.ill-scene');
  if (!box) return;
  if (e.type === 'error') return fallback(box);
  const n = [...box.querySelectorAll('.ill-pimg')].filter((i) => i.complete && i.naturalWidth > 0).length;
  if (n >= +box.dataset.parts) box.classList.add('ready');
};
document.addEventListener('load', onLoad, true);
document.addEventListener('error', onLoad, true);
