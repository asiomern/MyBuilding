// V2 illustrations.
// Main pictures are the owner's 3D illustrations (assets/illustrations, rendered by ./illus.js, layered
// so parts can be animated separately later). The SVGs below cover what the package does not include yet
// (building/welcome, success, report a problem, a neutral bell without a red dot) and small UI icons.
import { raw } from '../lib/format.js';
import { illus } from './illus.js';

// ---- the owner's illustrations (same function names as before, so every screen keeps working) ----
// parking: 01 has a baked check mark, so it is used ONLY when a spot is free now; otherwise 03 (search).
export const parkingArt = (cls = '', { check = true } = {}) => illus(check ? 'parking' : 'find', cls);
export const findArt = (cls = '') => illus('find', cls);
export const offerArt = (cls = '') => illus('offer', cls);
export const helpArt = (cls = '') => illus('help', cls);
export const giveArt = (cls = '') => illus('give', cls);
export const newsArt = (cls = '') => illus('news', cls);
export const bellArt = (cls = '') => illus('bell', cls);      // has a baked red dot: never a live unread badge
export const calendarArt = (cls = '') => illus('calendar', cls);
export const clockArt = (cls = '') => illus('clock', cls);
export const phoneArt = (cls = '') => illus('install', cls);

// Gradient ids must be unique: the same picture can appear several times on one page.
let seq = 0;
const ids = (...names) => { const n = ++seq; return Object.fromEntries(names.map((k) => [k, `a${n}${k}`])); };
const lg = (id, a, b, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const shadow = (cx, cy, rx, ry = rx / 6, o = 0.18) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#1f2937" opacity="${o}"/>`;
const spark = (x, y, s = 6, c = '#fff') => `<path d="M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}z" fill="${c}"/>`;

const svg = (cls, w, h, defs, body, label = '') => raw(`<svg class="art ${cls}" viewBox="0 0 ${w} ${h}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'} fill="none" stroke-linecap="round" stroke-linejoin="round"><defs>${defs}</defs>${body}</svg>`);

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
export const quietBellArt = (cls = '') => {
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
