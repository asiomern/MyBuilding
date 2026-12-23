// V2 notification settings (#/notify): honest device status, turn on, what to receive, and a test notification.
// "פעיל" is shown only when the OS permission is granted AND this device holds a server-registered subscription.
// Whether a notification actually ARRIVED is confirmed by the resident after "שלח לי התראת ניסיון".
import { html, friendlyError } from '../lib/format.js';
import { icon, toast } from '../ui.js';
import { state } from '../state.js';
import * as api from '../api.js';
import { bellArt, arrowLeft, arrowRight } from './art.js';
import { pushStatus, enableNotificationsResult, ENABLE_HELP, disableNotifications } from '../pwa.js';

export const PREFS = [
  ['parking_free', 'car', 'חניה התפנתה בבניין', true],
  ['help', 'heart', 'בקשת עזרה חדשה', true],
  ['give', 'gift', 'פריט חדש למסירה או למכירה', false],
  ['building', 'megaphone', 'הודעות הבניין והוועד', true],
  ['messages', 'mail', 'הודעה פרטית אליי', true],
];
const STATUS = {
  on: ['ok', 'ההתראות פעילות במכשיר הזה'],
  off: ['', 'ההתראות כבויות במכשיר הזה'],
  denied: ['bad', 'ההתראות חסומות בהגדרות הטלפון או הדפדפן'],
  'ios-install': ['warn', 'באייפון צריך קודם להוסיף את האפליקציה למסך הבית'],
  unsupported: ['bad', 'המכשיר או הדפדפן הזה לא תומכים בהתראות'],
};

export async function render(root, { isCurrent }) {
  root.innerHTML = html`<div id="nt"><div class="v2-head"><a class="back-btn" href="#/me">${arrowRight()} חזרה</a><h1>הגדרות התראות</h1></div>
    <div id="body"><p class="muted">בודקים…</p></div></div>`.s;
  const page = root.querySelector('#nt');
  const draw = async (note = '', known = null) => {
    const st = known || await pushStatus();
    if (!isCurrent() || !root.querySelector('#nt')) return;
    const [cls, text] = STATUS[st];
    const prefs = state.profile?.push_prefs || {};
    const isOn = (k, def) => (prefs[k] === undefined ? def : prefs[k] !== false);
    root.querySelector('#body').innerHTML = html`
      <section class="nt-status ${cls}">
        <div class="still">${bellArt()}</div>
        <p class="nt-line" role="status"><b>${text}</b></p>
        ${note && st !== 'denied' ? html`<p class="nt-msg" role="alert">${note}</p>` : ''}
        ${st === 'off' ? html`<button class="btn big primary" data-act="enable">הפעלת התראות ${arrowLeft()}</button>` : ''}
        ${st === 'on' ? html`<button class="btn big soft" data-act="test">${icon('send')} שלח לי התראת ניסיון</button>
          <p class="nt-hint" id="testHint">ההתראה אמורה להגיע תוך כמה שניות, גם אם האפליקציה סגורה.</p>` : ''}
        ${st === 'ios-install' ? html`<p>אחרי ההוספה, פותחים את MyBuilding מהאייקון במסך הבית ומפעילים כאן את ההתראות.</p>
          <a class="btn big primary" href="#/install">איך מוסיפים למסך הבית? ${arrowLeft()}</a>` : ''}
        ${st === 'denied' ? html`<p>כדי לאפשר: פותחים את הגדרות הטלפון ← הדפדפן או MyBuilding ← התראות ← לאפשר. אחר כך חוזרים לכאן.</p>` : ''}
        ${st === 'unsupported' ? html`<p>אפשר להמשיך להשתמש באפליקציה כרגיל. כל ההתראות מופיעות גם בתוך האפליקציה, בפעמון.</p>` : ''}
      </section>
      <h2 class="section-title">על מה לשלוח לי התראה?</h2>
      <div class="menu prefs" role="group" aria-label="סוגי התראות">
        <div class="pref fixed">${icon('check')}<span>החניה שלי: מישהו תפס או פינה אותה<small>תמיד נשלח</small></span></div>
        ${PREFS.map(([k, ic, label, def]) => html`<label class="pref">${icon(ic)}<span>${label}</span>
          <input type="checkbox" class="switch" data-pref="${k}" ${isOn(k, def) ? 'checked' : ''}></label>`)}
      </div>
      ${st === 'on' ? html`<button class="link-btn" data-act="off">כיבוי ההתראות במכשיר הזה</button>` : ''}`.s;
  };
  await draw();

  page.addEventListener('change', async (e) => {
    const box = e.target.closest('[data-pref]'); if (!box) return;
    const prefs = { ...(state.profile?.push_prefs || {}), [box.dataset.pref]: box.checked };
    try { state.profile = await api.savePushPrefs(prefs); toast('נשמר', 'success'); }
    catch (ex) { box.checked = !box.checked; toast(friendlyError(ex), 'error'); }
  });
  page.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    b.disabled = true;
    try {
      if (b.dataset.act === 'enable') {
        // visible "working" state; the wait is bounded (pwa.js) so the button always comes back with an answer
        b.setAttribute('aria-busy', 'true'); b.textContent = 'רגע, מפעילים התראות…';
        const r = await enableNotificationsResult().catch(() => 'failed');
        // not 'on' → the status is already known; asking again would wait for the missing worker a second time
        const st = r === 'on' ? await pushStatus() : Notification.permission === 'denied' ? 'denied' : 'off';
        if (st === 'on') { toast('ההתראות הופעלו במכשיר הזה', 'success'); await draw(); return; }
        const why = st === 'denied' ? 'denied' : r === 'on' ? 'failed' : r;
        toast(why === 'denied' ? 'ההתראות חסומות בטלפון' : 'ההתראות עדיין לא פועלות', 'error');
        await draw(ENABLE_HELP[why] || ENABLE_HELP.failed, st); return;
      }
      if (b.dataset.act === 'off') { await disableNotifications(); toast('ההתראות כובו במכשיר הזה', 'success'); }
      if (b.dataset.act === 'test') {
        const r = await api.sendTestPush();
        const hint = root.querySelector('#testHint');
        if (r === 'queued') {
          hint.innerHTML = html`<b>נשלחה התראת ניסיון.</b> הגיעה לטלפון?
            <span class="quick-row" style="margin-top:8px"><button class="btn soft" data-act="got">כן, הגיעה</button><button class="btn white" data-act="notgot">לא הגיעה</button></span>`.s;
          b.disabled = false; return;
        }
        toast(r === 'too_soon' ? 'רגע, אפשר לשלוח שוב בעוד חצי דקה' : 'המכשיר לא רשום להתראות. נסו לכבות ולהפעיל מחדש.', 'error');
        b.disabled = false; return;
      }
      if (b.dataset.act === 'got') { root.querySelector('#testHint').innerHTML = html`<b>מצוין! ההתראות עובדות במכשיר הזה.</b>`.s; return; }
      if (b.dataset.act === 'notgot') {
        root.querySelector('#testHint').innerHTML = html`חבל. כדאי לבדוק: מצב "נא לא להפריע" כבוי, ההתראות מותרות בהגדרות הדפדפן,
          ובאייפון האפליקציה נפתחה מהאייקון במסך הבית. אפשר גם לכבות ולהפעיל מחדש.`.s; return;
      }
    } catch (ex) { toast(friendlyError(ex), 'error'); }
    await draw();
  });
}
