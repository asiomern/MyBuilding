// V2 service browse (#/s/help, #/s/give, #/s/news): ONE listing / request / announcement per screen,
// same browser component as parking. Newest first; announcements: pinned first, then newest.
import { html, friendlyError, timeAgo } from '../lib/format.js';
import { ddmm } from '../lib/time.js';
import { icon, toast, confirmDialog, gallery, hydrateImages } from '../ui.js';
import { state, me, memberName, memberApt, isManager } from '../state.js';
import * as api from '../api.js';
import { watch, watchDeletes, onResume } from '../realtime.js';
import { helpArt, giveArt, newsArt, arrowLeft, arrowRight } from './art.js';
import { mountBrowser } from './browse.js';

export const SERVICES = {
  help: { title: 'עזרה בין שכנים', kinds: ['help', 'lend'], art: helpArt, noun: 'בקשה', plural: 'בקשות', cls: 'help',
    next: 'לבקשה הבאה', prev: 'לבקשה הקודמת', add: 'לבקש עזרה', empty: 'אין כרגע בקשות עזרה' },
  give: { title: 'מסירה ומכירה', kinds: ['give'], art: giveArt, noun: 'פריט', plural: 'פריטים', cls: 'give',
    next: 'לפריט הבא', prev: 'לפריט הקודם', add: 'למסור או למכור', empty: 'אין כרגע פריטים' },
  news: { title: 'הודעות הבניין', kinds: ['announcement', 'general'], art: newsArt, noun: 'הודעה', plural: 'הודעות', cls: 'news',
    next: 'להודעה הבאה', prev: 'להודעה הקודמת', add: 'לפרסם הודעה', empty: 'אין עדיין הודעות' },
};
const OPEN = ['open', 'available', 'lent'];
const who = (uid) => `${memberName(uid)}${memberApt(uid) ? `, דירה ${memberApt(uid)}` : ''}`;
export const priceText = (p) => (p == null || Number(p) === 0 ? 'בחינם' : `${Number(p).toLocaleString('he-IL')} ₪`);

export function sortPosts(service, rows) {
  const s = SERVICES[service];
  const list = rows.filter((p) => s.kinds.includes(p.kind) && (service === 'news' || OPEN.includes(p.status)));
  return list.sort((a, b) => (service === 'news' ? (b.pinned - a.pinned) : 0) || (new Date(b.created_at) - new Date(a.created_at)));
}

export async function render(root, { params, query, isCurrent }) {
  const key = params.service, s = SERVICES[key];
  if (!s) return location.replace('#/home');
  root.innerHTML = html`<div id="sv" class="svc ${s.cls}">
    <div class="v2-head"><a class="back-btn" href="#/home">${arrowRight()} בית</a><h1>${s.title}</h1></div>
    <div id="brz"></div>
    ${key !== 'news' || true ? html`<a class="btn big soft svc-add" href="#/s/${key}/new">${icon('plus')} ${s.add}</a>` : ''}</div>`.s;
  const box = root.querySelector('#brz');

  let rows = await api.listPosts({ limit: 100 });
  if (!isCurrent()) return;
  const list = () => sortPosts(key, rows);

  const item = (p, { gone }) => {
    const mine = p.author_id === me();
    const official = p.kind === 'announcement';
    return html`
      ${p.image_paths?.length ? gallery(p.image_paths.slice(0, 1), 'brz-img') : html`<div class="brz-art">${s.art()}</div>`}
      ${official ? html`<p class="official">${icon('shield')} הודעה רשמית מהוועד</p>` : ''}
      ${p.pinned && !official ? html`<p class="official soft">${icon('megaphone')} הודעה נעוצה</p>` : ''}
      ${key === 'help' ? html`<p class="kind-chip">${p.kind === 'lend' ? 'השאלת חפץ' : 'בקשת עזרה'}</p>` : ''}
      ${key === 'give' ? html`<p class="price-tag ${Number(p.price) ? 'sale' : 'free'}">${Number(p.price) ? 'למכירה · ' + priceText(p.price) : 'למסירה · בחינם'}</p>` : ''}
      <h2 class="brz-title">${p.title}</h2>
      ${p.body ? html`<div class="brz-body">${p.body}</div>` : ''}
      <p class="brz-meta">${icon('user')} ${who(p.author_id)} · ${ddmm(p.created_at)} (${timeAgo(p.created_at)})</p>
      ${gone ? html`<div class="gone-box" role="alert">${key === 'news' ? 'ההודעה הוסרה.' : 'הפריט הזה כבר לא זמין.'}</div>`
        : mine ? (key === 'news' ? '' : html`<button class="btn big soft" data-close="${p.id}">${icon('check')} ${key === 'give' ? 'נמסר / נמכר, להוריד' : 'קיבלתי עזרה, לסגור'}</button>`)
        : key === 'news' ? html`<a class="btn big soft" href="#/post/${p.id}">${icon('chat')} תגובות</a>`
        : html`<a class="btn big primary" href="#/messages/${p.author_id}">${key === 'give' ? 'אני רוצה את זה' : 'אני יכול/ה לעזור'} ${arrowLeft()}</a>`}
      ${isManager() && !mine && key !== 'news' && !gone ? html`<button class="link-btn" data-close="${p.id}">הסרה (ועד)</button>` : ''}`;
  };

  const b = mountBrowser(box, {
    items: list(), noun: s.noun, plural: s.plural, startId: query.id,
    nextLabel: s.next, prevLabel: s.prev, item,
    isActionable: (p) => key === 'news' || OPEN.includes(p.status),
    empty: () => html`<div class="empty-art">${s.art()}<p>${s.empty}</p></div>`,
    onDraw: (el) => {
      hydrateImages(el);
      el.querySelector('[data-close]')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        if (!(await confirmDialog(key === 'give' ? 'להוריד את הפריט מהרשימה?' : 'לסגור את הבקשה?', 'כן'))) return;
        btn.disabled = true;
        try { await api.updatePost(btn.dataset.close, { status: 'closed' }); toast('עודכן, תודה!', 'success'); await sync(); }
        catch (ex) { toast(friendlyError(ex), 'error'); btn.disabled = false; }
      });
    },
  });

  let busy = false;
  async function sync() {
    if (busy || !root.querySelector('#sv')) return; busy = true;
    try { rows = await api.listPosts({ limit: 100 }); if (isCurrent() && root.querySelector('#sv')) b.update(list()); } finally { busy = false; }
  }
  watch('posts', `building_id=eq.${state.building.id}`, sync, '*'); watchDeletes('posts', sync); onResume(sync);
}
