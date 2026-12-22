import { html, ROLES, validate, friendlyError } from '../lib/format.js';
import { icon, avatar, toast, formData, confirmDialog } from '../ui.js';
import { state, isApproved, isManager } from '../state.js';
import * as api from '../api.js';
import { refreshMembers, go } from '../app.js';
import { arrowRight } from './art.js';
import { isStandalone, isIOS, canPrompt, promptInstall, notifSupported, notifEnabled, enableNotifications, disableNotifications,
  pushSupported, pushNeedsInstall, forgetThisDevice } from '../pwa.js';

// notification categories the resident can turn off (saved on the server → respected by push)
const PREFS = [
  ['personal', 'תגובות, פניות ותקלות שלי'],
  ['messages', 'הודעות פרטיות משכנים'],
  ['building', 'הודעות ועד, מסמכים ואירועים'],
  ['community', 'סקרים ורכישות קבוצתיות'],
];

export function render(root) {
  const m = state.membership, inB = isApproved(), prefs = state.profile?.push_prefs || {};
  const name = m?.display_name || state.profile?.full_name;
  const hasPic = !!state.profile?.avatar_path;
  // V2 "הפרטים שלי": only the personal details. Notifications, large text, install, guide, report and logout
  // live in "האזור שלי" (one place each). Before approval this is the only screen → it keeps report + logout.
  root.innerHTML = html`<section class="narrow page">
    ${inB ? html`<div class="v2-head"><a class="back-btn" href="#/me">${arrowRight()} חזרה</a><h1>הפרטים שלי</h1></div>` : ''}
    <div class="profile-head">${avatar(name, state.user.id, 'lg')}
      <div><h2 class="ph-name">${name || 'הפרופיל שלי'}</h2>
      <p class="muted ph-mail" dir="ltr">${state.user.email.split('@')[0]}@<wbr>${state.user.email.split('@').slice(1).join('@')}</p>
      ${inB ? html`<p><span class="chip c-teal">${ROLES[m.role]}</span> <span class="muted">${state.building.name} · דירה ${m.apartment}</span></p>` : ''}
      <p class="row gap-s wrap"><label class="btn ghost sm file-btn">${icon('image')} ${hasPic ? 'החלפת תמונה' : 'הוספת תמונה (לא חובה)'}
        <input type="file" id="avatarFile" accept="image/jpeg,image/png,image/webp" class="sr-only"></label>
        ${hasPic ? html`<button class="btn ghost sm" id="avatarDel">הסרה</button>` : ''}</p></div></div>

    ${inB ? html`<form class="card" id="memberForm" novalidate><h2 class="sec-title">הפרטים שלי בבניין</h2>
      <div class="grid2"><label class="field"><span>שם תצוגה</span><input name="display_name" value="${m.display_name}" required maxlength="60"></label>
      <label class="field"><span>מספר דירה</span><input name="apartment" value="${m.apartment}" required maxlength="10"></label></div>
      <p class="form-error" role="alert"></p><button class="btn primary">שמירה</button></form>` : ''}

    <form class="card" id="profileForm" novalidate><h2 class="sec-title">חשבון</h2>
      <label class="field"><span>שם מלא</span><input name="full_name" value="${state.profile?.full_name || ''}" maxlength="80"></label>
      <p class="form-error" role="alert"></p><button class="btn ghost">עדכון</button></form>

    <div class="card menu">
      <a href="#/onboarding">${icon('building')} הצטרפות לבניין נוסף</a>
      ${inB ? '' : html`<a href="#/feedback">${icon('send')} דיווח על בעיה באפליקציה או הצעה</a>
      <button id="logout">${icon('logout')} התנתקות</button>`}
    </div></section>`.s;

  const page = root.querySelector('.page');
  page.querySelector('#avatarFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { state.profile = await api.setAvatar(f);
      state.avatars = new Map([...state.avatars, ...(await api.avatarUrls([state.user.id]).catch(() => []))]); toast('התמונה נשמרה', 'success'); render(root); }
    catch (ex) { toast(friendlyError(ex), 'error'); }
  });
  page.querySelector('#avatarDel')?.addEventListener('click', async () => {
    if (!(await confirmDialog('להסיר את תמונת הפרופיל?', 'הסרה'))) return;
    try { state.profile = await api.removeAvatar(); state.avatars.delete(state.user.id); toast('התמונה הוסרה', 'success'); render(root); }
    catch (ex) { toast(friendlyError(ex), 'error'); }
  });
  page.querySelector('#memberForm')?.addEventListener('submit', async (e) => {
    e.preventDefault(); const err = e.target.querySelector('.form-error');
    const { values, error } = validate(formData(e.target), { display_name: { label: 'שם', required: true, max: 60 }, apartment: { label: 'דירה', required: true, max: 10 } });
    if (error) { err.textContent = error; return; }
    try { await api.updateMyMembership(values); await refreshMembers(); toast('נשמר', 'success'); render(root); }
    catch (ex) { err.textContent = friendlyError(ex); }
  });
  page.querySelector('#profileForm').addEventListener('submit', async (e) => {
    e.preventDefault(); const err = e.target.querySelector('.form-error');
    const { values, error } = validate(formData(e.target), { full_name: { label: 'שם מלא', max: 80 } });
    if (error) { err.textContent = error; return; }
    try { state.profile = await api.updateProfile({ full_name: values.full_name || '' }); toast('נשמר', 'success'); }
    catch (ex) { err.textContent = friendlyError(ex); }
  });
  page.querySelector('#devNotif')?.addEventListener('change', async (e) => {
    const box = e.target;
    page.querySelector('#prefs').hidden = !box.checked;
    if (box.checked) {
      if (!(await enableNotifications())) { box.checked = false; page.querySelector('#prefs').hidden = true; toast('ההרשאה להתראות נחסמה בהגדרות הדפדפן', 'error'); return; }
      toast('ההתראות הופעלו', 'success');
    } else { await disableNotifications(); toast('ההתראות כובו'); }
    page.querySelector('#prefs').hidden = !box.checked;
  });
  page.querySelector('#prefs')?.addEventListener('change', async (e) => {
    const next = { ...(state.profile?.push_prefs || {}), [e.target.name]: e.target.checked };
    try { state.profile = await api.updateProfile({ push_prefs: next }); toast('נשמר', 'success'); }
    catch (ex) { e.target.checked = !e.target.checked; toast(friendlyError(ex), 'error'); }
  });
  page.querySelector('#bigText')?.addEventListener('change', (e) => {
    document.documentElement.classList.toggle('big-text', e.target.checked);
    localStorage.setItem('mybuilding.bigText', e.target.checked ? '1' : '0');
  });
  page.querySelector('#installBtn')?.addEventListener('click', promptInstall);
  const lo = page.querySelector('#logout'); if (lo) lo.onclick = async () => {
    if (await confirmDialog('להתנתק מהחשבון?', 'התנתקות')) { await forgetThisDevice(); await api.signOut(); go('#/login'); }
  };
}
