import { html, ISSUE_STATUS } from '../lib/format.js';
import { icon, empty, loading } from '../ui.js';
import { state } from '../state.js';
import * as api from '../api.js';
import { watch, watchDeletes } from '../realtime.js';
import { issueCard, applyChange } from './components.js';

export async function render(root, { query, isCurrent }) {
  const status = ISSUE_STATUS[query.status] ? query.status : '';
  root.innerHTML = html`
    <a class="back" href="#/community">${icon('back')} קהילה</a>
    <div class="row between"><h1 class="page-title">תקלות בבניין</h1>
      <a class="btn primary sm" href="#/new?type=issue">${icon('plus')} דיווח</a></div>
    <nav class="filters" aria-label="סינון לפי סטטוס">
      <a href="#/issues" class="filter ${!status ? 'on' : ''}">הכול</a>
      ${Object.entries(ISSUE_STATUS).map(([k, v]) => html`<a href="#/issues?status=${k}" class="filter ${status === k ? 'on' : ''}">${v}</a>`)}
    </nav><div id="list" class="list">${loading()}</div>`.s;
  let rows = await api.listIssues({ status });
  if (!isCurrent()) return;
  const draw = () => {
    root.querySelector('#list').innerHTML = (rows.length ? html`${rows.map(issueCard)}`
      : empty('check', status ? 'אין תקלות בסטטוס זה' : 'אין תקלות מדווחות. איזה כיף!')).s;
  };
  draw();
  watch('issues', `building_id=eq.${state.building.id}`, (p) => { rows = applyChange(rows, p, (n) => !status || n.status === status); draw(); },
    '*', async () => { rows = await api.listIssues({ status }).catch(() => rows); if (isCurrent()) draw(); });
  watchDeletes('issues', (p) => { rows = applyChange(rows, p); draw(); });
}
