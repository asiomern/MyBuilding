// V2 new listing / request / announcement wizard (#/s/:service/new?step=N), one question per screen.
//  give: למסור או למכור? → מה? → תמונה (רשות) → מחיר (רק במכירה) → סיכום → הצלחה
//  help: מה צריך? (עזרה / השאלה) → מה בדיוק? → פרטים (רשות) → סיכום → הצלחה
//  news: כותרת → תוכן → [ועד: רשמית?] → סיכום → הצלחה
import { html, friendlyError } from '../lib/format.js';
import { icon } from '../ui.js';
import { isManager } from '../state.js';
import * as api from '../api.js';
import { successArt, arrowLeft } from './art.js';
import { frame, cont, draft, bindFrame, enterClass } from './wizard.js';
import { SERVICES, priceText } from './service.js';

let photo = null, photoUrl = '';   // the chosen file lives in memory (cannot be stored in sessionStorage)

function stepsOf(key, d) {
  if (key === 'give') return ['mode', 'what', 'photo', ...(d.mode === 'sale' ? ['price'] : []), 'summary'];
  if (key === 'help') return ['type', 'what', 'details', 'summary'];
  return ['what', 'details', ...(isManager() ? ['official'] : []), 'summary'];
}

export async function render(root, { params, query }) {
  const key = params.service, s = SERVICES[key];
  if (!s) return location.replace('#/home');
  document.body.classList.add('wizard-mode');
  const store = draft('v2.postDraft.' + key);
  let d = store.load();
  if (!d || query.step === undefined) {
    d = { mode: '', type: '', title: '', body: '', price: '', official: false };
    store.save(d); photo = null; photoUrl = '';
    if (query.step === undefined) return location.replace(`#/s/${key}/new?step=0`);
  }
  if (d.published) { store.clear(); return location.replace(`#/s/${key}`); }

  const list = stepsOf(key, d);
  const i = Math.min(Math.max(parseInt(query.step, 10) || 0, 0), list.length - 1);
  const name = list[i];
  const go = (n) => { store.save(d); location.hash = `#/s/${key}/new?step=${n}`; };
  const next = () => go(i + 1);
  const anim = enterClass('post-' + key, i);
  const pick = (attr, val, label, sub, on) => html`<button class="pick" role="radio" aria-checked="${on ? 'true' : 'false'}" data-${attr}="${val}">
    <span>${label}${sub ? html`<small>${sub}</small>` : ''}</span><span class="tick">${icon('check')}</span></button>`;
  const F = (o) => frame({ i, total: list.length, anim, cancelHref: `#/s/${key}`, art: i === 0 ? s.art() : null, ...o });

  let out;
  if (name === 'mode') out = F({ title: 'למסור או למכור?', body: html`<div role="radiogroup" aria-labelledby="wizTitle">
      ${pick('mode', 'give', 'למסור בחינם', 'לשכן שצריך', d.mode === 'give')}${pick('mode', 'sale', 'למכור', 'במחיר שתבחרו', d.mode === 'sale')}</div>` });
  else if (name === 'type') out = F({ title: 'במה אפשר לעזור לך?', body: html`<div role="radiogroup" aria-labelledby="wizTitle">
      ${pick('type', 'help', 'בקשת עזרה', 'למשל: לקבל חבילה, להשקות עציצים', d.type === 'help')}
      ${pick('type', 'lend', 'לשאול חפץ', 'למשל: מקדחה, סולם, עגלה', d.type === 'lend')}</div>` });
  else if (name === 'what') {
    const t = key === 'give' ? 'מה ' + (d.mode === 'sale' ? 'מוכרים?' : 'מוסרים?') : key === 'help' ? (d.type === 'lend' ? 'איזה חפץ צריך?' : 'במה צריך עזרה?') : 'מה הכותרת?';
    const ph = key === 'give' ? 'למשל: ספה תלת מושבית' : key === 'help' ? (d.type === 'lend' ? 'למשל: מקדחה' : 'למשל: לקבל חבילה ביום שלישי') : 'למשל: ניקיון חדר המדרגות';
    out = F({ title: t, body: html`<label class="sr-only" for="tIn">${t}</label>
      <input class="big-input text" id="tIn" maxlength="120" placeholder="${ph}" value="${d.title}">
      <p class="hint">משפט קצר אחד</p>`, foot: cont('המשך', d.title.trim().length < 2) });
  } else if (name === 'details') {
    out = F({ title: key === 'news' ? 'מה רוצים לספר?' : 'עוד פרטים?', body: html`<label class="sr-only" for="bIn">פרטים</label>
      <textarea class="big-text-area" id="bIn" rows="6" maxlength="2000" placeholder="${key === 'news' ? 'כתבו כאן את ההודעה' : 'לא חובה. למשל: מתי ואיפה'}">${d.body}</textarea>`,
      foot: cont(key === 'news' ? 'המשך' : (d.body ? 'המשך' : 'דילוג, בלי פרטים'), key === 'news' && d.body.trim().length < 2) });
  } else if (name === 'photo') {
    out = F({ title: 'רוצים להוסיף תמונה?', body: html`
      <label class="photo-pick">${photoUrl ? html`<img src="${photoUrl}" alt="התמונה שנבחרה">` : html`${icon('image')}<span>לבחירת תמונה</span>`}
        <input type="file" id="pIn" accept="image/jpeg,image/png,image/webp" class="sr-only"></label>
      ${photoUrl ? html`<button class="link-btn" id="pDel">הסרת התמונה</button>` : html`<p class="hint">לא חובה. תמונה עוזרת לשכנים להבין מה זה.</p>`}`,
      foot: cont(photoUrl ? 'המשך' : 'המשך בלי תמונה') });
  } else if (name === 'price') {
    out = F({ title: 'מה המחיר?', body: html`<div class="price-in"><label class="sr-only" for="prIn">מחיר בשקלים</label>
      <input class="big-input" id="prIn" inputmode="numeric" maxlength="6" placeholder="0" value="${d.price}" dir="ltr"><span>₪</span></div>`,
      foot: cont('המשך', !(Number(d.price) > 0)) });
  } else if (name === 'official') {
    out = F({ title: 'הודעה רשמית מהוועד?', body: html`<div role="radiogroup" aria-labelledby="wizTitle">
      ${pick('off', '1', 'כן, הודעה רשמית', 'תסומן כהודעת ועד ותופיע ראשונה', d.official)}
      ${pick('off', '0', 'לא, הודעה רגילה', '', !d.official)}</div>` });
  } else {
    const rows = [
      key === 'give' ? ['gift', 'סוג', d.mode === 'sale' ? 'למכירה' : 'למסירה בחינם', 'mode'] : null,
      key === 'help' ? ['heart', 'סוג', d.type === 'lend' ? 'לשאול חפץ' : 'בקשת עזרה', 'type'] : null,
      ['edit', key === 'news' ? 'כותרת' : 'מה', d.title, 'what'],
      d.body ? ['chat', key === 'news' ? 'תוכן' : 'פרטים', d.body.length > 80 ? d.body.slice(0, 80) + '…' : d.body, 'details'] : null,
      key === 'give' ? ['image', 'תמונה', photoUrl ? 'יש תמונה' : 'בלי תמונה', 'photo'] : null,
      key === 'give' && d.mode === 'sale' ? ['cart', 'מחיר', priceText(d.price), 'price'] : null,
      key === 'news' && isManager() ? ['shield', 'סוג', d.official ? 'הודעה רשמית מהוועד' : 'הודעה רגילה', 'official'] : null,
    ].filter(Boolean);
    out = F({ title: 'בדיקה אחרונה', body: html`
      ${photoUrl && key === 'give' ? html`<img class="sum-photo" src="${photoUrl}" alt="">` : ''}
      <div class="sum-list">${rows.map(([ic, lbl, val, step]) => html`<div class="sum-row">${icon(ic)}<div><small>${lbl}</small><b>${val}</b></div>
        <button class="edit-link" data-edit="${step}">שינוי</button></div>`)}</div><div id="err"></div>`,
      foot: html`<button class="btn big primary" id="publish">פרסום ${arrowLeft()}</button>` });
  }
  root.innerHTML = out.s;
  bindFrame(root);

  const nextBtn = root.querySelector('#next');
  root.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { d.mode = b.dataset.mode; if (d.mode !== 'sale') d.price = ''; next(); }));
  root.querySelectorAll('[data-type]').forEach((b) => b.addEventListener('click', () => { d.type = b.dataset.type; next(); }));
  root.querySelectorAll('[data-off]').forEach((b) => b.addEventListener('click', () => { d.official = b.dataset.off === '1'; next(); }));
  const tIn = root.querySelector('#tIn');
  tIn?.addEventListener('input', () => { d.title = tIn.value; nextBtn.disabled = d.title.trim().length < 2; store.save(d); });
  tIn?.addEventListener('keydown', (e) => { if (e.key === 'Enter' && d.title.trim().length >= 2) next(); });
  const bIn = root.querySelector('#bIn');
  bIn?.addEventListener('input', () => {
    d.body = bIn.value; store.save(d);
    if (key === 'news') nextBtn.disabled = d.body.trim().length < 2;
    else nextBtn.innerHTML = html`${d.body ? 'המשך' : 'דילוג, בלי פרטים'} ${arrowLeft()}`.s;
  });
  const prIn = root.querySelector('#prIn');
  prIn?.addEventListener('input', () => { prIn.value = prIn.value.replace(/\D/g, ''); d.price = prIn.value; nextBtn.disabled = !(Number(d.price) > 0); store.save(d); });
  root.querySelector('#pIn')?.addEventListener('change', (e) => {
    const f = e.target.files[0]; if (!f) return;
    photo = f; if (photoUrl) URL.revokeObjectURL(photoUrl); photoUrl = URL.createObjectURL(f); render(root, { params, query });
  });
  root.querySelector('#pDel')?.addEventListener('click', () => { photo = null; if (photoUrl) URL.revokeObjectURL(photoUrl); photoUrl = ''; render(root, { params, query }); });
  nextBtn?.addEventListener('click', next);
  root.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => go(list.indexOf(b.dataset.edit))));

  root.querySelector('#publish')?.addEventListener('click', async (ev) => {
    const b = ev.currentTarget; b.disabled = true; b.textContent = 'מפרסמים…';
    try {
      const image_paths = key === 'give' && photo ? await api.uploadImages([photo]) : [];
      const kind = key === 'give' ? 'give' : key === 'help' ? (d.type === 'lend' ? 'lend' : 'help') : (d.official && isManager() ? 'announcement' : 'general');
      const post = await api.createPost({ kind, title: d.title.trim(), body: d.body.trim(), category: '', image_paths,
        price: key === 'give' && d.mode === 'sale' ? Number(d.price) : null, status: kind === 'lend' ? 'available' : 'open' });
      d.published = true; store.save(d); photo = null; photoUrl = '';
      root.innerHTML = html`<section class="done wiz-enter">${successArt()}
        <h1 tabindex="-1">${key === 'news' ? 'ההודעה פורסמה!' : key === 'give' ? 'הפריט פורסם!' : 'הבקשה נשלחה לשכנים!'}</h1>
        <p><b>${post.title}</b></p>
        <p class="muted">${key === 'news' ? 'כל השכנים רואים אותה עכשיו.' : 'השכנים כבר רואים את זה, ויוכלו לפנות אליך בהודעה פרטית.'}</p>
        <a class="btn big primary" href="#/s/${key}?id=${post.id}" id="done" style="margin-top:18px">לצפייה ${arrowLeft()}</a>
        <a class="btn big white" href="#/home" style="margin-top:10px">חזרה לבית</a></section>`.s;
      root.querySelector('h1').focus();
      root.querySelectorAll('.done a').forEach((a) => a.addEventListener('click', (e2) => { e2.preventDefault(); store.clear(); location.replace(a.getAttribute('href')); }));
    } catch (ex) {
      b.disabled = false; b.innerHTML = html`פרסום ${arrowLeft()}`.s;
      root.querySelector('#err').innerHTML = html`<div class="warn-box" role="alert">משהו לא עבד: ${friendlyError(ex)}. הפרטים נשמרו, אפשר לנסות שוב.</div>`.s;
    }
  });
}
