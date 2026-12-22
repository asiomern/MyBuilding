// V2 "I have a free parking spot": full-screen steps, one question per screen.
// Every step is its own history entry (#/parking/new?step=N), so the phone's Back goes one step back
// and earlier answers are kept (draft in sessionStorage). Publication only after the server confirms.
import { html, friendlyError } from '../lib/format.js';
import { hhmm, ddmm, dayName, durationText, at, nextQuarter, pad, timeValueText, MAX_AHEAD_MS } from '../lib/time.js';
import { icon } from '../ui.js';
import * as api from '../api.js';
import { offerArt, successArt, calendarArt, clockArt, arrowLeft, arrowRight } from './art.js';
import { go } from '../app.js';

const KEY = 'v2.parkingDraft';
const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || null; } catch { return null; } };
const save = (d) => sessionStorage.setItem(KEY, JSON.stringify(d));
const clear = () => sessionStorage.removeItem(KEY);
const labelOf = (v) => (/^\d+$/.test(v.trim()) ? `חניה ${v.trim()}` : v.trim());
let lastStep = 0;

function steps(d) { return [...(d.needSpot ? ['spot'] : []), 'day', 'from', 'until', 'summary']; }
function startDate(d) { return at(d.day, d.fh, d.fm); }
function endDate(d) { return at(d.day + (d.nextDay ? 1 : 0), d.th, d.tm); }

// the resident's own last spot label, fetched quietly in advance (js/app.js prefetchNext) so the first step
// opens at once; an answer older than 2 minutes is not used
let spotAhead = null;
export function warm() { spotAhead = { at: Date.now(), p: api.lastSpotLabel().catch(() => '') }; }
const lastSpot = () => (spotAhead && Date.now() - spotAhead.at < 120000 ? spotAhead.p : api.lastSpotLabel().catch(() => ''));

