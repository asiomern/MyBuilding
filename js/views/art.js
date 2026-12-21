// V2 illustrations: one 2.5D family in inline SVG.
// Shared language: soft gradients (light from the top-left), a darker "side" face for depth,
// a thin white edge highlight, a soft ground shadow, rounded shapes, no hands or fingers.
// Animations are CSS (css/v2.css, .art-*), play once, and are static under prefers-reduced-motion.
import { raw } from '../lib/format.js';

// Gradient ids must be unique: the same picture can appear several times on one page.
let seq = 0;
const ids = (...names) => { const n = ++seq; return Object.fromEntries(names.map((k) => [k, `a${n}${k}`])); };
const lg = (id, a, b, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const shadow = (cx, cy, rx, ry = rx / 6, o = 0.18) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#1f2937" opacity="${o}"/>`;
const spark = (x, y, s = 6, c = '#fff') => `<path d="M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}z" fill="${c}"/>`;

const svg = (cls, w, h, defs, body, label = '') => raw(`<svg class="art ${cls}" viewBox="0 0 ${w} ${h}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'} fill="none" stroke-linecap="round" stroke-linejoin="round"><defs>${defs}</defs>${body}</svg>`);

// Parking: a car glides into a marked bay on a raised 2.5D slab. The check badge appears only when { check: true }
// (on the home card it is hidden by CSS while no space is free, so it never suggests availability).
export const parkingArt = (cls = '', { check = true } = {}) => {
  const g = ids('slab', 'edge', 'car', 'carD', 'win', 'sign', 'rim', 'bush');
  return svg(`art-parking ${cls}`, 240, 150,
    lg(g.slab, '#f2fbf7', '#c9ece0') + lg(g.edge, '#86cfbb', '#3f9a85') + lg(g.car, '#ffc15a', '#f97316', 0.6, 1) + lg(g.carD, '#ea580c', '#c2410c')
    + lg(g.win, '#f0f9ff', '#8ec5f5', 0.4, 1) + lg(g.sign, '#4f8ff7', '#1d4ed8', 0.6, 1) + lg(g.rim, '#f8fafc', '#94a3b8') + lg(g.bush, '#86efac', '#15803d'), `
  ${shadow(122, 142, 110, 6, 0.2)}
  <path d="M8 112q0-12 14-14h196q14 2 14 14v14q0 12-14 12H22q-14 0-14-12z" fill="url(#${g.edge})"/>
  <path d="M8 106q0-12 14-14h196q14 2 14 14v6q0 12-14 12H22q-14 0-14-12z" fill="url(#${g.slab})"/>
  <path d="M24 95h192" stroke="#fff" stroke-width="2.2"/>
  <path d="M66 98l-5 24M182 98l5 24" stroke="#fff" stroke-width="6"/><path d="M66 98l-5 24M182 98l5 24" stroke="#cfe9e0" stroke-width="1" />
  <path d="M61 122h126" stroke="#fff" stroke-width="3" opacity=".7" stroke-dasharray="10 8"/>
  <g><circle cx="214" cy="92" r="11" fill="url(#${g.bush})"/><circle cx="204" cy="96" r="8" fill="url(#${g.bush})"/><circle cx="211" cy="87" r="3.5" fill="#fff" opacity=".4"/></g>
  <g class="art-sign"><path d="M44 62v52" stroke="#64748b" stroke-width="5"/><path d="M42.5 62v52" stroke="#cbd5e1" stroke-width="1.6"/>
    <path d="M61 26l5 3v34l-5 3z" fill="#1e3a8a"/>
    <rect x="25" y="22" width="36" height="44" rx="10" fill="url(#${g.sign})"/>
    <path d="M37 56V32h9a7 7 0 0 1 0 14h-9" stroke="#fff" stroke-width="4.5"/><path d="M30 27h22" stroke="#fff" stroke-width="2" opacity=".55"/></g>
  <path class="art-arrow" d="M218 66c-14-22-46-28-74-14" stroke="#fff" stroke-width="3.5" stroke-dasharray="1 8" opacity=".95"/>
  <path class="art-arrow" d="M151 44l-9 9 12 3" stroke="#fff" stroke-width="3.5" opacity=".95"/>
  <g class="art-car">
    ${shadow(130, 122, 56, 5, 0.28)}
    <path d="M78 103c0-8 5-12 11-13l13-18c3-4 8-6 13-6h31c5 0 10 2 13 6l13 18c7 1 11 6 11 13v7c0 4-3 7-7 7H85c-4 0-7-3-7-7z" fill="url(#${g.car})"/>
    <path d="M78 106h104v4c0 4-3 7-7 7H85c-4 0-7-3-7-7z" fill="url(#${g.carD})"/>
    <path d="M84 98h92" stroke="#fff" stroke-width="2.4" opacity=".55"/>
    <path d="M103 89l9-13c1-2 3-3 5-3h12v16z" fill="url(#${g.win})"/><path d="M133 73h11c2 0 4 1 5 3l9 13h-25z" fill="url(#${g.win})"/>
    <path d="M108 86l8-10M138 86l6-9" stroke="#fff" stroke-width="2.5" opacity=".8"/>
    <path d="M131 92v16" stroke="#c2410c" stroke-width="1.6" opacity=".6"/><path d="M134 96h6" stroke="#9a3412" stroke-width="2.2"/>
    <path d="M100 88h-6l-2-3h6z" fill="#ea580c"/>
    <rect x="171" y="96" width="10" height="6" rx="3" fill="#fef9c3"/><rect x="79" y="97" width="6" height="5" rx="2.5" fill="#fca5a5"/>
    <circle cx="103" cy="116" r="11" fill="#1f2937"/><circle cx="103" cy="116" r="5.5" fill="url(#${g.rim})"/><circle cx="103" cy="116" r="1.8" fill="#475569"/>
    <circle cx="159" cy="116" r="11" fill="#1f2937"/><circle cx="159" cy="116" r="5.5" fill="url(#${g.rim})"/><circle cx="159" cy="116" r="1.8" fill="#475569"/>
  </g>
  <g class="art-spark">${spark(226, 30, 6)}${spark(76, 24, 5, '#fde68a')}${spark(118, 40, 3.5)}</g>
  ${check ? `<g class="art-pop"><circle cx="196" cy="42" r="23" fill="#065f46" opacity=".35"/><circle cx="196" cy="40" r="22" fill="#fff"/><circle cx="196" cy="40" r="17" fill="#059669"/><path d="m187 40 6 6 12-13" stroke="#fff" stroke-width="4.5"/></g>` : ''}`);
};


// Success: a check drawn inside an expanding ring, with confetti.
export const successArt = (cls = '') => {
  const g = ids('c');
  return svg(`art-success ${cls}`, 160, 160, lg(g.c, '#34d399', '#047857', 1, 1), `
  <circle class="art-ring" cx="80" cy="80" r="70" fill="#d1fae5"/>
  ${shadow(80, 136, 40, 6, 0.15)}
  <circle cx="80" cy="84" r="50" fill="#065f46"/><circle cx="80" cy="80" r="50" fill="url(#${g.c})"/>
  <path d="M50 62a36 36 0 0 1 30-18" stroke="#fff" stroke-width="4" opacity=".45"/>
  <path class="art-tick" d="m56 82 16 16 33-36" stroke="#fff" stroke-width="9"/>
  <g class="art-confetti"><circle cx="18" cy="40" r="5" fill="#f59e0b"/><circle cx="146" cy="34" r="4" fill="#3b82f6"/>
  <rect x="136" y="118" width="9" height="9" rx="2" fill="#f43f5e"/><circle cx="24" cy="128" r="4" fill="#facc15"/>${spark(132, 70, 6, '#fbbf24')}${spark(30, 86, 5, '#60a5fa')}</g>`);
};

// Calendar page; the chosen day is highlighted.
export const calendarArt = (cls = '') => {
  const g = ids('top', 'page');
  return svg(`art-calendar ${cls}`, 120, 110, lg(g.top, '#fb7185', '#e11d48') + lg(g.page, '#ffffff', '#f1f5f9'), `
  ${shadow(60, 104, 46, 5)}
  <rect x="12" y="22" width="96" height="82" rx="15" fill="#cbd5e1"/>
  <rect x="12" y="18" width="96" height="82" rx="15" fill="url(#${g.page})"/>
  <path d="M12 33a15 15 0 0 1 15-15h66a15 15 0 0 1 15 15v9H12z" fill="url(#${g.top})"/>
  <path d="M24 24h60" stroke="#fff" stroke-width="2" opacity=".5"/>
  <rect x="32" y="8" width="8" height="20" rx="4" fill="#475569"/><rect x="80" y="8" width="8" height="20" rx="4" fill="#475569"/>
  <g fill="#cbd5e1"><circle cx="32" cy="58" r="4"/><circle cx="51" cy="58" r="4"/><circle cx="89" cy="58" r="4"/><circle cx="32" cy="80" r="4"/><circle cx="51" cy="80" r="4"/><circle cx="70" cy="80" r="4"/><circle cx="89" cy="80" r="4"/></g>
  <g class="art-day"><circle cx="70" cy="60" r="12" fill="#c2410c"/><circle cx="70" cy="58" r="12" fill="#f59e0b"/><path d="m65 58 4 4 7-8" stroke="#fff" stroke-width="3"/></g>`);
};

// Clock whose hands sweep to the time.
export const clockArt = (cls = '') => {
  const g = ids('rim', 'face');
  return svg(`art-clock ${cls}`, 110, 110, lg(g.rim, '#2dd4bf', '#0f766e', 1, 1) + lg(g.face, '#ffffff', '#eef2f7'), `
  ${shadow(55, 104, 38, 4.5)}
  <circle cx="55" cy="58" r="46" fill="#115e59"/><circle cx="55" cy="55" r="46" fill="url(#${g.rim})"/>
  <circle cx="55" cy="55" r="37" fill="url(#${g.face})"/>
  <path d="M26 40a34 34 0 0 1 20-17" stroke="#fff" stroke-width="3" opacity=".6"/>
  <g stroke="#94a3b8" stroke-width="3"><path d="M55 22v6M55 82v6M22 55h6M82 55h6"/></g>
  <path class="art-hand-h" d="M55 55V36" stroke="#134e4a" stroke-width="5"/>
  <path class="art-hand-m" d="M55 55h22" stroke="#f97316" stroke-width="4"/>
  <circle cx="55" cy="55" r="5" fill="#134e4a"/>`);
};

// Two neighbours (head-and-shoulders, no hands) and a parcel passing between them, with a heart.
const neighbour = (x, g, hairBack, hairFront, flip = false) => `
  <g transform="translate(${x} 0)${flip ? ' scale(-1 1)' : ''}">
    ${shadow(0, 119, 28, 2.5, 0.18)}
    <path d="M-28 120v-20c0-18 12-30 28-30s28 12 28 30v20z" fill="url(#${g.body})"/>
    <path d="M0 70c16 0 28 12 28 30v20H8c6-14 6-34-8-50z" fill="#000" opacity=".12"/>
    <path d="M-20 84q4-10 14-13" stroke="#fff" stroke-width="2.4" opacity=".45"/>
    ${hairBack}
    <path d="M-6 58h12v13q-6 5-12 0z" fill="url(#${g.neck})"/>
    <circle cx="0" cy="44" r="17" fill="url(#${g.skin})"/>
    <circle cx="15" cy="47" r="4" fill="url(#${g.skin})"/>
    ${hairFront}
    <circle cx="-2" cy="46" r="2.1" fill="#2b1a12"/><circle cx="9" cy="46" r="2.1" fill="#2b1a12"/>
    <ellipse cx="-6" cy="52" rx="3.4" ry="2.2" fill="#f472b6" opacity=".35"/><ellipse cx="13" cy="52" rx="3" ry="2" fill="#f472b6" opacity=".35"/>
    <path d="M0 53q3.5 3.5 7.5 0" stroke="#7a3b22" stroke-width="2"/>
    <path d="M-10 33q4-5 10-5" stroke="#fff" stroke-width="2" opacity=".35"/>
  </g>`;
export const helpArt = (cls = '') => {
  const a = ids('body', 'skin', 'neck'), b = ids('body', 'skin', 'neck'), x = ids('top', 'l', 'r', 'h');
  const defsA = lg(a.body, '#fda4af', '#e11d48', 0.5, 1) + lg(a.skin, '#fde2cf', '#eab394', 0.5, 1) + lg(a.neck, '#e8b393', '#d19a78');
  const defsB = lg(b.body, '#fde68a', '#f59e0b', 0.5, 1) + lg(b.skin, '#e3b08a', '#b97b55', 0.5, 1) + lg(b.neck, '#c48a63', '#a8704b');
  const box = lg(x.top, '#fbe2b8', '#f2c27e') + lg(x.l, '#f0b467', '#d98d3a') + lg(x.r, '#c97a2e', '#a85f1d') + lg(x.h, '#fb7185', '#e11d48', 1, 1);
  return svg(`art-help ${cls}`, 160, 120, defsA + defsB + box, `
  ${neighbour(40, a, '', `<path d="M-17 42c0-14 8-21 18-21s17 7 17 17c-7-6-15-8-23-5-5 2-8 5-12 9z" fill="#5b3420"/><path d="M-6 25q6-3 13 0" stroke="#8a5a3c" stroke-width="2"/>`)}
  ${neighbour(120, b, `<path d="M-19 46c0-18 8-28 19-28s19 10 19 28v18c-8 5-30 5-38 0z" fill="#1f2937"/>`, `<path d="M-17 40c2-12 9-18 17-18s15 6 17 16c-9-1-17-5-22-11-3 6-7 10-12 13z" fill="#2d3748"/><circle cx="0" cy="20" r="7" fill="#1f2937"/>`, true)}
  <g class="art-pass">${shadow(80, 112, 15, 2.5, 0.2)}
    <path d="M80 76l17 8-17 8-17-8z" fill="url(#${x.top})"/>
    <path d="M63 84l17 8v20l-17-8z" fill="url(#${x.l})"/><path d="M97 84l-17 8v20l17-8z" fill="url(#${x.r})"/>
    <path d="M71.5 80l17 8v6" stroke="#b7792f" stroke-width="3" opacity=".7"/><path d="M66 86l12 5.6" stroke="#fff" stroke-width="1.6" opacity=".6"/></g>
  <g class="art-smile"><path d="M80 66c-4-6-14-4-12 4 1 4 6 7 12 11 6-4 11-7 12-11 2-8-8-10-12-4z" fill="url(#${x.h})"/><path d="M72 66q2-3 5-2" stroke="#fff" stroke-width="2" opacity=".7"/></g>`);
};


// Building whose windows light up one after another (welcome, home header).
export const buildingArt = (cls = '') => {
  const g = ids('front', 'side', 'roof', 'tree');
  return svg(`art-building ${cls}`, 200, 150, lg(g.front, '#fff7ed', '#fde7cf') + lg(g.side, '#f5c9a3', '#e9a877') + lg(g.roof, '#14b8a6', '#0f766e') + lg(g.tree, '#6ee7b7', '#059669'), `
  ${shadow(100, 140, 88, 7, 0.14)}
  <path d="M148 26l18 10v100h-18z" fill="url(#${g.side})"/>
  <rect x="52" y="24" width="96" height="114" rx="6" fill="url(#${g.front})"/>
  <path d="M44 28l56-20 56 20 12 7-8 3-60-20-56 18z" fill="url(#${g.roof})"/>
  <path d="M56 28h88" stroke="#fff" stroke-width="2" opacity=".8"/>
  <g class="art-win">${[0, 1, 2, 3].map((r) => [0, 1, 2].map((c) => `<rect x="${64 + c * 26}" y="${36 + r * 21}" width="18" height="14" rx="3" fill="#fde68a" style="animation-delay:${(r * 3 + c) * 90}ms"/>`).join('')).join('')}</g>
  <path d="M152 44v10M158 47v10M152 70v10M158 73v10M152 96v10M158 99v10" stroke="#fff" stroke-width="3" opacity=".5"/>
  <path d="M88 138v-18a12 12 0 0 1 24 0v18z" fill="#0f766e"/><circle cx="106" cy="128" r="1.8" fill="#fde68a"/>
  <path d="M30 112v24" stroke="#7c5a3a" stroke-width="4"/><circle cx="30" cy="106" r="17" fill="url(#${g.tree})"/><circle cx="24" cy="100" r="5" fill="#fff" opacity=".35"/>
  <path d="M178 118v18" stroke="#7c5a3a" stroke-width="4"/><circle cx="178" cy="112" r="12" fill="url(#${g.tree})"/>`);
};

// Bell that rings, with sound waves (notifications).
export const bellArt = (cls = '') => {
  const g = ids('b');
  return svg(`art-bellring ${cls}`, 140, 120, lg(g.b, '#fde68a', '#f59e0b', 1, 1), `
  ${shadow(70, 112, 36, 4)}
  <g class="art-ringbell"><path d="M44 84V58a26 26 0 0 1 52 0v26l8 10H36z" fill="url(#${g.b})"/>
    <path d="M36 94h68l-4-5H40z" fill="#b45309" opacity=".45"/>
    <path d="M54 50a17 17 0 0 1 12-12" stroke="#fff" stroke-width="3.5" opacity=".7"/>
    <circle cx="70" cy="103" r="8" fill="#b45309"/><circle cx="70" cy="28" r="5" fill="#b45309"/></g>
  <g class="art-waves" stroke="#0f766e" stroke-width="3.5"><path d="M24 48c-6 10-6 22 0 32"/><path d="M116 48c6 10 6 22 0 32"/>
  <path d="M12 40c-10 16-10 32 0 48"/><path d="M128 40c10 16 10 32 0 48"/></g>
  <g class="art-pop2"><circle cx="102" cy="34" r="14" fill="#fff"/><circle cx="102" cy="34" r="11" fill="#e11d48"/><path d="M102 28v7M102 39v.5" stroke="#fff" stroke-width="3.2"/></g>`);
};

// Phone; the app icon drops onto the home screen (installation).
export const phoneArt = (cls = '') => {
  const g = ids('body', 'scr', 'app');
  return svg(`art-phone ${cls}`, 130, 150, lg(g.body, '#475569', '#1e293b', 1, 1) + lg(g.scr, '#e0f2fe', '#ede9fe') + lg(g.app, '#2dd4bf', '#0f766e', 1, 1), `
  ${shadow(65, 145, 40, 4.5)}
  <rect x="33" y="11" width="70" height="134" rx="15" fill="#0f172a"/>
  <rect x="30" y="8" width="70" height="134" rx="15" fill="url(#${g.body})"/>
  <rect x="35" y="13" width="60" height="124" rx="11" fill="url(#${g.scr})"/>
  <rect x="54" y="16" width="22" height="5" rx="2.5" fill="#1e293b"/>
  <g><rect x="41" y="30" width="15" height="15" rx="5" fill="#fda4af"/><rect x="62" y="30" width="15" height="15" rx="5" fill="#fcd34d"/><rect x="83" y="30" width="7" height="15" rx="3.5" fill="#93c5fd"/>
  <rect x="41" y="53" width="15" height="15" rx="5" fill="#a5b4fc"/></g>
  <g class="art-appicon"><rect x="62" y="53" width="15" height="15" rx="5" fill="url(#${g.app})"/><path d="M66 65v-5l3.5-3 3.5 3v5" stroke="#fff" stroke-width="1.8"/></g>
  <path d="M38 22c0-4 2-6 6-6" stroke="#fff" stroke-width="2" opacity=".6"/>
  <g class="art-tap"><circle cx="70" cy="61" r="13" stroke="#f97316" stroke-width="3" opacity=".8"/></g>`);
};

// Speech bubble with a wrench (report a problem).
export const feedbackArt = (cls = '') => {
  const g = ids('bub');
  return svg(`art-feedback ${cls}`, 130, 110, lg(g.bub, '#ffffff', '#e6f4f1'), `
  ${shadow(66, 104, 46, 4)}
  <path d="M18 18h94a10 10 0 0 1 10 10v46a10 10 0 0 1-10 10H58l-20 18V84H18A10 10 0 0 1 8 74V28a10 10 0 0 1 10-10z" fill="#99d5c9"/>
  <path d="M18 14h94a10 10 0 0 1 10 10v46a10 10 0 0 1-10 10H58l-20 18V80H18A10 10 0 0 1 8 70V24a10 10 0 0 1 10-10z" fill="url(#${g.bub})"/>
  <path d="M20 22h40" stroke="#fff" stroke-width="2.5"/>
  <g class="art-wrench"><path d="M52 62l22-22m4-6a10 10 0 0 0-12 12l-18 18a5 5 0 0 0 7 7l18-18a10 10 0 0 0 12-12l-6 6-5-1-1-5z" fill="#5eead4" stroke="#134e4a" stroke-width="2.5"/></g>`);
};

// Open cardboard box (2.5D) with a plant, books and a price tag rising out of it (give / sell).
export const giveArt = (cls = '') => {
  const g = ids('l', 'r', 'in', 'fl', 'fr', 'leaf', 'leaf2', 'b1', 'b2', 'tag');
  return svg(`art-give ${cls}`, 160, 120,
    lg(g.l, '#fcd9a8', '#eeaa5c') + lg(g.r, '#d9893b', '#b5651d') + lg(g.in, '#7c3f12', '#a8611f') + lg(g.fl, '#fde3bd', '#f2b46a') + lg(g.fr, '#e8a04f', '#c97728')
    + lg(g.leaf, '#86efac', '#16a34a') + lg(g.leaf2, '#4ade80', '#15803d') + lg(g.b1, '#60a5fa', '#1d4ed8') + lg(g.b2, '#fb7185', '#be123c') + lg(g.tag, '#ffffff', '#fef3c7'), `
  ${shadow(80, 114, 48, 4, 0.22)}
  <path d="M38 62l42-18 8-14-42 18z" fill="url(#${g.fl})"/><path d="M80 44l42 18 8-14-42-18z" fill="url(#${g.fr})"/>
  <path d="M38 62l42-18 42 18-42 18z" fill="url(#${g.in})"/>
  <g class="art-items">
    <path d="M60 64c-8-14-6-30 4-38 0 12 2 24-2 38z" fill="url(#${g.leaf})"/><path d="M64 66c2-16 12-26 24-28-6 10-12 20-20 30z" fill="url(#${g.leaf2})"/>
    <path d="M58 64c-10-8-16-16-16-26 8 4 14 12 18 24z" fill="url(#${g.leaf2})"/><path d="M62 34q2 10 1 22" stroke="#fff" stroke-width="1.6" opacity=".5"/>
    <g transform="rotate(-8 100 50)"><rect x="86" y="44" width="30" height="9" rx="2.5" fill="url(#${g.b1})"/><rect x="88" y="35" width="26" height="9" rx="2.5" fill="url(#${g.b2})"/><path d="M90 48h20M92 39h16" stroke="#fff" stroke-width="1.6" opacity=".6"/></g>
  </g>
  <path d="M38 62l42 18v34l-42-18z" fill="url(#${g.l})"/><path d="M122 62l-42 18v34l42-18z" fill="url(#${g.r})"/>
  <path d="M38 62l42 18-14 10-40-17z" fill="#fbe0b6"/><path d="M122 62l-42 18 12 10 42-17z" fill="#e39a4c"/>
  <path d="M44 72l30 13" stroke="#fff" stroke-width="2.4" opacity=".55"/>
  <g class="art-tag"><path d="M126 76l-6 8" stroke="#7c2d12" stroke-width="1.6"/>
    <path d="M112 84h20a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4h-20l-7-11z" fill="url(#${g.tag})"/><circle cx="111.5" cy="95" r="2" fill="#c2410c"/>
    <path d="M118 101v-8h6a3 3 0 0 1 3 3v3M121 90v8h6a3 3 0 0 0 3-3v-5" stroke="#c2410c" stroke-width="1.8"/></g>`);
};


// 2.5D megaphone with a message bubble and sound waves (building announcements).
export const newsArt = (cls = '') => {
  const g = ids('cone', 'mouth', 'band', 'bub', 'handle');
  return svg(`art-news ${cls}`, 160, 120,
    lg(g.cone, '#fffaf2', '#fdba74') + `<radialGradient id="${g.mouth}" cx=".4" cy=".4" r=".7"><stop offset="0" stop-color="#7f1d1d"/><stop offset="1" stop-color="#e11d48"/></radialGradient>` + lg(g.band, '#fde047', '#f59e0b') + lg(g.bub, '#ffffff', '#ffe4e6') + lg(g.handle, '#475569', '#1e293b'), `
  ${shadow(66, 113, 44, 4, 0.22)}
  <g class="art-mega" transform="rotate(-14 60 70)">
    <path d="M44 76h12l4 26c0 4-12 4-14 0z" fill="url(#${g.handle})"/>
    <ellipse cx="30" cy="70" rx="7" ry="13" fill="#c2410c"/>
    <path d="M30 57l72-26v78l-72-26z" fill="url(#${g.cone})"/>
    <path d="M30 70l72-0v39l-72-26z" fill="#ea580c" opacity=".18"/>
    <path d="M46 51l10-3.6v45l-10-3.6z" fill="url(#${g.band})"/>
    <ellipse cx="102" cy="70" rx="13" ry="39" fill="#f97316"/><ellipse cx="103" cy="70" rx="9" ry="33" fill="url(#${g.mouth})"/>
    <path d="M36 59l60-21" stroke="#fff" stroke-width="3" opacity=".8"/>
  </g>
  <path class="art-waves" d="M126 74c5 6 5 16 0 22M134 64c9 11 9 31 0 42" stroke="#fbbf24" stroke-width="3.5"/>
  <g class="art-bubble"><path d="M108 8h38a8 8 0 0 1 8 8v20a8 8 0 0 1-8 8h-20l-11 9v-9h-7a8 8 0 0 1-8-8V16a8 8 0 0 1 8-8z" fill="#9f1239" opacity=".3" transform="translate(2 3)"/>
    <path d="M108 8h38a8 8 0 0 1 8 8v20a8 8 0 0 1-8 8h-20l-11 9v-9h-7a8 8 0 0 1-8-8V16a8 8 0 0 1 8-8z" fill="url(#${g.bub})"/>
    <circle cx="115" cy="26" r="3.4" fill="#e11d48"/><circle cx="127" cy="26" r="3.4" fill="#f97316"/><circle cx="139" cy="26" r="3.4" fill="#f59e0b"/>
    <path d="M106 14q2-3 6-3" stroke="#fff" stroke-width="2"/></g>
  <g class="art-spark">${spark(20, 26, 5, '#fde68a')}${spark(92, 14, 4)}</g>`);
};

// Small avatar mark for the profile link in the home header.
export const avatarArt = () => {
  const g = ids('b');
  return raw(`<svg class="avatar-art" viewBox="0 0 48 48" aria-hidden="true"><defs>${lg(g.b, '#5eead4', '#0f766e', 1, 1)}</defs><circle cx="24" cy="24" r="24" fill="url(#${g.b})"/><circle cx="24" cy="19" r="8" fill="#fff"/><path d="M10 40c2-8 8-12 14-12s12 4 14 12" fill="#fff"/></svg>`);
};

// Animated "continue" arrow pointing left (RTL forward).
export const arrowLeft = () => raw(`<svg class="go-arrow" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>`);
export const arrowRight = () => raw(`<svg class="back-arrow" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`);

// Small inline instruction icons (install guide)
export const iosShareIcon = () => raw(`<svg class="inline-ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/></svg>`);
export const plusSquareIcon = () => raw(`<svg class="inline-ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>`);
export const dotsIcon = (vertical = true) => raw(`<svg class="inline-ic" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${vertical ? '<circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/>' : '<circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/>'}</svg>`);
// big bouncing arrow pointing down (to the browser bar) or up
export const pointArrow = (dir = 'down') => raw(`<svg class="point-arrow ${dir}" viewBox="0 0 40 60" aria-hidden="true" fill="none" stroke="#ea580c" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6v44M8 38l12 12 12-12"/></svg>`);
// list "go" chevron for menus (points left in RTL; never mirrored with CSS)
export const chevLeft = () => raw(`<svg class="go-chev" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>`);
