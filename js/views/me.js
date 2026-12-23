// V2 "האזור שלי": everything personal in one simple list.
// Row arrows are SVG icons (never a CSS-mirrored text character), status text is plain text.
import { html } from '../lib/format.js';
import { icon, avatar, confirmDialog } from '../ui.js';
import { state, isManager } from '../state.js';
import * as api from '../api.js';
import { forgetThisDevice, pushStatus } from '../pwa.js';
import { go } from '../app.js';
import { chevLeft } from './art.js';

export async function render(root, { isCurrent }) {
  const m = state.membership, big = document.documentElement.classList.contains('big-text');
  const row = (href, ic, label, extra = '') => html`<a href="${href}">${icon(ic)}<span class="grow">${label}</span>${extra}${chevLeft()}</a>`;
  root.innerHTML = html`<div id="meP">
    <div class="v2-head me-head">${avatar(m.display_name, state.user.id, 'lg')}<div><h1>${m.display_name}</h1>
      <p class="me-sub">${state.building.name}</p><p class="me-sub nw">דירה ${m.apartment}</p></div></div>
    <nav class="menu" aria-label="האזור שלי">
      ${row('#/profile', 'user', 'הפרטים שלי')}
      ${row('#/parking/mine', 'car', 'החניות שלי')}
      ${row('#/messages', 'mail', 'הודעות פרטיות', state.unreadMsgs ? html`<b class="count-pill">${state.unreadMsgs}</b>` : '')}
      ${row('#/notifications', 'bell', 'התראות', state.unread ? html`<b class="count-pill">${state.unread}</b>` : '')}
      ${row('#/notify', 'bell', 'הגדרות התראות', html`<span class="row-status" id="pushSt"></span>`)}
    </nav>
    <nav class="menu" aria-label="הגדרות">
      <button id="big" role="switch" aria-checked="${big ? 'true' : 'false'}">${icon('search')}<span class="grow">טקסט גדול</span><span class="row-status ${big ? 'on' : ''}">${big ? 'פעיל' : 'כבוי'}</span></button>
      ${row('#/install', 'phone', 'הוספה למסך הבית')}
      ${row('#/feedback', 'chat', 'דיווח על בעיה')}
      ${row('#/terms', 'shield', 'תנאי שימוש')}
      ${row('#/privacy', 'shield', 'מדיניות פרטיות')}
      ${row('#/accessibility', 'shield', 'הצהרת נגישות')}
      ${isManager() ? row('#/admin', 'shield', 'ניהול הבניין') : ''}
      <button id="out">${icon('logout')}<span class="grow">התנתקות</span></button>
    </nav></div>`.s;
  const page = root.querySelector('#meP');
  page.querySelector('#big').addEventListener('click', () => {
    const on = !document.documentElement.classList.contains('big-text');
    document.documentElement.classList.toggle('big-text', on);
    localStorage.setItem('mybuilding.bigText', on ? '1' : '0');
    render(root, { isCurrent });
  });
  page.querySelector('#out').addEventListener('click', async () => {
    if (await confirmDialog('להתנתק מהחשבון?', 'התנתקות')) { await forgetThisDevice().catch(() => {}); await api.signOut(); go('#/login'); }
  });
  const st = await pushStatus();
  const el = page.querySelector('#pushSt');
  if (el && (!isCurrent || isCurrent())) { el.textContent = st === 'on' ? 'פעיל' : 'כבוי'; el.classList.toggle('on', st === 'on'); }
}
