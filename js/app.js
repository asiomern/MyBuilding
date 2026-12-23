// App bootstrap + hash router + global realtime (notifications, membership changes).
// "Large text" is a per-device display preference (not shared data).
document.documentElement.classList.toggle('big-text', localStorage.getItem('mybuilding.bigText') === '1');
// Every screen opens at its top (route() scrolls to 0). Android bug (v13/v14): on Back the browser then restored
// an old scroll position by itself, while the screen was still loading – clamped to a half-built page – so the
// previous screen opened part-scrolled, its heading, greeting and bell above the screen ("the top is cut off").
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
// Test / preview build: a permanent, unmistakable banner so nobody confuses it with the real app.
import { APP_ENV } from './config.js';
if (APP_ENV !== 'production') {
  document.documentElement.classList.add('env-test');
  document.addEventListener('DOMContentLoaded', () => document.body.insertAdjacentHTML('afterbegin',
    '<div class="env-banner" role="note">סביבת בדיקה · דיירים ותוכן לדוגמה בלבד</div>'));
}
import { sb, isConfigured } from './supabase.js';
import { state, isApproved, isManager, savedBuildingId, saveBuildingId } from './state.js';
import * as api from './api.js';
import { watchGlobal, clearViewChannels, runResume } from './realtime.js';
import { html } from './lib/format.js';
import { icon, toast, fillAvatars } from './ui.js';
import { watchPlaceholders } from './lib/placeholder.js';

// Screens load on demand (one small module when first opened), so the first screen is not held up by
// ~40 modules it does not need. The frozen v1 screens are never fetched unless reached.
const V = (load) => { let m; return async () => (m ||= await load()); };
const authView = V(() => import('./views/auth.js'));
const privacyView = V(() => import('./views/privacy.js'));
const termsView = V(() => import('./views/terms.js'));
const accessibilityView = V(() => import('./views/accessibility.js'));
const onboardingView = V(() => import('./views/onboarding.js'));
const homeView = V(() => import('./views/home.js'));
const communityView = V(() => import('./views/community.js'));
const composeView = V(() => import('./views/compose.js'));
const postView = V(() => import('./views/post.js'));
const issuesView = V(() => import('./views/issues.js'));
const issueView = V(() => import('./views/issue.js'));
const notificationsView = V(() => import('./views/notifications.js'));
const profileView = V(() => import('./views/profile.js'));
const adminView = V(() => import('./views/admin.js'));
const setupView = V(() => import('./views/setup.js'));
const boardView = V(() => import('./views/board.js'));
const parkingView = V(() => import('./views/parking.js'));
const prosView = V(() => import('./views/pros.js'));
const groupBuysView = V(() => import('./views/groupbuys.js'));
const pollsView = V(() => import('./views/polls.js'));
const calendarView = V(() => import('./views/calendar.js'));
const committeeView = V(() => import('./views/committee.js'));
const messagesView = V(() => import('./views/messages.js'));
const searchView = V(() => import('./views/search.js'));
const tourView = V(() => import('./views/tour.js'));
const feedbackView = V(() => import('./views/feedback.js'));
const newPasswordView = V(() => import('./views/newpassword.js'));
const parkingNewView = V(() => import('./views/parking-new.js'));
const howView = V(() => import('./views/how.js'));
const meView = V(() => import('./views/me.js'));
const parkingMineView = V(() => import('./views/parking-mine.js'));
const serviceView = V(() => import('./views/service.js'));
const serviceNewView = V(() => import('./views/service-new.js'));
const welcomeView = V(() => import('./views/welcome.js'));
const installView = V(() => import('./views/install.js'));
const notifyView = V(() => import('./views/notify.js'));
import { needsWelcome } from './views/welcome.js';
import { notifyDevice, syncPush } from './pwa.js';

