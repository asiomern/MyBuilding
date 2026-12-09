import { html } from '../lib/format.js';
import { icon } from '../ui.js';

export function render(root) {
  root.innerHTML = html`<section class="auth-wrap"><div class="card setup">
    <div class="auth-logo">${icon('building')}</div>
    <h1>MyBuilding – נדרש חיבור ל-Supabase</h1>
    <p>האפליקציה עדיין לא מחוברת למסד נתונים. כדי להפעיל אותה:</p>
    <ol>
      <li>צרו פרויקט חינמי ב-<a href="https://supabase.com" target="_blank" rel="noopener">supabase.com</a>.</li>
      <li>ב-<b>SQL Editor</b> הריצו את כל הקובץ <code>DATABASE_SCHEMA.sql</code>.</li>
      <li>העתיקו את <b>Project URL</b> ואת המפתח <b>anon public</b> (Settings → API) לקובץ <code>js/config.js</code>.</li>
      <li>רעננו את הדף.</li>
    </ol>
    <p class="muted small">הוראות מלאות בקובץ README.md. אין להכניס את מפתח ה-service_role לקוד.</p>
  </div></section>`.s;
}
