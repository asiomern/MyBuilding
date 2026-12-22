// V2 "מדיניות פרטיות" (#/privacy): open to everyone (signed in or not). Text: privacy-text.js.
// Signed-in residents who have not yet accepted this version get one clear button at the end.
import { html } from '../lib/format.js';
import { icon, toast } from '../ui.js';
import * as api from '../api.js';
import { state } from '../state.js';
import { arrowRight } from './art.js';
import { VERSION, EFFECTIVE, CONTACT, SECTIONS } from './privacy-text.js';

export const SEEN_KEY = 'mybuilding.privacySeen.' + VERSION;
const para = (p) => Array.isArray(p) ? html`<ul class="pv-list">${p[1].map((li) => html`<li>${li}</li>`)}</ul>` : html`<p>${p}</p>`;

export async function render(root) {
  const signedIn = !!state.user;
  if (signedIn) try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* private mode */ }   // the one-time notice is not shown again
  root.innerHTML = html`<div class="pv" id="pvP">
    <div class="v2-head"><a class="back-btn" href="${signedIn ? '#/me' : '#/login'}">${arrowRight()} חזרה</a><h1>מדיניות פרטיות</h1></div>
    <p class="pv-meta">${EFFECTIVE ? `בתוקף מ-${EFFECTIVE}` : 'טיוטה: תאריך הכניסה לתוקף ייקבע בפרסום'}</p>
    <div class="card pv-intro"><p><b>בקצרה:</b> אנחנו שומרים רק מה שצריך כדי שהאפליקציה תעבוד. שכנים מבניינים אחרים לא רואים כלום מהבניין שלכם, המייל שלכם לא מוצג לשכנים, ולא נאסף מיקום. אפשר לבקש למחוק את החשבון במייל.</p>
      <p><b>לפניות:</b> ${CONTACT.name}, <a dir="ltr" href="mailto:${CONTACT.email}">${CONTACT.email}</a></p></div>
    <nav class="card pv-toc" aria-label="תוכן המדיניות"><h2 class="sec-title">מה יש כאן</h2>
      <ol>${SECTIONS.map(([t], i) => html`<li><button type="button" class="pv-jump" data-to="pv-s${i}">${t}</button></li>`)}</ol></nav>
    ${SECTIONS.map(([t, ps], i) => html`<section class="card pv-sec" id="pv-s${i}" aria-labelledby="pv-h${i}"><h2 class="sec-title" id="pv-h${i}">${i + 1}. ${t}</h2>${ps.map(para)}</section>`)}
    <section class="card pv-sec" aria-labelledby="pv-hc"><h2 class="sec-title" id="pv-hc">${SECTIONS.length + 1}. יצירת קשר</h2>
      <p>לשאלות על האפליקציה, על פרטיות ועל מחיקת חשבון:</p><p>${CONTACT.name}</p><p class="pv-mail"><a dir="ltr" href="mailto:${CONTACT.email}">${CONTACT.email}</a></p></section>
    <div id="pvAccept" aria-live="polite"></div></div>`.s;
  root.querySelectorAll('.pv-jump').forEach((b) => b.onclick = () => {
    const s = root.querySelector('#' + b.dataset.to); s.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    s.querySelector('h2').setAttribute('tabindex', '-1'); s.querySelector('h2').focus({ preventScroll: true });
  });
  if (!signedIn) return;
  const box = root.querySelector('#pvAccept');
  const status = await api.privacyConsent(VERSION);            // true / false / null (server not ready → show nothing)
  if (status === null) return;
  if (status) { box.innerHTML = html`<p class="pv-done">${icon('check')} אישרת את המדיניות הזאת.</p>`.s; return; }
  box.innerHTML = html`<button class="btn big primary block" id="pvOk" type="button">קראתי ואני מאשר/ת</button>
    <p class="pv-note">אפשר להמשיך להשתמש באפליקציה גם בלי לאשר עכשיו.</p>`.s;
  box.querySelector('#pvOk').onclick = async (e) => {
    e.target.disabled = true;
    try { await api.acceptPrivacy(VERSION); state.privacyOk = true; box.innerHTML = html`<p class="pv-done">${icon('check')} תודה, האישור נשמר.</p>`.s; toast('האישור נשמר', 'success'); }
    catch { e.target.disabled = false; toast('לא הצלחנו לשמור. בדקו את החיבור ונסו שוב'); }
  };
}
