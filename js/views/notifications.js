// V2 notifications: still a list, but bigger, clearer, unread marked, important ones highlighted.
// Tapping opens the content; preferences are one tap away.
import { html, timeAgo, friendlyError } from '../lib/format.js';
import { icon, toast } from '../ui.js';
import { state, me } from '../state.js';
import * as api from '../api.js';
import { watch, onResume } from '../realtime.js';
import { quietBellArt, arrowRight } from './art.js';

const ICONS = { comment: 'chat', request: 'tool', request_approved: 'check', request_declined: 'tool',
  issue_status: 'wrench', join_request: 'users', join_approved: 'building', announcement: 'megaphone', poll: 'poll',
  parking_request: 'car', parking_approved: 'car', parking_declined: 'car', parking_booked: 'car', parking_released: 'car', parking_free: 'car', parking_cancelled: 'car',
  help_new: 'heart', give_new: 'gift', test_push: 'bell', message: 'mail',
  group_buy: 'cart', document: 'file', event_meeting: 'calendar', event_maintenance: 'wrench', event_outage: 'wrench' };
const IMPORTANT = ['announcement', 'event_outage', 'parking_booked', 'parking_released', 'parking_approved', 'parking_cancelled'];
// old links to v1 screens → the V2 screens
const v2Link = (l) => (!l ? '#/home' : l === '#/parking' ? '#/parking/mine' : l.replace(/^#\/post\/([\w-]+)$/, '#/s/news?id=$1'));

export async function render(root, { isCurrent }) {
  root.innerHTML = html`<div id="nf">
    <div class="v2-head"><a class="back-btn" href="#/me">${arrowRight()} חזרה</a><h1>התראות</h1></div>
    <div class="notif-tools"><button class="btn soft" id="allRead">${icon('check')} סימון הכול כנקרא</button>
      <a class="btn white" href="#/notify">${icon('bell')} הגדרות התראות</a></div>
    <div id="list"></div></div>`.s;
  let rows = await api.listNotifications();
  if (!isCurrent()) return;
  const page = root.querySelector('#nf');
  const draw = () => {
    if (!root.querySelector('#nf')) return;
    page.querySelector('#list').innerHTML = (rows.length ? html`<ul class="v2-notifs">${rows.map((n) => html`
      <li><a href="${v2Link(n.link)}" class="${n.is_read ? '' : 'unread'}" data-id="${n.id}">
        <span class="n-ic ${IMPORTANT.includes(n.type) ? 'important' : ''}">${icon(ICONS[n.type] || 'bell')}</span>
        <span class="n-txt"><span class="n-title">${n.title}</span><time datetime="${n.created_at}">${timeAgo(n.created_at)}</time></span>
        ${n.is_read ? '' : html`<span class="new-pill">חדש</span>`}</a></li>`)}</ul>`
      : html`<div class="empty-art still">${quietBellArt()}<p>אין התראות עדיין</p></div>`).s;
    page.querySelector('#allRead').disabled = !rows.some((r) => !r.is_read);
  };
  draw();
  page.addEventListener('click', (e) => {
    const a = e.target.closest('a.unread[data-id]'); if (a) api.markRead(a.dataset.id).catch(() => {});
  });
  page.querySelector('#allRead').addEventListener('click', async () => {
    try { await api.markAllRead(); rows = rows.map((r) => ({ ...r, is_read: true })); state.unread = 0; draw(); toast('סומן כנקרא', 'success'); }
    catch (e) { toast(friendlyError(e), 'error'); }
  });
  const reread = async () => { rows = await api.listNotifications(); if (isCurrent()) draw(); };
  watch('notifications', `user_id=eq.${me()}`, reread); onResume(() => reread().catch(() => {}));
}
