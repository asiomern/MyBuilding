import { html, KINDS, CATEGORIES } from '../lib/format.js';
import { icon, empty, loading, hydrateImages } from '../ui.js';
import { state } from '../state.js';
import * as api from '../api.js';
import { watch, watchDeletes } from '../realtime.js';
import { postCard, applyChange } from './components.js';
import { go } from '../app.js';

export async function render(root, { query, isCurrent }) {
  const kind = KINDS[query.kind] ? query.kind : '';
  const cat = query.cat || '';
  const q = (query.q || '').slice(0, 60);
  const link = (patch) => '#/board?' + new URLSearchParams(Object.entries({ kind, cat, q, ...patch }).filter(([, v]) => v)).toString();

  root.innerHTML = html`
    <div class="row between"><h1 class="page-title">לוח ההודעות</h1><a class="btn ghost sm" href="#/community">${icon('back')} קהילה</a></div>
    <form class="search" role="search" id="searchForm">
      ${icon('search')}<input name="q" type="search" placeholder="חיפוש בפרסומים…" value="${q}" aria-label="חיפוש">
    </form>
    <nav class="filters" aria-label="סינון לפי סוג">
      <a href="${link({ kind: '', cat: '' })}" class="filter ${!kind ? 'on' : ''}">הכול</a>
      ${Object.entries(KINDS).map(([k, v]) => html`<a href="${link({ kind: k, cat: '' })}" class="filter ${kind === k ? 'on' : ''}">${icon(v.icon)}${v.label}</a>`)}
    </nav>
    ${CATEGORIES[kind] ? html`<nav class="filters sub" aria-label="קטגוריה">
      <a href="${link({ cat: '' })}" class="filter ${!cat ? 'on' : ''}">כל הקטגוריות</a>
      ${CATEGORIES[kind].filter(([c]) => c).map(([c, l]) => html`<a href="${link({ cat: c })}" class="filter ${cat === c ? 'on' : ''}">${l}</a>`)}</nav>` : ''}
    <div id="list" class="list">${loading()}</div>`.s;

  root.querySelector('#searchForm').onsubmit = (e) => { e.preventDefault(); go(link({ q: e.target.q.value.trim() })); };

  let posts = await api.listPosts({ kind, q, limit: 100 });
  if (!isCurrent()) return;
  const accept = (p) => (!kind || p.kind === kind) && (!cat || p.category === cat)
    && (!q || (p.title + ' ' + p.body).toLowerCase().includes(q.toLowerCase()));
  const draw = () => {
    const shown = posts.filter(accept);
    const el = root.querySelector('#list');
    el.innerHTML = (shown.length ? html`${shown.map((p) => postCard(p))}`
      : empty('search', q ? 'לא נמצאו פרסומים תואמים' : 'אין עדיין פרסומים בקטגוריה זו',
        html`<a class="btn primary" href="#/new${kind ? '?kind=' + kind : ''}">פרסום חדש</a>`)).s;
    hydrateImages(el);
  };
  draw();
  watch('posts', `building_id=eq.${state.building.id}`, (p) => {
    posts = applyChange(posts, p).sort((a, b) => (b.pinned - a.pinned) || (new Date(b.created_at) - new Date(a.created_at)));
    draw();
  }, '*', async () => { posts = await api.listPosts({ kind, q, limit: 100 }).catch(() => posts); if (isCurrent()) draw(); });
  watchDeletes('posts', (p) => { posts = applyChange(posts, p); draw(); });
}
