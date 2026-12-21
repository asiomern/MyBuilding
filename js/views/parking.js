// V2 parking browse: ONE spot per screen. Available now first, then later; by start, then end.
// "אני רוצה את החניה" is atomic on the server (reserve_parking). If the spot on screen is taken
// meanwhile, it stays visible with a clear notice and the action disabled; the resident moves on.
import { html, friendlyError } from '../lib/format.js';
import { hhmm, ddmm, dayName, remainingText, isSoon, durationText } from '../lib/time.js';
import { icon, toast } from '../ui.js';
import { state, me, memberName, memberApt } from '../state.js';
import * as api from '../api.js';
import { watch, watchDeletes } from '../realtime.js';
import { parkingArt, successArt, arrowLeft, arrowRight } from './art.js';
import { mountBrowser } from './browse.js';

export const spotNum = (label) => (label.match(/\d+/)?.[0] || label).slice(0, 6);
export const who = (uid) => `${memberName(uid)}${memberApt(uid) ? `, דירה ${memberApt(uid)}` : ''}`;
export const when = (o) => `${dayName(o.starts_at)}, ${hhmm(o.starts_at)} עד ${hhmm(o.ends_at)}`;

const free = (o) => o.status === 'available' && o.owner_id !== me() && new Date(o.ends_at) > new Date();
export function sortSpots(list, now = new Date()) {
  const started = (o) => new Date(o.starts_at) <= now;
  return list.slice().sort((a, b) => (started(b) - started(a)) || (new Date(a.starts_at) - new Date(b.starts_at)) || (new Date(a.ends_at) - new Date(b.ends_at)));
}

export async function render(root, { isCurrent, query }) {
  root.innerHTML = html`<div id="pk">
    <div class="v2-head"><a class="back-btn" href="#/home">${arrowRight()} בית</a><h1>חניות פנויות</h1></div>
    <div id="brz"></div>
    <div class="pk-links">
      <a class="btn big soft" href="#/parking/new">יש לי חניה פנויה ${arrowLeft()}</a>
      <a class="btn big white" href="#/parking/mine" id="mineLink">החניות שלי</a>
    </div></div>`.s;
  const box = root.querySelector('#brz');

  let offers = await api.listParking();
  if (!isCurrent()) return;
  const list = () => sortSpots(offers.filter(free));

  const item = (o, { gone, others }) => {
    const started = new Date(o.starts_at) <= new Date();
    const takenByMe = o.requested_by === me() && o.status === 'booked';
    return html`
      <div class="spot-hero">
        ${parkingArt('still')}
        <p class="spot-big"><small>חניה</small><b>${spotNum(o.spot_label)}</b></p>
      </div>
      <dl class="spot-facts">
        <div><dt>${icon('user')} של</dt><dd>${who(o.owner_id)}</dd></div>
        <div><dt>${icon('calendar')} יום</dt><dd>${dayName(o.starts_at)}, ${ddmm(o.starts_at)}</dd></div>
        <div><dt>${icon('clock')} שעות</dt><dd><bdi dir="ltr">${hhmm(o.starts_at)}</bdi> עד <bdi dir="ltr">${hhmm(o.ends_at)}</bdi></dd></div>
        <div><dt>${icon('clock')} ${started ? 'נותר' : 'משך'}</dt><dd class="${started && isSoon(o.ends_at) ? 'soon' : ''}">${started ? remainingText(o.ends_at).replace(/^נותרו /, '') : durationText(new Date(o.ends_at) - new Date(o.starts_at))}</dd></div>
      </dl>
      ${!started ? html`<p class="spot-later">${icon('clock')} תתפנה ${dayName(o.starts_at)} בשעה <bdi dir="ltr">${hhmm(o.starts_at)}</bdi></p>` : ''}
      ${gone ? html`<div class="gone-box" role="alert">${takenByMe ? 'החניה הזו כבר שלך.' : 'אופס, מישהו הקדים אותך. החניה הזו כבר נתפסה.'}
          <br>${others ? 'אפשר לעבור לחניה הבאה.' : 'אין כרגע חניות פנויות נוספות.'}</div>
        <button class="btn big primary" disabled>אני רוצה את החניה</button>`
      : html`<button class="btn big primary" data-take="${o.id}">אני רוצה את החניה ${arrowLeft()}</button>`}`;
  };

  const b = mountBrowser(box, {
    items: list(), noun: 'חניה', plural: 'חניות', startId: query.id,
    nextLabel: 'החניה הבאה', prevLabel: 'החניה הקודמת',
    item,
    empty: () => html`<div class="empty-art">${parkingArt('still', { check: false })}<p>אין כרגע חניות פנויות</p>
      <p class="muted">כששכן יפרסם חניה, היא תופיע כאן מיד.</p></div>`,
    onDraw: (el) => el.querySelector('[data-take]')?.addEventListener('click', take),
  });

  async function take(ev) {
    const btn = ev.currentTarget, o = offers.find((x) => x.id === btn.dataset.take); if (!o) return;
    btn.disabled = true; btn.textContent = 'רגע…';
    try { const r = await api.reserveParking(o.id); success({ ...o, ...r }); }
    catch (ex) {
      toast(friendlyError(ex), 'error');
      offers = await api.listParking().catch(() => offers);
      if (isCurrent()) b.update(list());
    }
  }

  const success = (o) => {
    root.innerHTML = html`<section class="done">${successArt()}
      <h1 tabindex="-1">החניה שלך!</h1>
      <p class="spot-big inline"><small>חניה</small><b>${spotNum(o.spot_label)}</b></p>
      <p>${when(o)}</p>
      <p class="muted">${who(o.owner_id)} קיבל/ה הודעה.</p>
      <p class="muted">כשתסיימו, לחצו "פיניתי את החניה" ב"החניות שלי".</p>
      <a class="btn big primary" href="#/home" style="margin-top:18px">חזרה לבית</a>
      <a class="btn big white" href="#/parking/mine" style="margin-top:10px">החניות שלי</a></section>`.s;
    root.querySelector('h1').focus();
  };

  const mineCount = () => offers.filter((o) => (o.status === 'booked' && o.requested_by === me()) || o.owner_id === me()).length;
  const drawMine = () => { const a = root.querySelector('#mineLink'); if (a) a.innerHTML = html`החניות שלי${mineCount() ? html` <b class="count-pill">${mineCount()}</b>` : ''}`.s; };
  drawMine();

  let busy = false;
  const sync = async () => {
    if (busy || !root.querySelector('#brz')) return; busy = true;
    try { offers = await api.listParking(); if (isCurrent() && root.querySelector('#brz')) { b.update(list()); drawMine(); } } finally { busy = false; }
  };
  const f = `building_id=eq.${state.building.id}`;
  watch('parking_offers', f, sync, '*', sync); watchDeletes('parking_offers', sync);
  // once a minute: drop expired spots and refresh "remaining" (position is kept)
  const tick = setInterval(() => (isCurrent() && root.querySelector('#brz') ? b.update(list()) : clearInterval(tick)), 60000);
}
