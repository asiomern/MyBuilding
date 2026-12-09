// Simple search across everything the resident may see in this building (RLS decides – see search_community).
import { html, timeAgo, friendlyError } from '../lib/format.js';
import { icon, empty, loading } from '../ui.js';
import * as api from '../api.js';
import { go } from '../app.js';

const KIND = { post: ['chat', 'לוח הודעות'], issue: ['wrench', 'תקלה'], event: ['calendar', 'לוח שנה'], pro: ['phone', 'בעל מקצוע'],
  group_buy: ['cart', 'רכישה קבוצתית'], poll: ['poll', 'סקר'], document: ['file', 'מסמך ועד'] };

export const searchBox = (value = '') => html`<form class="search-box" role="search" action="#/search">
  <label class="sr-only" for="q">חיפוש בבניין</label>
  <input id="q" name="q" type="search" value="${value}" placeholder="מה לחפש? למשל: מעלית" autocomplete="off" enterkeyhint="search" maxlength="60">
  <button class="btn primary" aria-label="חיפוש">${icon('search')}<span>חיפוש</span></button></form>`;
export function bindSearch(root) {
  root.querySelector('.search-box')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = e.target.q.value.trim();
    if (q) go('#/search?q=' + encodeURIComponent(q));
  });
}

export async function render(root, { query, isCurrent }) {
  const q = (query.q || '').trim();
  root.innerHTML = html`<section class="page narrow"><h1 class="page-title">חיפוש</h1>${searchBox(q)}
    <div id="results" class="list" aria-live="polite">${q ? loading() : html`<p class="muted pad">כתבו מילה אחת או שתיים וחפשו בכל המידע של הבניין.</p>`}</div></section>`.s;
  bindSearch(root);
  if (!q) { root.querySelector('#q').focus(); return; }
  const box = root.querySelector('#results');
  if (q.length < 2) { box.innerHTML = html`<p class="muted pad">יש לכתוב לפחות 2 אותיות.</p>`.s; return; }
  try {
    const rows = await api.search(q);
    if (!isCurrent()) return;
    box.innerHTML = (rows.length ? html`<p class="muted small">נמצאו ${rows.length} תוצאות</p>${rows.map((r) => html`
      <a class="card result" href="${r.link}">${icon(KIND[r.kind]?.[0] || 'search')}
        <span class="grow"><small class="muted">${KIND[r.kind]?.[1] || ''} · ${timeAgo(r.created_at)}</small>
        <b>${r.title}</b>${r.snippet ? html`<span class="small muted clamp">${r.snippet}</span>` : ''}</span></a>`)}`
      : empty('search', `לא נמצא דבר עבור "${q}". נסו מילה אחרת.`)).s;
  } catch (e) { box.innerHTML = html`<p class="form-error">${friendlyError(e)}</p>`.s; }
}
