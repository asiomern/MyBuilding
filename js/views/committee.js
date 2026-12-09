// Committee (ועד הבית): official announcements, documents & protocols, decisions, tasks, income/expenses.
// Residents get a read-only view; the committee gets add forms. All permissions are enforced by RLS.
import { html, fmtDate, fmtMoney, timeAgo, DOC_CATEGORIES, friendlyError } from '../lib/format.js';
import { icon, toast, confirmDialog, empty } from '../ui.js';
import { state, memberName, isManager } from '../state.js';
import * as api from '../api.js';
import { sb, BUCKET } from '../supabase.js';
import { liveList, bindForm } from './live.js';
import { watch } from '../realtime.js';
import { pageHead, addCard } from './module-ui.js';
import { postCard } from './components.js';

const TASK_ST = { open: 'פתוח', in_progress: 'בטיפול', done: 'בוצע' };

export async function render(root, { query, isCurrent }) {
  const mgr = isManager();
  const tabs = [['announcements', 'הודעות'], ['docs', 'מסמכים'], ['decisions', 'החלטות'], ...(mgr ? [['tasks', 'משימות']] : []), ['finance', 'כספים']];
  const tab = tabs.some(([k]) => k === query.tab) ? query.tab : 'announcements';
  root.innerHTML = html`<section class="page">${pageHead('ועד הבית', 'shield')}
    <nav class="filters" aria-label="מדורים">${tabs.map(([k, l]) => html`<a class="filter ${tab === k ? 'on' : ''}" href="#/committee?tab=${k}" ${tab === k ? 'aria-current="page"' : ''}>${l}</a>`)}</nav>
    <div id="tabBody"></div></section>`.s;
  const body = root.querySelector('#tabBody'), page = root.querySelector('.page');

  if (tab === 'announcements') {
    body.innerHTML = html`${mgr ? html`<a class="btn primary block" href="#/new?kind=announcement">${icon('megaphone')} הודעת ועד חדשה</a>` : ''}<div id="list" class="list"></div>`.s;
    await liveList({ tables: ['posts'], isCurrent, load: () => api.listPosts({ kind: 'announcement', limit: 50 }),
      draw: (rows) => { body.querySelector('#list').innerHTML = (rows.length ? html`${rows.map((p) => postCard(p))}` : empty('megaphone', 'אין הודעות ועד')).s; } });
  }

  if (tab === 'docs') {
    body.innerHTML = html`${mgr ? addCard('העלאת מסמך', html`
      <label class="field"><span>שם המסמך</span><input name="title" required maxlength="120" placeholder="למשל: פרוטוקול אסיפה 12/2026"></label>
      <div class="grid2"><label class="field"><span>סוג</span><select name="category">${Object.entries(DOC_CATEGORIES).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select></label>
      <label class="field"><span>קובץ (PDF או תמונה)</span><input type="file" name="file" accept="application/pdf,image/*" required></label></div>
      <label class="check"><input type="checkbox" name="committee_only"> לעיני הוועד בלבד</label>`, 'העלאה') : ''}
      <div id="list" class="list"></div>`.s;
    if (mgr) bindForm(body.querySelector('#addForm'), async (v) => {
      const file = body.querySelector('[name=file]').files[0];
      if (!file) throw new Error('נא לבחור קובץ');
      if ((v.title || '').trim().length < 2) throw new Error('נא לתת שם למסמך');
      const path = await api.uploadDocument(file, v.committee_only === 'on');
      try { await api.insert('documents', { title: v.title.trim(), category: v.category, file_path: path, committee_only: v.committee_only === 'on' }); }
      catch (e) { await api.removeImages([path]); throw e; }
      toast('המסמך הועלה', 'success');
    });
    await liveList({ tables: ['documents'], isCurrent, load: () => api.list('documents'),
      draw: (rows) => { body.querySelector('#list').innerHTML = (rows.length ? html`${rows.map((d) => html`<article class="card item doc">
        <span class="doc-ic">${icon('file')}</span>
        <div class="grow"><h3>${d.title}</h3><p class="small muted">${DOC_CATEGORIES[d.category]} · ${timeAgo(d.created_at)}${d.committee_only ? ' · ועד בלבד' : ''}</p></div>
        <button class="btn ghost sm" data-open="${d.file_path}">${icon('download')} פתיחה</button>
        ${mgr ? html`<button class="icon-btn" data-del-doc="${d.id}" data-path="${d.file_path}" aria-label="מחיקת ${d.title}">${icon('trash')}</button>` : ''}
      </article>`)}` : empty('file', 'אין עדיין מסמכים')).s; } });
    page.addEventListener('click', async (e) => {
      const o = e.target.closest('[data-open]');
      if (o) {
        const w = window.open('', '_blank');   // open synchronously (popup blockers), then navigate
        const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(o.dataset.open, 300);
        if (error) { w?.close(); toast(friendlyError(error), 'error'); } else if (w) w.location = data.signedUrl; else location.href = data.signedUrl;
      }
      const d = e.target.closest('[data-del-doc]');
      if (d && await confirmDialog('למחוק את המסמך?', 'מחיקה', true)) {
        try { await api.remove('documents', { id: d.dataset.delDoc }); await api.removeImages([d.dataset.path]); } catch (ex) { toast(friendlyError(ex), 'error'); }
      }
    });
  }

  if (tab === 'decisions' || tab === 'tasks') {
    const kind = tab === 'decisions' ? 'decision' : 'task';
    body.innerHTML = html`${mgr ? addCard(kind === 'decision' ? 'רישום החלטה' : 'משימת תחזוקה חדשה', html`
      <label class="field"><span>${kind === 'decision' ? 'ההחלטה' : 'המשימה'}</span><input name="title" required maxlength="200"></label>
      <label class="field"><span>פרטים (לא חובה)</span><textarea name="details" rows="2" maxlength="2000"></textarea></label>
      <label class="field"><span>${kind === 'decision' ? 'יעד לביצוע' : 'תאריך יעד'} (לא חובה)</span><input type="date" name="due_date"></label>`, 'שמירה') : ''}
      <div id="list" class="list"></div>`.s;
    if (mgr) bindForm(body.querySelector('#addForm'), async (v) => {
      if ((v.title || '').trim().length < 2) throw new Error('נא למלא את השדה');
      await api.insert('committee_tasks', { kind, title: v.title.trim(), details: (v.details || '').trim(), due_date: v.due_date || null });
      toast('נשמר', 'success');
    });
    await liveList({ tables: ['committee_tasks'], isCurrent, load: () => api.list('committee_tasks', { eq: { kind } }),
      draw: (rows) => { body.querySelector('#list').innerHTML = (rows.length ? html`${rows.map((t) => html`<article class="card item ${t.status === 'done' ? 'is-closed' : ''}">
        <div class="row between wrap gap-s"><h3>${t.title}</h3><span class="chip st-${t.status === 'open' ? 'new' : t.status}">${TASK_ST[t.status]}</span></div>
        ${t.details ? html`<p>${t.details}</p>` : ''}
        <p class="small muted">${t.due_date ? `יעד: ${fmtDate(t.due_date)} · ` : ''}נרשם ע"י ${memberName(t.created_by)} · ${timeAgo(t.created_at)}</p>
        ${mgr ? html`<div class="seg">${Object.entries(TASK_ST).map(([k, l]) => html`<button class="${t.status === k ? 'on' : ''}" data-task="${t.id}" data-st="${k}">${l}</button>`)}</div>
          <button class="link danger-link" data-del-task="${t.id}">מחיקה</button>` : ''}
      </article>`)}` : empty('check', kind === 'decision' ? 'אין החלטות רשומות' : 'אין משימות פתוחות')).s; } });
    page.addEventListener('click', async (e) => {
      const s = e.target.closest('[data-task]');
      if (s) try { await api.update('committee_tasks', { id: s.dataset.task }, { status: s.dataset.st }); } catch (ex) { toast(friendlyError(ex), 'error'); }
      const d = e.target.closest('[data-del-task]');
      if (d && await confirmDialog('למחוק?', 'מחיקה', true)) try { await api.remove('committee_tasks', { id: d.dataset.delTask }); } catch (ex) { toast(friendlyError(ex), 'error'); }
    });
  }

  if (tab === 'finance') {
    body.innerHTML = html`${mgr ? html`
      <label class="check card"><input type="checkbox" id="finPublic" ${state.building.finance_public ? 'checked' : ''}> שקיפות: להציג את ההכנסות וההוצאות לכל הדיירים</label>
      ${addCard('רישום הכנסה / הוצאה', html`
        <div class="seg" role="radiogroup"><label class="seg-opt"><input type="radio" name="kind" value="expense" checked> הוצאה</label>
          <label class="seg-opt"><input type="radio" name="kind" value="income"> הכנסה</label></div>
        <div class="grid2"><label class="field"><span>סכום (₪)</span><input name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" required></label>
        <label class="field"><span>תאריך</span><input type="date" name="entry_date" value="${new Date().toISOString().slice(0, 10)}"></label></div>
        <label class="field"><span>תיאור</span><input name="description" required maxlength="200" placeholder="למשל: ניקיון חדר מדרגות – נובמבר"></label>`, 'שמירה')}` : ''}
      <div id="list"></div>`.s;
    if (mgr) {
      body.querySelector('#finPublic').onchange = async (e) => {
        try { state.building = await api.setBuilding({ finance_public: e.target.checked }); toast(e.target.checked ? 'הכספים גלויים לכל הדיירים' : 'הכספים גלויים לוועד בלבד', 'success'); }
        catch (ex) { e.target.checked = !e.target.checked; toast(friendlyError(ex), 'error'); }
      };
      bindForm(body.querySelector('#addForm'), async (v) => {
        const amount = Number(v.amount);
        if (!(amount > 0)) throw new Error('נא להזין סכום חיובי');
        if ((v.description || '').trim().length < 2) throw new Error('נא להזין תיאור');
        await api.insert('finance_entries', { kind: v.kind, amount, description: v.description.trim(), entry_date: v.entry_date || undefined });
        toast('נרשם', 'success');
      });
    }
    const fin = await liveList({ tables: ['finance_entries'], isCurrent, load: () => api.list('finance_entries', { order: ['entry_date', false] }),
      draw: (rows) => {
        if (!rows.length) { body.querySelector('#list').innerHTML = empty('cart', mgr ? 'אין עדיין רישומים' : 'ועד הבית לא פרסם נתונים כספיים').s; return; }
        const inc = rows.filter((r) => r.kind === 'income').reduce((a, r) => a + +r.amount, 0), exp = rows.filter((r) => r.kind === 'expense').reduce((a, r) => a + +r.amount, 0);
        body.querySelector('#list').innerHTML = html`<div class="card stat-row fin">
          <span>הכנסות<br><b class="pos">${fmtMoney(inc)}</b></span><span>הוצאות<br><b class="neg">${fmtMoney(exp)}</b></span><span>יתרה<br><b>${fmtMoney(inc - exp)}</b></span></div>
          <div class="card"><table class="fin-table"><caption class="sr-only">תנועות כספיות</caption>
            <thead><tr><th scope="col">תאריך</th><th scope="col">תיאור</th><th scope="col">סכום</th>${mgr ? html`<th scope="col"><span class="sr-only">פעולות</span></th>` : ''}</tr></thead>
            <tbody>${rows.map((r) => html`<tr><td>${fmtDate(r.entry_date)}</td><td>${r.description}</td>
              <td class="${r.kind === 'income' ? 'pos' : 'neg'}">${r.kind === 'income' ? '+' : '−'}${fmtMoney(r.amount)}</td>
              ${mgr ? html`<td><button class="icon-btn" data-del-fin="${r.id}" aria-label="מחיקה">${icon('trash')}</button></td>` : ''}</tr>`)}</tbody></table></div>`.s;
      } });
    // committee toggled transparency → residents already on this screen see it immediately
    watch('buildings', `id=eq.${state.building.id}`, (p) => { if (p.new) state.building = { ...state.building, ...p.new }; fin?.refresh(); });
    page.addEventListener('click', async (e) => {
      const d = e.target.closest('[data-del-fin]');
      if (d && await confirmDialog('למחוק את הרישום?', 'מחיקה', true)) try { await api.remove('finance_entries', { id: d.dataset.delFin }); } catch (ex) { toast(friendlyError(ex), 'error'); }
    });
  }
}
