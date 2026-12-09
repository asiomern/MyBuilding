// Home: kept deliberately calm – greeting, 4 big actions, "what's happening" (only items that exist), latest posts.
import { html, greeting, fmtDateTime, EVENT_KINDS } from '../lib/format.js';
import { icon, empty, loading, hydrateImages } from '../ui.js';
import { state } from '../state.js';
import * as api from '../api.js';
import { watch, watchDeletes } from '../realtime.js';
import { postCard } from './components.js';
import { isStandalone, isIOS, canPrompt, promptInstall } from '../pwa.js';
import { searchBox, bindSearch } from './search.js';

const QUICK = [
  ['#/new?kind=general', 'chat', 'הודעה לשכנים'],
  ['#/new?type=issue', 'wrench', 'דיווח תקלה'],
  ['#/new?kind=help', 'heart', 'בקשת עזרה'],
  ['#/community', 'users', 'כל השירותים'],
];

export async function render(root, { isCurrent }) {
  const m = state.membership;
  root.innerHTML = html`
    <section class="hello">
      <p class="muted">${greeting()},</p>
      <h1>${m.display_name} <span class="wave" aria-hidden="true">👋</span></h1>
      <p class="muted">${state.building.name} · דירה ${m.apartment}</p>
    </section>
    ${searchBox()}
    <div id="install"></div>
    <nav class="quick" aria-label="פעולות מהירות">${QUICK.map(([href, ic, label]) => html`<a href="${href}" class="quick-btn">${icon(ic)}<span>${label}</span></a>`)}</nav>
    <section aria-labelledby="now" id="nowSec"><h2 id="now" class="sec-title">מה קורה בבניין</h2><div id="now-list" class="list">${loading()}</div></section>
    <section aria-labelledby="rec"><div class="row between"><h2 id="rec" class="sec-title">פרסומים אחרונים</h2><a href="#/board" class="link">לכל הלוח</a></div><div id="recent" class="list"></div></section>`.s;
  bindSearch(root);
  drawInstall(root.querySelector('#install'));
  document.addEventListener('pwa-installable', () => isCurrent() && drawInstall(root.querySelector('#install')), { once: true });

  const load = () => Promise.all([
    api.listPosts({ pinnedOnly: true, limit: 3 }), api.listPosts({ limit: 5 }), api.listIssues(),
    api.list('events', { order: ['starts_at', true], limit: 50 }).catch(() => []),
    api.list('polls', { limit: 30 }).catch(() => []),
    api.list('parking_offers', { order: ['starts_at', true] }).catch(() => []),
  ]);
  let data = await load();
  if (!isCurrent()) return;

  const draw = () => {
    const [important, recent, issues, events, polls, parking] = data, now = Date.now();
    const openIssues = issues.filter((i) => i.status !== 'done');
    const upcoming = events.filter((e) => new Date(e.ends_at || e.starts_at) >= now).slice(0, 2);
    const openPolls = polls.filter((p) => new Date(p.ends_at) > now);
    const freeParking = parking.filter((p) => p.status === 'available' && new Date(p.ends_at) > now);
    const tiles = [
      ...important.map((p) => html`<a class="card now-item important" href="#/post/${p.id}">${icon('megaphone')}<span><b>${p.title}</b><small>${p.kind === 'announcement' ? 'הודעת ועד' : 'הודעה נעוצה'}</small></span></a>`),
      ...upcoming.map((e) => html`<a class="card now-item" href="#/calendar">${icon(e.kind === 'outage' ? 'wrench' : 'calendar')}<span><b>${e.title}</b><small>${EVENT_KINDS[e.kind]} · ${fmtDateTime(e.starts_at)}</small></span></a>`),
      openPolls.length ? html`<a class="card now-item" href="#/polls">${icon('poll')}<span><b>${openPolls.length === 1 ? openPolls[0].question : `${openPolls.length} סקרים פתוחים`}</b><small>לחצו כדי להצביע</small></span></a>` : '',
      openIssues.length ? html`<a class="card now-item" href="#/issues">${icon('wrench')}<span><b>${openIssues.length} תקלות פתוחות</b><small>${openIssues.filter((i) => i.status === 'in_progress').length} בטיפול</small></span></a>` : '',
      freeParking.length ? html`<a class="card now-item" href="#/parking">${icon('car')}<span><b>${freeParking.length} חניות פנויות</b><small>שיתוף חניות</small></span></a>` : '',
    ].filter(Boolean);
    root.querySelector('#now-list').innerHTML = (tiles.length ? html`${tiles}` : html`<p class="muted pad">הכול שקט בבניין 🙂</p>`).s;
    const rec = root.querySelector('#recent');
    rec.innerHTML = (recent.length ? html`${recent.map((p) => postCard(p, { compact: true }))}`
      : empty('chat', 'עדיין אין פרסומים בבניין. היו הראשונים!', html`<a class="btn primary" href="#/new">פרסום ראשון</a>`)).s;
    hydrateImages(rec);
  };
  draw();

  let busy = false;
  const sync = async () => { if (busy) return; busy = true; try { data = await load(); if (isCurrent()) draw(); } finally { busy = false; } };
  const f = `building_id=eq.${state.building.id}`;
  for (const t of ['posts', 'issues', 'events', 'polls', 'parking_offers']) { watch(t, f, sync, '*', t === 'posts' ? sync : null); watchDeletes(t, sync); }
}

function drawInstall(el) {
  if (!el || isStandalone() || localStorage.getItem('mybuilding.installHint') === 'off') { if (el) el.innerHTML = ''; return; }
  const ios = isIOS();
  if (!ios && !canPrompt()) { el.innerHTML = ''; return; }
  el.innerHTML = html`<div class="card install-card">
    <img src="assets/icon-192.png" alt="" width="48" height="48">
    <div class="grow"><b>התקנת האפליקציה בטלפון</b>
      <p class="small">${ios ? html`לחצו על כפתור השיתוף <b>⎋</b> בתחתית המסך ואז על <b>"הוספה למסך הבית"</b>.` : 'פתיחה בלחיצה אחת ממסך הבית, כמו כל אפליקציה.'}</p></div>
    <div class="col gap-s">${!ios ? html`<button class="btn primary sm" id="installBtn">התקנה</button>` : ''}
      <button class="btn ghost sm" id="installNo">לא עכשיו</button></div></div>`.s;
  el.querySelector('#installBtn')?.addEventListener('click', async () => { if (await promptInstall()) el.innerHTML = ''; });
  el.querySelector('#installNo').onclick = () => { localStorage.setItem('mybuilding.installHint', 'off'); el.innerHTML = ''; };
}
