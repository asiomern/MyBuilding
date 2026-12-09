// Shared building blocks for module pages: consistent header and one-tap "add" card.
import { html } from '../lib/format.js';
import { icon } from '../ui.js';

export const pageHead = (title, ic, subtitle = '', back = '#/community') => html`
  <a class="back" href="${back}">${icon('back')} קהילה</a>
  <h1 class="page-title">${icon(ic)} ${title}</h1>
  ${subtitle ? html`<p class="muted lead">${subtitle}</p>` : ''}`;

/** A collapsible add-form. The <summary> is one big, obvious button. */
export const addCard = (label, fields, submitLabel = 'שמירה', id = 'addForm', open = false) => html`
  <details class="add-card card" ${open ? 'open' : ''}>
    <summary class="btn primary block">${icon('plus')} ${label}</summary>
    <form id="${id}" novalidate>${fields}<p class="form-error" role="alert"></p>
      <button class="btn primary block" type="submit">${submitLabel}</button></form>
  </details>`;

export const stars = (n, size = '') => html`<span class="stars ${size}" role="img" aria-label="${n ? n.toFixed(1) + ' מתוך 5' : 'אין דירוג'}">${
  [1, 2, 3, 4, 5].map((i) => html`<span class="${i <= Math.round(n) ? 'on' : ''}" aria-hidden="true">★</span>`)}</span>`;
