// V2 "דיווח על בעיה": one clean screen. The page and device are attached automatically.
import { html, friendlyError } from '../lib/format.js';
import { icon, toast } from '../ui.js';
import * as api from '../api.js';
import { go } from '../app.js';
import { state } from '../state.js';
import { feedbackArt, arrowLeft, arrowRight } from './art.js';

const KINDS = [['bug', 'משהו לא עובד', 'למשל: לחצתי ולא קרה כלום'], ['idea', 'רעיון לשיפור', 'מה יעזור לך?'], ['other', 'משהו אחר', '']];

export function render(root) {
  let kind = 'bug';
  root.innerHTML = html`<div class="fb" id="fbP">
    <div class="v2-head"><a class="back-btn" href="#/me">${arrowRight()} חזרה</a><h1>דיווח על בעיה</h1></div>
    <div class="wiz-art">${feedbackArt()}</div>
    <p class="wiz-text">ספרו לנו מה קרה. הפנייה מגיעה לצוות האפליקציה, לא לוועד ולא לשכנים.</p>
    <div role="radiogroup" aria-label="על מה תרצו לספר?" id="kinds">
      ${KINDS.map(([k, l, s]) => html`<button type="button" class="pick" role="radio" aria-checked="${k === kind ? 'true' : 'false'}" data-kind="${k}">
        <span>${l}${s ? html`<small>${s}</small>` : ''}</span><span class="tick">${icon('check')}</span></button>`)}</div>
    <label class="fb-lbl" for="msg">ספרו במילים פשוטות</label>
    <textarea class="big-text-area" id="msg" rows="5" maxlength="2000" placeholder="כתבו כאן"></textarea>
    <p class="form-error" role="alert" id="err"></p>
    <button class="btn big primary" id="send">שליחה ${arrowLeft()}</button>
    <p class="fb-note">אנחנו מצרפים אוטומטית את שם המסך וסוג המכשיר, כדי שיהיה קל למצוא את הבעיה.</p></div>`.s;
  const page = root.querySelector('#fbP');
  page.querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => {
    kind = b.dataset.kind;
    page.querySelectorAll('[data-kind]').forEach((x) => x.setAttribute('aria-checked', x === b ? 'true' : 'false'));
  }));
  page.querySelector('#send').addEventListener('click', async (e) => {
    const btn = e.currentTarget, msg = page.querySelector('#msg'), err = page.querySelector('#err');
    const message = msg.value.trim();
    if (message.length < 3) { err.textContent = 'נא לכתוב כמה מילים'; msg.focus(); return; }
    btn.disabled = true;
    try { await api.sendFeedback({ kind, message }); toast('תודה! הפנייה נשלחה', 'success'); go(state.prevPage && !state.prevPage.includes('feedback') ? state.prevPage : '#/me'); }
    catch (ex) { err.textContent = friendlyError(ex); btn.disabled = false; }
  });
}
