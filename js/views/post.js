import { html, timeAgo, fmtDate, friendlyError, REQUEST_STATUS, categoryLabel, closedLabel, validate } from '../lib/format.js';
import { icon, toast, confirmDialog, gallery, hydrateImages, loading, formData, avatar } from '../ui.js';
import { state, me, isManager, memberName, memberApt } from '../state.js';
import * as api from '../api.js';
import { watch, watchDeletes } from '../realtime.js';
import { kindChip, postStatusChip, byline } from './components.js';
import { mountComments } from './comments.js';
import { go } from '../app.js';

const REQ_TEXT = {
  lend: { btn: 'בקשה לשאול', title: 'בקשות השאלה', msg: 'הודעה לבעלים (לא חובה)', dates: true },
  help: { btn: 'אני יכול/ה לעזור', title: 'הצעות עזרה', msg: 'איך תוכלו לעזור?', dates: false },
  give: { btn: 'אני מעוניין/ת', title: 'מתעניינים', msg: 'הודעה למפרסם (לא חובה)', dates: false },
  lost_found: { btn: 'זה שלי / ראיתי אותו', title: 'פניות', msg: 'פרטים', dates: false },
};

export async function render(root, { params, isCurrent }) {
  root.innerHTML = loading().s;
  let post = await api.getPost(params.id);
  if (!isCurrent()) return;
  if (!post) { root.innerHTML = html`<div class="card empty"><p>הפרסום לא נמצא או נמחק.</p><a class="btn" href="#/s/news">להודעות הבניין</a></div>`.s; return; }
  let requests = REQ_TEXT[post.kind] ? await api.listRequests(post.id).catch(() => []) : [];

  const owner = () => post.author_id === me();
  const canEdit = () => owner() || isManager() || post.is_shared;
  const canDelete = () => owner() || isManager();

  const draw = () => {
    const rt = REQ_TEXT[post.kind];
    const mine = requests.filter((r) => r.requester_id === me());
    const openMine = mine.find((r) => ['pending', 'approved'].includes(r.status));
    const cat = categoryLabel(post.kind, post.category);
    const keepComments = root.querySelector('#comments');
    root.innerHTML = html`<article class="narrow">
      <a class="back" href="#/s/news?id=${post.id}">${icon('back')} חזרה להודעה</a>
      <div class="card post-full">
        <div class="row between wrap gap-s">
          <div class="row gap-s wrap">${kindChip(post.kind)}${cat ? html`<span class="chip c-gray">${cat}</span>` : ''}${postStatusChip(post)}
            ${post.pinned ? html`<span class="chip c-amber">${icon('pin')}נעוץ</span>` : ''}${post.is_shared ? html`<span class="chip c-teal">שיתופי</span>` : ''}</div>
          <div class="row gap-s">
            ${canEdit() ? html`<a class="icon-btn" href="#/edit/${post.id}" aria-label="עריכה" title="עריכה">${icon('edit')}</a>` : ''}
            ${canDelete() ? html`<button class="icon-btn" id="delBtn" aria-label="מחיקה" title="מחיקה">${icon('trash')}</button>` : ''}
          </div>
        </div>
        <h1>${post.title}</h1>
        ${post.price != null && post.kind === 'give' ? html`<p class="price big">₪${Number(post.price).toLocaleString('he-IL')}</p>`
          : post.kind === 'give' && post.category !== 'sale' ? html`<p class="price big">בחינם</p>` : ''}
        ${post.body ? html`<p class="body">${post.body}</p>` : ''}
        ${gallery(post.image_paths, 'full')}
        ${byline(post.author_id, post.created_at,
          post.updated_by && post.updated_at > post.created_at ? html`<br><small class="muted">נערך ${timeAgo(post.updated_at)} ע"י ${memberName(post.updated_by)}${post.is_shared ? html` · <button class="link" id="histBtn">${icon('history')} היסטוריה</button>` : ''}</small>` : '')}
        <div class="actions row wrap gap-s">
          ${isManager() ? html`<button class="btn ghost sm" id="pinBtn">${icon('pin')} ${post.pinned ? 'ביטול נעיצה' : 'נעיצה'}</button>` : ''}
          ${owner() && ['give', 'help', 'lost_found', 'general'].includes(post.kind) ? html`<button class="btn ghost sm" id="closeBtn">${icon('check')} ${post.status === 'closed' ? 'פתיחה מחדש' : 'סימון כ' + closedLabel(post.kind, post.category)}</button>` : ''}
        </div>
        <div id="history"></div>
      </div>

      ${rt && !owner() && post.status !== 'closed' ? html`<div class="card">
        ${openMine ? html`<p>${icon('clock')} הבקשה שלך: <b>${REQUEST_STATUS[openMine.status]}</b>
            ${openMine.from_date ? html` · ${fmtDate(openMine.from_date)}–${fmtDate(openMine.to_date)}` : ''}</p>
            ${openMine.status === 'pending' ? html`<button class="btn ghost sm" data-req="${openMine.id}" data-st="cancelled">ביטול הבקשה</button>` : ''}`
        : html`<form id="reqForm" novalidate><h2 class="sec-title">${rt.btn}</h2>
            ${rt.dates ? html`<div class="grid2"><label class="field"><span>מתאריך</span><input type="date" name="from_date" required min="${new Date().toISOString().slice(0, 10)}"></label>
              <label class="field"><span>עד תאריך</span><input type="date" name="to_date" required></label></div>` : ''}
            <label class="field"><span>${rt.msg}</span><textarea name="message" rows="2" maxlength="1000"></textarea></label>
            ${post.kind === 'lend' && post.status === 'lent' ? html`<p class="muted small">החפץ מושאל כרגע – אפשר לבקש למועד מאוחר יותר.</p>` : ''}
            <p class="form-error" role="alert"></p>
            <button class="btn primary">${rt.btn}</button></form>`}
      </div>` : ''}

      ${rt && (owner() || isManager()) ? html`<div class="card"><h2 class="sec-title">${rt.title} (${requests.filter((r) => r.status !== 'cancelled').length})</h2>
        ${requests.filter((r) => r.status !== 'cancelled').length ? html`<ul class="req-list">${requests.filter((r) => r.status !== 'cancelled').map((r) => html`<li>
          ${avatar(memberName(r.requester_id), r.requester_id, 'sm')}
          <div class="grow"><b>${memberName(r.requester_id)}</b> <span class="muted small">דירה ${memberApt(r.requester_id)} · ${timeAgo(r.created_at)}</span>
            ${r.from_date ? html`<div class="small">${icon('clock')} ${fmtDate(r.from_date)} – ${fmtDate(r.to_date)}</div>` : ''}
            ${r.message ? html`<p class="small">${r.message}</p>` : ''}
            <span class="chip rq-${r.status}">${REQUEST_STATUS[r.status]}</span></div>
          <div class="col gap-s">
            ${r.status === 'pending' ? html`<button class="btn primary sm" data-req="${r.id}" data-st="approved">אישור</button>
              <button class="btn ghost sm" data-req="${r.id}" data-st="declined">דחייה</button>` : ''}
            ${r.status === 'approved' && post.kind === 'lend' ? html`<button class="btn ghost sm" data-req="${r.id}" data-st="returned">הוחזר</button>` : ''}
          </div></li>`)}</ul>` : html`<p class="muted small">אין עדיין בקשות</p>`}
      </div>` : ''}

      <section class="card" id="comments"></section>
    </article>`.s;
    if (keepComments) root.querySelector('#comments').replaceWith(keepComments);
    hydrateImages(root);
    bind();
  };

  function bind() {
    root.querySelector('#delBtn')?.addEventListener('click', async () => {
      if (!(await confirmDialog('למחוק את הפרסום? לא ניתן לבטל פעולה זו.', 'מחיקה', true))) return;
      try { await api.deletePost(post.id); await api.removeImages(post.image_paths).catch(() => {}); toast('הפרסום נמחק'); go('#/s/news'); }
      catch (e) { toast(friendlyError(e), 'error'); }
    });
    root.querySelector('#pinBtn')?.addEventListener('click', () => update({ pinned: !post.pinned }));
    root.querySelector('#closeBtn')?.addEventListener('click', () => update({ status: post.status === 'closed' ? 'open' : 'closed' }));
    root.querySelector('#histBtn')?.addEventListener('click', showHistory);
    root.querySelectorAll('[data-req]').forEach((b) => b.onclick = async () => {
      b.disabled = true;
      try { const r = await api.setRequestStatus(b.dataset.req, b.dataset.st); requests = requests.map((x) => x.id === r.id ? r : x); post = await api.getPost(post.id) || post; draw(); }
      catch (e) { toast(friendlyError(e), 'error'); b.disabled = false; }
    });
    const rf = root.querySelector('#reqForm');
    if (rf) rf.onsubmit = async (e) => {
      e.preventDefault();
      const v = formData(rf), err = rf.querySelector('.form-error');
      const { values, error } = validate(v, { message: { label: 'הודעה', max: 1000 } });
      if (error) { err.textContent = error; return; }
      if (REQ_TEXT[post.kind].dates) {
        if (!v.from_date || !v.to_date) { err.textContent = 'יש לבחור תאריכים'; return; }
        if (v.to_date < v.from_date) { err.textContent = 'תאריך ההחזרה לפני תאריך ההתחלה'; return; }
      }
      try {
        const r = await api.createRequest(post.id, { message: values.message || '', from_date: v.from_date || null, to_date: v.to_date || null });
        requests = [r, ...requests]; toast('הבקשה נשלחה', 'success'); draw();
      } catch (ex) { err.textContent = friendlyError(ex); }
    };
  }

  async function update(patch) {
    try { post = await api.updatePost(post.id, patch); draw(); } catch (e) { toast(friendlyError(e), 'error'); }
  }

  async function showHistory() {
    const el = root.querySelector('#history');
    try {
      const rows = await api.history('posts', post.id);
      el.innerHTML = html`<ol class="history">${rows.map((h) => {
        const changed = h.old_data && h.new_data ? ['title', 'body', 'status', 'pinned', 'price', 'category']
          .filter((k) => JSON.stringify(h.old_data[k]) !== JSON.stringify(h.new_data[k])) : [];
        return html`<li><b>${memberName(h.actor_id)}</b> ${h.action === 'insert' ? 'יצר/ה' : h.action === 'delete' ? 'מחק/ה' : 'עדכן/ה'}
          ${changed.length ? html`<span class="muted">(${changed.map((k) => ({ title: 'כותרת', body: 'תוכן', status: 'סטטוס', pinned: 'נעיצה', price: 'מחיר', category: 'קטגוריה' }[k])).join(', ')})</span>` : ''}
          <time class="muted small">${timeAgo(h.created_at)}</time></li>`;
      })}</ol>`.s;
    } catch (e) { toast(friendlyError(e), 'error'); }
  }

  draw();
  // live updates of the post itself and of its requests (re-sync once each channel is live)
  watch('posts', `id=eq.${post.id}`, (p) => { if (p.eventType === 'UPDATE') { post = p.new; draw(); } }, '*',
    async () => { const fresh = await api.getPost(post.id).catch(() => null); if (fresh && isCurrent()) { post = fresh; draw(); } });
  await mountComments(root.querySelector('#comments'), 'post_id', post.id);
  watchDeletes('posts', (p) => { if (p.old?.id === post.id) { toast('הפרסום נמחק'); go('#/s/news'); } });
  const syncRequests = async () => { requests = await api.listRequests(post.id).catch(() => requests); if (isCurrent()) draw(); };
  watch('post_requests', `post_id=eq.${post.id}`, syncRequests, '*', REQ_TEXT[post.kind] ? syncRequests : null);
}
