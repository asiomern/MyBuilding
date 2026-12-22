// Private messages between residents of the same building. #/messages = conversations, #/messages/:uid = chat.
import { html, timeAgo, fmtTime, friendlyError } from '../lib/format.js';
import { icon, avatar, toast, empty, loading } from '../ui.js';
import { state, me, memberName, memberApt } from '../state.js';
import * as api from '../api.js';
import { watch } from '../realtime.js';
import { refreshUnreadMessages } from '../app.js';
import { arrowRight } from './art.js';

export async function render(root, { params, isCurrent }) {
  const other = params.uid;
  root.innerHTML = loading().s;
  let msgs = await api.myMessages();
  if (!isCurrent()) return;

  if (!other) {
    const draw = () => {
      const threads = new Map();
      for (const m of msgs) { const o = m.sender_id === me() ? m.recipient_id : m.sender_id; threads.set(o, m); }
      const unread = (o) => msgs.filter((m) => m.sender_id === o && m.recipient_id === me() && !m.read_at).length;
      const list = [...threads].sort((a, b) => new Date(b[1].created_at) - new Date(a[1].created_at));
      const neighbours = [...state.members.values()].filter((m) => m.status === 'approved' && m.user_id !== me())
        .sort((a, b) => String(a.apartment).localeCompare(String(b.apartment), 'he', { numeric: true }));
      root.innerHTML = html`<section class="page"><div class="v2-head"><a class="back-btn" href="#/me">${arrowRight()} חזרה</a><h1>הודעות פרטיות</h1></div>
        <label class="field"><span>שליחת הודעה חדשה אל…</span>
          <select id="newTo"><option value="">בחירת שכן/ה</option>${neighbours.map((n) => html`<option value="${n.user_id}">${n.display_name} · דירה ${n.apartment}</option>`)}</select></label>
        ${list.length ? html`<ul class="notif-list">${list.map(([o, m]) => html`<li><a class="notif ${unread(o) ? 'unread' : ''}" href="#/messages/${o}">
          ${avatar(memberName(o), o, 'sm')}<span class="grow"><b>${memberName(o)}</b> <span class="muted small">${memberApt(o) ? `דירה ${memberApt(o)}` : ''}</span>
          <span class="muted small ellipsis">${m.sender_id === me() ? 'את/ה: ' : ''}${m.body}</span></span>
          <span class="col end-col"><time class="small muted">${timeAgo(m.created_at)}</time>${unread(o) ? html`<b class="count">${unread(o)}</b>` : ''}</span></a></li>`)}</ul>`
          : empty('mail', 'אין עדיין שיחות')}</section>`.s;
      root.querySelector('#newTo').onchange = (e) => { if (e.target.value) location.hash = `#/messages/${e.target.value}`; };
    };
    draw();
    const sync = async () => { msgs = await api.myMessages().catch(() => msgs); if (isCurrent()) draw(); };
    watch('messages', `recipient_id=eq.${me()}`, sync, 'INSERT', sync);
    return;
  }

  if (!state.members.has(other) || other === me()) { root.innerHTML = empty('mail', 'השכן/ה לא נמצא/ה בבניין').s; return; }
  const thread = () => msgs.filter((m) => (m.sender_id === other && m.recipient_id === me()) || (m.sender_id === me() && m.recipient_id === other));
  root.innerHTML = html`<section class="page chat">
    <div class="v2-head"><a class="back-btn" href="#/messages">${arrowRight()} כל ההודעות</a></div>
    <div class="chat-head">${avatar(memberName(other), other)}<div><h1>${memberName(other)}</h1><p class="muted small">${memberApt(other) ? `דירה ${memberApt(other)}` : ''}</p></div></div>
    <ol class="bubbles" id="bubbles" aria-live="polite"></ol>
    <form class="comment-form chat-form" id="chatForm" novalidate>
      <label class="sr-only" for="msgBody">הודעה</label>
      <textarea id="msgBody" rows="1" maxlength="2000" placeholder="כתיבת הודעה…" required></textarea>
      <button class="btn primary icon-only" aria-label="שליחה">${icon('send')}</button></form></section>`.s;
  const box = root.querySelector('#bubbles');
  const draw = () => {
    const t = thread();
    box.innerHTML = (t.length ? html`${t.map((m) => html`<li class="msg ${m.sender_id === me() ? 'out' : 'in'}"><p>${m.body}</p>
      <time class="small">${fmtTime(m.created_at)}${m.sender_id === me() && m.read_at ? html` · ${icon('check')} נקרא` : ''}</time></li>`)}`
      : html`<li class="muted small pad">כתבו את ההודעה הראשונה ל${memberName(other)}</li>`).s;
    box.lastElementChild?.scrollIntoView({ block: 'end' });
  };
  const markRead = async () => {
    if (thread().some((m) => m.recipient_id === me() && !m.read_at)) { await api.markThreadRead(other).catch(() => {}); refreshUnreadMessages(); }
  };
  draw(); markRead();
  const ta = root.querySelector('#msgBody'), form = root.querySelector('#chatForm');
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = ta.value.trim(); if (!body) return;
    form.querySelector('button').disabled = true;
    try { const m = await api.sendMessage(other, body); msgs.push(m); ta.value = ''; draw(); }
    catch (ex) { toast(friendlyError(ex), 'error'); }
    form.querySelector('button').disabled = false; ta.focus();
  };
  const sync = async () => { msgs = await api.myMessages().catch(() => msgs); if (isCurrent()) { draw(); markRead(); } };
  watch('messages', `recipient_id=eq.${me()}`, sync, 'INSERT', sync);
  watch('messages', `sender_id=eq.${me()}`, sync, 'UPDATE');   // "נקרא" receipts
}
