// Live list helper: load → draw, then re-load whenever the table changes (incl. once when the
// realtime channel becomes active, so nothing between load and subscribe is lost).
import { state } from '../state.js';
import { friendlyError } from '../lib/format.js';
import { watch, watchDeletes } from '../realtime.js';

// If `container` is given, live redraws are postponed while the user is typing in it or has a
// form open inside it (so a neighbour's update never wipes half-typed text), then applied.
export async function liveList({ tables, load, draw: rawDraw, isCurrent, container }) {
  let data = await load();
  if (!isCurrent()) return;
  let pending = false;
  const busyUser = () => container && (container.querySelector('details[open]') ||
    (container.contains(document.activeElement) && document.activeElement.matches('input, textarea, select')));
  const draw = (d) => { if (busyUser()) { pending = true; return; } pending = false; rawDraw(d); };
  if (container) {
    const flush = () => setTimeout(() => { if (pending && isCurrent() && !busyUser()) draw(data); }, 0);
    container.addEventListener('focusout', flush);
    container.addEventListener('toggle', flush, true);
  }
  rawDraw(data);
  let busy = false, again = false;
  const sync = async () => {
    if (busy) { again = true; return; }
    busy = true;
    try { data = await load(); if (isCurrent()) draw(data); } catch { /* keep last data */ }
    busy = false;
    if (again) { again = false; sync(); }
  };
  for (const t of tables) {
    watch(t, `building_id=eq.${state.building.id}`, sync, '*', sync);
    watchDeletes(t, sync);
  }
  return { refresh: sync };
}

/** Small helper for <details> "add" forms: closes & resets after success. */
export function bindForm(form, onSubmit) {
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type=submit]'), err = form.querySelector('.form-error');
    btn.disabled = true; if (err) err.textContent = '';
    try { await onSubmit(Object.fromEntries(new FormData(form).entries())); form.reset(); form.closest('details')?.removeAttribute('open'); }
    catch (ex) { if (err) err.textContent = friendlyError(ex); }
    btn.disabled = false;
  };
}
