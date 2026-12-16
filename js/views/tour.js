// Short welcome tour for new residents: 4 big, simple screens. Skippable; shown once; can be replayed from the profile.
import { html } from '../lib/format.js';
import { icon } from '../ui.js';
import { state } from '../state.js';
import * as api from '../api.js';
import { go } from '../app.js';

const STEPS = [
  ['building', 'ברוכים הבאים לבניין!', 'כאן מוצאים חניה פנויה, עוזרים לשכנים ומתעדכנים במה שקורה בבניין. רק דיירי הבניין רואים את המידע.'],
  ['car', 'חניה', 'בראש מסך הבית רואים כמה חניות פנויות עכשיו. לוחצים, בוחרים חניה, והיא שלכם.'],
  ['heart', 'עזרה, מסירה והודעות', 'מתחת לחניה יש שלושה כפתורים: עזרה בין שכנים, מסירה ומכירה, והודעות הבניין.'],
  ['user', 'למטה במסך', 'שלושה כפתורים: בית, "איך משתמשים?" ו"האזור שלי", שם נמצאים הפרטים, ההודעות וההגדרות שלכם.'],
];

export async function render(root) {
  let i = 0;
  const finish = async () => {
    try { state.profile = await api.updateProfile({ onboarded_at: new Date().toISOString() }); } catch { /* not critical */ }
    go('#/home');
  };
  const draw = () => {
    const [ic, title, text] = STEPS[i], last = i === STEPS.length - 1;
    root.innerHTML = html`<section class="page narrow tour" aria-labelledby="tourTitle">
      <div class="row between"><span class="muted">שלב ${i + 1} מתוך ${STEPS.length}</span>
        <button class="btn ghost sm" id="skip">דילוג</button></div>
      <div class="card tour-card">
        <span class="tour-ic">${icon(ic)}</span>
        <h1 id="tourTitle" tabindex="-1">${title}</h1>
        <p>${text}</p>
        <div class="dots" aria-hidden="true">${STEPS.map((_, k) => html`<i class="${k === i ? 'on' : ''}"></i>`)}</div>
      </div>
      <div class="row gap tour-nav">
        ${i > 0 ? html`<button class="btn ghost" id="prev">הקודם</button>` : ''}
        <button class="btn primary grow" id="next">${last ? 'בואו נתחיל' : 'הבא'}</button></div></section>`.s;
    root.querySelector('#tourTitle').focus();
    root.querySelector('#skip').onclick = finish;
    root.querySelector('#prev')?.addEventListener('click', () => { i--; draw(); });
    root.querySelector('#next').onclick = () => (last ? finish() : (i++, draw()));
  };
  draw();
}
