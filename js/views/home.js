// V2 home: parking first. Greeting, one big parking card (live count), three service tiles, one important notice.
import { html, greeting } from '../lib/format.js';
import { hhmm, dayName, remainingText, isSoon } from '../lib/time.js';
import { icon } from '../ui.js';
import { state, me, memberName } from '../state.js';
import * as api from '../api.js';
import { watch, watchDeletes, onResume } from '../realtime.js';
import { parkingArt, findArt, neutralParkingArt, helpArt, giveArt, newsArt, buildingArt, avatarArt, arrowLeft } from './art.js';

const firstName = (n) => (n || '').trim().split(/\s+/)[0] || '';
const seen = (k) => { const s = sessionStorage.getItem('v2.seen.' + k); sessionStorage.setItem('v2.seen.' + k, '1'); return !!s; };

export async function render(root, { isCurrent }) {
  const still = seen('home') ? 'still' : '';   // illustrations animate on the first visit of the session only
  root.innerHTML = html`
    <section class="v2-hello"><div class="hello-row"><a class="avatar-link" href="#/me" aria-label="החשבון שלי">${avatarArt()}</a><span class="hello-bld ${still}">${buildingArt()}</span></div><h1>${greeting()}, ${firstName(state.membership.display_name)}</h1><p class="v2-bld">${state.building.name}</p></section>
    <section class="park-card none loading ${still}" aria-labelledby="parkCount">
      <div class="park-top"><p class="park-count" id="parkCount" aria-live="polite"><span class="skel skel-num"></span><span class="skel skel-line"></span><span class="sr-only">בודקים אילו חניות פנויות…</span></p><span class="park-art"><span class="pa-wait">${neutralParkingArt('still')}</span></span></div>
      <div id="parkActions"><span class="skel skel-btn"></span><span class="skel skel-btn"></span></div>
      <div id="parkMine"></div>
    </section>
    <nav class="tiles ${still}" aria-label="שירותים בבניין">
      <a class="tile help" href="#/s/help"><span class="tile-text"><span>עזרה בין שכנים</span><small>מבקשים ומשאילים</small></span><span class="tile-art">${helpArt()}</span></a>
      <a class="tile give" href="#/s/give"><span class="tile-text"><span>מסירה ומכירה</span><small>חפצים שמחכים לבית חדש</small></span><span class="tile-art">${giveArt()}</span></a>
      <a class="tile news" href="#/s/news"><span class="tile-text"><span>הודעות הבניין</span><small>מהוועד ומהשכנים</small></span><span class="tile-art">${newsArt()}</span></a>
    </nav>
    <div id="notice"></div>
    <div id="pvNotice"></div>`.s;
  privacyNotice(root.querySelector('#pvNotice'), isCurrent);

  let offers = [], pinned = [];
  const load = async () => { [offers, pinned] = await Promise.all([api.listParking(), api.listPosts({ pinnedOnly: true, limit: 1 }).catch(() => [])]); };
  const loadParking = async () => { offers = await api.listParking(); };
  // the parking count is never guessed or shown from an old copy: until the server answers, the card says it
  // is checking (skeleton, neutral picture, no actions); if it fails, it says so and offers to try again.
  const failed = () => {
    const card = root.querySelector('.park-card');
    card.classList.remove('loading'); card.classList.add('failed');
    root.querySelector('#parkCount').innerHTML = html`לא הצלחנו לבדוק את החניות<br><small>בדקו את החיבור לאינטרנט ונסו שוב</small>`.s;
    root.querySelector('#parkActions').innerHTML = html`<button class="btn big white" id="parkRetry" type="button">לנסות שוב</button>`.s;
    root.querySelector('#parkRetry').onclick = async () => {
      card.classList.remove('failed'); card.classList.add('loading');
      root.querySelector('#parkActions').innerHTML = html`<span class="skel skel-btn"></span><span class="skel skel-btn"></span>`.s;
      try { await load(); if (isCurrent()) draw(); } catch { if (isCurrent()) failed(); }
    };
  };
  let firstOk = true;
  try { await load(); } catch (e) { console.error(e); firstOk = false; }
  if (!isCurrent()) return;
  if (!firstOk) failed();   // draw() below still gets defined → "try again" and live changes can recover

  const draw = () => {
    const now = new Date();
    const live = offers.filter((o) => new Date(o.ends_at) > now);
    const freeNow = live.filter((o) => o.status === 'available' && o.owner_id !== me() && new Date(o.starts_at) <= now);
    const freeLater = live.filter((o) => o.status === 'available' && o.owner_id !== me() && new Date(o.starts_at) > now);
    const n = freeNow.length;
    root.querySelector('#parkCount').innerHTML = (n === 0
      ? html`אין כרגע חניות פנויות${freeLater.length ? html`<br><small>${freeLater.length === 1 ? 'חניה אחת תתפנה בהמשך' : `${freeLater.length} חניות יתפנו בהמשך`}</small>` : ''}`
      : n === 1 ? html`<b>1</b> חניה פנויה עכשיו` : html`<b>${n}</b> חניות פנויות עכשיו`).s;
    // only the picture that matches the real answer is fetched (the other one only if the answer changes)
    const pa = root.querySelector('.park-art'), want = n === 0 ? 'pa-no' : 'pa-yes';
    if (pa && !pa.querySelector('.' + want)) pa.insertAdjacentHTML('beforeend', html`<span class="${want}">${n === 0 ? findArt() : parkingArt()}</span>`.s);
    root.querySelector('.park-card').classList.toggle('none', n === 0);
    root.querySelector('.park-card').classList.remove('loading', 'failed');
    if (performance.now() - (window.__routeAt || 0) > 1200) root.querySelector('.park-art')?.classList.add('still');   // the answer came late: no entrance after the screen is in use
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
  if (firstOk) draw();

  let busy = false;
  const sync = async (only) => { if (busy) return; busy = true; try { await (only === 'parking' ? loadParking() : load()); if (isCurrent()) draw(); } catch { /* keep the last real answer; the next change retries */ } finally { busy = false; } };
  const f = `building_id=eq.${state.building.id}`;
  watch('parking_offers', f, () => sync(), '*', () => sync('parking')); watchDeletes('parking_offers', () => sync());   // on subscribe: only re-check parking (closes the gap, no duplicate posts request)
  watch('posts', f, sync, '*'); watchDeletes('posts', sync);
  onResume(() => sync());
  const tick = setInterval(() => (isCurrent() ? draw() : clearInterval(tick)), 60000);   // countdown, once a minute
}

// One-time notice about the privacy policy for residents who have not accepted it yet. Never blocks anything;
// "אחר כך" only hides it on this phone (it does NOT count as consent). Shown below everything else on the screen.
async function privacyNotice(box, isCurrent) {
  const { seenKey } = await import('./legal.js'); const SEEN_KEY = seenKey(state.user.id);
  const [{ VERSION: PV }, { VERSION: TV }] = await Promise.all([import('./privacy-text.js'), import('./terms-text.js')]);
  try { if (localStorage.getItem(SEEN_KEY)) return; } catch { return; }
  const st = await api.legalConsent(PV, TV);                                       // null = server not ready
  if (!st || (st.privacy && st.terms) || !isCurrent()) return;
  box.innerHTML = html`<section class="pv-notice" aria-labelledby="pvNoticeT">
    <p id="pvNoticeT"><b>פרסמנו תנאי שימוש ומדיניות פרטיות</b><br>מה נשמר, מי רואה מה, ומה האחריות של כל אחד.</p>
    <div class="pv-notice-btns"><a class="btn primary" href="#/terms">לקריאה ואישור</a><button class="btn ghost" type="button" id="pvLater">אחר כך</button></div></section>`.s;
  box.querySelector('#pvLater').onclick = () => { try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* ignore */ } box.innerHTML = ''; };
}
