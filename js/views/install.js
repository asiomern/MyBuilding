// V2 "איך מוסיפים את האפליקציה למסך הבית?" (#/install?dev=ios|android|desktop&step=N)
// One instruction per screen, everyday words, a picture of the exact button and a bouncing arrow.
import { html } from '../lib/format.js';
import { icon, toast } from '../ui.js';
import { phoneArt, iosShareIcon, plusSquareIcon, dotsIcon, pointArrow, arrowLeft } from './art.js';
import { frame, cont, bindFrame, enterClass } from './wizard.js';
import { isStandalone, isIOS, canPrompt, promptInstall } from '../pwa.js';

const detect = () => (isIOS() ? 'ios' : /android/i.test(navigator.userAgent) ? 'android' : 'desktop');
const key = (ic, label, where = 'down') => html`<div class="ins-key ${where}">${where === 'up' ? pointArrow('up') : ''}
  <span class="ins-btn">${ic}<b>${label}</b></span>${where === 'down' ? pointArrow('down') : ''}</div>`;

// Drawn phone screens (accurate copies of the real buttons and labels), the button to press is highlighted
// and a big arrow points at it. Every word stays real text, so screen readers and big-text mode work.
const hl = (inner, dir = 'down') => html`<span class="hl-wrap ${dir}">${pointArrow(dir === 'down' ? 'down' : 'up')}<span class="hl">${inner}</span></span>`;
const page = html`<div class="mk-page"><i></i><i></i><i class="s"></i></div>`;
const homeGrid = html`<div class="mk-home">${[0, 1, 2, 3, 4].map(() => html`<i></i>`)}${hl(html`<span class="mk-app"><img src="assets/apple-touch-icon.png" alt=""><small>MyBuilding</small></span>`, 'up')}</div>`;
const mock = (os, inner) => html`<div class="mock ${os}" aria-hidden="true"><div class="mk-notch"></div>${inner}</div>`;
const MOCK = {
  ios: [
    () => mock('ios', html`${page}<div class="mk-url">asiomern.github.io</div><div class="mk-bar"><span>‹</span><span>›</span>${hl(iosShareIcon())}<span>▢</span><span>⧉</span></div>`),
    () => mock('ios', html`<div class="mk-sheet"><div class="mk-row">העתקה</div><div class="mk-row">הוספה לסימניות</div>${hl(html`<span class="mk-row on">הוספה למסך הבית ${plusSquareIcon()}</span>`, 'up')}<div class="mk-row">הדפסה</div></div>`),
    () => mock('ios', html`<div class="mk-top"><span>ביטול</span><b>הוספה למסך הבית</b>${hl(html`<span class="mk-add">הוסף</span>`, 'up')}</div><div class="mk-preview"><img src="assets/apple-touch-icon.png" alt=""><span>MyBuilding</span></div>`),
    () => mock('ios', homeGrid),
  ],
  android: [
    () => mock('android', html`<div class="mk-top a"><span class="mk-url a">asiomern.github.io</span>${hl(dotsIcon(true), 'up')}</div>${page}`),
    () => mock('android', html`<div class="mk-menu"><div class="mk-row">כרטיסייה חדשה</div><div class="mk-row">היסטוריה</div>${hl(html`<span class="mk-row on">${plusSquareIcon()} התקנת אפליקציה</span>`, 'up')}<div class="mk-row">הגדרות</div></div>`),
    () => mock('android', html`${page}<div class="mk-dialog"><b>להתקין את האפליקציה?</b><span>MyBuilding</span><div class="mk-dlg-btns"><span>ביטול</span>${hl(html`<span class="mk-add">התקנה</span>`, 'up')}</div></div>`),
    () => mock('android', homeGrid),
  ],
};

