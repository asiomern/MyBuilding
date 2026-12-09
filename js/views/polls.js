// Polls: community polls (everyone) and official votes (apartment owners only). One tap to vote; live results.
import { html, timeAgo, fmtDateTime, toLocalInput, friendlyError } from '../lib/format.js';
import { icon, toast, confirmDialog, empty } from '../ui.js';
import { state, me, memberName, isManager } from '../state.js';
import * as api from '../api.js';
import { liveList, bindForm } from './live.js';
import { pageHead, addCard } from './module-ui.js';
import { refreshMembers } from '../app.js';

export async function render(root, { isCurrent }) {
  const week = new Date(Date.now() + 7 * 864e5);
  root.innerHTML = html`<section class="page">${pageHead('סקרים והצבעות', 'poll', 'השתתפו בהחלטות של הבניין. ההצבעה אנונימית.')}
    ${addCard('סקר חדש', html`
      <label class="field"><span>השאלה</span><input name="question" required maxlength="200" placeholder="למשל: באיזה צבע לצבוע את הלובי?"></label>
      <div class="field"><span>אפשרויות תשובה</span>
        <div id="opts" class="col gap-s">
          <input name="opt" maxlength="80" value="בעד" aria-label="אפשרות 1"><input name="opt" maxlength="80" value="נגד" aria-label="אפשרות 2">
        </div><button type="button" class="link" id="addOpt">${icon('plus')} עוד אפשרות</button></div>
      <label class="field"><span>ההצבעה נסגרת ב-</span><input type="datetime-local" name="ends_at" required value="${toLocalInput(week)}"></label>
      ${isManager() ? html`<label class="check"><input type="checkbox" name="official"> הצבעה רשמית של בעלי הדירות (רק בעלי דירות יוכלו להצביע)</label>` : ''}`, 'פרסום הסקר')}
    <div id="list" class="list"></div></section>`.s;
  const page = root.querySelector('.page');
  root.querySelector('#addOpt').onclick = () => {
    const n = root.querySelectorAll('#opts input').length; if (n >= 8) return;
    root.querySelector('#opts').insertAdjacentHTML('beforeend', `<input name="opt" maxlength="80" aria-label="אפשרות ${n + 1}">`);
    root.querySelector('#opts input:last-child').focus();
  };
  const form = root.querySelector('#addForm');
  bindForm(form, async (v) => {
    const options = [...form.querySelectorAll('[name=opt]')].map((i) => i.value.trim()).filter(Boolean);
    if ((v.question || '').trim().length < 3) throw new Error('נא לכתוב שאלה');
    if (options.length < 2) throw new Error('נדרשות לפחות שתי אפשרויות');
    if (new Set(options).size !== options.length) throw new Error('יש אפשרויות כפולות');
    const ends = new Date(v.ends_at); if (!(ends > new Date())) throw new Error('מועד הסיום חייב להיות בעתיד');
    await api.insert('polls', { question: v.question.trim(), options, ends_at: ends.toISOString(), kind: v.official === 'on' ? 'official' : 'community' });
    toast('הסקר פורסם וכל הדיירים קיבלו התראה', 'success');
  });

  let polls = [], votes = [];
  const isOwner = () => !!state.membership?.is_owner;
  const draw = () => {
    const open = polls.filter((p) => new Date(p.ends_at) > new Date()), closed = polls.filter((p) => new Date(p.ends_at) <= new Date());
    const card = (p) => {
      const my = votes.find((v) => v.poll_id === p.id), isOpen = new Date(p.ends_at) > new Date();
      const tally = p.options.map((_, i) => p.tally?.[i] || 0), total = tally.reduce((a, b) => a + b, 0);
      const canVote = isOpen && (p.kind === 'community' || isOwner());
      const showResults = !!my || !isOpen || !canVote;
      return html`<article class="card item poll">
        <div class="row between wrap gap-s"><span class="chip ${p.kind === 'official' ? 'c-amber' : 'c-teal'}">${p.kind === 'official' ? 'הצבעה רשמית – בעלי דירות' : 'סקר קהילתי'}</span>
          <span class="small muted">${isOpen ? `נסגר ${fmtDateTime(p.ends_at)}` : 'הסתיים'}</span></div>
        <h3>${p.question}</h3>
        <div class="options" role="group" aria-label="${p.question}">
          ${p.options.map((o, i) => {
            const pct = total ? Math.round((tally[i] / total) * 100) : 0;
            return canVote ? html`<button class="option ${my?.option_index === i ? 'chosen' : ''}" data-vote="${p.id}" data-i="${i}" aria-pressed="${my?.option_index === i}">
                <span class="bar" style="width:${showResults ? pct : 0}%"></span><span class="o-text">${my?.option_index === i ? html`${icon('check')} ` : ''}${o}</span>
                ${showResults ? html`<span class="o-pct">${pct}% (${tally[i]})</span>` : ''}</button>`
              : html`<div class="option static"><span class="bar" style="width:${pct}%"></span><span class="o-text">${o}</span><span class="o-pct">${pct}% (${tally[i]})</span></div>`;
          })}
        </div>
        <p class="small muted">${total} הצביעו${my ? ' · אפשר לשנות את ההצבעה עד הסגירה' : ''}
          ${p.kind === 'official' && !isOwner() && isOpen ? ' · רק בעלי דירות רשאים להצביע' : ''}</p>
        <p class="small muted">נפתח ע"י ${memberName(p.creator_id)} · ${timeAgo(p.created_at)}
          ${p.creator_id === me() || isManager() ? html` · <button class="link danger-link" data-del="${p.id}">מחיקה</button>` : ''}</p>
      </article>`;
    };
    root.querySelector('#list').innerHTML = (polls.length ? html`
      ${open.length ? html`<h2 class="sec-title">פתוחים להצבעה</h2>${open.map(card)}` : ''}
      ${closed.length ? html`<h2 class="sec-title">הסתיימו</h2>${closed.map(card)}` : ''}` : empty('poll', 'אין עדיין סקרים')).s;
  };
  // 'memberships' too: when the committee marks me as an apartment owner, official votes unlock live
  await liveList({ tables: ['polls', 'memberships'], isCurrent, draw,
    load: async () => { await refreshMembers().catch(() => {}); polls = await api.list('polls'); votes = await api.myVotes(polls.map((p) => p.id)); } });

  page.addEventListener('click', async (e) => {
    const v = e.target.closest('[data-vote]');
    if (v) {
      const pid = v.dataset.vote, i = +v.dataset.i, mine = votes.find((x) => x.poll_id === pid);
      if (mine?.option_index === i) return;
      v.disabled = true;
      try {
        if (mine) await api.update('poll_votes', { poll_id: pid, user_id: me() }, { option_index: i });
        else await api.insert('poll_votes', { poll_id: pid, option_index: i });
        votes = [...votes.filter((x) => x.poll_id !== pid), { poll_id: pid, option_index: i }];
        toast('ההצבעה נקלטה', 'success');
      } catch (ex) { toast(friendlyError(ex), 'error'); v.disabled = false; }
      return;
    }
    const d = e.target.closest('[data-del]');
    if (d && await confirmDialog('למחוק את הסקר?', 'מחיקה', true)) {
      try { await api.remove('polls', { id: d.dataset.del }); } catch (ex) { toast(friendlyError(ex), 'error'); }
    }
  });
}
