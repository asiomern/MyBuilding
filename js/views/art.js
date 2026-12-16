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

// Two hands passing a heart (help between neighbours).
export const helpArt = (cls = '') => svg(`art-help ${cls}`, 120, 90, `
  <path d="M8 62c10-2 18-8 26-14l14-8c4-2 8 2 5 6l-8 9h20" stroke="#1d4ed8" stroke-width="3" fill="#dbe7fe"/>
  <path d="M112 62c-10-2-18-8-26-14l-6-4" stroke="#1d4ed8" stroke-width="3" fill="#dbe7fe"/>
  <path class="art-heart" d="M60 38s-14-8-14-17c0-5 4-9 8-9 3 0 5 2 6 4 1-2 3-4 6-4 4 0 8 4 8 9 0 9-14 17-14 17z" fill="#e85d75" stroke="#9f1239" stroke-width="2.5"/>`);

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
