import { html, friendlyError, validate } from '../lib/format.js';
import { icon, toast, formData } from '../ui.js';
import * as api from '../api.js';
import { VERSION as PRIVACY_VERSION } from './privacy-text.js';
import { VERSION as TERMS_VERSION } from './terms-text.js';

export function render(root, { query }) {
  let mode = ['signup', 'forgot'].includes(query.mode) ? query.mode : 'signin';
  const draw = () => {
    root.innerHTML = html`<section class="auth-wrap">
      <div class="auth-hero">
        <div class="auth-logo">${icon('building')}</div>
        <h1>MyBuilding</h1>
        <p>הבניין שלכם, במקום אחד. הודעות, השאלות, עזרה הדדית ותקלות – בלי לאבד דבר בקבוצת הוואטסאפ.</p>
      </div>
      <div class="card auth-card">
        ${mode === 'forgot' ? html`<h2 class="sec-title">איפוס סיסמה</h2>
          <p class="small">כתבו את האימייל שאיתו נרשמתם. נשלח אליו קישור לבחירת סיסמה חדשה.</p>` : html`<div class="seg" role="tablist">
          <button role="tab" class="${mode === 'signin' ? 'on' : ''}" data-mode="signin" aria-selected="${mode === 'signin'}">כניסה</button>
          <button role="tab" class="${mode === 'signup' ? 'on' : ''}" data-mode="signup" aria-selected="${mode === 'signup'}">הרשמה</button>
        </div>`}
        <form id="authForm" novalidate>
          ${mode === 'signup' ? html`<label class="field"><span>שם מלא</span>
            <input name="full_name" autocomplete="name" required maxlength="80"></label>` : ''}
          <label class="field"><span>אימייל</span>
            <input name="email" type="email" dir="ltr" autocomplete="email" required></label>
          ${mode !== 'forgot' ? html`<label class="field"><span>סיסמה</span>
            <input name="password" type="password" dir="ltr" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" required minlength="6"></label>` : ''}
          ${mode === 'signup' ? html`<label class="consent-row"><input type="checkbox" name="consent" id="consent" required aria-describedby="consentHelp">
            <span>אני בן/בת 18 ומעלה, וקראתי ואני מסכים/ה ל<a href="#/terms">תנאי השימוש</a> ול<a href="#/privacy">מדיניות הפרטיות</a></span></label>
            <p class="consent-help" id="consentHelp">הסימון נדרש כדי לפתוח חשבון.</p>` : ''}
          <p class="form-error" role="alert"></p>
          <button class="btn primary block" type="submit">${mode === 'signup' ? 'יצירת חשבון' : mode === 'forgot' ? 'שליחת קישור' : 'כניסה'}</button>
        </form>
        ${mode === 'signin' ? html`<button class="btn ghost block" data-mode="forgot">שכחתי סיסמה</button>` : ''}
        ${mode === 'forgot' ? html`<button class="btn ghost block" data-mode="signin">חזרה לכניסה</button>` : ''}
      </div>
      <p class="auth-legal"><a href="#/terms">תנאי שימוש</a> · <a href="#/privacy">מדיניות פרטיות</a> · <a href="#/accessibility">נגישות</a></p></section>`.s;
    root.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => { mode = b.dataset.mode; draw(); });
    root.querySelector('#authForm').onsubmit = submit;
  };

  async function submit(e) {
    e.preventDefault();
    const form = e.target, err = form.querySelector('.form-error'), btn = form.querySelector('button[type=submit]');
    if (mode === 'forgot') {
      const email = form.email.value.trim();
      if (!/^\S+@\S+\.\S+$/.test(email)) { err.textContent = 'כתובת אימייל לא תקינה'; return; }
      btn.disabled = true; err.textContent = '';
      try {
        await api.requestPasswordReset(email);
        // same message whether or not the address exists (does not reveal who is registered)
        form.outerHTML = html`<p class="success-box" role="status">אם הכתובת רשומה – נשלח אליה קישור. פתחו את המייל <b>בטלפון הזה</b> ולחצו על הקישור.</p>`.s;
      } catch (ex) { err.textContent = friendlyError(ex); btn.disabled = false; }
      return;
    }
    const { values, error } = validate(formData(form), {
      ...(mode === 'signup' ? { full_name: { label: 'שם מלא', required: true, min: 2, max: 80 } } : {}),
      email: { label: 'אימייל', required: true, max: 200 },
      password: { label: 'סיסמה', required: true, min: 6, max: 72 },
    });
    if (error) { err.textContent = error; return; }
    if (mode === 'signup' && !form.consent.checked) { err.textContent = 'כדי לפתוח חשבון צריך לסמן שקראת את תנאי השימוש ואת מדיניות הפרטיות ושאת/ה מסכים/ה להם'; form.consent.focus(); return; }
    if (!/^\S+@\S+\.\S+$/.test(values.email)) { err.textContent = 'כתובת אימייל לא תקינה'; return; }
    btn.disabled = true; err.textContent = '';
    try {
      if (mode === 'signup') {
        const data = await api.signUp(values.email, values.password, values.full_name, PRIVACY_VERSION, TERMS_VERSION);
        if (!data.session) { toast('נשלח אליך מייל לאישור החשבון. לאחר האישור אפשר להתחבר.', 'success'); mode = 'signin'; draw(); }
      } else {
        await api.signIn(values.email, values.password);
      }
      // onAuthStateChange in app.js loads context and routes
    } catch (ex) {
      // the server refuses accounts without consent (migration 012) – Supabase reports it as a database error
      err.textContent = mode === 'signup' && /privacy_consent_required|Database error saving new user/i.test(ex?.message || '') ? 'כדי לפתוח חשבון צריך לאשר את תנאי השימוש ואת מדיניות הפרטיות. רעננו את המסך ונסו שוב' : friendlyError(ex);
      btn.disabled = false;
    }
  }
  draw();
}
