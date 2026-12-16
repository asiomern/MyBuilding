// V2 illustrations: inline SVG, one visual language (round shapes, 2.5 stroke, warm palette).
// Animations are CSS (css/v2.css, .art-*), play once, and are static under prefers-reduced-motion.
import { raw } from '../lib/format.js';

const svg = (cls, w, h, body, label = '') => raw(`<svg class="art ${cls}" viewBox="0 0 ${w} ${h}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'} fill="none" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`);

// Car drives into its spot, then a green check pops.
export const parkingArt = (cls = '') => svg(`art-parking ${cls}`, 240, 150, `
  <rect x="8" y="118" width="224" height="24" rx="12" fill="#e7efe9"/>
  <path d="M70 120v-26M170 120v-26" stroke="#ffffff" stroke-width="5"/>
  <g class="art-car">
    <path d="M78 104c0-6 4-10 9-11l12-17c3-4 7-6 12-6h30c5 0 9 2 12 6l12 17c6 1 9 5 9 11v6c0 3-2 5-5 5H83c-3 0-5-2-5-5z" fill="#f2994a" stroke="#9a4a12" stroke-width="2.5"/>
    <path d="M104 92l9-13c1-2 3-3 5-3h22c2 0 4 1 5 3l9 13z" fill="#fff6e8" stroke="#9a4a12" stroke-width="2.5"/>
    <circle cx="100" cy="116" r="10" fill="#334155" stroke="#1e293b" stroke-width="2.5"/><circle cx="100" cy="116" r="3.5" fill="#cbd5e1"/>
    <circle cx="158" cy="116" r="10" fill="#334155" stroke="#1e293b" stroke-width="2.5"/><circle cx="158" cy="116" r="3.5" fill="#cbd5e1"/>
    <circle cx="176" cy="101" r="3" fill="#fde68a"/>
  </g>
  <g class="art-pop"><circle cx="196" cy="40" r="22" fill="#0f766e"/><path d="m185 40 7 7 14-15" stroke="#fff" stroke-width="4.5"/></g>
  <g class="art-sign"><rect x="24" y="22" width="36" height="36" rx="10" fill="#2563eb"/><path d="M36 50V30h8a6 6 0 0 1 0 12h-8" stroke="#fff" stroke-width="4"/><path d="M42 58v60" stroke="#94a3b8" stroke-width="4"/></g>`);

// Big check drawn inside an expanding circle (success).
export const successArt = (cls = '') => svg(`art-success ${cls}`, 160, 160, `
  <circle class="art-ring" cx="80" cy="80" r="70" fill="#d7f0eb"/>
  <circle cx="80" cy="80" r="50" fill="#0f766e"/>
  <path class="art-tick" d="m56 82 16 16 33-36" stroke="#fff" stroke-width="9"/>
  <g class="art-confetti"><circle cx="18" cy="40" r="5" fill="#f2994a"/><circle cx="146" cy="34" r="4" fill="#2563eb"/>
  <rect x="136" y="118" width="9" height="9" rx="2" fill="#e85d75"/><circle cx="24" cy="128" r="4" fill="#f5c542"/></g>`);

// Calendar page; the chosen day is highlighted.
export const calendarArt = (cls = '') => svg(`art-calendar ${cls}`, 120, 110, `
  <rect x="12" y="18" width="96" height="84" rx="14" fill="#fff" stroke="#0f766e" stroke-width="2.5"/>
  <path d="M12 42h96" stroke="#0f766e" stroke-width="2.5"/><rect x="12" y="18" width="96" height="24" rx="12" fill="#0f766e"/>
  <path d="M36 10v16M84 10v16" stroke="#134e4a" stroke-width="5"/>
  <g fill="#cbd5e1"><circle cx="32" cy="58" r="4"/><circle cx="52" cy="58" r="4"/><circle cx="88" cy="58" r="4"/><circle cx="32" cy="80" r="4"/><circle cx="52" cy="80" r="4"/><circle cx="72" cy="80" r="4"/><circle cx="88" cy="80" r="4"/></g>
  <circle class="art-day" cx="70" cy="58" r="11" fill="#f2994a"/>`);

