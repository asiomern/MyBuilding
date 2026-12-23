// V2 first-time onboarding (#/welcome?step=N). Shown once per resident (table onboarding_v2, migration 009);
// always available again from "איך משתמשים?". Watching it again never changes anything on the server.
import { html } from '../lib/format.js';
import { toast } from '../ui.js';
import { state } from '../state.js';
import * as api from '../api.js';
import { buildingArt, parkingArt, helpArt, giveArt, newsArt, phoneArt, bellArt, successArt, arrowLeft } from './art.js';
import { frame, cont, bindFrame, enterClass } from './wizard.js';
import { isStandalone, pushStatus, enableNotificationsResult, ENABLE_HELP } from '../pwa.js';

const LOCAL = 'mybuilding.onboardedV2';
export const needsWelcome = () => {
  if (localStorage.getItem(LOCAL) === state.user?.id) return false;
  return state.onboardedV2 === false;   // null = table missing → don't force it
};
async function markDone() {
  localStorage.setItem(LOCAL, state.user.id);
  if (state.onboardedV2 === false) {
    try { await api.markOnboardedV2(); state.onboardedV2 = true; } catch { /* local flag is enough */ }
  }
}

const STEPS = () => [
  { id: 'hello', art: buildingArt, title: 'ברוכים הבאים!', text: `MyBuilding היא האפליקציה של השכנים ב${state.building?.name || 'בניין'}. מקום אחד פשוט לחניות, לעזרה בין שכנים, למסירה ולהודעות הבניין.` },
  { id: 'parking', art: parkingArt, title: 'חניה פנויה? כולם רואים', text: 'יוצאים מהבית? מפרסמים את החניה בכמה לחיצות. צריכים חניה? לוחצים "אני רוצה את החניה", והיא שלכם.' },
  { id: 'help', art: helpArt, title: 'עזרה בין שכנים', text: 'צריכים יד עם חבילה, או לשאול סולם? מבקשים מהשכנים, ומי שיכול עוזר.' },
  { id: 'give', art: giveArt, title: 'מסירה ומכירה', text: 'משהו שכבר לא צריך? מוסרים או מוכרים לשכנים, בלי לצאת מהבניין.' },
  { id: 'news', art: newsArt, title: 'הודעות הבניין', text: 'הודעות מהוועד ומהשכנים, במקום אחד. הודעה רשמית של הוועד מסומנת בבירור.' },
  // always shown (also when installed): the guide must be easy to find, for this phone or a neighbour's
  { id: 'install', art: phoneArt, title: 'שמים את האפליקציה במסך הבית', text: isStandalone() ? 'מצוין, האפליקציה כבר במסך הבית שלך. ההסבר תמיד זמין כאן וב"איך משתמשים?", למשל כדי לעזור לשכן.' : 'כך פותחים אותה בלחיצה אחת, כמו כל אפליקציה, ומקבלים התראות. לוקח פחות מדקה.' },
  { id: 'notify', art: bellArt, title: 'רוצה לדעת כשמתפנה חניה בבניין?', text: 'נשלח התראה לטלפון כשמתפנה חניה, או כשמישהו תפס את החניה שלך.' },
  { id: 'done', art: successArt, title: 'זהו, אפשר להתחיל!', text: 'תמיד אפשר לחזור להדרכה הזו מ"איך משתמשים?" בתפריט שלמטה.' },
];

