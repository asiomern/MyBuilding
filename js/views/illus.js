// The owner's 3D illustrations (assets/illustrations; originals untouched in /original, web copies made by
// tools/build-illustrations.mjs). One registry, one renderer, layered markup:
//
//   <span class="art ill ill-KEY m-MOTION">         wrapper: size comes from the screen's CSS (.wiz-art .art …)
//     <span class="ill-shadow"></span>               soft ground shadow, reacts to the motion
//     <span class="ill-stage">                       the part that moves on entry (whole picture)
//       <img class="ill-layer ill-base">             the flattened picture
//       <img class="ill-layer ill-part ill-part-X">  FUTURE: separate transparent parts on the same canvas
//     </span>                                        (e.g. car / slab, clock hands, bell dot) – add them to
//     <span class="ill-fx">…</span>                  `layers` below and give .ill-part-X its own keyframes.
//   </span>
//
// Motion plays once, when the picture has loaded (class .ready), never on re-renders of other parts of the
// screen; .still or prefers-reduced-motion turns it off. Pictures are decorative (alt="", aria-hidden):
// the meaning is always in the text next to them.
import { raw } from '../lib/format.js';

const DIR = 'assets/illustrations/';
// w/h = the 800px copy (aspect ratio, reserves space: no layout jump). fx = decorative twinkles [x%, y%, size px].
export const ILLUS = {
  parking:  { file: '01-parking-available',      w: 800, h: 762, motion: 'park',  fx: [[18, 30, 14], [84, 62, 10]], layers: [] },
  offer:    { file: '02-offer-parking',          w: 800, h: 762, motion: 'offer', fx: [[88, 40, 12]], layers: [] },
  find:     { file: '03-find-parking',           w: 800, h: 747, motion: 'search', fx: [[14, 22, 12]], layers: [] },
  help:     { file: '04-neighbor-help',          w: 779, h: 918, motion: 'lift',  fx: [[50, 8, 12]], layers: [] },
  give:     { file: '05-give-sell',              w: 800, h: 695, motion: 'pop',   fx: [[30, 12, 12], [92, 36, 9]], layers: [] },
  news:     { file: '06-building-announcements', w: 800, h: 712, motion: 'mega',  fx: [[70, 10, 12]], layers: [] },
  bell:     { file: '07-notifications',          w: 794, h: 708, motion: 'ring',  fx: [], layers: [] },
  calendar: { file: '08-calendar',               w: 800, h: 788, motion: 'flip',  fx: [[90, 14, 10]], layers: [] },
  clock:    { file: '09-clock',                  w: 800, h: 864, motion: 'tick',  fx: [[10, 20, 10]], layers: [] },
  install:  { file: '10-install-app',            w: 797, h: 870, motion: 'rise',  fx: [[86, 12, 12]], layers: [] },
};

export const illusSrc = (key, size = 480) => `${DIR}${ILLUS[key].file}-${size}.webp`;

const img = (file, w, h, cls) => `<img class="ill-layer ${cls}" src="${DIR}${file}-480.webp" srcset="${DIR}${file}-480.webp 480w, ${DIR}${file}-800.webp ${w}w" sizes="(min-width: 700px) 380px, 72vw" width="${w}" height="${h}" alt="" decoding="async" draggable="false">`;

export function illus(key, cls = '') {
  const a = ILLUS[key];
  if (!a) return raw('');
  const parts = a.layers.map((l) => img(l.file, a.w, a.h, `ill-part ill-part-${l.name}`)).join('');
  const fx = a.fx.map(([x, y, s], i) => `<i style="--x:${x}%;--y:${y}%;--s:${s}px;--d:${i * 160}ms"></i>`).join('');
  return raw(`<span class="art ill ill-${key} m-${a.motion} ${cls}" style="--ar:${a.w}/${a.h}" aria-hidden="true">`
    + `<span class="ill-shadow"></span><span class="ill-stage">${img(a.file, a.w, a.h, 'ill-base')}${parts}</span>`
    + (fx ? `<span class="ill-fx">${fx}</span>` : '') + '</span>');
}

// start the entrance only once the picture is really there (no animating an empty box)
const ready = (e) => { const t = e.target; if (t?.classList?.contains('ill-base')) t.closest('.ill')?.classList.add('ready'); };
document.addEventListener('load', ready, true);
document.addEventListener('error', ready, true);
