// The legal documents (privacy policy #/privacy, terms of use #/terms, accessibility statement #/accessibility):
// one view, one design. Open to everyone (signed in or not). Texts: privacy-text.js, terms-text.js, accessibility-text.js.
// Residents who have not yet accepted the current privacy policy AND terms get one clear button at the end of
// either of the two (it records BOTH, each with its own version and time). Nothing is ever accepted automatically.
import { html } from '../lib/format.js';
import { icon, toast } from '../ui.js';
import * as api from '../api.js';
import { state } from '../state.js';
import { arrowRight } from './art.js';
import { VERSION as PV } from './privacy-text.js';
import { VERSION as TV } from './terms-text.js';

// the one-time notice on the home screen ("later" = hidden on this phone only; never counts as consent)
export const SEEN_KEY = `mybuilding.legalSeen.p${PV}.t${TV}`;
// per resident: on a shared phone, one resident opening the documents must not hide the notice from another (v15.4 fix)
export const seenKey = (uid) => `${SEEN_KEY}.${uid}`;
const para = (p) => Array.isArray(p) ? html`<ul class="pv-list">${p[1].map((li) => html`<li>${li}</li>`)}</ul>` : html`<p>${p}</p>`;

export async function renderDoc(root, doc, { acceptable = false } = {}) {
  const signedIn = !!state.user;
  // reading a document never counts as consent and never hides the consent step (v15.5); opened from that step,
  // "חזרה" returns to it
  const back = !signedIn ? '#/login' : state.prevPage?.startsWith('#/welcome?step=legal') ? state.prevPage : '#/me';
  const { TITLE, INTRO, SECTIONS, EFFECTIVE, CONTACT, CONTACT_TEXT, VERSION } = doc;
  const other = TITLE === 'תנאי שימוש' ? ['#/privacy', 'מדיניות הפרטיות'] : ['#/terms', 'תנאי השימוש'];
  root.innerHTML = html`<div class="pv" id="pvP">
    <div class="v2-head"><a class="back-btn" href="${back}">${arrowRight()} חזרה</a><h1>${TITLE}</h1></div>
    <p class="pv-meta">${VERSION ? (EFFECTIVE ? `בתוקף מ-${EFFECTIVE} · גרסה ${VERSION}` : 'טיוטה: תאריך הכניסה לתוקף ייקבע בפרסום') : ''}</p>
    <div class="card pv-intro"><p><b>בקצרה:</b> ${INTRO}</p>
      <p><b>לפניות:</b> ${CONTACT.name}, <a dir="ltr" href="mailto:${CONTACT.email}">${CONTACT.email}</a></p>
      ${acceptable ? html`<p>ראו גם: <a href="${other[0]}">${other[1]}</a></p>` : ''}</div>
    <nav class="card pv-toc" aria-label="תוכן המסמך"><h2 class="sec-title">מה יש כאן</h2>
      <ol>${SECTIONS.map(([t], i) => html`<li><button type="button" class="pv-jump" data-to="pv-s${i}">${t}</button></li>`)}</ol></nav>
    ${SECTIONS.map(([t, ps], i) => html`<section class="card pv-sec" id="pv-s${i}" aria-labelledby="pv-h${i}"><h2 class="sec-title" id="pv-h${i}">${i + 1}. ${t}</h2>${ps.map(para)}</section>`)}
    <section class="card pv-sec" aria-labelledby="pv-hc"><h2 class="sec-title" id="pv-hc">${SECTIONS.length + 1}. יצירת קשר</h2>
      <p>${CONTACT_TEXT}</p><p>${CONTACT.name}</p><p class="pv-mail"><a dir="ltr" href="mailto:${CONTACT.email}">${CONTACT.email}</a></p></section>
    <div id="pvAccept" aria-live="polite"></div></div>`.s;
  root.querySelectorAll('.pv-jump').forEach((b) => b.onclick = () => {
    const s = root.querySelector('#' + b.dataset.to); s.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    s.querySelector('h2').setAttribute('tabindex', '-1'); s.querySelector('h2').focus({ preventScroll: true });
  });
  if (!signedIn || !acceptable) return;
  const box = root.querySelector('#pvAccept');
  const st = await api.legalConsent(PV, TV);              // {privacy, terms} / null (server not ready → show nothing)
  if (!st) return;
  if (st.privacy && st.terms) { box.innerHTML = html`<p class="pv-done">${icon('check')} אישרת את תנאי השימוש ואת מדיניות הפרטיות.</p>`.s; return; }
  box.innerHTML = html`<p class="pv-note">האישור חל על שני המסמכים: <a href="#/terms">תנאי השימוש</a> ו<a href="#/privacy">מדיניות הפרטיות</a>.</p>
    <button class="btn big primary block" id="pvOk" type="button">קראתי ואני מאשר/ת</button>
    <p class="pv-note">אפשר להמשיך להשתמש באפליקציה גם בלי לאשר עכשיו.</p>`.s;
  box.querySelector('#pvOk').onclick = async (e) => {
    e.target.disabled = true;
    try { await api.acceptLegal(PV, TV); box.innerHTML = html`<p class="pv-done">${icon('check')} תודה, האישור נשמר.</p>`.s; toast('האישור נשמר', 'success'); }
    catch { e.target.disabled = false; toast('לא הצלחנו לשמור. בדקו את החיבור ונסו שוב'); }
  };
}