export async function render(root, { query }) {
  document.body.classList.add('wizard-mode');
  let d = load();
  if (!d || query.step === undefined) {   // fresh start
    const spot = await lastSpot(); spotAhead = null;
    const s = nextQuarter(), e = new Date(s.getTime() + 3 * 3600e3);
    d = { spot, needSpot: !spot, day: 0, fh: s.getHours(), fm: s.getMinutes(), th: e.getHours(), tm: e.getMinutes(), nextDay: e.getDate() !== s.getDate(), fromNow: true };
    save(d);
    if (query.step === undefined) return location.replace('#/parking/new?step=0');
  }
  if (d.published) { clear(); return go('#/home'); }   // Back pressed after success

  const list = steps(d);
  const i = Math.min(Math.max(parseInt(query.step, 10) || 0, 0), list.length - 1);
  const name = list[i];
  const dir = i < lastStep ? 'wiz-back-enter' : 'wiz-enter'; lastStep = i;
  const next = () => { save(d); location.hash = `#/parking/new?step=${i + 1}`; };
  const jump = (stepName) => { save(d); location.hash = `#/parking/new?step=${list.indexOf(stepName)}`; };

  const frame = (title, art, body, foot) => html`<section class="wiz ${drawn ? '' : dir}" aria-labelledby="wizTitle">
    <div class="wiz-top">
      ${i > 0 ? html`<button class="back-btn" id="back">${arrowRight()} חזרה</button>` : html`<a class="back-btn" href="#/parking" id="cancel">${arrowRight()} ביטול</a>`}
      <span class="wiz-step-label">שלב ${i + 1} מתוך ${list.length}</span>
    </div>
    <div class="wiz-dots" aria-hidden="true" style="justify-content:center;margin:6px 0">${list.map((_, k) => html`<i class="${k === i ? 'on' : ''}"></i>`)}</div>
    ${art ? html`<div class="wiz-art">${art}</div>` : ''}
    <h1 id="wizTitle" tabindex="-1">${title}</h1>
    <div class="wiz-body">${body}</div>
    <div class="wiz-foot">${foot}</div></section>`;
  const cont = (label = 'המשך', disabled = false) => html`<button class="btn big primary" id="next" ${disabled ? 'disabled' : ''}>${label} ${arrowLeft()}</button>`;

  let drawn = false;
  const draw = () => {
    let out;
    if (name === 'spot') {
      out = frame('איזו חניה?', offerArt(), html`
        <label class="sr-only" for="spotIn">מספר החניה</label>
        <input class="big-input" id="spotIn" inputmode="numeric" maxlength="20" placeholder="למשל: 12" value="${d.spot.replace(/^חניה /, '')}">
        <p class="hint">המספר יישמר לפעם הבאה</p>`, cont('המשך', !d.spot));
    } else if (name === 'day') {
      const days = [0, 1, 2].map((k) => ({ k, date: at(k, 0, 0) }));
      const limit = new Date(Date.now() + MAX_AHEAD_MS);
      out = frame('באיזה יום החניה פנויה?', calendarArt(), html`<div role="radiogroup" aria-labelledby="wizTitle">
        ${days.map(({ k, date }) => html`<button class="pick" role="radio" aria-checked="${d.day === k ? 'true' : 'false'}" data-day="${k}">
          <span>${dayName(date)}<small>${ddmm(date)}${k === 2 ? ` · עד השעה ${hhmm(limit)}` : ''}</small></span>
          <span class="tick">${icon('check')}</span></button>`)}</div>`, cont());
    } else if (name === 'from') {
      const today = d.day === 0;
      out = frame('מאיזו שעה?', clockArt(), html`
        ${today ? html`<div class="quick-row" style="margin-bottom:8px"><button class="btn ${d.fromNow ? 'primary' : 'soft'}" id="now" aria-pressed="${d.fromNow ? 'true' : 'false'}">מעכשיו</button></div>` : ''}
        ${picker('f', d.fh, d.fm)}
        <p class="ctx">${dayName(at(d.day, 0, 0))}, ${ddmm(at(d.day, 0, 0))}</p>
        <div id="err"></div>`, cont());
    } else if (name === 'until') {
      out = frame('עד איזו שעה?', clockArt(), html`
        <div class="quick-row" style="margin-bottom:8px">
          <button class="btn soft" data-plus="2">לשעתיים</button><button class="btn soft" data-plus="4">ל-4 שעות</button></div>
        ${picker('t', d.th, d.tm)}
        <p class="ctx">${dayName(at(d.day, 0, 0))}, מהשעה <bdi dir="ltr">${pad(d.fh)}:${pad(d.fm)}</bdi></p>
        <div id="cross">${crossBox()}</div>
        <div id="err"></div>`, cont('המשך', crosses() && !d.nextDay));
    } else {
      const s = startDate(d), e = endDate(d);
      out = frame('בדיקה אחרונה', null, html`
        <p class="sum-hero">החניה שלך תהיה פנויה למשך<b>${durationText(e - s)}</b></p>
        <div class="sum-list">
          <div class="sum-row">${icon('car')}<div><small>חניה</small><b>${d.spot}</b></div><button class="edit-link" data-edit="spot">שינוי</button></div>
          <div class="sum-row">${icon('calendar')}<div><small>יום</small><b>${dayName(s)}, ${ddmm(s)}</b></div><button class="edit-link" data-edit="day">שינוי</button></div>
          <div class="sum-row">${icon('clock')}<div><small>שעות</small><b>${hhmm(s)} עד ${hhmm(e)}${d.nextDay ? ` (${dayName(e)})` : ''}</b></div><button class="edit-link" data-edit="from">שינוי</button></div>
        </div><div id="err"></div>`, html`<button class="btn big primary" id="publish">פרסום החניה ${arrowLeft()}</button>`);
    }
    root.innerHTML = out.s;
    if (!drawn) root.querySelector('#wizTitle').focus({ preventScroll: true });
    drawn = true;
    bind();
  };

  const error = (msg) => { const el = root.querySelector('#err'); if (el) el.innerHTML = html`<div class="warn-box" role="alert">${msg}</div>`.s; };

  function bind() {
    root.querySelector('#back')?.addEventListener('click', () => history.back());
    root.querySelector('#cancel')?.addEventListener('click', clear);
    const nextBtn = root.querySelector('#next');
    if (name === 'spot') {
      const inp = root.querySelector('#spotIn');
      inp.addEventListener('input', () => { d.spot = inp.value.trim() ? labelOf(inp.value) : ''; nextBtn.disabled = !d.spot; save(d); });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && d.spot) next(); });
    }
    if (name === 'day') root.querySelectorAll('[data-day]').forEach((b) => b.addEventListener('click', () => {
      d.day = +b.dataset.day;
      if (d.day > 0) d.fromNow = false;
      if (d.day > 0 && d.fromNow === false && d.fh * 60 + d.fm < 7 * 60) { d.fh = 8; d.fm = 0; d.th = 11; d.tm = 0; d.nextDay = false; }
      save(d); next();   // choosing a day is the answer: move on
    }));
    if (name === 'from') {
      root.querySelector('#now')?.addEventListener('click', () => { const s = nextQuarter(); d.fromNow = true; d.fh = s.getHours(); d.fm = s.getMinutes(); keepLength(); save(d); draw(); });
      bindPicker('f', (h, m) => { d.fh = h; d.fm = m; d.fromNow = false; keepLength(); save(d); });
    }
    if (name === 'until') {
      root.querySelectorAll('[data-plus]').forEach((b) => b.addEventListener('click', () => {
        const e = new Date(startDate(d).getTime() + +b.dataset.plus * 3600e3);
        d.th = e.getHours(); d.tm = e.getMinutes(); d.nextDay = e.getDate() !== startDate(d).getDate(); save(d); draw();
      }));
      bindPicker('t', (h, m) => { d.th = h; d.tm = m; d.nextDay = false; save(d); refreshCross(); });
      bindCross();
    }
    nextBtn?.addEventListener('click', () => {
      if (name === 'from') {
        const s = startDate(d);
        if (d.day === 0 && s < new Date(Date.now() - 5 * 60000)) return error('השעה הזו כבר עברה. אפשר לבחור "מעכשיו".');
        if (s - Date.now() > MAX_AHEAD_MS) return error('אפשר לפרסם חניה עד 48 שעות מראש. נא לבחור שעה מוקדמת יותר.');
      }
      next();
    });
    root.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.edit === 'spot' && !list.includes('spot')) { d.needSpot = true; save(d); location.hash = '#/parking/new?step=0'; return; }
      jump(b.dataset.edit);
    }));
    root.querySelector('#publish')?.addEventListener('click', async (ev) => {
      const b = ev.currentTarget; b.disabled = true; b.textContent = 'מפרסמים…';
      try {
        const s = startDate(d), e = endDate(d);
        await api.publishParking({ spot_label: d.spot, note: '', starts_at: (s < new Date() ? new Date() : s).toISOString(), ends_at: e.toISOString() });
        d.published = true; save(d);
        success(s, e);
      } catch (ex) {
        b.disabled = false; b.innerHTML = html`פרסום החניה ${arrowLeft()}`.s;
        error(`משהו לא עבד: ${friendlyError(ex)}. הפרטים נשמרו, אפשר לנסות שוב.`);
      }
    });
  }

  function crosses() { return d.th * 60 + d.tm <= d.fh * 60 + d.fm; }
  function crossBox() {
    return crosses() ? html`<div class="warn-box" role="alert">הסיום בשעה ${pad(d.th)}:${pad(d.tm)} <u>למחרת</u> (${ddmm(at(d.day + 1, 0, 0))})?
      <div class="quick-row" style="margin-top:12px"><button class="btn ${d.nextDay ? 'primary' : 'white'}" id="yesNext" aria-pressed="${d.nextDay ? 'true' : 'false'}">כן, למחרת</button>
      <button class="btn white" id="noFix">לא, אתקן</button></div></div>` : '';
  }
  function refreshCross() {
    root.querySelector('#cross').innerHTML = crossBox().s || '';
    root.querySelector('#next').disabled = crosses() && !d.nextDay;
    bindCross();
  }
  function bindCross() {
    root.querySelector('#yesNext')?.addEventListener('click', () => { d.nextDay = true; save(d); refreshCross(); });
    root.querySelector('#noFix')?.addEventListener('click', () => { d.nextDay = false; save(d); refreshCross(); root.querySelector('.tp-val')?.focus(); });
  }

  // keep the chosen length when the start time moves
  function keepLength() {
    const len = Math.max(60, (endDate(d) - startDate(d)) / 60000 || 180);
    const e = new Date(startDate(d).getTime() + len * 60000);
    d.th = e.getHours(); d.tm = e.getMinutes(); d.nextDay = e.getDate() !== startDate(d).getDate();
  }

  function success(s, e) {
    root.innerHTML = html`<section class="done wiz-enter">${successArt()}
      <h1 tabindex="-1">החניה שלך פורסמה בהצלחה!</h1>
      <p><b>${d.spot}</b> · ${dayName(s)}, ${hhmm(s)} עד ${hhmm(e)}</p>
      <p class="muted">השכנים כבר רואים אותה ויכולים לתפוס אותה.</p>
      <a class="btn big primary" href="#/home" id="home" style="margin-top:18px">חזרה לבית</a></section>`.s;
    root.querySelector('h1').focus();
    root.querySelector('#home').addEventListener('click', (ev) => { ev.preventDefault(); clear(); location.replace('#/home'); });
  }

  draw();
}

