// New / edit post, and new / edit fault report.
import { html, KINDS, CATEGORIES, validate, friendlyError } from '../lib/format.js';
import { icon, toast, formData, hydrateImages, loading } from '../ui.js';
import { state, isManager, me } from '../state.js';
import * as api from '../api.js';
import { go } from '../app.js';

export async function render(root, { params, query, isCurrent }) {
  const isIssue = query.type === 'issue';
  let item = null;
  if (params.id) {
    root.innerHTML = loading().s;
    item = isIssue ? await api.getIssue(params.id) : await api.getPost(params.id);
    if (!isCurrent()) return;
    if (!item) { toast('הפריט לא נמצא', 'error'); return go('#/board'); }
    const owner = isIssue ? item.reporter_id : item.author_id;
    if (owner !== me() && !isManager() && !(item.is_shared && !isIssue)) { toast('אין לך הרשאה לערוך', 'error'); return go(isIssue ? `#/issue/${item.id}` : `#/post/${item.id}`); }
  }
  if (!params.id && !isIssue && !query.kind) return chooser(root);

  let kind = isIssue ? null : (item?.kind || (KINDS[query.kind] ? query.kind : 'general'));
  if (kind === 'announcement' && !isManager()) kind = 'general';
  let keepPaths = [...(item?.image_paths || [])];
  let newFiles = [];

  const draw = () => {
    const cats = CATEGORIES[kind] || null;
    root.innerHTML = html`<section class="narrow">
      <a class="back" href="${item ? (isIssue ? `#/issue/${item.id}` : `#/post/${item.id}`) : '#/new'}">${icon('back')} חזרה</a>
      <h1 class="page-title">${item ? 'עריכה' : isIssue ? 'דיווח על תקלה' : 'פרסום חדש'}</h1>
      <form id="composeForm" class="card" novalidate>
        ${!isIssue ? html`<label class="field"><span>סוג הפרסום</span>
          <select name="kind" id="kindSel" ${item && !isManager() && item.kind === 'announcement' ? 'disabled' : ''}>
          ${Object.entries(KINDS).filter(([k]) => k !== 'announcement' || isManager())
            .map(([k, v]) => html`<option value="${k}" ${k === kind ? 'selected' : ''}>${v.label}</option>`)}</select></label>` : ''}
        ${cats ? html`<label class="field"><span>קטגוריה</span><select name="category">
          ${cats.map(([c, l]) => html`<option value="${c}" ${item?.category === c ? 'selected' : ''}>${l}</option>`)}</select></label>` : ''}
        <label class="field"><span>${isIssue ? 'מה התקלה?' : kind === 'lend' ? 'שם החפץ' : 'כותרת'}</span>
          <input name="title" required minlength="2" maxlength="120" value="${item?.title || ''}"
            placeholder="${isIssue ? 'למשל: נורה שרופה בקומה 3' : kind === 'lend' ? 'למשל: מקדחה, סולם, עגלת קניות' : ''}"></label>
        ${isIssue ? html`<label class="field"><span>מיקום בבניין</span>
          <input name="location" maxlength="120" value="${item?.location || ''}" placeholder="למשל: חדר מדרגות, קומה 3" list="locs">
          <datalist id="locs"><option>לובי</option><option>מעלית</option><option>חדר מדרגות</option><option>חניון</option><option>גג</option><option>חדר אשפה</option><option>חצר</option></datalist></label>` : ''}
        <label class="field"><span>${isIssue ? 'תיאור' : 'פרטים'}</span>
          <textarea name="body" rows="5" maxlength="5000">${(isIssue ? item?.description : item?.body) || ''}</textarea></label>
        ${kind === 'give' ? html`<label class="field"><span>מחיר (₪) – ריק = בחינם</span>
          <input name="price" type="number" min="0" step="1" inputmode="numeric" value="${item?.price ?? ''}"></label>` : ''}
        <div class="field"><span>תמונות (עד 6)</span>
          <div class="uploader" id="uploader">
            ${keepPaths.map((p) => html`<div class="thumb" data-img="${p}"><img alt=""><button type="button" class="x" data-rm-keep="${p}" aria-label="הסרת תמונה">×</button></div>`)}
            ${newFiles.map((f, i) => html`<div class="thumb"><img alt="" src="${URL.createObjectURL(f)}"><button type="button" class="x" data-rm-new="${i}" aria-label="הסרת תמונה">×</button></div>`)}
            ${keepPaths.length + newFiles.length < 6 ? html`<label class="add-img">${icon('image')}<span>הוספה</span>
              <input type="file" accept="image/*" multiple hidden id="fileIn"></label>` : ''}
          </div></div>
        ${!isIssue ? html`
          ${isManager() && kind !== 'announcement' ? html`<label class="check"><input type="checkbox" name="pinned" ${item?.pinned ? 'checked' : ''}> נעיצה בראש הלוח</label>` : ''}
          ${!item || item.author_id === me() || isManager() ? html`<label class="check"><input type="checkbox" name="is_shared" ${item?.is_shared ? 'checked' : ''}>
            מידע שיתופי – כל דייר יוכל לערוך (נשמרת היסטוריית שינויים)</label>` : ''}` : ''}
        <p class="form-error" role="alert"></p>
        <button class="btn primary block" type="submit">${item ? 'שמירה' : isIssue ? 'שליחת הדיווח' : 'פרסום'}</button>
      </form></section>`.s;
    // hydrate existing thumbnails
    api.signedUrls(keepPaths).then((urls) => root.querySelectorAll('.thumb[data-img] img').forEach((img, i) => { if (urls[i]) img.src = urls[i]; })).catch(() => {});

    root.querySelector('#kindSel')?.addEventListener('change', (e) => { snapshot(); kind = e.target.value; draw(); });
    root.querySelector('#fileIn')?.addEventListener('change', (e) => { snapshot(); newFiles = [...newFiles, ...e.target.files].slice(0, 6 - keepPaths.length); draw(); });
    root.querySelectorAll('[data-rm-keep]').forEach((b) => b.onclick = () => { snapshot(); keepPaths = keepPaths.filter((p) => p !== b.dataset.rmKeep); draw(); });
    root.querySelectorAll('[data-rm-new]').forEach((b) => b.onclick = () => { snapshot(); newFiles.splice(+b.dataset.rmNew, 1); draw(); });
    root.querySelector('#composeForm').onsubmit = submit;
    restore();
  };

  // keep typed text across re-draws
  let saved = null;
  const snapshot = () => { saved = formData(root.querySelector('#composeForm')); };
  const restore = () => {
    if (!saved) return;
    const f = root.querySelector('#composeForm');
    for (const [k, v] of Object.entries(saved)) if (f.elements[k] && k !== 'kind' && f.elements[k].type !== 'checkbox' && f.elements[k].type !== 'file') f.elements[k].value = v;
    saved = null;
  };

  async function submit(e) {
    e.preventDefault();
    const form = e.target, err = form.querySelector('.form-error'), btn = form.querySelector('[type=submit]');
    const raw = formData(form);
    const { values, error } = validate(raw, {
      title: { label: 'כותרת', required: true, min: 2, max: 120 },
      body: { label: 'פרטים', max: 5000 },
      ...(isIssue ? { location: { label: 'מיקום', max: 120 } } : { category: { label: 'קטגוריה', max: 40 }, price: { label: 'מחיר', number: true } }),
    });
    if (error) { err.textContent = error; return; }
    btn.disabled = true; err.textContent = ''; btn.textContent = 'שומר…';
    let uploaded = [];
    try {
      uploaded = await api.uploadImages(newFiles);
      const image_paths = [...keepPaths, ...uploaded];
      let saved;
      if (isIssue) {
        const row = { title: values.title, description: values.body || '', location: values.location || '', image_paths };
        saved = item ? await api.updateIssue(item.id, row) : await api.createIssue(row);
      } else {
        const row = { kind, title: values.title, body: values.body || '', category: values.category || '',
          price: kind === 'give' ? values.price : null, image_paths };
        if (isManager() && kind !== 'announcement') row.pinned = raw.pinned === 'on';
        if (!item || item.author_id === me() || isManager()) row.is_shared = raw.is_shared === 'on';
        if (!item) row.status = kind === 'lend' ? 'available' : 'open';
        else if (item.kind !== kind) row.status = kind === 'lend' ? 'available' : 'open';
        saved = item ? await api.updatePost(item.id, row) : await api.createPost(row);
      }
      if (item) await api.removeImages(item.image_paths.filter((p) => !image_paths.includes(p))).catch(() => {});
      toast(item ? 'נשמר' : isIssue ? 'הדיווח נשלח לוועד הבית' : 'פורסם בהצלחה', 'success');
      go(isIssue ? `#/issue/${saved.id}` : `#/post/${saved.id}`);
    } catch (ex) {
      await api.removeImages(uploaded).catch(() => {});
      err.textContent = friendlyError(ex); btn.disabled = false; btn.textContent = 'נסו שוב';
    }
  }
  draw();
}

