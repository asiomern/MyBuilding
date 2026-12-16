// V2 parking: free spots first, one tap to take one (atomic on the server), then "my parking".
import { html, friendlyError } from '../lib/format.js';
import { hhmm, dayName, remainingText, isSoon } from '../lib/time.js';
import { icon, toast, confirmDialog } from '../ui.js';
import { state, me, memberName, memberApt } from '../state.js';
import * as api from '../api.js';
import { watch, watchDeletes } from '../realtime.js';
import { parkingArt, successArt, arrowLeft, arrowRight } from './art.js';

const spotNum = (label) => (label.match(/\d+/)?.[0] || label).slice(0, 6);
const when = (o) => `${dayName(o.starts_at)}, ${hhmm(o.starts_at)} עד ${hhmm(o.ends_at)}`;
const who = (uid) => `${memberName(uid)}${memberApt(uid) ? `, דירה ${memberApt(uid)}` : ''}`;

export async function render(root, { isCurrent }) {
  document.body.classList.remove('wizard-mode');
  root.innerHTML = html`<div id="pk">
    <div class="v2-head"><a class="back-btn" href="#/home">${arrowRight()} בית</a><h1>חניות</h1></div>
    <div id="list"></div>
    <a class="btn big primary" href="#/parking/new" style="margin-top:8px">יש לי חניה פנויה ${arrowLeft()}</a></div>`.s;
  const page = root.querySelector('#pk');   // listeners go on this render's own element (root is reused between screens)

  let offers = await api.listParking();
  if (!isCurrent()) return;

  const card = (o, opts = {}) => {
    const now = new Date(), started = new Date(o.starts_at) <= now;
    return html`<article class="spot ${o.status === 'available' ? 'free' : ''}">
      <div class="spot-top"><span class="spot-num" aria-hidden="true">${spotNum(o.spot_label)}</span>
        <div><p class="spot-when">${o.spot_label}</p><p class="spot-when" style="font-weight:600">${when(o)}</p>
        ${started ? html`<p class="spot-left ${isSoon(o.ends_at) ? 'soon' : ''}">${remainingText(o.ends_at)}</p>` : ''}</div></div>
      ${opts.body || ''}
    </article>`;
  };

  const draw = () => {
    const now = new Date();
    const live = offers.filter((o) => new Date(o.ends_at) > now);
    const free = live.filter((o) => o.status === 'available' && o.owner_id !== me());
    const freeNow = free.filter((o) => new Date(o.starts_at) <= now), freeLater = free.filter((o) => new Date(o.starts_at) > now);
    const myBookings = live.filter((o) => o.status === 'booked' && o.requested_by === me());
    const myOffers = live.filter((o) => o.owner_id === me());
    const take = (o) => card(o, { body: html`<p class="spot-who">של ${who(o.owner_id)}</p>
      <button class="btn big primary" data-act="take" data-id="${o.id}">אני רוצה את החניה</button>` });

    root.querySelector('#list').innerHTML = html`
      ${myBookings.length ? html`<h2 class="section-title">החניה שלך</h2>${myBookings.map((o) => card(o, { body: html`
        <p class="spot-who">החניה של ${who(o.owner_id)}</p>
        <button class="btn big soft" data-act="release" data-id="${o.id}">${icon('check')} פיניתי את החניה</button>` }))}` : ''}
      <h2 class="section-title">פנויות עכשיו</h2>
      ${freeNow.length ? freeNow.map(take) : html`<div class="empty-art still">${parkingArt()}<p>אין כרגע חניות פנויות</p></div>`}
      ${freeLater.length ? html`<h2 class="section-title">יתפנו בהמשך</h2>${freeLater.map(take)}` : ''}
      ${myOffers.length ? html`<h2 class="section-title">החניות שפרסמתי</h2>${myOffers.map((o) => card(o, { body: html`
        ${o.status === 'available' ? html`<p><span class="state-chip ok">${icon('clock')} מחכה לשכן/ה</span></p>
          <button class="btn soft" data-act="cancel" data-id="${o.id}">ביטול הפרסום</button>` : ''}
        ${o.status === 'booked' ? html`<p><span class="state-chip mine">${icon('user')} תפוסה ע"י ${who(o.requested_by)}</span></p>` : ''}
        ${o.status === 'pending' ? html`<p><span class="state-chip mine">בקשה ישנה מ${who(o.requested_by)}</span></p>
          <div class="row gap"><button class="btn primary" data-act="approve" data-id="${o.id}">אישור</button>
          <button class="btn soft" data-act="decline" data-id="${o.id}">דחייה</button></div>` : ''}` }))}` : ''}`.s;
  };
  draw();

  const success = (o) => {
    root.innerHTML = html`<section class="done">${successArt()}
      <h1 tabindex="-1">החניה שלך!</h1>
      <p><b>${o.spot_label}</b></p>
      <p>${when(o)}</p>
      <p class="muted">בעל/ת החניה, ${who(o.owner_id)}, קיבל/ה הודעה.</p>
      <a class="btn big primary" href="#/home" style="margin-top:18px">חזרה לבית</a></section>`.s;
    root.querySelector('h1').focus();
  };

  page.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const o = offers.find((x) => x.id === b.dataset.id); if (!o) return;
    const act = b.dataset.act;
    if (act === 'release' && !(await confirmDialog('פינית את החניה? השכן/ה יקבלו הודעה.', 'כן, פיניתי'))) return;
    if (act === 'cancel' && !(await confirmDialog('לבטל את הפרסום של החניה?', 'כן, לבטל', true))) return;
    b.disabled = true;
    try {
      if (act === 'take') { const r = await api.reserveParking(o.id); return success({ ...o, ...r }); }
      if (act === 'release') { await api.releaseParking(o.id); toast('תודה! החניה סומנה כפנויה', 'success'); }
      if (act === 'cancel') { await api.remove('parking_offers', { id: o.id }); toast('הפרסום בוטל', 'success'); }
      if (act === 'approve') await api.update('parking_offers', { id: o.id }, { status: 'booked' });
      if (act === 'decline') await api.update('parking_offers', { id: o.id }, { status: 'available' });
      offers = await api.listParking(); if (isCurrent()) draw();
    } catch (ex) {
      toast(friendlyError(ex), 'error'); b.disabled = false;
      offers = await api.listParking().catch(() => offers); if (isCurrent()) draw();
    }
  });

  let busy = false;
  const sync = async () => { if (busy || !root.querySelector('#list')) return; busy = true; try { offers = await api.listParking(); if (isCurrent() && root.querySelector('#list')) draw(); } finally { busy = false; } };
  const f = `building_id=eq.${state.building.id}`;
  watch('parking_offers', f, sync, '*', sync); watchDeletes('parking_offers', sync);
  const tick = setInterval(() => (isCurrent() ? root.querySelector('#list') && draw() : clearInterval(tick)), 60000);
}