// ---------- big time picker: two spin columns (hours / minutes in 15s) ----------
function picker(id, h, m) {
  const col = (part, val, label, text) => html`<div class="tp-col">
    <button class="tp-btn" data-tp="${id}-${part}-up" aria-label="${label} למעלה">+</button>
    <input class="tp-val" id="${id}-${part}" role="spinbutton" inputmode="numeric" maxlength="2" value="${pad(val)}"
      aria-label="${label}" aria-valuenow="${val}" aria-valuemin="0" aria-valuemax="${part === 'h' ? 23 : 45}" aria-valuetext="${text}">
    <button class="tp-btn" data-tp="${id}-${part}-down" aria-label="${label} למטה">−</button></div>`;
  return html`<div class="tp" data-picker="${id}">
    ${col('h', h, 'שעות', timeValueText(h, m))}<span class="tp-colon" aria-hidden="true">:</span>${col('m', m, 'דקות', timeValueText(h, m))}</div>`;
}
function bindPicker(id, onChange) {
  const H = document.getElementById(`${id}-h`), M = document.getElementById(`${id}-m`);
  let h = +H.value, m = +M.value;
  const show = () => {
    H.value = pad(h); M.value = pad(m);
    for (const el of [H, M]) el.setAttribute('aria-valuetext', timeValueText(h, m));
    H.setAttribute('aria-valuenow', h); M.setAttribute('aria-valuenow', m);
  };
  const step = (part, dir) => {
    if (part === 'h') h = (h + dir + 24) % 24;
    else { m += dir * 15; if (m >= 60) { m = 0; h = (h + 1) % 24; } if (m < 0) { m = 45; h = (h + 23) % 24; } }
    show(); onChange(h, m);
  };
  document.querySelectorAll(`[data-tp^="${id}-"]`).forEach((b) => b.addEventListener('click', () => {
    const [, part, dir] = b.dataset.tp.split('-'); step(part, dir === 'up' ? 1 : -1);
  }));
  for (const [el, part] of [[H, 'h'], [M, 'm']]) {
    el.addEventListener('keydown', (e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); step(part, e.key === 'ArrowUp' ? 1 : -1); } });
    el.addEventListener('focus', () => el.select());
    el.addEventListener('change', () => {
      const v = parseInt(el.value, 10);
      if (part === 'h') h = Number.isFinite(v) ? Math.min(23, Math.max(0, v)) : h;
      else m = Number.isFinite(v) ? Math.min(45, Math.round(Math.max(0, v) / 15) * 15) : m;
      show(); onChange(h, m);
    });
  }
}