function chooser(root) {
  const opts = [
    ['#/new?kind=general', 'chat', 'הודעה לשכנים', 'עדכון, שאלה, המלצה או אירוע'],
    ['#/new?kind=lend', 'tool', 'חפץ להשאלה', 'כלי עבודה, ציוד, משחקים'],
    ['#/new?kind=help', 'heart', 'בקשת עזרה', 'חבילות, קניות, חיות מחמד, עזרה טכנית'],
    ['#/new?type=issue', 'wrench', 'דיווח תקלה', 'משהו שבור בבניין? דווחו לוועד'],
    ['#/new?kind=give', 'gift', 'מסירה או מכירה', 'לוח יד שנייה של הבניין'],
    ['#/new?kind=lost_found', 'search', 'אבדות ומציאות', 'איבדתם או מצאתם משהו?'],
    ['#/parking?add=1', 'car', 'חניה פנויה', 'שתפו את החניה שלכם לכמה שעות'],
    ['#/calendar?add=1', 'calendar', 'אירוע בלוח השנה', 'מסיבה, מפגש או פעילות'],
    ['#/polls?add=1', 'poll', 'סקר', 'שאלו את השכנים מה דעתם'],
    ['#/group-buys?add=1', 'cart', 'רכישה קבוצתית', 'קונים יחד וחוסכים'],
    ['#/pros?add=1', 'phone', 'המלצה על בעל מקצוע', 'אינסטלטור, חשמלאי ועוד'],
    ...(isManager() ? [['#/new?kind=announcement', 'megaphone', 'הודעת ועד רשמית', 'תוצג כהודעה חשובה לכל הדיירים']] : []),
  ];
  root.innerHTML = html`<section class="narrow"><h1 class="page-title">מה תרצו לפרסם?</h1>
    <div class="chooser">${opts.map(([href, ic, t, d]) => html`<a class="card choose" href="${href}">
      <span class="choose-ic">${icon(ic)}</span><span><b>${t}</b><small class="muted">${d}</small></span>${icon('back', 'chev')}</a>`)}</div></section>`.s;
}
