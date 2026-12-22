// V2 home: parking first. Greeting, one big parking card (live count), three service tiles, one important notice.
import { html, greeting } from '../lib/format.js';
import { hhmm, dayName, remainingText, isSoon } from '../lib/time.js';
import { icon } from '../ui.js';
import { state, me, memberName } from '../state.js';
import * as api from '../api.js';
import { watch, watchDeletes } from '../realtime.js';
import { parkingArt, findArt, helpArt, giveArt, newsArt, buildingArt, avatarArt, arrowLeft, chevLeft } from './art.js';

const firstName = (n) => (n || '').trim().split(/\s+/)[0] || '';
const seen = (k) => { const s = sessionStorage.getItem('v2.seen.' + k); sessionStorage.setItem('v2.seen.' + k, '1'); return !!s; };

export async function render(root, { isCurrent }) {
  const still = seen('home') ? 'still' : '';   // illustrations animate on the first visit of the session only
  root.innerHTML = html`
    <section class="v2-hello"><div class="hello-row"><a class="avatar-link" href="#/me" aria-label="החשבון שלי">${avatarArt()}</a><span class="hello-bld ${still}">${buildingArt()}</span></div><h1>${greeting()}, ${firstName(state.membership.display_name)}</h1><p class="v2-bld">${state.building.name}</p></section>
    <section class="park-card none loading ${still}" aria-labelledby="parkCount">
      <div class="park-top"><p class="park-count" id="parkCount" aria-live="polite">&nbsp;</p><span class="park-art"><span class="pa-yes">${parkingArt()}</span><span class="pa-no">${findArt()}</span></span></div>
      <div id="parkActions"></div>
      <div id="parkMine"></div>
    </section>
    <nav class="tiles ${still}" aria-label="שירותים בבניין">
      <a class="tile help" href="#/s/help"><span class="tile-text"><span>עזרה בין שכנים</span><small>מבקשים ומשאילים</small><span class="tile-go">${chevLeft()}</span></span><span class="tile-art">${helpArt()}</span></a>
      <a class="tile give" href="#/s/give"><span class="tile-text"><span>מסירה ומכירה</span><small>חפצים שמחכים לבית חדש</small><span class="tile-go">${chevLeft()}</span></span><span class="tile-art">${giveArt()}</span></a>
      <a class="tile news" href="#/s/news"><span class="tile-text"><span>הודעות הבניין</span><small>מהוועד ומהשכנים</small><span class="tile-go">${chevLeft()}</span></span><span class="tile-art">${newsArt()}</span></a>
    </nav>
    <div id="notice"></div>`.s;

  let offers = [], pinned = [];
  const load = async () => { [offers, pinned] = await Promise.all([api.listParking(), api.listPosts({ pinnedOnly: true, limit: 1 }).catch(() => [])]); };
  await load();
  if (!isCurrent()) return;

  const draw = () => {
    const now = new Date();
    const live = offers.filter((o) => new Date(o.ends_at) > now);
    const freeNow = live.filter((o) => o.status === 'available' && o.owner_id !== me() && new Date(o.starts_at) <= now);
    const freeLater = live.filter((o) => o.status === 'available' && o.owner_id !== me() && new Date(o.starts_at) > now);
    const n = freeNow.length;
    root.querySelector('#parkCount').innerHTML = (n === 0
      ? html`אין כרגע חניות פנויות${freeLater.length ? html`<br><small>${freeLater.length === 1 ? 'חניה אחת תתפנה בהמשך' : `${freeLater.length} חניות יתפנו בהמשך`}</small>` : ''}`
      : n === 1 ? html`<b>1</b> חניה פנויה עכשיו` : html`<b>${n}</b> חניות פנויות עכשיו`).s;
    root.querySelector('.park-card').classList.toggle('none', n === 0);
    root.querySelector('.park-card').classList.remove('loading');
    setTimeout(() => root.querySelector('.park-art')?.classList.add('still'), 1600);   // later switches 01↔03 do not replay the entrance
    const anyFree = n + freeLater.length > 0;
    root.querySelector('#parkActions').innerHTML = html`
      ${anyFree ? html`<a class="btn big white" href="#/parking">לחניות הפנויות ${arrowLeft()}</a>` : ''}
      <a class="btn big ${anyFree ? 'soft' : 'white'}" href="#/parking/new">יש לי חניה פנויה ${anyFree ? '' : arrowLeft()}</a>`.s;

    const booked = live.find((o) => o.status === 'booked' && o.requested_by === me());
    const myOffer = live.find((o) => o.owner_id === me());
    root.querySelector('#parkMine').innerHTML = (booked
      ? html`<a class="mine" href="#/parking/mine">${icon('car')}<span>החניה שלך: ${booked.spot_label}, עד ${hhmm(booked.ends_at)} · <b class="${isSoon(booked.ends_at) ? 'soon' : ''}">${remainingText(booked.ends_at)}</b></span></a>`
      : myOffer ? html`<a class="mine" href="#/parking/mine">${icon('car')}<span>פרסמת את ${myOffer.spot_label}, ${dayName(myOffer.starts_at)} ${hhmm(myOffer.starts_at)} עד ${hhmm(myOffer.ends_at)} · ${myOffer.status === 'booked' ? `תפוסה ע"י ${memberName(myOffer.requested_by)}` : 'עדיין פנויה'}</span></a>`
      : html``).s;

    const p = pinned[0];
    root.querySelector('#notice').innerHTML = (p ? html`<a class="notice-line" href="#/s/news?id=${p.id}">${icon('megaphone')}<span>${p.title}</span></a>` : html``).s;
  };
  draw();

  let busy = false;
  const sync = async () => { if (busy) return; busy = true; try { await load(); if (isCurrent()) draw(); } finally { busy = false; } };
  const f = `building_id=eq.${state.building.id}`;
  watch('parking_offers', f, sync, '*', sync); watchDeletes('parking_offers', sync);
  watch('posts', f, sync, '*'); watchDeletes('posts', sync);
  const tick = setInterval(() => (isCurrent() ? draw() : clearInterval(tick)), 60000);   // countdown, once a minute
}
