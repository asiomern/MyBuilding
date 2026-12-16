// V2 "האזור שלי": everything personal in one simple list.
import { html } from '../lib/format.js';
import { icon, avatar, confirmDialog } from '../ui.js';
import { state, isManager } from '../state.js';
import * as api from '../api.js';
import { forgetThisDevice } from '../pwa.js';
import { go } from '../app.js';

export async function render(root) {
  const m = state.membership, big = document.documentElement.classList.contains('big-text');
  const row = (href, ic, label, extra = '') => html`<a href="${href}">${icon(ic)}<span>${label}</span>${extra}<span class="chev" aria-hidden="true">‹</span></a>`;
  root.innerHTML = html`
    <div class="v2-head">${avatar(m.display_name, state.user.id, 'lg')}<h1>${m.display_name}<br><small class="muted" style="font-size:1rem;font-weight:600">${state.building.name} · דירה ${m.apartment}</small></h1></div>
    <nav class="menu" aria-label="האזור שלי">
      ${row('#/profile', 'user', 'הפרטים שלי')}
      ${row('#/parking', 'car', 'החניות שלי')}
      ${row('#/messages', 'mail', 'הודעות פרטיות', state.unreadMsgs ? html`<b class="badge" style="position:static">${state.unreadMsgs}</b>` : '')}
      ${row('#/notifications', 'bell', 'התראות')}
    </nav>
    <nav class="menu" aria-label="הגדרות">
      <button id="big" aria-pressed="${big ? 'true' : 'false'}">${icon('search')}<span>טקסט גדול</span><span class="chev" style="color:var(--ink-2)">${big ? 'פעיל' : 'כבוי'}</span></button>
      ${row('#/feedback', 'chat', 'דיווח על בעיה')}
      ${isManager() ? row('#/admin', 'shield', 'ניהול הבניין') : ''}
      <button id="out">${icon('logout')}<span>התנתקות</span></button>
    </nav>`.s;
  root.querySelector('#big').addEventListener('click', () => {
    const on = !document.documentElement.classList.contains('big-text');
    document.documentElement.classList.toggle('big-text', on);
    localStorage.setItem('mybuilding.bigText', on ? '1' : '0');
    render(root);
  });
  root.querySelector('#out').addEventListener('click', async () => {
    if (await confirmDialog('להתנתק מהחשבון?', 'התנתקות')) { await forgetThisDevice().catch(() => {}); await api.signOut(); go('#/login'); }
  });
}
