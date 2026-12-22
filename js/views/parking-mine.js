// V2 "החניות שלי": the spot I took (release) and the spots I published (cancel / see who took it).
import { html, friendlyError } from '../lib/format.js';
import { hhmm, remainingText, isSoon } from '../lib/time.js';
import { icon, toast, confirmDialog } from '../ui.js';
import { state, me } from '../state.js';
import * as api from '../api.js';
import { watch, watchDeletes, onResume } from '../realtime.js';
import { neutralParkingArt, arrowLeft, arrowRight } from './art.js';
import { spotNum, who, when } from './parking.js';

export async function render(root, { isCurrent }) {
  root.innerHTML = html`<div id="pm">
    <div class="v2-head"><a class="back-btn" href="#/parking">${arrowRight()} חזרה</a><h1>החניות שלי</h1></div>
    <div id="list"></div></div>`.s;
  const page = root.querySelector('#pm');
  let offers = await api.listParking();
  if (!isCurrent()) return;

  const card = (o, body) => {
    const started = new Date(o.starts_at) <= new Date();
    return html`<article class="spot">
      <div class="spot-top"><span class="spot-num" aria-hidden="true">${spotNum(o.spot_label)}</span>
        <div><p class="spot-when">${o.spot_label}</p><p class="spot-when" style="font-weight:600">${when(o)}</p>
        ${started ? html`<p class="spot-left ${isSoon(o.ends_at) ? 'soon' : ''}">${remainingText(o.ends_at)}</p>` : ''}</div></div>
      ${body}</article>`;
  };
  const draw = () => {
    const live = offers.filter((o) => new Date(o.ends_at) > new Date());
    const mine = live.filter((o) => o.status === 'booked' && o.requested_by === me());
    const pub = live.filter((o) => o.owner_id === me());
    root.querySelector('#list').innerHTML = (!mine.length && !pub.length
      ? html`<div class="empty-art">${neutralParkingArt()}<p>אין לך כרגע חניות</p></div>
        <a class="btn big primary" href="#/parking">לחניות הפנויות ${arrowLeft()}</a>
        <a class="btn big soft" href="#/parking/new" style="margin-top:10px">יש לי חניה פנויה</a>`
      : html`
      ${mine.length ? html`<h2 class="section-title">חניה שתפסתי</h2>${mine.map((o) => card(o, html`
        <p class="spot-who">החניה של ${who(o.owner_id)}</p>
        <button class="btn big soft" data-act="release" data-id="${o.id}">${icon('check')} פיניתי את החניה</button>`))}` : ''}
      ${pub.length ? html`<h2 class="section-title">חניות שפרסמתי</h2>${pub.map((o) => card(o, html`
        ${o.status === 'available' ? html`<p><span class="state-chip ok">${icon('clock')} מחכה לשכן/ה</span></p>
          <button class="btn soft" data-act="cancel" data-id="${o.id}">ביטול הפרסום</button>` : ''}
        ${o.status === 'booked' ? html`<p><span class="state-chip mine">${icon('user')} תפוסה ע"י ${who(o.requested_by)}</span></p>` : ''}
        ${o.status === 'pending' ? html`<p><span class="state-chip mine">בקשה ישנה מ${who(o.requested_by)}</span></p>
          <div class="row gap"><button class="btn primary" data-act="approve" data-id="${o.id}">אישור</button>
          <button class="btn soft" data-act="decline" data-id="${o.id}">דחייה</button></div>` : ''}`))}` : ''}`).s;
  };
  draw();

  page.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const o = offers.find((x) => x.id === b.dataset.id); if (!o) return;
    const act = b.dataset.act;
    if (act === 'release' && !(await confirmDialog('פינית את החניה? בעל/ת החניה יקבלו הודעה.', 'כן, פיניתי'))) return;
    if (act === 'cancel' && !(await confirmDialog('לבטל את הפרסום של החניה?', 'כן, לבטל', true))) return;
    b.disabled = true;
    try {
      if (act === 'release') { await api.releaseParking(o.id); toast('תודה! החניה סומנה כפנויה', 'success'); }
      if (act === 'cancel') { await api.remove('parking_offers', { id: o.id }); toast('הפרסום בוטל', 'success'); }
      if (act === 'approve') await api.update('parking_offers', { id: o.id }, { status: 'booked' });
      if (act === 'decline') await api.update('parking_offers', { id: o.id }, { status: 'available' });
    } catch (ex) { toast(friendlyError(ex), 'error'); }
    offers = await api.listParking().catch(() => offers); if (isCurrent()) draw();
  });

  let busy = false;
  const sync = async () => { if (busy || !root.querySelector('#pm')) return; busy = true; try { offers = await api.listParking(); if (isCurrent() && root.querySelector('#pm')) draw(); } finally { busy = false; } };
  const f = `building_id=eq.${state.building.id}`;
  watch('parking_offers', f, sync, '*', sync); watchDeletes('parking_offers', sync); onResume(sync);
  const tick = setInterval(() => (isCurrent() && root.querySelector('#pm') ? draw() : clearInterval(tick)), 60000);
}
