// Short feedback / "something doesn't work" form. The page and device are attached automatically.
import { html, friendlyError } from '../lib/format.js';
import { icon, toast } from '../ui.js';
import * as api from '../api.js';
import { go } from '../app.js';

import { state } from '../state.js';

export function render(root) {
  root.innerHTML = html`<section class="page narrow"><h1 class="page-title">דיווח או הצעה</h1>
    <form class="card" id="fb" novalidate>
      <fieldset class="choice"><legend>על מה תרצו לספר?</legend>
        <label><input type="radio" name="kind" value="bug" checked> ${icon('wrench')} משהו לא עובד</label>
        <label><input type="radio" name="kind" value="idea"> ${icon('heart')} רעיון לשיפור</label>
        <label><input type="radio" name="kind" value="other"> ${icon('chat')} אחר</label></fieldset>
      <label class="field"><span>ספרו לנו במילים פשוטות</span>
        <textarea name="message" rows="4" maxlength="2000" required placeholder="למשל: לחצתי על שליחה ולא קרה כלום"></textarea></label>
      <p class="small muted">הפנייה נשלחת לצוות האפליקציה, לא לוועד הבית ולא לשכנים.</p>
      <p class="form-error" role="alert"></p>
      <button class="btn primary block">${icon('send')} שליחה</button></form></section>`.s;
  const f = root.querySelector('#fb');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const message = f.message.value.trim(), err = f.querySelector('.form-error');
    if (message.length < 3) { err.textContent = 'נא לכתוב כמה מילים'; f.message.focus(); return; }
    const btn = f.querySelector('button'); btn.disabled = true;
    try { await api.sendFeedback({ kind: f.kind.value, message }); toast('תודה! הפנייה נשלחה', 'success'); go(state.prevPage || '#/profile'); }
    catch (ex) { err.textContent = friendlyError(ex); btn.disabled = false; }
  });
}