export async function render(root, { query }) {
  document.body.classList.add('wizard-mode');
  const steps = STEPS();
  if (query.step === undefined) return location.replace('#/welcome?step=0');
  if (query.step === 'legal') return renderLegal(root, steps.length + 1);
  const i = Math.min(Math.max(parseInt(query.step, 10) || 0, 0), steps.length - 1);
  const st = steps[i];
  const next = () => { location.hash = `#/welcome?step=${i + 1}`; };
  const finish = async () => { await markDone(); location.replace((await legalStepNeeded()) ? '#/welcome?step=legal' : '#/home'); };

  let foot = cont(i === 0 ? 'בואו נתחיל' : 'המשך');
  let extra = '';
  if (st.id === 'install') {
    foot = isStandalone()
      ? html`<button class="btn big primary" id="next">הלאה ${arrowLeft()}</button>
        <a class="btn big white" href="#/install?from=welcome&ws=${i}" style="margin-top:10px">לראות את מדריך ההתקנה</a>`
      : html`<a class="btn big primary" href="#/install?from=welcome&ws=${i + 1}">איך עושים את זה? ${arrowLeft()}</a>
      <button class="btn big white" id="next" style="margin-top:10px">אולי מאוחר יותר</button>`;
  }
  if (st.id === 'notify') {
    const status = await pushStatus();
    if (status === 'on') extra = html`<p class="ok-box">ההתראות כבר פעילות במכשיר הזה.</p>`;
    else if (status === 'ios-install') extra = html`<p class="warn-box">באייפון, התראות עובדות רק אחרי שמוסיפים את האפליקציה למסך הבית ופותחים אותה משם.</p>`;
    else if (status === 'unsupported') extra = html`<p class="warn-box">הדפדפן הזה לא תומך בהתראות. אפשר להמשיך להשתמש באפליקציה כרגיל.</p>`;
    else if (status === 'denied') extra = html`<p class="warn-box">ההתראות חסומות בהגדרות הטלפון. אפשר לשנות זאת מאוחר יותר ב"האזור שלי" ← "התראות".</p>`;
    foot = status === 'off' ? html`<button class="btn big primary" id="enable">הפעלת התראות ${arrowLeft()}</button>
        <button class="btn big white" id="next" style="margin-top:10px">אולי מאוחר יותר</button>`
      : status === 'ios-install' ? html`<a class="btn big primary" href="#/install?from=welcome&ws=${i}">איך מוסיפים למסך הבית? ${arrowLeft()}</a>
        <button class="btn big white" id="next" style="margin-top:10px">אולי מאוחר יותר</button>`
      : cont();
  }
  if (st.id === 'done') foot = html`<button class="btn big primary" id="finish">לדף הבית ${arrowLeft()}</button>`;

  root.innerHTML = frame({
    i, total: steps.length, anim: enterClass('welcome', i), cancelHref: '#/home', cancelLabel: 'יציאה',
    skip: st.id === 'done' ? '' : 'דילוג',
    art: st.art(), title: st.title,
    body: html`<p class="wiz-text">${st.text}</p>${extra}`, foot,
  }).s;
  root.querySelector('.wiz').classList.add('welcome', 'step-' + st.id);
  bindFrame(root, { onSkip: finish });
  root.querySelector('#wizCancel')?.addEventListener('click', (e) => { e.preventDefault(); finish(); });
  root.querySelector('#next')?.addEventListener('click', next);
  root.querySelector('#finish')?.addEventListener('click', finish);
  root.querySelector('#enable')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true; btn.setAttribute('aria-busy', 'true'); btn.textContent = 'רגע, מפעילים התראות…';
    const r = await enableNotificationsResult().catch(() => 'failed');   // bounded: always returns (Android fix)
    const s = r === 'on' ? await pushStatus() : Notification.permission === 'denied' ? 'denied' : 'off';
    if (s === 'on') toast('ההתראות הופעלו במכשיר הזה', 'success');
    else toast((ENABLE_HELP[s === 'denied' ? 'denied' : r === 'on' ? 'failed' : r] || ENABLE_HELP.failed) + ' אפשר לנסות שוב ב"האזור שלי" ← התראות.', 'error');
    next();
  });
}

