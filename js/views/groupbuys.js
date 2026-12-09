// Group purchases: open an initiative, neighbours join with one tap (+quantity), creator updates the price offer.
import { html, fmtDate, timeAgo, friendlyError } from '../lib/format.js';
import { icon, toast, confirmDialog, empty } from '../ui.js';
import { me, memberName, isManager } from '../state.js';
import * as api from '../api.js';
import { liveList, bindForm } from './live.js';
import { pageHead, addCard } from './module-ui.js';

export async function render(root, { isCurrent }) {
  root.innerHTML = html`<section class="page">${pageHead('רכישות קבוצתיות', 'cart', 'קונים יחד ומקבלים מחיר טוב יותר.')}
    ${addCard('פתיחת רכישה משותפת', html`
      <label class="field"><span>מה קונים?</span><input name="title" required maxlength="120" placeholder="למשל: מסנני מים, חומרי ניקוי"></label>
      <label class="field"><span>פרטים</span><textarea name="description" rows="2" maxlength="2000"></textarea></label>
      <div class="grid2"><label class="field"><span>הצעת מחיר (אם יש)</span><input name="price_note" maxlength="300" placeholder="למשל: ₪120 ליחידה"></label>
      <label class="field"><span>להצטרף עד</span><input type="date" name="deadline"></label></div>`, 'פתיחה')}
    <div id="list" class="list"></div></section>`.s;
  const page = root.querySelector('.page');

  bindForm(root.querySelector('#addForm'), async (v) => {
    if ((v.title || '').trim().length < 2) throw new Error('נא לכתוב מה קונים');
    await api.insert('group_buys', { title: v.title.trim(), description: (v.description || '').trim(), price_note: (v.price_note || '').trim(), deadline: v.deadline || null });
    toast('הרכישה נפתחה. השכנים יכולים להצטרף', 'success');
  });

  let buys = [], members = [];
  const draw = () => {
    root.querySelector('#list').innerHTML = (buys.length ? html`${buys.map((g) => {
      const ms = members.filter((m) => m.group_buy_id === g.id), mine = ms.find((m) => m.user_id === me());
      const total = ms.reduce((a, m) => a + m.quantity, 0), owner = g.creator_id === me() || isManager();
      return html`<article class="card item ${g.status === 'closed' ? 'is-closed' : ''}">
        <div class="row between wrap gap-s"><h3>${g.title}</h3><span class="chip ${g.status === 'open' ? 'c-green' : 'c-gray'}">${g.status === 'open' ? 'פתוחה להצטרפות' : 'סגורה'}</span></div>
        ${g.description ? html`<p>${g.description}</p>` : ''}
        <div class="stat-line"><span><b>${ms.length}</b> משפחות</span><span><b>${total}</b> יחידות</span>
          ${g.deadline ? html`<span>עד <b>${fmtDate(g.deadline)}</b></span>` : ''}</div>
        ${g.price_note ? html`<p class="price">${icon('cart')} ${g.price_note}</p>` : ''}
        ${ms.length ? html`<p class="small muted">משתתפים: ${ms.map((m) => `${memberName(m.user_id)} (${m.quantity})`).join(', ')}</p>` : ''}
        ${g.status === 'open' ? (mine
          ? html`<div class="row wrap gap-s"><span class="chip c-teal">${icon('check')} אתם בפנים (${mine.quantity})</span>
              <button class="btn ghost sm" data-act="qty" data-id="${g.id}" data-q="${mine.quantity + 1}" aria-label="הוספת יחידה">+1</button>
              ${mine.quantity > 1 ? html`<button class="btn ghost sm" data-act="qty" data-id="${g.id}" data-q="${mine.quantity - 1}" aria-label="הורדת יחידה">‎-1</button>` : ''}
              <button class="btn ghost sm" data-act="leave" data-id="${g.id}">יציאה</button></div>`
          : html`<button class="btn primary" data-act="join" data-id="${g.id}">${icon('plus')} אני מצטרף/ת</button>`) : ''}
        ${owner ? html`<details class="rate"><summary class="link">${icon('edit')} עדכון הצעת מחיר / סגירה</summary>
          <form data-price="${g.id}" class="row gap-s wrap"><input name="price_note" value="${g.price_note}" maxlength="300" aria-label="הצעת מחיר" class="grow">
          <button class="btn primary sm">עדכון</button></form>
          <div class="row gap-s wrap"><button class="btn ghost sm" data-act="toggle" data-id="${g.id}" data-st="${g.status === 'open' ? 'closed' : 'open'}">${g.status === 'open' ? 'סגירת ההרשמה' : 'פתיחה מחדש'}</button>
          <button class="btn ghost sm" data-act="delete" data-id="${g.id}">${icon('trash')} מחיקה</button></div></details>` : ''}
        <p class="small muted">נפתח ע"י ${memberName(g.creator_id)} · ${timeAgo(g.created_at)}</p>
      </article>`;
    })}` : empty('cart', 'אין כרגע רכישות משותפות')).s;
  };
  await liveList({ tables: ['group_buys', 'group_buy_members'], isCurrent, draw, container: root.querySelector('#list'),
    load: async () => { [buys, members] = await Promise.all([api.list('group_buys'), api.list('group_buy_members')]); } });

  page.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const id = b.dataset.id, act = b.dataset.act;
    if (act === 'delete' && !(await confirmDialog('למחוק את הרכישה?', 'מחיקה', true))) return;
    b.disabled = true;
    try {
      if (act === 'join') { await api.insert('group_buy_members', { group_buy_id: id, quantity: 1 }); toast('הצטרפתם!', 'success'); }
      if (act === 'qty') await api.update('group_buy_members', { group_buy_id: id, user_id: me() }, { quantity: +b.dataset.q });
      if (act === 'leave') await api.remove('group_buy_members', { group_buy_id: id, user_id: me() });
      if (act === 'toggle') await api.update('group_buys', { id }, { status: b.dataset.st });
      if (act === 'delete') await api.remove('group_buys', { id });
    } catch (ex) { toast(friendlyError(ex), 'error'); b.disabled = false; }
  });
  page.addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-price]'); if (!f) return;
    e.preventDefault();
    try { await api.update('group_buys', { id: f.dataset.price }, { price_note: f.price_note.value.trim() }); f.closest('details')?.removeAttribute('open'); document.activeElement?.blur?.(); toast('המחיר עודכן והמשתתפים קיבלו התראה', 'success'); }
    catch (ex) { toast(friendlyError(ex), 'error'); }
  });
}
