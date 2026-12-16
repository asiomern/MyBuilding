// V2 "איך משתמשים?": the welcome guide again, installing to the home screen, notifications, and one card per service.
import { html } from '../lib/format.js';
import { parkingArt, helpArt, giveArt, newsArt, phoneArt, bellArt, buildingArt, arrowLeft } from './art.js';
import { isStandalone } from '../pwa.js';

const CARDS = [
  [parkingArt, 'מצאתם חניה פנויה?', 'בבית רואים מיד כמה חניות פנויות. לוחצים "לחניות הפנויות", ואז "אני רוצה את החניה". זהו, החניה שלכם.'],
  [parkingArt, 'יש לכם חניה פנויה?', 'לוחצים "יש לי חניה פנויה", בוחרים יום, משעה ועד שעה, ומפרסמים. השכנים רואים אותה מיד.'],
  [helpArt, 'עזרה בין שכנים', 'צריכים עזרה עם חבילה, או לשאול כלי? מבקשים מהשכנים.'],
  [giveArt, 'מסירה ומכירה', 'חפץ שכבר לא צריך? מוסרים או מוכרים לשכנים.'],
  [newsArt, 'הודעות הבניין', 'הודעות מהוועד ומהשכנים. הודעה רשמית של הוועד מסומנת בבירור.'],
];

export async function render(root) {
  root.innerHTML = html`
    <div class="v2-head"><h1>איך משתמשים?</h1></div>
    <a class="how-big" href="#/welcome?step=0">${buildingArt('still')}<span><b>לצפות בהדרכה</b><small>סיור קצר בכל מה שיש באפליקציה</small></span>${arrowLeft()}</a>
    ${isStandalone() ? '' : html`<a class="how-big install" href="#/install">${phoneArt('still')}<span><b>איך מוסיפים את האפליקציה למסך הבית?</b><small>פותחים בלחיצה אחת, ומקבלים התראות</small></span>${arrowLeft()}</a>`}
    <a class="how-big notify" href="#/notify">${bellArt('still')}<span><b>התראות לטלפון</b><small>לדעת מיד כשמתפנה חניה</small></span>${arrowLeft()}</a>
    <h2 class="section-title">בקצרה</h2>
    ${CARDS.map(([art, title, text]) => html`<article class="how-card still">${art()}<div><h2>${title}</h2><p>${text}</p></div></article>`)}`.s;
}