// Clock whose hands sweep to the time.
export const clockArt = (cls = '') => svg(`art-clock ${cls}`, 110, 110, `
  <circle cx="55" cy="55" r="44" fill="#fff" stroke="#0f766e" stroke-width="2.5"/>
  <g stroke="#94a3b8" stroke-width="3"><path d="M55 17v7M55 86v7M17 55h7M86 55h7"/></g>
  <path class="art-hand-h" d="M55 55V34" stroke="#134e4a" stroke-width="5"/>
  <path class="art-hand-m" d="M55 55h24" stroke="#f2994a" stroke-width="4"/>
  <circle cx="55" cy="55" r="5" fill="#134e4a"/>`);

// Two friendly neighbours; a package moves from one to the other (help between neighbours).
// Simple round figures (circle head + rounded body), no hands/fingers to distort.
const person = (x, body, skin = '#f6d3b3') => `
  <circle cx="${x}" cy="30" r="12" fill="${skin}" stroke="#7c4a2d" stroke-width="2.5"/>
  <path d="M${x - 18} 84v-18c0-11 8-20 18-20s18 9 18 20v18z" fill="${body}" stroke="#1e3a8a" stroke-width="2.5"/>
  <path d="M${x - 4} 32q4 4 8 0" stroke="#7c4a2d" stroke-width="2"/>`;
export const helpArt = (cls = '') => svg(`art-help ${cls}`, 120, 90, `
  <rect x="4" y="82" width="112" height="6" rx="3" fill="#cfdcfb"/>
  ${person(26, '#93b4f7')}${person(94, '#bcd0fb', '#e9b48f')}
  <g class="art-pass"><rect x="48" y="50" width="24" height="20" rx="4" fill="#fdba74" stroke="#9a4a12" stroke-width="2.5"/>
  <path d="M60 50v20M48 58h24" stroke="#9a4a12" stroke-width="2"/></g>
  <path class="art-smile" d="M54 20c3-6 9-6 12 0" stroke="#e85d75" stroke-width="3"/>`);

// Building with windows lighting up one after another (welcome).
export const buildingArt = (cls = '') => svg(`art-building ${cls}`, 200, 150, `
  <rect x="10" y="134" width="180" height="10" rx="5" fill="#e7efe9"/>
  <rect x="52" y="20" width="96" height="116" rx="10" fill="#fff" stroke="#0f766e" stroke-width="3"/>
  <path d="M44 26l56-18 56 18" stroke="#134e4a" stroke-width="4"/>
  <g class="art-win">${[0,1,2,3].map((r)=>[0,1,2].map((c)=>`<rect x="${64 + c * 26}" y="${34 + r * 22}" width="18" height="14" rx="3" fill="#fde68a" style="animation-delay:${(r * 3 + c) * 90}ms"/>`).join('')).join('')}</g>
  <rect x="88" y="114" width="24" height="22" rx="4" fill="#0f766e"/>
  <circle cx="30" cy="112" r="16" fill="#bfe6dd"/><path d="M30 112v24" stroke="#4d7c6f" stroke-width="4"/>
  <circle cx="172" cy="116" r="12" fill="#bfe6dd"/><path d="M172 116v20" stroke="#4d7c6f" stroke-width="4"/>`);

// Bell that rings, with sound waves (notifications).
export const bellArt = (cls = '') => svg(`art-bellring ${cls}`, 140, 120, `
  <g class="art-ringbell"><path d="M44 84V58a26 26 0 0 1 52 0v26l8 10H36z" fill="#ffe08a" stroke="#a16207" stroke-width="3"/>
  <path d="M62 100a8 8 0 0 0 16 0" stroke="#a16207" stroke-width="3"/><circle cx="70" cy="28" r="5" fill="#a16207"/></g>
  <g class="art-waves" stroke="#0f766e" stroke-width="3.5"><path d="M24 48c-6 10-6 22 0 32"/><path d="M116 48c6 10 6 22 0 32"/>
  <path d="M12 40c-10 16-10 32 0 48"/><path d="M128 40c10 16 10 32 0 48"/></g>
  <g class="art-pop2"><circle cx="102" cy="34" r="13" fill="#0f766e"/><path d="M96 34l4 4 8-8" stroke="#fff" stroke-width="3.5"/></g>`);