const GUIDES = {
  ios: [
    { title: 'לוחצים על כפתור השיתוף', text: 'בספארי, בשורה שבתחתית המסך (ריבוע עם חץ למעלה). בגרסאות חדשות של אייפון לוחצים קודם על שלוש הנקודות ⋯ ואז על "שיתוף".', pic: MOCK.ios[0] },
    { title: 'בוחרים "הוספה למסך הבית"', text: 'גוללים מעט למטה ברשימה שנפתחה, עד שרואים "הוספה למסך הבית".', pic: MOCK.ios[1] },
    { title: 'לוחצים "הוסף"', text: 'הכפתור נמצא בפינה העליונה של המסך.', pic: MOCK.ios[2] },
    { title: 'פותחים מהאייקון החדש', text: 'במסך הבית של הטלפון מופיע עכשיו האייקון של MyBuilding. פותחים את האפליקציה ממנו. רק כך אפשר לקבל התראות באייפון.', pic: MOCK.ios[3] },
  ],
  android: [
    { title: 'לוחצים על שלוש הנקודות', text: 'בכרום, בפינה העליונה של המסך.', pic: MOCK.android[0] },
    { title: 'בוחרים "התקנת אפליקציה"', text: 'לפעמים זה נקרא "הוספה למסך הבית".', pic: MOCK.android[1] },
    { title: 'מאשרים "התקנה"', text: 'בחלון שנפתח לוחצים "התקנה".', pic: MOCK.android[2] },
    { title: 'פותחים מהאייקון החדש', text: 'האייקון של MyBuilding מופיע עכשיו במסך הבית. מעכשיו פותחים ממנו.', pic: MOCK.android[3] },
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

  const keep = query.from ? `&from=${query.from}&ws=${query.ws || 0}` : '';
  // First screen: the user picks the phone. Always available, also when the app is already installed
  // (to help on another phone, or a neighbour).
  if (!GUIDES[query.dev]) {
    const here = detect();
    const opt = (k, label, sub) => html`<a class="pick dev-pick" href="#/install?dev=${k}&step=0${keep}"><span class="pick-txt"><b>${label}</b><small>${sub}${k === here ? ' · הטלפון הזה' : ''}</small></span>${arrowLeft()}</a>`;
    root.innerHTML = frame({ i: 0, total: 1, cancelHref: back, cancelLabel: 'חזרה', art: phoneArt(), title: 'על איזה טלפון מתקינים?',
      body: html`${isStandalone() ? html`<p class="ins-note">האפליקציה כבר מותקנת אצלך. ההסבר נשאר כאן תמיד, למשל כדי לעזור לשכן או להתקין בטלפון נוסף.</p>` : ''}
        <div class="dev-picks">${opt('ios', 'אייפון', 'בספארי')}${opt('android', 'אנדרואיד', 'בכרום')}</div>
        <p class="dev-switch"><a href="#/install?dev=desktop&step=0${keep}">התקנה במחשב</a></p>`,
      foot: here !== 'ios' && canPrompt() && !isStandalone() ? html`<button class="btn big primary" id="inst">התקנה מהירה בטלפון הזה ${arrowLeft()}</button>` : '' }).s;
    bindFrame(root);
    root.querySelector('#inst')?.addEventListener('click', async () => {
      if (await promptInstall()) { toast('האפליקציה הותקנה!', 'success'); location.replace('#/home'); }
    });
    root.querySelector('#wizCancel')?.addEventListener('click', (e) => { e.preventDefault(); backTo(); });
    return;
  }
  const dev = query.dev;
  const steps = GUIDES[dev];
  const i = Math.min(Math.max(parseInt(query.step, 10) || 0, 0), steps.length - 1);
  const st = steps[i];
  root.innerHTML = frame({
    i, total: steps.length, anim: enterClass('install-' + dev, i), cancelHref: back, cancelLabel: 'חזרה',
    skip: i < steps.length - 1 ? 'דילוג' : '',
    art: html`<div class="ins-pic">${st.pic()}</div>`, title: st.title,
    body: html`<p class="wiz-text">${st.text}</p>
      <p class="dev-switch"><a href="#/install${query.from ? `?from=${query.from}&ws=${query.ws || 0}` : ''}">לבחירת טלפון אחר</a></p>`,
    foot: i < steps.length - 1 ? cont('הבנתי, הלאה') : html`<button class="btn big primary" id="fin">סיימתי ${arrowLeft()}</button>`,
  }).s;
  bindFrame(root, { onSkip: backTo });
  root.querySelector('#next')?.addEventListener('click', () => { location.hash = `#/install?dev=${dev}&step=${i + 1}${keep}`; });
  root.querySelector('#fin')?.addEventListener('click', backTo);
  root.querySelector('#wizCancel')?.addEventListener('click', (e) => { e.preventDefault(); backTo(); });
}
