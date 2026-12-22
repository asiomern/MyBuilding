// V2 shared one-item browser: one parking spot / listing / announcement per screen.
// Big "next / previous" buttons + "X מתוך N", optional swipe and arrow keys, never auto-advances.
// Live updates never yank the item being read: if it disappears or stops being actionable it stays
// on screen with a clear notice (and the action disabled) until the resident moves on.
import { html } from '../lib/format.js';
import { arrowLeft, arrowRight } from './art.js';

/**
 * mountBrowser(el, opts) → { update(items), current() }
 * opts.items        initial array (already sorted)
 * opts.noun         'חניה' | 'פריט' | 'הודעה' | 'בקשה'  (used in "חניה 1 מתוך 3")
 * opts.nextLabel / prevLabel
 * opts.item(it, ctx)  → html for one item; ctx = { gone: bool, goneText }
 * opts.empty()        → html when there is nothing
 * opts.startId        open on this id if present
 * opts.isActionable(it) → false = treat as "gone" (e.g. taken spot)
 * opts.goneText       notice for a gone item
 * opts.onDraw(el, it) after each draw (bind actions)
 */
export function mountBrowser(el, opts) {
  const key = (x) => x.id;
  const actionable = opts.isActionable || (() => true);
  let items = opts.items.filter(actionable);
  let idx = Math.max(0, opts.startId ? items.findIndex((x) => key(x) === opts.startId) : 0);
  let held = null;   // the item on screen that vanished / was taken; virtually sits at position idx
  const noun = opts.noun || 'פריט';

  const cur = () => held || items[idx];
  const total = () => items.length + (held ? 1 : 0);

  let drawn = false;
  function draw(anim = '') {
    const it = cur();
    if (!it) { el.innerHTML = opts.empty().s; opts.onDraw?.(el, null); return; }
    const n = total(), p = idx;
    el.innerHTML = html`
      <div class="brz">
        <p class="brz-pos" tabindex="-1" aria-live="polite">${noun} ${p + 1} מתוך ${n}</p>
        <article class="brz-item ${anim} ${drawn && !anim ? 'still' : ''}">${opts.item(it, { gone: !!held, others: items.length })}</article>
        ${n > 1 ? html`<nav class="brz-nav" aria-label="מעבר בין ${opts.plural || 'פריטים'}">
          <button class="btn brz-prev" data-nav="-1" ${p <= 0 ? 'disabled' : ''}>${arrowRight()} <span>${opts.prevLabel || 'הקודם'}</span></button>
          <button class="btn brz-next ${held ? 'primary' : ''}" data-nav="1" ${p >= n - 1 ? 'disabled' : ''}><span>${opts.nextLabel || 'הבא'}</span> ${arrowLeft()}</button>
        </nav>` : ''}
      </div>`.s;
    el.querySelectorAll('[data-nav]').forEach((b) => b.addEventListener('click', () => move(+b.dataset.nav)));
    drawn = true;
    opts.onDraw?.(el, it);
  }

  function move(dir) {
    if (held) { held = null; if (dir < 0) idx -= 1; }
    else idx += dir;
    idx = Math.min(Math.max(idx, 0), Math.max(items.length - 1, 0));
    draw(dir > 0 ? 'wiz-enter' : 'wiz-back-enter');
    el.querySelector('.brz-pos')?.focus({ preventScroll: true });
  }

  // swipe is optional (the buttons are the main way). RTL: swipe left = next.
  let sx = null, sy = null;
  el.addEventListener('touchstart', (e) => { if (e.touches.length === 1) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (sx == null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5 && total() > 1) {
      const n = total(); if ((dx < 0 && idx < n - 1) || (dx > 0 && idx > 0)) move(dx < 0 ? 1 : -1);
    }
  });
  el.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea')) return;
    const n = total();
    if (e.key === 'ArrowLeft' && idx < n - 1) move(1); else if (e.key === 'ArrowRight' && idx > 0) move(-1);
  });

  draw();
  return {
    current: cur,
    update(next) {
      const showing = cur();
      const fresh = next.filter(actionable);
      if (showing) {
        const now = next.find((x) => key(x) === key(showing));
        if (!now || !actionable(now)) {
          // keep it on screen as "gone"; its virtual slot = how many fresh items came before it
          const before = (held ? items.slice(0, idx) : items.slice(0, idx)).map(key);
          held = now || showing;
          items = fresh;
          idx = Math.min(fresh.filter((x) => before.includes(key(x))).length, items.length);
          return draw();
        }
        held = null; items = fresh; idx = Math.max(0, items.findIndex((x) => key(x) === key(showing)));
      } else { items = fresh; idx = 0; }
      draw();
    },
    redraw: () => draw(),
  };
}
