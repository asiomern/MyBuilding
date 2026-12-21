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

// Parking: a car glides into a marked space. The check badge appears only when { check: true }
// (on the home card it is hidden by CSS while no space is free, so it never suggests availability).
export const parkingArt = (cls = '', { check = true } = {}) => {
  const g = ids('slab', 'edge', 'car', 'win', 'sign');
  return svg(`art-parking ${cls}`, 240, 150,
    lg(g.slab, '#eafaf4', '#bfe9dc') + lg(g.edge, '#7cc9b5', '#4fa893') + lg(g.car, '#ffb648', '#f26b3a', 1, 1) + lg(g.win, '#e0f2fe', '#93c5fd') + lg(g.sign, '#3b82f6', '#1d4ed8'), `
  ${shadow(120, 141, 108, 7, 0.16)}
  <rect x="10" y="104" width="220" height="34" rx="15" fill="url(#${g.edge})"/>
  <rect x="10" y="96" width="220" height="34" rx="15" fill="url(#${g.slab})"/>
  <path d="M22 98h196" stroke="#fff" stroke-width="2" opacity=".8"/>
  <path d="M70 102l-3 24M176 102l3 24" stroke="#fff" stroke-width="5"/>
  <path d="M70 102l-3 24M176 102l3 24" stroke="#9fd8c8" stroke-width="1.2" opacity=".6"/>
  <g class="art-sign"><path d="M43 60v58" stroke="#94a3b8" stroke-width="4"/>
    <rect x="25" y="24" width="36" height="38" rx="11" fill="#1e3a8a"/><rect x="25" y="22" width="36" height="36" rx="11" fill="url(#${g.sign})"/>
    <path d="M37 50V31h8a6 6 0 0 1 0 12h-8" stroke="#fff" stroke-width="4"/><path d="M30 26h20" stroke="#fff" stroke-width="1.6" opacity=".5"/></g>
  <path class="art-arrow" d="M214 74c-14-20-44-26-70-14" stroke="#fff" stroke-width="3.5" stroke-dasharray="1 8" opacity=".9"/>
  <path class="art-arrow" d="M150 52l-8 9 11 3" stroke="#fff" stroke-width="3.5" opacity=".9"/>
  <g class="art-car">
    ${shadow(129, 124, 52, 5, 0.22)}
    <path d="M80 106c0-7 5-11 10-12l12-17c3-4 7-6 12-6h30c5 0 9 2 12 6l12 17c6 1 10 5 10 12v6c0 4-2 6-6 6H86c-4 0-6-2-6-6z" fill="url(#${g.car})"/>
    <path d="M80 110h98v2c0 4-2 6-6 6H86c-4 0-6-2-6-6z" fill="#c2410c" opacity=".55"/>
    <path d="M104 93l9-13c1-2 3-3 5-3h22c2 0 4 1 5 3l9 13z" fill="url(#${g.win})"/>
    <path d="M129 77v16" stroke="#f26b3a" stroke-width="3"/>
    <path d="M112 74h34" stroke="#fff" stroke-width="2.2" opacity=".75"/><path d="M88 100h12" stroke="#fff" stroke-width="2.2" opacity=".6"/>
    <rect x="166" y="99" width="9" height="5" rx="2.5" fill="#fef3c7"/>
    <circle cx="102" cy="117" r="10.5" fill="#1f2937"/><circle cx="102" cy="117" r="4" fill="#e2e8f0"/>
    <circle cx="158" cy="117" r="10.5" fill="#1f2937"/><circle cx="158" cy="117" r="4" fill="#e2e8f0"/>
  </g>
  <g class="art-spark">${spark(222, 92, 6)}${spark(70, 30, 5, '#fde68a')}${spark(226, 18, 4)}</g>
  ${check ? `<g class="art-pop"><circle cx="196" cy="40" r="22" fill="#fff"/><circle cx="196" cy="40" r="17" fill="#059669"/><path d="m187 40 6 6 12-13" stroke="#fff" stroke-width="4.5"/></g>` : ''}`);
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

// Two friendly neighbours; a package moves from one to the other. Round figures, no hands.
const person = (x, g, skin, hair) => `
  ${shadow(x, 85, 18, 2.5, 0.15)}
  <path d="M${x - 18} 84v-17c0-11 8-20 18-20s18 9 18 20v17z" fill="url(#${g})"/>
  <path d="M${x - 11} 56q11-7 22 0" stroke="#fff" stroke-width="2" opacity=".45"/>
  <circle cx="${x}" cy="30" r="13" fill="${skin}"/>
  <path d="M${x - 13} 29a13 13 0 0 1 26 0c-4-6-9-7-13-7s-9 1-13 7z" fill="${hair}"/>
  <circle cx="${x - 4.5}" cy="31" r="1.6" fill="#3f2a1d"/><circle cx="${x + 4.5}" cy="31" r="1.6" fill="#3f2a1d"/>
  <path d="M${x - 4} 36q4 3.5 8 0" stroke="#3f2a1d" stroke-width="1.8"/>`;
export const helpArt = (cls = '') => {
  const g = ids('a', 'b', 'box');
  return svg(`art-help ${cls}`, 120, 90, lg(g.a, '#60a5fa', '#1d4ed8') + lg(g.b, '#a5b4fc', '#4f46e5') + lg(g.box, '#fcd34d', '#f59e0b'), `
  ${person(24, g.a, '#f6d3b3', '#5b3a24')}${person(96, g.b, '#d9a27c', '#1f2937')}
  <g class="art-pass">${shadow(60, 74, 12, 2, 0.15)}
    <path d="M48 56l12-5 12 5v14l-12 5-12-5z" fill="url(#${g.box})"/><path d="M60 61v14l12-5V56z" fill="#d97706"/>
    <path d="M48 56l12 5 12-5" stroke="#b45309" stroke-width="1.6"/><path d="M54 53.5l12 5" stroke="#fff" stroke-width="2" opacity=".7"/></g>
  <g class="art-smile"><path d="M60 22c-3-4-9-2-7 3l7 6 7-6c2-5-4-7-7-3z" fill="#f43f5e"/></g>`);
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

// Open box with household items popping up (give / sell).
export const giveArt = (cls = '') => {
  const g = ids('front', 'side', 'mug', 'leaf');
  return svg(`art-give ${cls}`, 120, 90, lg(g.front, '#fcd9a8', '#f2a65a') + lg(g.side, '#e08a3c', '#c2410c') + lg(g.mug, '#93c5fd', '#3b82f6') + lg(g.leaf, '#86efac', '#16a34a'), `
  ${shadow(60, 85, 40, 3.5)}
  <g class="art-items">
    <rect x="40" y="18" width="12" height="28" rx="2" fill="#f43f5e"/><path d="M42 22h8" stroke="#fff" stroke-width="1.6" opacity=".7"/>
    <path d="M70 40v-12c0-2 2-4 4-4h8c2 0 4 2 4 4v12z" fill="url(#${g.mug})"/><path d="M86 30h3a3 3 0 0 1 0 6h-3" stroke="#3b82f6" stroke-width="2.5"/>
    <path d="M58 40c-2-12 2-20 8-24-1 9 0 16-4 24z" fill="url(#${g.leaf})"/>
  </g>
  <path d="M30 44h60l8-6H38z" fill="#7c2d12" opacity=".75"/>
  <path d="M30 44h60v34a4 4 0 0 1-4 4H34a4 4 0 0 1-4-4z" fill="url(#${g.front})"/>
  <path d="M90 44l8-6v34a4 4 0 0 1-2 3.5L90 80z" fill="url(#${g.side})"/>
  <path d="M30 44l-8 10h56l12-10z" fill="#fbbf72"/><path d="M90 44l10 9-8 2-2-11z" fill="#ea8a3a"/>
  <path d="M36 56h22" stroke="#fff" stroke-width="2.4" opacity=".6"/>
  <path d="M52 66l6 6 10-12" stroke="#c2410c" stroke-width="3" opacity=".55"/>`);
};

// Megaphone with a message bubble (building announcements).
export const newsArt = (cls = '') => {
  const g = ids('horn', 'bub');
  return svg(`art-news ${cls}`, 120, 90, lg(g.horn, '#fda4af', '#e11d48', 1, 1) + lg(g.bub, '#ffffff', '#ffe4e6'), `
  ${shadow(52, 85, 36, 3.5)}
  <g class="art-mega">
    <path d="M30 70l8 12h8l-4-14z" fill="#9f1239"/>
    <rect x="16" y="46" width="18" height="22" rx="6" fill="#be123c"/>
    <path d="M32 48l42-20v58L32 66z" fill="url(#${g.horn})"/>
    <ellipse cx="74" cy="57" rx="7" ry="29" fill="#9f1239"/><ellipse cx="74" cy="57" rx="4" ry="22" fill="#fecdd3"/>
    <path d="M36 50l34-16" stroke="#fff" stroke-width="2.4" opacity=".6"/>
  </g>
  <g class="art-bubble"><path d="M88 6h22a6 6 0 0 1 6 6v14a6 6 0 0 1-6 6h-12l-8 7v-7a6 6 0 0 1-6-6V12a6 6 0 0 1 6-6z" fill="#fda4af"/>
    <path d="M86 4h22a6 6 0 0 1 6 6v14a6 6 0 0 1-6 6h-12l-8 7v-7a6 6 0 0 1-6-6V10a6 6 0 0 1 6-6z" fill="url(#${g.bub})"/>
    <path d="M92 14h14M92 21h9" stroke="#e11d48" stroke-width="2.6"/></g>
  <path class="art-waves" d="M86 48c4 5 4 13 0 18M94 42c7 9 7 21 0 30" stroke="#f59e0b" stroke-width="3"/>`);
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
