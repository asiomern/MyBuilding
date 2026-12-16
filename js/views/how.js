// V2 "איך משתמשים?": one short card per service, plus replaying the welcome tour.
import { html } from '../lib/format.js';
import { parkingArt, helpArt, giveArt, newsArt, arrowLeft } from './art.js';

const CARDS = [
  [parkingArt, 'מצאתם חניה פנויה?', 'בבית רואים מיד כמה חניות פנויות. לוחצים "לחניות הפנויות", ואז "אני רוצה את החניה". זהו, החניה שלכם.'],
  [parkingArt, 'יש לכם חניה פנויה?', 'לוחצים "יש לי חניה פנויה", בוחרים יום, משעה ועד שעה, ומפרסמים. השכנים רואים אותה מיד.'],
  [helpArt, 'עזרה בין שכנים', 'צריכים עזרה עם חבילה, או לשאול כלי? מבקשים מהשכנים.'],
  [giveArt, 'מסירה ומכירה', 'חפץ שכבר לא צריך? מוסרים או מוכרים לשכנים.'],
  [newsArt, 'הודעות הבניין', 'הודעות מהוועד ודיווח על תקלה בבניין.'],
];

export async function render(root) {
  root.innerHTML = html`
    <div class="v2-head"><h1>איך משתמשים?</h1></div>
    ${CARDS.map(([art, title, text]) => html`<article class="how-card still">${art()}<div><h2>${title}</h2><p>${text}</p></div></article>`)}
    <a class="btn big soft" href="#/tour" style="margin-top:6px">לצפות שוב בהדרכה ${arrowLeft()}</a>`.s;
}
