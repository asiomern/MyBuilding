// Realtime comment thread for a post or an issue.
import { html, friendlyError, timeAgo } from '../lib/format.js';
import { icon, avatar, toast, confirmDialog } from '../ui.js';
import { memberName, memberApt, me, isManager } from '../state.js';
import * as api from '../api.js';
import { watch, watchDeletes } from '../realtime.js';

export async function mountComments(el, field, id) {
  let rows = await api.listComments(field, id);
  const draw = () => {
    const list = el.querySelector('.comments');
    list.innerHTML = (rows.length ? html`${rows.map((c) => html`<li class="comment">
      ${avatar(memberName(c.author_id), c.author_id, 'sm')}
      <div class="bubble"><div class="row between"><b>${memberName(c.author_id)}${memberApt(c.author_id) ? html` <span class="muted small">· דירה ${memberApt(c.author_id)}</span>` : ''}</b>
        ${c.author_id === me() || isManager() ? html`<button class="icon-btn" data-del="${c.id}" aria-label="מחיקת תגובה">${icon('trash')}</button>` : ''}</div>
        <p>${c.body}</p><time class="muted small">${timeAgo(c.created_at)}</time></div></li>`)}`
      : html`<li class="muted small pad">אין עדיין תגובות</li>`).s;
    el.querySelector('.c-count').textContent = rows.length ? `(${rows.length})` : '';
    list.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
      if (!(await confirmDialog('למחוק את התגובה?', 'מחיקה', true))) return;
      try { await api.deleteComment(b.dataset.del); rows = rows.filter((r) => r.id !== b.dataset.del); draw(); }
      catch (e) { toast(friendlyError(e), 'error'); }
    });
  };
  el.innerHTML = html`<h2 class="sec-title">תגובות <span class="c-count muted"></span></h2>
    <ul class="comments"></ul>
    <form class="comment-form" novalidate>
      <label class="sr-only" for="cbody">תגובה</label>
      <textarea id="cbody" name="body" rows="1" maxlength="2000" placeholder="כתיבת תגובה…" required></textarea>
      <button class="btn primary icon-only" aria-label="שליחה">${icon('send')}</button>
    </form>`.s;
  const form = el.querySelector('form');
  const ta = form.querySelector('textarea');
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 160) + 'px'; });
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = ta.value.trim(); if (!body) return;
    form.querySelector('button').disabled = true;
    try {
      const c = await api.addComment(field, id, body);
      if (!rows.some((r) => r.id === c.id)) rows.push(c);
      ta.value = ''; ta.style.height = ''; draw();
    } catch (ex) { toast(friendlyError(ex), 'error'); }
    form.querySelector('button').disabled = false;
  };
  draw();
  watch('comments', `${field}=eq.${id}`, (p) => {
    if (p.eventType === 'INSERT' && !rows.some((r) => r.id === p.new.id)) rows.push(p.new);
    draw();
  }, 'INSERT', async () => { rows = await api.listComments(field, id).catch(() => rows); if (el.isConnected) draw(); });
  watchDeletes('comments', (p) => { if (rows.some((r) => r.id === p.old?.id)) { rows = rows.filter((r) => r.id !== p.old.id); draw(); } });
}
