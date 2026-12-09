import { html, timeAgo, friendlyError } from '../lib/format.js';
import { icon, empty, loading, toast } from '../ui.js';
import { state, me } from '../state.js';
import * as api from '../api.js';
import { watch } from '../realtime.js';
import { route } from '../app.js';

const ICONS = { comment: 'chat', request: 'tool', request_approved: 'check', request_declined: 'tool',
  issue_status: 'wrench', join_request: 'users', join_approved: 'building', announcement: 'megaphone', poll: 'poll',
  parking_request: 'car', parking_approved: 'car', parking_declined: 'car', group_buy: 'cart', document: 'file',
  event_meeting: 'calendar', event_maintenance: 'wrench', event_outage: 'wrench' };

export async function render(root, { isCurrent }) {
  root.innerHTML = html`<div class="row between"><h1 class="page-title">התראות</h1>
    <button class="btn ghost sm" id="allRead">סימון הכול כנקרא</button></div><div id="list">${loading()}</div>`.s;
  let rows = await api.listNotifications();
  if (!isCurrent()) return;
  const draw = () => {
    root.querySelector('#list').innerHTML = (rows.length ? html`<ul class="notif-list">${rows.map((n) => html`
      <li><a href="${n.link || '#/home'}" class="notif ${n.is_read ? '' : 'unread'}" data-id="${n.id}">
        <span class="n-ic">${icon(ICONS[n.type] || 'bell')}</span>
        <span class="grow"><span>${n.title}</span><time class="muted small">${timeAgo(n.created_at)}</time></span>
        ${n.is_read ? '' : html`<span class="dot" aria-label="חדש"></span>`}</a></li>`)}</ul>`
      : empty('bell', 'אין התראות עדיין')).s;
    root.querySelectorAll('.notif.unread').forEach((a) => a.addEventListener('click', () => api.markRead(a.dataset.id).catch(() => {})));
  };
  draw();
  root.querySelector('#allRead').onclick = async () => {
    try { await api.markAllRead(); rows = rows.map((r) => ({ ...r, is_read: true })); state.unread = 0; route(); }
    catch (e) { toast(friendlyError(e), 'error'); }
  };
  watch('notifications', `user_id=eq.${me()}`, async () => { rows = await api.listNotifications(); draw(); });
}
