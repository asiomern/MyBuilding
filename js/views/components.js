import { html, timeAgo, KINDS, POST_STATUS, ISSUE_STATUS, categoryLabel, closedLabel } from '../lib/format.js';
import { icon, avatar, gallery } from '../ui.js';
import { memberName, memberApt } from '../state.js';

export const kindChip = (kind) => html`<span class="chip c-${KINDS[kind].color}">${icon(KINDS[kind].icon)}${KINDS[kind].label}</span>`;

export function postStatusChip(p) {
  if (p.kind === 'lend') return html`<span class="chip ${p.status === 'lent' ? 'c-amber' : 'c-green'}">${POST_STATUS[p.status] || ''}</span>`;
  if (p.status === 'closed') return html`<span class="chip c-gray">${closedLabel(p.kind, p.category)}</span>`;
  return '';
}
export const issueStatusChip = (s) => html`<span class="chip st-${s}">${ISSUE_STATUS[s]}</span>`;

export function byline(uid, date, extra = '') {
  const apt = memberApt(uid);
  return html`<div class="byline">${avatar(memberName(uid), uid, 'sm')}
    <span><b>${memberName(uid)}</b>${apt ? html` · דירה ${apt}` : ''}<br><time class="muted" datetime="${date}">${timeAgo(date)}</time>${extra}</span></div>`;
}

export function postCard(p, { compact = false } = {}) {
  const cat = categoryLabel(p.kind, p.category);
  return html`<a class="card post-card ${p.pinned ? 'pinned' : ''} ${p.status === 'closed' ? 'is-closed' : ''}" href="#/post/${p.id}" data-id="${p.id}">
    <div class="row between">
      <div class="row gap-s wrap">${kindChip(p.kind)}${cat ? html`<span class="chip c-gray">${cat}</span>` : ''}${postStatusChip(p)}</div>
      ${p.pinned ? html`<span class="pin" title="נעוץ">${icon('pin')}</span>` : ''}
    </div>
    <h3>${p.title}</h3>
    ${!compact && p.body ? html`<p class="excerpt">${p.body}</p>` : ''}
    ${p.price != null && p.kind === 'give' ? html`<p class="price">₪${Number(p.price).toLocaleString('he-IL')}</p>` : ''}
    ${!compact ? gallery(p.image_paths.slice(0, 3), 'thumbs') : ''}
    ${byline(p.author_id, p.created_at)}
  </a>`;
}

export function issueCard(i) {
  return html`<a class="card post-card issue-card" href="#/issue/${i.id}">
    <div class="row between">${issueStatusChip(i.status)}${i.image_paths.length ? html`<span class="muted small">${icon('image')} ${i.image_paths.length}</span>` : ''}</div>
    <h3>${i.title}</h3>
    ${i.location ? html`<p class="muted small">${icon('location')} ${i.location}</p>` : ''}
    ${byline(i.reporter_id, i.created_at)}
  </a>`;
}

/** Applies realtime INSERT/UPDATE/DELETE to an array of rows; returns new array. */
export function applyChange(rows, payload, accept = () => true) {
  const { eventType, new: n, old: o } = payload;
  if (eventType === 'DELETE') return rows.filter((r) => r.id !== o.id);
  const rest = rows.filter((r) => r.id !== n.id);
  return accept(n) ? [n, ...rest] : rest;
}
