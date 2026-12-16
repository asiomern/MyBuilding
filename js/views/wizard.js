// V2 shared guided-steps frame: full screen, one question per screen, progress dots, Back / Cancel / Skip,
// a big sticky Continue. Each step is its own hash entry (the phone's Back goes one step back).
import { html } from '../lib/format.js';
import { arrowLeft, arrowRight } from './art.js';

let lastStep = -1;
/** direction-aware enter animation class for step i of a flow */
export function enterClass(flow, i) {
  const key = flow + ':' + i, prev = lastStep; lastStep = key;
  if (typeof prev !== 'string' || !prev.startsWith(flow + ':')) return 'wiz-enter';
  return +prev.split(':')[1] > i ? 'wiz-back-enter' : 'wiz-enter';
}

/**
 * frame({ i, total, title, art, body, foot, cancelHref, cancelLabel, skip, anim })
 * - i > 0 → "חזרה" button (#wizBack, history.back); i === 0 → cancel link
 * - skip → a "דילוג" button (#wizSkip)
 */
export const frame = ({ i, total, title, art = null, body = '', foot = '', cancelHref = '#/home', cancelLabel = 'ביטול', skip = '', anim = '' }) => html`
  <section class="wiz ${anim}" aria-labelledby="wizTitle">
    <div class="wiz-top">
      ${i > 0 ? html`<button class="back-btn" id="wizBack">${arrowRight()} חזרה</button>`
        : html`<a class="back-btn" href="${cancelHref}" id="wizCancel">${arrowRight()} ${cancelLabel}</a>`}
      <span class="wiz-step-label">שלב ${i + 1} מתוך ${total}</span>
      ${skip ? html`<button class="link-btn" id="wizSkip">${skip}</button>` : ''}
    </div>
    <div class="wiz-dots" role="progressbar" aria-label="התקדמות" aria-valuemin="1" aria-valuemax="${total}" aria-valuenow="${i + 1}">
      ${Array.from({ length: total }, (_, k) => html`<i class="${k === i ? 'on' : k < i ? 'past' : ''}"></i>`)}</div>
    ${art ? html`<div class="wiz-art">${art}</div>` : ''}
    <h1 id="wizTitle" tabindex="-1">${title}</h1>
    <div class="wiz-body">${body}</div>
    <div class="wiz-foot">${foot}</div>
  </section>`;

export const cont = (label = 'המשך', disabled = false, id = 'next') =>
  html`<button class="btn big primary" id="${id}" ${disabled ? 'disabled' : ''}>${label} ${arrowLeft()}</button>`;

/** sessionStorage draft helper */
export const draft = (key) => ({
  load: () => { try { return JSON.parse(sessionStorage.getItem(key)) || null; } catch { return null; } },
  save: (d) => sessionStorage.setItem(key, JSON.stringify(d)),
  clear: () => sessionStorage.removeItem(key),
});

/** wire the common buttons of a frame rendered into root */
export function bindFrame(root, { onSkip } = {}) {
  root.querySelector('#wizBack')?.addEventListener('click', () => history.back());
  root.querySelector('#wizSkip')?.addEventListener('click', () => onSkip?.());
  root.querySelector('#wizTitle')?.focus({ preventScroll: true });
}