// ── The consent step (v15.5): the last step of the guide, for a resident who has not accepted the current terms of use
// and privacy policy. Also reached alone, once, by a resident who did the guide before (home.js). Only the box + the
// button record consent (server: accept_legal_documents, each document with its version and time). "אחר כך",
// reading a document or closing the app never do. The "answered" mark is per resident and document versions.
const legalDocs = async () => {
  const [{ VERSION: pv }, { VERSION: tv }, { seenKey }] = await Promise.all([import('./privacy-text.js'), import('./terms-text.js'), import('./legal.js')]);
  return { pv, tv, key: seenKey(state.user.id) };
};
// true only when the server says a document is missing AND this resident has not answered the step yet;
// a failed check (null) → false: nothing is shown, nothing is claimed
export async function legalStepNeeded() {
  if (!state.user) return false;
  const { pv, tv, key } = await legalDocs();
  try { if (localStorage.getItem(key)) return false; } catch { return false; }
  const st = await api.legalConsent(pv, tv);
  return !!st && !(st.privacy && st.terms);
}

async function renderLegal(root, total) {
  const { pv, tv, key } = await legalDocs();
  const st = await api.legalConsent(pv, tv);
  if (!st || (st.privacy && st.terms)) return location.replace('#/home');     // nothing to accept / cannot check
  const answered = () => { try { localStorage.setItem(key, '1'); } catch { /* private mode */ } };
  // the real state: one document may already be accepted (each is recorded on its own)
  const missing = !st.privacy && !st.terms ? '' : st.privacy
    ? html`<p class="wiz-text">את מדיניות הפרטיות כבר אישרת. נשאר לאשר את תנאי השימוש.</p>`
    : html`<p class="wiz-text">את תנאי השימוש כבר אישרת. נשאר לאשר את מדיניות הפרטיות.</p>`;
  const what = !st.privacy && !st.terms ? 'לתנאי השימוש ולמדיניות הפרטיות' : st.privacy ? 'לתנאי השימוש' : 'למדיניות הפרטיות';
  root.innerHTML = frame({
    i: total - 1, total, anim: enterClass('welcome', total - 1), title: 'הפרטיות שלכם חשובה לנו', art: successArt(),
    body: html`<p class="wiz-text">כתבנו בפשטות מה נשמר, מי רואה מה, ומה האחריות של כל אחד. כדאי לקרוא לפני שממשיכים.</p>${missing}
      <div class="pv-notice-btns"><a class="btn white" href="#/terms">תנאי השימוש</a><a class="btn white" href="#/privacy">מדיניות הפרטיות</a></div>
      <label class="consent-row"><input type="checkbox" id="legalChk"><span>קראתי ואני מסכים/ה ${what}</span></label>
      <p class="form-error" role="alert" id="legalErr"></p>`,
    foot: html`${cont('אישור והמשך לאפליקציה', true, 'legalOk')}<button class="btn big white" id="legalLater" style="margin-top:10px">אחר כך</button>`,
  }).s;
  root.querySelector('.wiz').classList.add('welcome', 'step-legal');
  root.querySelector('#wizBack')?.remove();          // the last step: forward only (back would loop through home)
  bindFrame(root);
  const ok = root.querySelector('#legalOk'), chk = root.querySelector('#legalChk'), err = root.querySelector('#legalErr');
  chk.addEventListener('change', () => { ok.disabled = !chk.checked; err.textContent = ''; });
  root.querySelector('#legalLater').addEventListener('click', () => { answered(); location.replace('#/home'); });
  ok.addEventListener('click', async () => {
    if (!chk.checked) return;
    ok.disabled = true; ok.setAttribute('aria-busy', 'true'); err.textContent = '';
    try {
      await api.acceptLegal(pv, tv);                                      // throws if the server did not save it
      answered(); toast('האישור נשמר', 'success'); location.replace('#/home');
    } catch {
      ok.disabled = !chk.checked; ok.removeAttribute('aria-busy');
      err.textContent = 'לא הצלחנו לשמור את האישור. בדקו את החיבור ונסו שוב.';
    }
  });
}
