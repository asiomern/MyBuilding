// Shared calendar: upcoming list grouped by day (easier to read than a grid, esp. on phones).
import { html, fmtTime, EVENT_KINDS, toLocalInput, friendlyError } from '../lib/format.js';
import { icon, toast, confirmDialog, empty } from '../ui.js';
import { me, memberName, isManager } from '../state.js';
import * as api from '../api.js';
import { liveList, bindForm } from './live.js';
import { pageHead, addCard } from './module-ui.js';

const KIND_CLS = { event: 'c-teal', meeting: 'c-blue', maintenance: 'c-amber', outage: 'c-pink' };

export async function render(root, { query, isCurrent }) {
  let showPast = query.past === '1';
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1); tomorrow.setHours(19, 0, 0, 0);
  root.innerHTML = html`<section class="page">${pageHead('לוח שנה', 'calendar', 'אירועים, אסיפות, עבודות תחזוקה והפסקות מתוכננות.')}
    ${addCard('הוספת אירוע', html`
      ${isManager() ? html`<label class="field"><span>סוג</span><select name="kind">${Object.entries(EVENT_KINDS).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select></label>` : ''}
      <label class="field"><span>מה?</span><input name="title" required maxlength="120"></label>
      <div class="grid2"><label class="field"><span>מתי מתחיל</span><input type="datetime-local" name="starts_at" required value="${toLocalInput(tomorrow)}"></label>
      <label class="field"><span>עד (לא חובה)</span><input type="datetime-local" name="ends_at"></label></div>
      <label class="field"><span>איפה (לא חובה)</span><input name="location" maxlength="120"></label>
      <label class="field"><span>פרטים (לא חובה)</span><textarea name="description" rows="2" maxlength="2000"></textarea></label>
      ${!isManager() ? html`<p class="small muted">אסיפות, תחזוקה והפסקות מתפרסמות ע"י ועד הבית.</p>` : ''}`, 'הוספה ללוח')}
    <div class="row end"><button class="link" id="pastBtn"></button></div>
    <div id="list"></div></section>`.s;
  const page = root.querySelector('.page');

  bindForm(root.querySelector('#addForm'), async (v) => {
    if ((v.title || '').trim().length < 2) throw new Error('נא לכתוב מה האירוע');
    const s = new Date(v.starts_at), e = v.ends_at ? new Date(v.ends_at) : null;
    if (isNaN(s)) throw new Error('נא לבחור מועד');
    if (e && e < s) throw new Error('הסיום לפני ההתחלה');
    await api.insert('events', { kind: v.kind || 'event', title: v.title.trim(), location: (v.location || '').trim(),
      description: (v.description || '').trim(), starts_at: s.toISOString(), ends_at: e ? e.toISOString() : null });
    toast('נוסף ללוח השנה', 'success');
  });

  let events = [];
  const draw = () => {
    root.querySelector('#pastBtn').textContent = showPast ? 'הצגת אירועים קרובים' : 'הצגת אירועים שעברו';
    const now = Date.now();
    const shown = events.filter((e) => showPast ? new Date(e.ends_at || e.starts_at) < now : new Date(e.ends_at || e.starts_at) >= now - 3600e3);
    if (showPast) shown.reverse();
    const days = new Map();
    for (const e of shown) { const k = new Date(e.starts_at).toDateString(); if (!days.has(k)) days.set(k, []); days.get(k).push(e); }
    const today = new Date().toDateString(), tmr = new Date(Date.now() + 864e5).toDateString();
    root.querySelector('#list').innerHTML = (shown.length ? html`${[...days].map(([k, list]) => html`
      <h2 class="day-title">${k === today ? 'היום' : k === tmr ? 'מחר' : ''} ${new Date(k).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
      <div class="list">${list.map((e) => html`<article class="card item event k-${e.kind}">
        <div class="row between wrap gap-s"><span class="chip ${KIND_CLS[e.kind]}">${EVENT_KINDS[e.kind]}</span>
          <span class="time">${icon('clock')} ${fmtTime(e.starts_at)}${e.ends_at ? ` – ${fmtTime(e.ends_at)}` : ''}</span></div>
        <h3>${e.title}</h3>
        ${e.location ? html`<p class="muted">${icon('location')} ${e.location}</p>` : ''}
        ${e.description ? html`<p>${e.description}</p>` : ''}
        <p class="small muted">פורסם ע"י ${memberName(e.creator_id)}
          ${e.creator_id === me() || isManager() ? html` · <button class="link danger-link" data-del="${e.id}">מחיקה</button>` : ''}</p>
      </article>`)}</div>`)}` : empty('calendar', showPast ? 'אין אירועים קודמים' : 'אין אירועים קרובים')).s;
  };
  await liveList({ tables: ['events'], isCurrent, draw, load: async () => { events = await api.list('events', { order: ['starts_at', true] }); } });

  page.addEventListener('click', async (e) => {
    if (e.target.closest('#pastBtn')) { showPast = !showPast; draw(); return; }
    const d = e.target.closest('[data-del]');
    if (d && await confirmDialog('למחוק את האירוע?', 'מחיקה', true)) {
      try { await api.remove('events', { id: d.dataset.del }); } catch (ex) { toast(friendlyError(ex), 'error'); }
    }
  });
}