// Phone; the app icon drops onto the home screen (installation).
export const phoneArt = (cls = '') => svg(`art-phone ${cls}`, 130, 150, `
  <rect x="30" y="8" width="70" height="134" rx="14" fill="#fff" stroke="#334155" stroke-width="3"/>
  <rect x="54" y="14" width="22" height="5" rx="2.5" fill="#cbd5e1"/>
  <g fill="#e2e8f0"><rect x="40" y="30" width="16" height="16" rx="5"/><rect x="62" y="30" width="16" height="16" rx="5"/><rect x="84" y="30" width="8" height="16" rx="4"/>
  <rect x="40" y="54" width="16" height="16" rx="5"/></g>
  <g class="art-appicon"><rect x="62" y="54" width="16" height="16" rx="5" fill="#0f766e"/><path d="M66 66v-6l4-3 4 3v6" stroke="#fff" stroke-width="1.8"/></g>
  <path class="art-tap" d="M86 96c6-2 10 2 10 8" stroke="#f2994a" stroke-width="3.5"/>`);

// Speech bubble with a wrench (report a problem).
export const feedbackArt = (cls = '') => svg(`art-feedback ${cls}`, 130, 110, `
  <path d="M18 14h94a10 10 0 0 1 10 10v46a10 10 0 0 1-10 10H58l-20 18V80H18A10 10 0 0 1 8 70V24a10 10 0 0 1 10-10z" fill="#fff" stroke="#0f766e" stroke-width="3"/>
  <g class="art-wrench"><path d="M52 62l22-22m4-6a10 10 0 0 0-12 12l-18 18a5 5 0 0 0 7 7l18-18a10 10 0 0 0 12-12l-6 6-5-1-1-5z" fill="#ccefe7" stroke="#134e4a" stroke-width="2.5"/></g>`);

// Gift box with lid lifting (give / sell).
export const giveArt = (cls = '') => svg(`art-give ${cls}`, 120, 90, `
  <rect x="30" y="42" width="60" height="40" rx="8" fill="#ffd8b8" stroke="#c2410c" stroke-width="2.5"/>
  <path d="M60 42v40" stroke="#c2410c" stroke-width="2.5"/>
  <g class="art-lid"><rect x="25" y="30" width="70" height="14" rx="6" fill="#fdba74" stroke="#c2410c" stroke-width="2.5"/>
  <path d="M60 30c-4-10-16-12-16-4 0 4 8 4 16 4 8 0 16 0 16-4 0-8-12-6-16 4z" stroke="#c2410c" stroke-width="2.5" fill="#fff1e6"/></g>`);

// Bell swinging with a speech bubble (building news).
export const newsArt = (cls = '') => svg(`art-news ${cls}`, 120, 90, `
  <g class="art-bell"><path d="M40 64V44a20 20 0 0 1 40 0v20l6 8H34z" fill="#e9ddff" stroke="#6d28d9" stroke-width="2.5"/>
  <path d="M54 76a6 6 0 0 0 12 0" stroke="#6d28d9" stroke-width="2.5"/></g>
  <path d="M86 14h24a6 6 0 0 1 6 6v12a6 6 0 0 1-6 6h-14l-8 7v-7a6 6 0 0 1-6-6V20a6 6 0 0 1 6-6z" fill="#fff" stroke="#6d28d9" stroke-width="2.5"/>
  <path d="M94 24h14M94 30h9" stroke="#6d28d9" stroke-width="2.5"/>`);

// Animated "continue" arrow pointing left (RTL forward).
export const arrowLeft = () => raw(`<svg class="go-arrow" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>`);
export const arrowRight = () => raw(`<svg class="back-arrow" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`);

// Small inline instruction icons (install guide)
export const iosShareIcon = () => raw(`<svg class="inline-ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/></svg>`);
export const plusSquareIcon = () => raw(`<svg class="inline-ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>`);
export const dotsIcon = (vertical = true) => raw(`<svg class="inline-ic" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${vertical ? '<circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/>' : '<circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/>'}</svg>`);
// big bouncing arrow pointing down (to the browser bar) or up
export const pointArrow = (dir = 'down') => raw(`<svg class="point-arrow ${dir}" viewBox="0 0 40 60" aria-hidden="true" fill="none" stroke="#f2994a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6v44M8 38l12 12 12-12"/></svg>`);
// list "go" chevron for menus (points left in RTL; never mirrored with CSS)
export const chevLeft = () => raw(`<svg class="go-chev" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>`);
