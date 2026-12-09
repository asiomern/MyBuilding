// Recommended professionals: shared directory with 1–5 star reviews (one per resident).
import { html, TRADES, friendlyError } from '../lib/format.js';
import { icon, toast, confirmDialog, empty } from '../ui.js';
import { me, memberName, isManager } from '../state.js';
import * as api from '../api.js';
import { liveList, bindForm } from './live.js';
import { pageHead, addCard, stars } from './module-ui.js';

export async function render(root, { query, isCurrent }) {
  let trade = query.trade || '';
  root.innerHTML = html`<section class="page">${pageHead('בעלי מקצוע מומלצים', 'phone', 'אנשי מקצוע שהשכנים עבדו איתם וממליצים עליהם.')}
    ${addCard('הוספת בעל/ת מקצוע', html`
      <label class="field"><span>שם</span><input name="name" required maxlength="80"></label>
      <div class="grid2"><label class="field"><span>תחום</span><select name="trade">${TRADES.map((t) => html`<option>${t}</option>`)}</select></label>
      <label class="field"><span>טלפון</span><input name="phone" type="tel" dir="ltr" inputmode="tel" maxlength="20"></label></div>
      <label class="field"><span>למה אתם ממליצים? (לא חובה)</span><textarea name="notes" rows="2" maxlength="1000"></textarea></label>`, 'הוספה')}
    <nav class="filters" id="trades" aria-label="סינון לפי תחום"></nav>
    <div id="list" class="list"></div></section>`.s;
  const page = root.querySelector('.page');

  bindForm(root.querySelector('#addForm'), async (v) => {
    if ((v.name || '').trim().length < 2) throw new Error('נא להזין שם');
    if (v.phone && !/^[0-9+\-\s()]{6,20}$/.test(v.phone.trim())) throw new Error('מספר טלפון לא תקין');
    await api.insert('pros', { name: v.name.trim(), trade: v.trade, phone: (v.phone || '').trim(), notes: (v.notes || '').trim() });
    toast('נוסף למאגר. תודה!', 'success');
  });

  let pros = [], reviews = [];
  const draw = () => {
    const used = [...new Set(pros.map((p) => p.trade))];
    root.querySelector('#trades').innerHTML = used.length > 1 ? html`<button class="filter ${!trade ? 'on' : ''}" data-trade="">הכול</button>
      ${used.map((t) => html`<button class="filter ${trade === t ? 'on' : ''}" data-trade="${t}">${t}</button>`)}`.s : '';
    const shown = pros.filter((p) => !trade || p.trade === trade).map((p) => {
      const rs = reviews.filter((r) => r.pro_id === p.id);
      return { ...p, rs, avg: rs.length ? rs.reduce((a, r) => a + r.rating, 0) / rs.length : 0 };
    }).sort((a, b) => b.avg - a.avg || b.rs.length - a.rs.length);
    root.querySelector('#list').innerHTML = (shown.length ? html`${shown.map((p) => {
      const myR = p.rs.find((r) => r.author_id === me());
      return html`<article class="card item">
        <div class="row between wrap gap-s"><h3>${p.name}</h3><span class="chip c-teal">${p.trade}</span></div>
        <p>${stars(p.avg)} <span class="muted small">${p.rs.length ? `${p.avg.toFixed(1)} · ${p.rs.length} חוות דעת` : 'עוד אין חוות דעת'}</span></p>
        ${p.notes ? html`<p>${p.notes}</p>` : ''}
        ${p.phone ? html`<a class="btn primary" href="tel:${p.phone.replace(/[^0-9+]/g, '')}">${icon('phone')} התקשרות: <span dir="ltr">${p.phone}</span></a>` : ''}
        ${p.rs.filter((r) => r.body).length ? html`<ul class="reviews">${p.rs.filter((r) => r.body).map((r) =>
          html`<li>${stars(r.rating, 'sm')} <b>${memberName(r.author_id)}:</b> ${r.body}</li>`)}</ul>` : ''}
        <details class="rate"><summary class="link">${icon('star')} ${myR ? 'עדכון הדירוג שלי' : 'דירוג וחוות דעת'}</summary>
          <form data-rate="${p.id}" novalidate>
            <fieldset class="star-pick"><legend>כמה כוכבים?</legend>
              ${[5, 4, 3, 2, 1].map((n) => html`<label><input type="radio" name="rating" value="${n}" ${myR?.rating === n ? 'checked' : ''} required><span>${n} ★</span></label>`)}</fieldset>
            <label class="field"><span>כמה מילים (לא חובה)</span><input name="body" maxlength="1000" value="${myR?.body || ''}"></label>
            <button class="btn primary">שמירת הדירוג</button></form></details>
        <p class="small muted">נוסף ע"י ${memberName(p.added_by)}
          ${p.added_by === me() || isManager() ? html` · <button class="link danger-link" data-del="${p.id}">הסרה</button>` : ''}</p>
      </article>`;
    })}` : empty('phone', 'המאגר עדיין ריק. מכירים בעל מקצוע טוב? הוסיפו אותו!')).s;
  };
  await liveList({ tables: ['pros', 'pro_reviews'], isCurrent, draw, container: root.querySelector('#list'),
    load: async () => { [pros, reviews] = await Promise.all([api.list('pros'), api.list('pro_reviews')]); } });

  page.addEventListener('click', async (e) => {
    const f = e.target.closest('[data-trade]');
    if (f) { trade = f.dataset.trade; draw(); return; }
    const d = e.target.closest('[data-del]');
    if (d && await confirmDialog('להסיר את בעל המקצוע מהמאגר?', 'הסרה', true)) {
      try { await api.remove('pros', { id: d.dataset.del }); } catch (ex) { toast(friendlyError(ex), 'error'); }
    }
  });
  page.addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-rate]'); if (!f) return;
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f).entries());
    if (!v.rating) { toast('נא לבחור מספר כוכבים', 'error'); return; }
    const row = { rating: +v.rating, body: (v.body || '').trim() };
    try {
      const existing = reviews.find((r) => r.pro_id === f.dataset.rate && r.author_id === me());
      if (existing) await api.update('pro_reviews', { pro_id: f.dataset.rate, author_id: me() }, row);
      else await api.insert('pro_reviews', { ...row, pro_id: f.dataset.rate });
      f.closest('details')?.removeAttribute('open'); document.activeElement?.blur?.();
      toast('תודה על הדירוג!', 'success');
    } catch (ex) { toast(friendlyError(ex), 'error'); }
  });
}
