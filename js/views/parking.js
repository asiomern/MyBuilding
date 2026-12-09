// Parking sharing: owner offers a time window → neighbour taps "בקשה" → owner taps "אישור".
import { html, fmtDateTime, fmtTime, toLocalInput, friendlyError } from '../lib/format.js';
import { icon, toast, confirmDialog, empty } from '../ui.js';
import { me, memberName, memberApt, isManager } from '../state.js';
import * as api from '../api.js';
import { liveList, bindForm } from './live.js';
import { pageHead, addCard } from './module-ui.js';

const STATUS = { available: ['פנויה', 'c-green'], pending: ['ממתינה לאישור', 'c-amber'], booked: ['תפוסה', 'c-gray'], cancelled: ['בוטלה', 'c-gray'] };

export async function render(root, { isCurrent }) {
  const now = new Date(), later = new Date(Date.now() + 4 * 3600e3);
  root.innerHTML = html`<section class="page">${pageHead('שיתוף חניות', 'car', 'חניה פנויה? שתפו אותה עם השכנים לכמה שעות.')}
    ${addCard('פרסום חניה פנויה', html`
      <label class="field"><span>איזו חניה?</span><input name="spot_label" required maxlength="40" placeholder="למשל: חניה 12, קומה ‎-1"></label>
      <div class="grid2"><label class="field"><span>מתי מתפנה</span><input type="datetime-local" name="starts_at" required value="${toLocalInput(now)}"></label>
      <label class="field"><span>עד מתי</span><input type="datetime-local" name="ends_at" required value="${toLocalInput(later)}"></label></div>
      <label class="field"><span>הערה (לא חובה)</span><input name="note" maxlength="300"></label>`, 'פרסום')}
    <div id="list" class="list"></div></section>`.s;

  bindForm(root.querySelector('#addForm'), async (v) => {
    const s = new Date(v.starts_at), e = new Date(v.ends_at);
    if (!(e > s)) throw new Error('שעת הסיום חייבת להיות אחרי שעת ההתחלה');
    await api.insert('parking_offers', { spot_label: v.spot_label.trim(), note: (v.note || '').trim(), starts_at: s.toISOString(), ends_at: e.toISOString() });
    toast('החניה פורסמה', 'success');
  });

  const draw = (rows) => {
    const cur = rows.filter((r) => new Date(r.ends_at) > new Date() && r.status !== 'cancelled');
    root.querySelector('#list').innerHTML = (cur.length ? html`${cur.map((p) => {
      const mine = p.owner_id === me(), [label, cls] = STATUS[p.status];
      const sameDay = new Date(p.starts_at).toDateString() === new Date(p.ends_at).toDateString();
      return html`<article class="card item">
        <div class="row between"><h3>${icon('car')} ${p.spot_label}</h3><span class="chip ${cls}">${label}</span></div>
        <p class="when">${icon('clock')} ${fmtDateTime(p.starts_at)} – ${sameDay ? fmtTime(p.ends_at) : fmtDateTime(p.ends_at)}</p>
        ${p.note ? html`<p class="muted">${p.note}</p>` : ''}
        <p class="small muted">של ${memberName(p.owner_id)}${memberApt(p.owner_id) ? ` · דירה ${memberApt(p.owner_id)}` : ''}
          ${p.requested_by ? html` · ${p.status === 'booked' ? 'שמורה ל' : 'מבקש/ת: '}<b>${memberName(p.requested_by)}</b>` : ''}</p>
        <div class="row wrap gap-s">
          ${!mine && p.status === 'available' ? html`<button class="btn primary" data-act="request" data-id="${p.id}">אני רוצה את החניה</button>` : ''}
          ${!mine && p.requested_by === me() && p.status !== 'available' ? html`<button class="btn ghost" data-act="withdraw" data-id="${p.id}">ביטול הבקשה שלי</button>` : ''}
          ${mine && p.status === 'pending' ? html`<button class="btn primary" data-act="approve" data-id="${p.id}">${icon('check')} אישור</button>
            <button class="btn ghost" data-act="decline" data-id="${p.id}">דחייה</button>` : ''}
          ${mine || isManager() ? html`<button class="btn ghost sm" data-act="delete" data-id="${p.id}">${icon('trash')} הסרה</button>` : ''}
        </div></article>`;
    })}` : empty('car', 'אין כרגע חניות פנויות')).s;
  };
  await liveList({ tables: ['parking_offers'], isCurrent, draw,
    load: () => api.list('parking_offers', { order: ['starts_at', true] }) });
  if (!isCurrent()) return;   // resident already moved to another screen

  root.querySelector('#list').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const id = b.dataset.id, act = b.dataset.act;
    if (act === 'delete' && !(await confirmDialog('להסיר את החניה מהרשימה?', 'הסרה', true))) return;
    b.disabled = true;
    try {
      if (act === 'request') await api.update('parking_offers', { id }, { status: 'pending' });
      if (act === 'withdraw' || act === 'decline') await api.update('parking_offers', { id }, { status: 'available' });
      if (act === 'approve') await api.update('parking_offers', { id }, { status: 'booked' });
      if (act === 'delete') await api.remove('parking_offers', { id });
      toast({ request: 'הבקשה נשלחה לבעל/ת החניה', approve: 'אושר', withdraw: 'הבקשה בוטלה', decline: 'הבקשה נדחתה', delete: 'הוסר' }[act], 'success');
    } catch (ex) { toast(friendlyError(ex), 'error'); b.disabled = false; }
  });
}
