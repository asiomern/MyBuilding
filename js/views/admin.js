import { html, ROLES, timeAgo, friendlyError } from '../lib/format.js';
import { icon, avatar, toast, confirmDialog, loading } from '../ui.js';
import { state, isAdmin, me } from '../state.js';
import * as api from '../api.js';
import { watch } from '../realtime.js';
import { refreshMembers } from '../app.js';

export async function render(root, { isCurrent }) {
  root.innerHTML = loading().s;
  let [members, inviteCode] = await Promise.all([api.listMembers(), api.getInviteCode().catch(() => '')]);
  if (!isCurrent()) return;

  const draw = () => {
    const pending = members.filter((m) => m.status === 'pending');
    const active = members.filter((m) => m.status === 'approved');
    root.innerHTML = html`<section class="narrow">
      <h1 class="page-title">${icon('shield')} ניהול הבניין</h1>
      <div class="card invite">
        <h2 class="sec-title">קוד הזמנה לדיירים</h2>
        <p class="muted small">שלחו את הקוד לשכנים. כל בקשת הצטרפות תדרוש את אישורכם.</p>
        <div class="row gap-s wrap"><code class="code" dir="ltr">${inviteCode || '—'}</code>
          <button class="btn ghost sm" id="copyBtn">${icon('copy')} העתקה</button>
          ${isAdmin() ? html`<button class="btn ghost sm" id="regenBtn">קוד חדש</button>` : ''}</div>
      </div>
      <div class="card"><h2 class="sec-title">בקשות ממתינות (${pending.length})</h2>
        ${pending.length ? html`<ul class="req-list">${pending.map((m) => html`<li>
          ${avatar(m.display_name, m.user_id, 'sm')}<div class="grow"><b>${m.display_name}</b><div class="muted small">דירה ${m.apartment} · ${timeAgo(m.created_at)}</div></div>
          <div class="row gap-s"><button class="btn primary sm" data-approve="${m.user_id}">אישור</button>
          <button class="btn ghost sm" data-reject="${m.user_id}">דחייה</button></div></li>`)}</ul>`
          : html`<p class="muted small">אין בקשות ממתינות</p>`}</div>
      <div class="card"><h2 class="sec-title">דיירים (${active.length})</h2>
        <ul class="req-list">${active.map((m) => html`<li>
          ${avatar(m.display_name, m.user_id, 'sm')}<div class="grow"><b>${m.display_name}</b><div class="muted small">דירה ${m.apartment}</div>
            <label class="check small owner-check"><input type="checkbox" data-owner="${m.user_id}" ${m.is_owner ? 'checked' : ''}> בעל/ת דירה (זכות הצבעה רשמית)</label></div>
          ${isAdmin() && m.user_id !== me() ? html`<select data-role="${m.user_id}" aria-label="תפקיד">
              ${Object.entries(ROLES).map(([k, v]) => html`<option value="${k}" ${m.role === k ? 'selected' : ''}>${v}</option>`)}</select>
              <button class="icon-btn" data-remove="${m.user_id}" aria-label="הסרה מהבניין">${icon('trash')}</button>`
            : html`<span class="chip c-gray">${ROLES[m.role]}</span>`}</li>`)}</ul></div>
    </section>`.s;
    bind();
  };

  const act = async (fn, msg) => {
    try { await fn(); members = await api.listMembers(); await refreshMembers(); if (msg) toast(msg, 'success'); draw(); }
    catch (e) { toast(friendlyError(e), 'error'); draw(); }
  };
  function bind() {
    root.querySelector('#copyBtn').onclick = () => navigator.clipboard?.writeText(inviteCode).then(() => toast('הקוד הועתק'));
    root.querySelector('#regenBtn')?.addEventListener('click', async () => {
      if (!(await confirmDialog('ליצור קוד חדש? הקוד הישן יפסיק לעבוד.', 'יצירה'))) return;
      try { inviteCode = await api.regenerateCode(); draw(); } catch (e) { toast(friendlyError(e), 'error'); }
    });
    root.querySelectorAll('[data-approve]').forEach((b) => b.onclick = () => act(() => api.setMember(b.dataset.approve, { status: 'approved' }), 'הדייר/ת אושר/ה'));
    root.querySelectorAll('[data-reject]').forEach((b) => b.onclick = () => act(() => api.setMember(b.dataset.reject, { status: 'rejected' }), 'הבקשה נדחתה'));
    root.querySelectorAll('[data-owner]').forEach((c) => c.onchange = () => act(() => api.setMember(c.dataset.owner, { is_owner: c.checked }), c.checked ? 'סומן/ה כבעל/ת דירה' : 'הסימון הוסר'));
    root.querySelectorAll('[data-role]').forEach((s) => s.onchange = () => act(() => api.setMember(s.dataset.role, { role: s.value }), 'התפקיד עודכן'));
    root.querySelectorAll('[data-remove]').forEach((b) => b.onclick = async () => {
      if (await confirmDialog('להסיר את הדייר/ת מהבניין?', 'הסרה', true)) act(() => api.removeMember(b.dataset.remove), 'הוסר/ה');
    });
  }
  draw();
  const sync = async () => { members = await api.listMembers().catch(() => members); if (isCurrent()) draw(); };
  watch('memberships', `building_id=eq.${state.building.id}`, sync, '*', sync);
}