const ROUTES = [
  ['/login', authView, { public: true }],
  ['/privacy', privacyView, { public: true, open: true }],   // the legal documents: readable signed in or not
  ['/terms', termsView, { public: true, open: true }], ['/accessibility', accessibilityView, { public: true, open: true }],
  ['/onboarding', onboardingView, { noBuilding: true }],
  ['/home', homeView], ['/community', communityView], ['/board', boardView],
  ['/parking', parkingView], ['/parking/new', parkingNewView], ['/parking/mine', parkingMineView],
  ['/s/:service', serviceView], ['/s/:service/new', serviceNewView], ['/welcome', welcomeView], ['/install', installView], ['/notify', notifyView], ['/how', howView], ['/me', meView], ['/pros', prosView], ['/group-buys', groupBuysView], ['/polls', pollsView],
  ['/calendar', calendarView], ['/committee', committeeView], ['/messages', messagesView], ['/messages/:uid', messagesView],
  ['/new', composeView], ['/edit/:id', composeView],
  ['/post/:id', postView],
  ['/issues', issuesView], ['/issue/:id', issueView],
  ['/notifications', notificationsView], ['/profile', profileView, { noBuilding: true }],
  ['/admin', adminView, { manager: true }],
  ['/search', searchView], ['/tour', tourView], ['/feedback', feedbackView, { noBuilding: true }], ['/new-password', newPasswordView, { noBuilding: true }],
];

// V2: screens of the frozen v1 features stay in the code (and their data on the server) but are out of the
// app's navigation. Any way into them – an old bookmark, an old notification / push link, history, a typed
// address – lands on the live V2 screen instead. Remove an entry here to bring a screen back.
export const RETIRED = {
  '/community': '#/home', '/search': '#/home', '/new': '#/home', '/pros': '#/home', '/group-buys': '#/home',
  '/polls': '#/home', '/calendar': '#/home', '/committee': '#/home', '/board': '#/s/news', '/issues': '#/s/news',
  '/tour': '#/welcome?step=0',
};

const main = () => document.getElementById('main');
if (document.getElementById('main')) watchPlaceholders(document.getElementById('main'));   // hints that do not fit their field
let globalChannels = [];
let renderToken = 0;
let swUpdated = false;

