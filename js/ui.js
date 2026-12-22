// DOM helpers: icons, toast, dialogs, avatars, image galleries.
import { html, raw, escapeHtml } from './lib/format.js';
import { signedUrls } from './api.js';
import { state } from './state.js';

const P = {
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.8.7 3 2.5 3.5 5.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.2-6.5 8-6.5s7 2.5 8 6.5"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  megaphone: '<path d="M3 10v4h3l7 4V6L6 10z"/><path d="M17 9a4 4 0 0 1 0 6"/>',
  tool: '<path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.5-7.5a4 4 0 0 0-2-2z"/>',
  gift: '<rect x="3" y="9" width="18" height="12" rx="1"/><path d="M12 9v12M3 13h18"/><path d="M12 9S10 4 7.5 5 9 9 12 9zM12 9s2-5 4.5-4S15 9 12 9z"/>',
  heart: '<path d="M12 20s-7.5-4.6-8.5-9.4C2.8 7 5 4.5 7.8 4.5c1.8 0 3.2 1 4.2 2.4 1-1.4 2.4-2.4 4.2-2.4 2.8 0 5 2.5 4.3 6.1C19.5 15.4 12 20 12 20z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  wrench: '<path d="M14.7 6.3a4.5 4.5 0 0 0-6 6L3 18v3h3l5.7-5.7a4.5 4.5 0 0 0 6-6l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  pin: '<path d="M9 3h6l-1 6 4 3v2H6v-2l4-3z"/><path d="M12 14v7"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5-9 9"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  back: '<path d="m9 5 7 7-7 7"/>',
  send: '<path d="M20 4 3 11l7 2 2 7z"/>',
  shield: '<path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  logout: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
  building: '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M11 21v-3h2v3"/>',
  location: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5"/><path d="M4 4v4.5h4.5M12 8v4l3 2"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  poll: '<path d="M5 20V11M12 20V5M19 20v-6"/>',
  car: '<path d="M5 16V11l2-5h10l2 5v5"/><path d="M3.5 16h17v3h-3v-1.5h-11V19h-3z"/><circle cx="7.5" cy="13" r="1"/><circle cx="16.5" cy="13" r="1"/>',
  phone: '<path d="M6.5 3.5h3l1.5 4-2 1.3a11 11 0 0 0 6.2 6.2l1.3-2 4 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4.5 5.5a2 2 0 0 1 2-2z"/>',
  cart: '<path d="M3 4h2.5l2.2 10.5h10.6L20.5 7H6.4"/><circle cx="9.5" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 7 8.5-7"/>',
  star: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  download: '<path d="M12 4v11M7 10.5 12 15l5-4.5M5 20h14"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
};
export const icon = (name, cls = '') =>
  raw(`<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[name] || ''}</svg>`);

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function toast(msg, type = 'info') {
  const t = document.createElement('div');
  t.className = `toast toast-${type}`; t.setAttribute('role', 'status'); t.textContent = msg;
  document.getElementById('toasts').append(t);
  setTimeout(() => t.classList.add('out'), 3200); setTimeout(() => t.remove(), 3600);
}

export function confirmDialog(message, okLabel = 'אישור', danger = false) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog'); d.className = 'dialog';
    d.innerHTML = html`<p>${message}</p><div class="row end gap">
      <button class="btn ghost" value="no">ביטול</button>
      <button class="btn ${danger ? 'danger' : 'primary'}" value="yes">${okLabel}</button></div>`.s;
    d.addEventListener('click', (e) => { const v = e.target.closest('button')?.value; if (v) { d.close(); resolve(v === 'yes'); } });
    d.addEventListener('close', () => { d.remove(); resolve(false); });
    document.body.append(d); d.showModal();
  });
}

const initials = (name) => ((name || '').match(/\p{L}+/gu) || ['?']).slice(0, 2).map((w) => w[0]).join('') || '?';
const hue = (s) => [...(s || '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
// profile picture if the neighbour uploaded one (optional), otherwise coloured initials
export const avatar = (name, uid, size = '') => {
  const url = state.avatars?.get(uid);
  return url ? html`<span class="avatar ${size} has-img" data-uid="${uid}" aria-hidden="true"><img src="${url}" alt=""></span>`
    : html`<span class="avatar ${size}" data-uid="${uid}" style="--h:${hue(uid)}" aria-hidden="true">${initials(name)}</span>`;
};
/** Profile pictures arrive after the first screen (signed URLs): initials first, then the picture in place. */
export function fillAvatars(root = document) {
  for (const el of root.querySelectorAll('.avatar[data-uid]:not(.has-img)')) {
    const url = state.avatars?.get(el.dataset.uid);
    if (!url) continue;
    const img = new Image(); img.alt = ''; img.src = url;
    img.onload = () => { el.textContent = ''; el.append(img); el.classList.add('has-img'); };
  }
}

/** Placeholder for images; call hydrateImages(root) after render to fill signed URLs. */
export const gallery = (paths, cls = '') => paths?.length
  ? html`<div class="gallery ${cls} n${Math.min(paths.length, 3)}">${paths.map((p) =>
      cls.includes('thumbs')   // inside a card link: no nested <a>
        ? html`<span class="img-wrap" data-img="${p}"><img alt="" loading="lazy"></span>`
        : html`<a class="img-wrap" data-img="${p}" target="_blank" rel="noopener" aria-label="פתיחת התמונה בגודל מלא"><img alt="" loading="lazy"></a>`)}</div>`
  : '';
export async function hydrateImages(root) {
  const els = $$('[data-img]', root); if (!els.length) return;
  try {
    const urls = await signedUrls(els.map((e) => e.dataset.img));
    els.forEach((e, i) => { if (urls[i]) { if (e.tagName === 'A') e.href = urls[i]; e.querySelector('img').src = urls[i]; } });
  } catch { /* images are non-critical */ }
}

export const loading = () => html`<div class="loading" aria-busy="true"><span></span><span></span><span></span></div>`;
export const empty = (ic, text, action = '') => html`<div class="empty">${icon(ic)}<p>${text}</p>${action}</div>`;
export const formData = (form) => Object.fromEntries(new FormData(form).entries());
export { escapeHtml };
