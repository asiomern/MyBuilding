import { html, friendlyError, validate } from '../lib/format.js';
import { icon, toast, formData } from '../ui.js';
import { state } from '../state.js';
import * as api from '../api.js';
import { reloadAndRoute, loadContext, selectBuilding, go } from '../app.js';

export function render(root, { query }) {
  const pending = state.memberships.filter((m) => m.status === 'pending');
  const approved = state.memberships.filter((m) => m.status === 'approved');
  let tab = query.tab === 'create' ? 'create' : 'join';
  const name = state.profile?.full_name || '';

  const draw = () => {
    root.innerHTML = html`<section class="narrow">
      <h1 class="page-title">${approved.length ? 'הצטרפות לבניין נוסף' : `שלום${name ? ' ' + name : ''}, בואו נתחבר לבניין`}</h1>
      ${pending.length ? html`<div class="card notice">${icon('clock')}<div>
        <b>הבקשה שלך ממתינה לאישור</b>
        <p class="muted">${pending.map((m) => `${m.building?.name || 'בניין'} (דירה ${m.apartment})`).join(', ')}.
        ועד הבית יקבל התראה, והמסך יתעדכן אוטומטית ברגע האישור.</p></div></div>` : ''}
      <div class="card">
        <div class="seg">
          <button class="${tab === 'join' ? 'on' : ''}" data-tab="join">יש לי קוד הזמנה</button>
          <button class="${tab === 'create' ? 'on' : ''}" data-tab="create">רישום בניין חדש</button>
        </div>
        <form id="obForm" novalidate>
          ${tab === 'join'
            ? html`<label class="field"><span>קוד הזמנה לבניין</span>
                <input name="code" dir="ltr" class="code-input" maxlength="8" autocomplete="off" required>
                <small class="muted">את הקוד מקבלים מוועד הבית</small></label>`
            : html`<label class="field"><span>שם הבניין</span><input name="bname" required maxlength="80" placeholder="למשל: הרצל 12"></label>
                <label class="field"><span>כתובת</span><input name="address" maxlength="160" placeholder="רחוב, מספר, עיר"></label>`}
          <div class="grid2">
            <label class="field"><span>השם שיוצג לשכנים</span><input name="display_name" required maxlength="60" value="${name}"></label>
            <label class="field"><span>מספר דירה</span><input name="apartment" required maxlength="10" inputmode="numeric"></label>
          </div>
          <p class="form-error" role="alert"></p>
          <button class="btn primary block">${tab === 'join' ? 'שליחת בקשת הצטרפות' : 'יצירת הבניין'}</button>
          ${tab === 'create' ? html`<p class="muted small">תהיו מנהלי הבניין ותוכלו להזמין דיירים עם קוד הזמנה.</p>` : ''}
        </form>
      </div>
      ${approved.length ? html`<a class="btn ghost block" href="#/home">חזרה לבניין שלי</a>` : ''}
    </section>`.s;
    root.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { tab = b.dataset.tab; draw(); });
    root.querySelector('#obForm').onsubmit = submit;
  };

  async function submit(e) {
    e.preventDefault();
    const form = e.target, err = form.querySelector('.form-error'), btn = form.querySelector('button.primary');
    const rules = {
      display_name: { label: 'שם', required: true, max: 60 },
      apartment: { label: 'מספר דירה', required: true, max: 10 },
      ...(tab === 'join' ? { code: { label: 'קוד הזמנה', required: true, min: 6, max: 8 } }
        : { bname: { label: 'שם הבניין', required: true, min: 2, max: 80 }, address: { label: 'כתובת', max: 160 } }),
    };
    const { values, error } = validate(formData(form), rules);
    if (error) { err.textContent = error; return; }
    btn.disabled = true; err.textContent = '';
    try {
      if (tab === 'join') {
        const bname = await api.requestJoin(values.code.toUpperCase(), values.display_name, values.apartment);
        toast(`הבקשה להצטרף ל"${bname}" נשלחה לאישור`, 'success');
        await reloadAndRoute('#/onboarding');
      } else {
        const b = await api.createBuilding(values.bname, values.address || '', values.display_name, values.apartment);
        toast('הבניין נוצר! שתפו את קוד ההזמנה עם השכנים', 'success');
        await loadContext();
        await selectBuilding(b.id);
        go('#/admin');
      }
    } catch (ex) { err.textContent = friendlyError(ex); btn.disabled = false; }
  }
  draw();
}