function match(path) {
  for (const [pattern, view, opts = {}] of ROUTES) {
    const keys = []; const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
    const m = path.match(re);
    if (m) return { view, opts, params: Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

// the start screen (index.html) leaves as soon as the first real screen is drawn – never later, never earlier
function bootDone() {
  const b = document.getElementById('boot');
  if (!b || b.classList.contains('out')) return;
  b.classList.add('out'); setTimeout(() => b.remove(), 260);
}

// When the first screen is done and the phone is idle: fetch (→ service-worker cache) the screens a resident
// most likely opens next and their pictures. Low priority, never before the first screen, skipped on data saver.
const NEXT = ['views/parking.js', 'views/browse.js', 'views/service.js', 'views/parking-new.js', 'views/me.js', 'views/how.js', 'views/notifications.js', 'views/parking-mine.js'];
const NEXT_ART = ['scenes/parkOut/platform', 'scenes/parkOut/sign',
  'scenes/parkOut/shadow', 'scenes/parkOut/car', 'scenes/parkOut/arrow', '02-offer-parking'];
let prefetched = false;
function prefetchNext() {
  if (prefetched || navigator.connection?.saveData) return; prefetched = true;
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1200));
  idle(() => {
    for (const m of NEXT) { const l = document.createElement('link'); l.rel = 'modulepreload'; l.href = 'js/' + m; document.head.append(l); }
    const size = devicePixelRatio > 1.5 ? 800 : 480;
    if (state.user && isApproved()) parkingNewView().then((m) => m.warm?.()).catch(() => {});
    for (const a of NEXT_ART) fetch(`assets/illustrations/${a}-${size}.webp`, { priority: 'low' }).catch(() => {});
  }, { timeout: 4000 });
}

export function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

export async function route() {
  if (swUpdated) { location.reload(); return; }   // a new version took over in the background → switch on this navigation
  const token = ++renderToken;
  window.__routeAt = performance.now();   // illustrations: no late entrance animations (js/views/illus.js)
  clearViewChannels();
  const [path, qs] = (location.hash.slice(1) || '/home').split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  if (RETIRED[path] && state.user) { history.replaceState(null, '', location.pathname + location.search + RETIRED[path]); return route(); }
  const r = match(path);
  if (!state.user) { if (!r?.opts.public) return go('#/login'); }
  else if (r?.opts.open) { /* the privacy policy: open to everyone */ }
  else if (!r || r.opts.public) return go(isApproved() ? '#/home' : '#/onboarding');
  else if (!isApproved() && !r.opts.noBuilding) return go('#/onboarding');
  else if (r.opts.manager && !isManager()) return go('#/home');
  // first time in a building → short welcome tour (once; skippable)
  // first time in V2 → the welcome guide (once; skippable; does not touch the old v1 onboarding flag)
  else if (path === '/home' && isApproved() && needsWelcome()) return go('#/welcome?step=0');
  if (location.hash !== state.curPage) { state.prevPage = state.curPage; state.curPage = location.hash; }

  renderChrome(path);
  const root = main();
  root.innerHTML = ''; root.className = 'main view-' + path.split('/')[1] + (document.body.classList.contains('wizard-mode') ? '' : ' route-in');   // soft entrance (CSS; off with reduced motion)
  window.scrollTo(0, 0);
  try {
    const view = await r.view();
    if (token !== renderToken) return;
    await view.render(root, { params: r.params, query, isCurrent: () => token === renderToken });
    // "?add=1" (from quick actions) opens the page's add-form directly – one tap less
    if (token === renderToken) { bootDone(); if (path === '/home') setTimeout(prefetchNext, 1500); }
    if (query.add === '1' && token === renderToken) {
      const d = root.querySelector('details.add-card'); if (d) { d.open = true; d.querySelector('input, select, textarea')?.focus(); }
    }
  } catch (e) {
    console.error(e);
    bootDone();
    // a screen's file could not be downloaded (weak network, a site update in progress): plain words + try again
    // (reload = this screen again, fresh). Other errors keep their message.
    const load = /import|module|fetch/i.test(String(e?.message || e)) && /TypeError|SyntaxError/.test(e?.name || '');
    if (token === renderToken) root.innerHTML = html`<div class="card error-card">${icon('shield')}<p>לא ניתן לטעון את הדף.</p>${load ? html`<p class="muted small">ייתכן שהחיבור חלש. בדקו את החיבור ונסו שוב.</p><button class="btn primary" type="button" id="errRetry">לנסות שוב</button>` : html`<p class="muted small">${e.message || e}</p>`}<a class="btn" href="#/home">חזרה לבית</a></div>`.s;
    root.querySelector('#errRetry')?.addEventListener('click', () => location.reload());
  }
}

function renderChrome(path) {
  const signedIn = !!state.user, inBuilding = isApproved();
  document.body.classList.toggle('signed-out', !signedIn);
  const header = document.getElementById('topbar'), nav = document.getElementById('tabbar');
  if (!signedIn) { header.innerHTML = ''; nav.innerHTML = ''; return; }
  const wizard = path === '/parking/new' || /^\/s\/[^/]+\/new$/.test(path) || ['/welcome', '/install'].includes(path);
  document.body.classList.toggle('wizard-mode', wizard);
  // V2: no clickable title bar. The greeting and building name are part of the page (they scroll);
  // only the bell floats, fixed, safe-area aware. "בית" in the bottom bar is the way home.
  header.innerHTML = inBuilding ? html`
    <a class="bell" href="#/notifications" aria-label="התראות${state.unread ? ` (${state.unread} חדשות)` : ''}">${icon('bell')}${state.unread ? html`<b class="badge">${state.unread > 9 ? '9+' : state.unread}</b>` : ''}</a>`.s
    : html`<span class="top-title">${icon('building')}<span>MyBuilding</span></span>`.s;

  // V2: three items only. "My area" also covers profile, messages, notifications, admin.
  const area = (p) => ['/how', '/tour', '/welcome', '/install'].includes(p) ? 'how'
    : ['/me', '/profile', '/messages', '/notifications', '/notify', '/admin', '/feedback', '/parking/mine'].some((x) => p.startsWith(x)) ? 'me' : 'home';
  const cur = area(path);
  const tab = (key, href, ic, label) => html`<a href="${href}" class="tab ${cur === key ? 'active' : ''}" ${cur === key ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></a>`;
  nav.innerHTML = inBuilding ? html`
    ${tab('home', '#/home', 'home', 'בית')}
    ${tab('how', '#/how', 'chat', 'איך משתמשים?')}
    ${tab('me', '#/me', 'user', 'האזור שלי')}`.s : '';
}

// ---------- context loading ----------
export async function loadContext() {
  globalChannels.forEach((c) => sb.removeChannel(c)); globalChannels = [];
  Object.assign(state, { profile: null, memberships: [], building: null, membership: null, members: new Map(), avatars: new Map(), unread: 0, unreadMsgs: 0 });
  if (!state.user) return;
  // everything the first screen needs, in parallel (was a chain of round trips)
  const [profile, memberships, onb] = await Promise.all([api.getProfile(), api.myMemberships(), api.isOnboardedV2().catch(() => null)]);
  state.profile = profile; state.memberships = memberships; state.onboardedV2 = onb;
  const approved = memberships.filter((m) => m.status === 'approved');
  const pick = approved.find((m) => m.building_id === savedBuildingId()) || approved[0];
  if (pick) await selectBuilding(pick.building_id, false);

  // my notifications & my membership changes (e.g. approval) – live
  globalChannels.push(watchGlobal('g-notif', 'notifications', `user_id=eq.${state.user.id}`, async (p) => {
    state.unread = await api.unreadCount().catch(() => state.unread);
    if (p.eventType === 'INSERT') { toast(p.new.title); notifyDevice(p.new.title, p.new.link, '', p.new.type); }
    renderChrome((location.hash.slice(1) || '/home').split('?')[0]);
  }));
  const onMine = async (p) => {
    const before = isApproved();
    state.memberships = await api.myMemberships();
    const cur = state.memberships.find((m) => m.building_id === (state.building?.id || p?.new?.building_id) && m.status === 'approved')
      || state.memberships.find((m) => m.status === 'approved');
    if (cur) await selectBuilding(cur.building_id, false); else Object.assign(state, { building: null, membership: null });
    if (!before && isApproved()) { toast(`ההצטרפות ל"${state.building.name}" אושרה. ברוכים הבאים!`, 'success'); go('#/home'); }
    else if (before !== isApproved()) route();
  };
  // onReady re-check closes the gap between loading and the channel going live (e.g. a very quick approval)
  globalChannels.push(watchGlobal('g-mine', 'memberships', `user_id=eq.${state.user.id}`, onMine, () => { if (!isApproved()) onMine(null); }));   // gap re-check only matters while waiting for approval
  globalChannels.push(watchGlobal('g-msgs', 'messages', `recipient_id=eq.${state.user.id}`, async (p) => {
    if (p.eventType === 'INSERT' && !location.hash.includes(p.new.sender_id)) {
      const from = state.members.get(p.new.sender_id)?.display_name || 'שכן/ה';
      toast(`הודעה מ${from}: ${p.new.body.slice(0, 60)}`); notifyDevice(`הודעה מ${from}`, `#/messages/${p.new.sender_id}`, '', 'message');
    }
    refreshUnreadMessages();
  }));
  if (!pick) state.avatars = await api.avatarUrls([state.user.id]).catch(() => new Map());
  syncPush();
  // counters for the bell / "my area": not needed to draw the first screen → filled in when they arrive
  Promise.all([api.unreadCount().catch(() => 0), api.unreadMessages().catch(() => 0)]).then(([u, m]) => {
    state.unread = u; state.unreadMsgs = m;
    if (state.user) renderChrome((location.hash.slice(1) || '/home').split('?')[0]);
  });
}
export async function refreshUnreadMessages() {
  state.unreadMsgs = await api.unreadMessages().catch(() => state.unreadMsgs);
  renderChrome((location.hash.slice(1) || '/home').split('?')[0]);
}

export async function selectBuilding(id, reroute = false) {
  const m = state.memberships.find((x) => x.building_id === id && x.status === 'approved');
  if (!m) return;
  state.building = m.building; state.membership = m; saveBuildingId(id);
  await refreshMembers();
  // keep neighbours' names/roles fresh
  const old = globalChannels.find((c) => c.topic?.endsWith('g-members'));
  if (old) { sb.removeChannel(old); globalChannels = globalChannels.filter((c) => c !== old); }
  globalChannels.push(watchGlobal('g-members', 'memberships', `building_id=eq.${id}`, () => refreshMembers()));
  if (reroute) route();
}
export async function refreshMembers() {
  const list = await api.listMembers();
  state.members = new Map(list.map((m) => [m.user_id, m]));
  // profile pictures (signed URLs) arrive after the first screen; initials are shown until then
  api.avatarUrls([...new Set([state.user.id, ...state.members.keys()])]).then((a) => { state.avatars = a; fillAvatars(); }).catch(() => {});
  const mine = list.find((m) => m.user_id === state.user.id);
  if (mine) state.membership = { ...state.membership, ...mine };
}
export async function reloadAndRoute(hash) { await loadContext(); go(hash); }

// ---------- boot ----------
async function boot() {
  if (!isConfigured) { document.body.classList.add('signed-out'); await (await setupView()).render(main()); return bootDone(); }
  // no connection: say so at once (no long wait for retries, no stale data); back online → start again
  if (navigator.onLine === false) { window.bootFail?.(); window.addEventListener('online', () => location.reload(), { once: true }); return; }
  let data;
  try { ({ data } = await sb.auth.getSession()); } catch (e) { console.error(e); return window.bootFail?.(); }   // also completes an email link (?code=…) if present
  state.user = data.session?.user || null;
  // came from the "reset password" email → straight to "choose a new password"
  if (new URLSearchParams(location.search).has('reset')) {
    history.replaceState(null, '', location.pathname + (state.user ? '#/new-password' : '#/login'));
    if (!state.user) setTimeout(() => toast('הקישור לא הצליח. יש לפתוח אותו באותו טלפון שבו ביקשתם איפוס, או לבקש קישור חדש.', 'error'), 300);
  }
  try { await loadContext(); } catch (e) { console.error(e); toast('שגיאה בטעינת הנתונים: ' + e.message, 'error'); }
  // Callback must stay synchronous: awaiting Supabase calls inside it can deadlock supabase-js.
  sb.auth.onAuthStateChange((event, session) => {
    const uid = session?.user?.id || null;
    if (uid === (state.user?.id || null)) { state.user = session?.user || null; return; }
    state.user = session?.user || null;
    setTimeout(async () => { await loadContext().catch((e) => toast(e.message, 'error')); route(); }, 0);
  });
  window.addEventListener('hashchange', route);
  route();
}
// back from the background after a while: the open screen and the bell counter re-read real data (no redraw, no replayed animation)
{
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    if (!hiddenAt || Date.now() - hiddenAt < 20000 || !state.user || !isApproved()) return;
    hiddenAt = 0;
    runResume();
    Promise.all([api.unreadCount().catch(() => state.unread), api.unreadMessages().catch(() => state.unreadMsgs)]).then(([u, m]) => {
      state.unread = u; state.unreadMsgs = m; renderChrome((location.hash.slice(1) || '/home').split('?')[0]);
    });
  });
}
// iOS applies :active (the press feedback) only when the page listens to touches
document.addEventListener('touchstart', () => {}, { passive: true });
// on-screen keyboard open → the bottom bar steps aside, so it never covers the field being typed in or its button
document.addEventListener('focusin', (e) => { if (e.target.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select')) document.body.classList.add('kb-open'); });
document.addEventListener('focusout', () => setTimeout(() => { if (!document.activeElement?.matches?.('input, textarea, select')) document.body.classList.remove('kb-open'); }, 50));
boot().catch((e) => { console.error(e); window.bootFail?.(); });

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
  // a new version's service worker took over: right after start → reload now; later → on the next navigation
  // (never in the middle of typing), so old and new files are never mixed.
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;
    if (performance.now() < 6000) location.reload(); else swUpdated = true;
  });
}
