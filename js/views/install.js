// V2 "איך מוסיפים את האפליקציה למסך הבית?" (#/install?dev=ios|android|desktop&step=N)
// One instruction per screen, everyday words, a picture of the exact button and a bouncing arrow.
import { html } from '../lib/format.js';
import { icon, toast } from '../ui.js';
import { phoneArt, successArt, iosShareIcon, plusSquareIcon, dotsIcon, pointArrow, arrowLeft } from './art.js';
import { frame, cont, bindFrame, enterClass } from './wizard.js';
import { isStandalone, isIOS, canPrompt, promptInstall } from '../pwa.js';

const detect = () => (isIOS() ? 'ios' : /android/i.test(navigator.userAgent) ? 'android' : 'desktop');
const key = (ic, label, where = 'down') => html`<div class="ins-key ${where}">${where === 'up' ? pointArrow('up') : ''}
  <span class="ins-btn">${ic}<b>${label}</b></span>${where === 'down' ? pointArrow('down') : ''}</div>`;

const GUIDES = {
  ios: [
    { title: 'לוחצים על כפתור השיתוף', text: 'בספארי, בשורה שבתחתית המסך. בגרסאות חדשות של אייפון לוחצים קודם על שלוש הנקודות ⋯ ואז על "שיתוף".', pic: () => key(iosShareIcon(), 'שיתוף') },
    { title: 'בוחרים "הוספה למסך הבית"', text: 'גוללים מעט למטה ברשימה שנפתחה, עד שרואים "הוספה למסך הבית".', pic: () => key(plusSquareIcon(), 'הוספה למסך הבית', 'up') },
    { title: 'לוחצים "הוסף"', text: 'הכפתור נמצא בפינה העליונה של המסך.', pic: () => key(icon('check'), 'הוסף', 'up') },
    { title: 'פותחים מהאייקון החדש', text: 'במסך הבית של הטלפון מופיע עכשיו האייקון של MyBuilding. פותחים את האפליקציה ממנו. רק כך אפשר לקבל התראות באייפון.', pic: () => phoneArt() },
  ],
  android: [
    { title: 'לוחצים על שלוש הנקודות', text: 'בכרום, בפינה העליונה של המסך.', pic: () => key(dotsIcon(true), 'תפריט', 'up') },
    { title: 'בוחרים "התקנת אפליקציה"', text: 'לפעמים זה נקרא "הוספה למסך הבית".', pic: () => key(plusSquareIcon(), 'התקנת אפליקציה', 'up') },
    { title: 'מאשרים "התקנה"', text: 'בחלון שנפתח לוחצים "התקנה".', pic: () => key(icon('check'), 'התקנה') },
    { title: 'פותחים מהאייקון החדש', text: 'האייקון של MyBuilding מופיע עכשיו במסך הבית. מעכשיו פותחים ממנו.', pic: () => phoneArt() },
  ],
  desktop: [
    { title: 'לוחצים על סמל ההתקנה', text: 'בשורת הכתובת של הדפדפן (כרום או אדג׳) מופיע סמל קטן של מחשב עם חץ. לוחצים עליו.', pic: () => key(icon('download'), 'התקנה', 'up') },
    { title: 'מאשרים "התקנה"', text: 'האפליקציה תיפתח בחלון משלה, ותופיע בתפריט ההתחלה.', pic: () => phoneArt() },
  ],
};

export async function render(root, { query }) {
  document.body.classList.add('wizard-mode');
  const back = query.from === 'welcome' ? `#/welcome?step=${parseInt(query.ws, 10) || 0}` : '#/how';
  const backTo = () => location.replace(back);

  if (isStandalone()) {
    root.innerHTML = frame({ i: 0, total: 1, cancelHref: back, cancelLabel: 'חזרה', art: successArt(), title: 'האפליקציה כבר מותקנת',
      body: html`<p class="wiz-text">פתחת את MyBuilding מהאייקון שבמסך הבית. אין צורך לעשות דבר.</p>`,
      foot: html`<a class="btn big primary" href="#/home">לדף הבית ${arrowLeft()}</a>` }).s;
    return bindFrame(root);
  }

  const dev = GUIDES[query.dev] ? query.dev : detect();
  // Android/desktop with the browser's own install prompt: one button is enough
  if (dev !== 'ios' && canPrompt() && query.step === undefined) {
    root.innerHTML = frame({ i: 0, total: 1, cancelHref: back, cancelLabel: 'חזרה', art: phoneArt(), title: 'מוסיפים את האפליקציה למסך הבית',
      body: html`<p class="wiz-text">לוחצים על הכפתור, ומאשרים "התקנה" בחלון שנפתח.</p>`,
      foot: html`<button class="btn big primary" id="inst">התקנה ${arrowLeft()}</button>
        <a class="btn big white" href="#/install?dev=${dev}&step=0" style="margin-top:10px">להסבר צעד אחר צעד</a>` }).s;
    bindFrame(root);
    root.querySelector('#inst').addEventListener('click', async () => {
      if (await promptInstall()) { toast('האפליקציה הותקנה!', 'success'); location.replace('#/home'); }
    });
    return;
  }

  const steps = GUIDES[dev];
  const i = Math.min(Math.max(parseInt(query.step, 10) || 0, 0), steps.length - 1);
  const st = steps[i];
  const other = { ios: 'אייפון', android: 'אנדרואיד', desktop: 'מחשב' };
  root.innerHTML = frame({
    i, total: steps.length, anim: enterClass('install-' + dev, i), cancelHref: back, cancelLabel: 'חזרה',
    skip: i < steps.length - 1 ? 'דילוג' : '',
    art: html`<div class="ins-pic">${st.pic()}</div>`, title: st.title,
    body: html`<p class="wiz-text">${st.text}</p>
      ${i === 0 ? html`<p class="dev-switch">ההסבר מתאים ל${other[dev]}. <span>יש לך מכשיר אחר?</span>
        ${Object.keys(GUIDES).filter((k) => k !== dev).map((k) => html` <a href="#/install?dev=${k}&step=0${query.from ? `&from=${query.from}&ws=${query.ws || 0}` : ''}">${other[k]}</a>`)}</p>` : ''}`,
    foot: i < steps.length - 1 ? cont('הבנתי, הלאה') : html`<button class="btn big primary" id="fin">סיימתי ${arrowLeft()}</button>`,
  }).s;
  bindFrame(root, { onSkip: backTo });
  root.querySelector('#next')?.addEventListener('click', () => { location.hash = `#/install?dev=${dev}&step=${i + 1}${query.from ? `&from=${query.from}&ws=${query.ws || 0}` : ''}`; });
  root.querySelector('#fin')?.addEventListener('click', backTo);
  root.querySelector('#wizCancel')?.addEventListener('click', (e) => { e.preventDefault(); backTo(); });
}
