// Thin wrapper over Supabase Realtime postgres_changes (RLS applies to what each user receives).
import { sb } from './supabase.js';

let viewChannels = [];
let seq = 0;

/** Subscribe for the lifetime of the current view. events: '*', 'INSERT', ...
 *  onReady runs once the server confirms the subscription – use it to re-fetch, so changes
 *  made between the initial load and the subscription becoming active are not missed. */
export function watch(table, filter, cb, event = '*', onReady) {
  let ready = false;
  const ch = sb.channel(`v-${table}-${++seq}`)
    .on('postgres_changes', { event, schema: 'public', table, ...(filter ? { filter } : {}) }, cb)
    .subscribe((status) => { if (status === 'SUBSCRIBED' && !ready) { ready = true; onReady?.(); } });
  viewChannels.push(ch);
  return ch;
}
/** DELETE events can't be filtered under RLS (payload holds only the primary key),
 *  so listen unfiltered and let the caller ignore ids it doesn't have. */
export const watchDeletes = (table, cb) => watch(table, null, cb, 'DELETE');

/** Long-lived subscription (not removed on navigation). */
export function watchGlobal(name, table, filter, cb, onReady) {
  let ready = false;
  return sb.channel(name).on('postgres_changes', { event: '*', schema: 'public', table, filter }, cb)
    .subscribe((status) => { if (status === 'SUBSCRIBED' && !ready) { ready = true; onReady?.(); } });
}
export function clearViewChannels() {
  viewChannels.forEach((c) => sb.removeChannel(c));
  viewChannels = [];
  resumeFns = [];
}
/** Back from the background (the live connection may have slept): the open screen re-reads its real data in place. */
let resumeFns = [];
export const onResume = (fn) => { resumeFns.push(fn); };
export const runResume = () => resumeFns.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
