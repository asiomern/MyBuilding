// App bootstrap + hash router + global realtime (notifications, membership changes).
// "Large text" is a per-device display preference (not shared data).
document.documentElement.classList.toggle('big-text', localStorage.getItem('mybuilding.bigText') === '1');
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
import { watchGlobal, clearViewChannels } from './realtime.js';
import { html } from './lib/format.js';
import { icon, toast } from './ui.js';

import * as authView from './views/auth.js';
import * as onboardingView from './views/onboarding.js';
import * as homeView from './views/home.js';
import * as communityView from './views/community.js';
import * as composeView from './views/compose.js';
import * as postView from './views/post.js';
import * as issuesView from './views/issues.js';
import * as issueView from './views/issue.js';
import * as notificationsView from './views/notifications.js';
import * as profileView from './views/profile.js';
import * as adminView from './views/admin.js';
import * as setupView from './views/setup.js';
import * as boardView from './views/board.js';
import * as parkingView from './views/parking.js';
import * as prosView from './views/pros.js';
import * as groupBuysView from './views/groupbuys.js';
import * as pollsView from './views/polls.js';
import * as calendarView from './views/calendar.js';
import * as committeeView from './views/committee.js';
import * as messagesView from './views/messages.js';
import * as searchView from './views/search.js';
import * as tourView from './views/tour.js';
import * as feedbackView from './views/feedback.js';
import * as newPasswordView from './views/newpassword.js';
import * as parkingNewView from './views/parking-new.js';
import * as howView from './views/how.js';
import * as meView from './views/me.js';
import * as parkingMineView from './views/parking-mine.js';
import * as serviceView from './views/service.js';
import * as serviceNewView from './views/service-new.js';
import * as welcomeView from './views/welcome.js';
import * as installView from './views/install.js';
import * as notifyView from './views/notify.js';
import { needsWelcome } from './views/welcome.js';
import { notifyDevice, syncPush } from './pwa.js';

const ROUTES = [
  ['/login', authView, { public: true }],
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

const main = () => document.getElementById('main');
let globalChannels = [];
let renderToken = 0;

function match(path) {
  for (const [pattern, view, opts = {}] of ROUTES) {
    const keys = []; const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
    const m = path.match(re);
    if (m) return { view, opts, params: Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

export function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

export async function route() {
  const token = ++renderToken;
  clearViewChannels();
  const [path, qs] = (location.hash.slice(1) || '/home').split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  const r = match(path);
  if (!state.user) { if (!r?.opts.public) return go('#/login'); }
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
    await r.view.render(root, { params: r.params, query, isCurrent: () => token === renderToken });
    // "?add=1" (from quick actions) opens the page's add-form directly – one tap less
    if (query.add === '1' && token === renderToken) {
      const d = root.querySelector('details.add-card'); if (d) { d.open = true; d.querySelector('input, select, textarea')?.focus(); }
    }
  } catch (e) {
    console.error(e);
    if (token === renderToken) root.innerHTML = html`<div class="card error-card">${icon('shield')}<p>לא ניתן לטעון את הדף.</p><p class="muted small">${e.message || e}</p><a class="btn" href="#/home">חזרה לבית</a></div>`.s;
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
  const [profile, memberships] = await Promise.all([api.getProfile(), api.myMemberships()]);
  state.profile = profile; state.memberships = memberships;
  state.onboardedV2 = await api.isOnboardedV2().catch(() => null);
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
  globalChannels.push(watchGlobal('g-mine', 'memberships', `user_id=eq.${state.user.id}`, onMine, () => onMine(null)));
  globalChannels.push(watchGlobal('g-msgs', 'messages', `recipient_id=eq.${state.user.id}`, async (p) => {
    if (p.eventType === 'INSERT' && !location.hash.includes(p.new.sender_id)) {
      const from = state.members.get(p.new.sender_id)?.display_name || 'שכן/ה';
      toast(`הודעה מ${from}: ${p.new.body.slice(0, 60)}`); notifyDevice(`הודעה מ${from}`, `#/messages/${p.new.sender_id}`, '', 'message');
    }
    refreshUnreadMessages();
  }));
  if (!pick) state.avatars = await api.avatarUrls([state.user.id]).catch(() => new Map());
  syncPush();
  state.unread = await api.unreadCount().catch(() => 0);
  state.unreadMsgs = await api.unreadMessages().catch(() => 0);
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
  state.avatars = await api.avatarUrls([...new Set([state.user.id, ...state.members.keys()])]).catch(() => state.avatars);
  const mine = list.find((m) => m.user_id === state.user.id);
  if (mine) state.membership = { ...state.membership, ...mine };
}
export async function reloadAndRoute(hash) { await loadContext(); go(hash); }

// ---------- boot ----------
async function boot() {
  if (!isConfigured) { document.body.classList.add('signed-out'); return setupView.render(main()); }
  const { data } = await sb.auth.getSession();   // also completes an email link (?code=…) if present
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
boot();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
