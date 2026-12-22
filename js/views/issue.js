import { html, timeAgo, ISSUE_STATUS, friendlyError } from '../lib/format.js';
import { icon, toast, confirmDialog, gallery, hydrateImages, loading } from '../ui.js';
import { me, isManager, memberName } from '../state.js';
import * as api from '../api.js';
import { watch, watchDeletes } from '../realtime.js';
import { issueStatusChip, byline } from './components.js';
import { mountComments } from './comments.js';
import { go } from '../app.js';

export async function render(root, { params, isCurrent }) {
  root.innerHTML = loading().s;
  let issue = await api.getIssue(params.id);
  if (!isCurrent()) return;
  if (!issue) { root.innerHTML = html`<div class="card empty"><p>התקלה לא נמצאה.</p><a class="btn" href="#/notifications">להתראות</a></div>`.s; return; }

  const draw = () => {
    const keep = root.querySelector('#comments');
    const steps = Object.keys(ISSUE_STATUS), cur = steps.indexOf(issue.status);
    root.innerHTML = html`<article class="narrow">
      <a class="back" href="#/notifications">${icon('back')} חזרה</a>
      <div class="card post-full">
        <div class="row between">${issueStatusChip(issue.status)}
          <div class="row gap-s">
            ${issue.reporter_id === me() || isManager() ? html`<a class="icon-btn" href="#/edit/${issue.id}?type=issue" aria-label="עריכה">${icon('edit')}</a>` : ''}
            ${isManager() ? html`<button class="icon-btn" id="delBtn" aria-label="מחיקה">${icon('trash')}</button>` : ''}
          </div></div>
        <h1>${issue.title}</h1>
        ${issue.location ? html`<p class="muted">${icon('location')} ${issue.location}</p>` : ''}
        ${issue.description ? html`<p class="body">${issue.description}</p>` : ''}
        ${gallery(issue.image_paths, 'full')}
        <ol class="progress" aria-label="מצב הטיפול">${steps.map((s, i) => html`<li class="${i <= cur ? 'done' : ''}">${ISSUE_STATUS[s]}</li>`)}</ol>
        ${byline(issue.reporter_id, issue.created_at, issue.updated_at > issue.created_at
          ? html`<br><small class="muted">עודכן ${timeAgo(issue.updated_at)} ע"י ${memberName(issue.updated_by)}</small>` : '')}
        ${isManager() ? html`<div class="field"><span>עדכון סטטוס (ועד הבית)</span><div class="seg">
          ${steps.map((s) => html`<button class="${s === issue.status ? 'on' : ''}" data-st="${s}">${ISSUE_STATUS[s]}</button>`)}</div></div>` : ''}
      </div>
      <section class="card" id="comments"></section></article>`.s;
    if (keep) root.querySelector('#comments').replaceWith(keep);
    hydrateImages(root);
    root.querySelectorAll('[data-st]').forEach((b) => b.onclick = async () => {
      if (b.dataset.st === issue.status) return;
      try { issue = await api.updateIssue(issue.id, { status: b.dataset.st }); toast('הסטטוס עודכן', 'success'); draw(); }
      catch (e) { toast(friendlyError(e), 'error'); }
    });
    root.querySelector('#delBtn')?.addEventListener('click', async () => {
      if (!(await confirmDialog('למחוק את הדיווח?', 'מחיקה', true))) return;
      try { await api.deleteIssue(issue.id); await api.removeImages(issue.image_paths).catch(() => {}); go('#/notifications'); }
      catch (e) { toast(friendlyError(e), 'error'); }
    });
  };
  draw();
  // subscribe first (in parallel with loading comments), then re-sync once the channel is live
  watch('issues', `id=eq.${issue.id}`, (p) => { if (p.eventType === 'UPDATE') { issue = p.new; draw(); } }, '*',
    async () => { const fresh = await api.getIssue(issue.id).catch(() => null); if (fresh && isCurrent()) { issue = fresh; draw(); } });
  await mountComments(root.querySelector('#comments'), 'issue_id', issue.id);
  watchDeletes('issues', (p) => { if (p.old?.id === issue.id) { toast('הדיווח נמחק'); go('#/notifications'); } });
}
