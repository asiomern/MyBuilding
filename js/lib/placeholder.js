// Placeholder that does not fit its field (narrow phone / big text): the font is never shrunk.
//  • normally: the hint glides slowly so its end can be read, with a pause at the start and at the end.
//    It runs only while the field is empty and not focused; tapping the field stops it at once.
//    After a few passes it rests at the beginning (moving text should not go on forever – WCAG 2.2.2).
//  • reduced motion: no movement – the full hint is shown as plain text under the field.
// Works on every input automatically, only where the text really overflows; nothing changes elsewhere.
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const cv = document.createElement('canvas').getContext('2d');
const SPEED = 26;        // px per second – slow, easy to follow
const PAUSE = 1.6;       // seconds still at each end
const FADE = 12;         // px soft edge (inside the field's padding) where letters slide out of view

function overflow(el) {
  const cs = getComputedStyle(el);
  cv.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const avail = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  return Math.ceil(cv.measureText(el.placeholder).width - avail);
}
function undo(el) {
  const w = el.closest('.ph-wrap');
  w?.querySelectorAll('.ph-run, .ph-full').forEach((n) => n.remove());
  w?.classList.remove('ph-on', 'ph-static', 'has-val');
}
function wrap(el) {
  let w = el.parentElement;
  if (!w.classList.contains('ph-wrap')) { w = document.createElement('span'); w.className = 'ph-wrap'; el.before(w); w.append(el); }
  return w;
}
function fit(el) {
  if (!el.placeholder || el.offsetParent === null || !el.clientWidth) return;
  const over = overflow(el);
  if (over <= 1) { undo(el); return; }
  const w = wrap(el), rtl = getComputedStyle(el).direction === 'rtl', txt = el.placeholder;
  const sync = () => w.classList.toggle('has-val', !!el.value);
  if (!el.dataset.phBound) { el.dataset.phBound = '1'; el.addEventListener('input', sync); el.addEventListener('change', sync); }
  sync();
  w.querySelectorAll('.ph-run, .ph-full').forEach((n) => n.remove());
  if (reduce()) {
    w.classList.remove('ph-on'); w.classList.add('ph-static');
    const full = document.createElement('small'); full.className = 'ph-full'; full.setAttribute('aria-hidden', 'true');   // the field already announces its placeholder
    full.textContent = txt; w.append(full);
    return;
  }
  w.classList.remove('ph-static'); w.classList.add('ph-on');
  const cs = getComputedStyle(el), run = document.createElement('span'), inner = document.createElement('span');
  run.className = 'ph-run'; run.setAttribute('aria-hidden', 'true');
  Object.assign(run.style, { left: el.offsetLeft + el.clientLeft + parseFloat(cs.paddingLeft) - FADE + 'px', width: (el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 2 * FADE) + 'px', paddingInline: FADE + 'px',
    top: el.offsetTop + el.clientTop + 'px', height: el.clientHeight + 'px', font: cs.font, color: cs.getPropertyValue('--ph-color') || '', direction: rtl ? 'rtl' : 'ltr' });
  // keyframes: 20% still at the start, 60% gliding, 20% still at the end (alternate → back the same way)
  const dist = over;   // the strip reaches FADE px into the field's padding on both sides: letters fade out there, never inside the text area
  const total = Math.max(dist / SPEED / 0.6, PAUSE / 0.2);
  inner.textContent = txt;
  inner.style.setProperty('--ph-x', (rtl ? dist : -dist) + 'px');
  inner.style.setProperty('--ph-d', total.toFixed(2) + 's');
  run.append(inner); w.append(run);
}
let queued = false;
export function fitPlaceholders(root = document) {
  if (queued) return; queued = true;
  requestAnimationFrame(() => { queued = false; root.querySelectorAll('input[placeholder]').forEach(fit); });
}
export function watchPlaceholders(main) {
  new MutationObserver((ms) => { if (ms.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 && !n.classList?.contains('ph-run') && !n.classList?.contains('ph-full')))) fitPlaceholders(main); })
    .observe(main, { childList: true, subtree: true });
  let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => fitPlaceholders(main), 150); });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => fitPlaceholders(main));
  fitPlaceholders(main);
}
