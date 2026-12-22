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
export const bellArt = (cls = '') => illus('bell', cls);      // layered bell WITHOUT a dot (the dot only for real unread data)
export const neutralParkingArt = (cls = '') => illus('neutral', cls);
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
export const successArt = (cls = '') => illus('success', cls);   // only after a confirmed success

// Building whose windows light up one after another (welcome, home header).
export const buildingArt = (cls = '') => illus('welcome', cls);

// Bell that rings, with sound waves (notifications).
export const quietBellArt = (cls = '') => illus('bell', cls);  // no red dot

// Speech bubble with a wrench (report a problem).
export const feedbackArt = (cls = '') => illus('report', cls);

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
