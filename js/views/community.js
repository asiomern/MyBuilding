// "קהילה" hub: every service as a large, clearly-labelled tile (one tap to any module).
import { html } from '../lib/format.js';
import { icon } from '../ui.js';
import { isManager } from '../state.js';

export const SERVICES = [
  ['#/board', 'chat', 'לוח הודעות', 'הודעות, שאלות והמלצות'],
  ['#/issues', 'wrench', 'תקלות', 'דיווח ומעקב טיפול'],
  ['#/calendar', 'calendar', 'לוח שנה', 'אירועים, אסיפות והפסקות'],
  ['#/polls', 'poll', 'סקרים והצבעות', 'מה דעתכם?'],
  ['#/board?kind=lend', 'tool', 'השאלת חפצים', 'כלים וציוד בין שכנים'],
  ['#/board?kind=help', 'heart', 'עזרה הדדית', 'חבילות, קניות, חיות מחמד'],
  ['#/parking', 'car', 'שיתוף חניות', 'חניה פנויה לזמן קצר'],
  ['#/pros', 'phone', 'בעלי מקצוע', 'מומלצים ע"י השכנים'],
  ['#/group-buys', 'cart', 'רכישות קבוצתיות', 'קונים יחד, חוסכים יחד'],
  ['#/board?kind=give', 'gift', 'מסירה ומכירה', 'יד שנייה בבניין'],
  ['#/board?kind=lost_found', 'search', 'אבדות ומציאות', 'איבדתם? מצאתם?'],
  ['#/messages', 'mail', 'הודעות פרטיות', 'שיחה אישית עם שכן'],
  ['#/committee', 'shield', 'ועד הבית', 'מסמכים, החלטות וכספים'],
];

export function render(root) {
  root.innerHTML = html`<h1 class="page-title">קהילה</h1>
    <nav class="services" aria-label="שירותי הבניין">
      ${SERVICES.map(([href, ic, t, d]) => html`<a class="service" href="${href}">
        <span class="service-ic">${icon(ic)}</span><b>${t}</b><small>${d}</small></a>`)}
      ${isManager() ? html`<a class="service" href="#/admin"><span class="service-ic">${icon('users')}</span><b>ניהול דיירים</b><small>אישורים, תפקידים, קוד הזמנה</small></a>` : ''}
    </nav>`.s;
}
