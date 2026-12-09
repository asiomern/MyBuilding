// Choosing a new password after opening the reset link from the email.
import { html, friendlyError } from '../lib/format.js';
import { toast } from '../ui.js';
import * as api from '../api.js';
import { go } from '../app.js';

export function render(root) {
  root.innerHTML = html`<section class="page narrow"><h1 class="page-title">בחירת סיסמה חדשה</h1>
    <form class="card" id="pw" novalidate>
      <label class="field"><span>סיסמה חדשה (6 תווים לפחות)</span><input name="p1" type="password" dir="ltr" autocomplete="new-password" required minlength="6" maxlength="72"></label>
      <label class="field"><span>שוב, לאימות</span><input name="p2" type="password" dir="ltr" autocomplete="new-password" required></label>
      <p class="form-error" role="alert"></p>
      <button class="btn primary block">שמירת הסיסמה</button></form></section>`.s;
  const f = root.querySelector('#pw');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); const err = f.querySelector('.form-error');
    if (f.p1.value.length < 6) { err.textContent = 'הסיסמה צריכה להיות באורך 6 תווים לפחות'; return; }
    if (f.p1.value !== f.p2.value) { err.textContent = 'שתי הסיסמאות אינן זהות'; return; }
    try { await api.setNewPassword(f.p1.value); toast('הסיסמה עודכנה', 'success'); go('#/home'); }
    catch (ex) { err.textContent = friendlyError(ex); }
  });
}
