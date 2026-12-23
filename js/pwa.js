// PWA helpers: "install app" prompt (Android/desktop), iOS instructions, and device notifications.
let deferred = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; document.dispatchEvent(new Event('pwa-installable')); });
window.addEventListener('appinstalled', () => { deferred = null; localStorage.setItem('mybuilding.installed', '1'); });

export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const canPrompt = () => !!deferred;
export async function promptInstall() {
  if (!deferred) return false;
  deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null;
  return outcome === 'accepted';
}

// ---- notifications ----
// Two layers:
//  1. Web Push (works when the app is CLOSED): the device subscribes, the server sends via the
//     send-push Edge Function. Needs browser support; on iPhone only after "Add to Home Screen" (iOS 16.4+).
//  2. Fallback: while the app is open in the background, show a device notification from the live feed.
// The on/off choice for this device is a local UI preference; which TYPES to receive is saved on the
// server (profiles.push_prefs) so it is respected by both layers.
import { VAPID_PUBLIC_KEY } from './config.js';
import { savePushSubscription, deletePushSubscription, myPushDevices } from './api.js';
import { state } from './state.js';

export const notifSupported = () => 'Notification' in window;
export const pushSupported = () => !!VAPID_PUBLIC_KEY && 'serviceWorker' in navigator && 'PushManager' in window && notifSupported();
/** iPhone/iPad in a regular Safari tab: push exists only after installing to the home screen */
export const pushNeedsInstall = () => isIOS() && !isStandalone();
export const notifEnabled = () => notifSupported() && Notification.permission === 'granted' && localStorage.getItem('mybuilding.notify') === 'on';

const keyBytes = (b64) => Uint8Array.from(atob((b64 + '='.repeat((4 - b64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
// Android bug (v13/v14): `serviceWorker.ready` never resolves while the worker is not installed (its install
// failed or is still downloading on a slow network) → the "turn on" button stayed disabled forever, with no word.
// Every wait here is bounded; a missing worker is registered again once before giving up.
const SW_WAIT_MS = 12000, PERMISSION_WAIT_MS = 25000;
const within = (p, ms, why) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error(why)), ms))]);
async function swReady(ms = SW_WAIT_MS) {
  try { return await within(navigator.serviceWorker.ready, ms, 'no-sw'); } catch {
    await navigator.serviceWorker.register('./sw.js').catch(() => {});   // retries a failed install
    return within(navigator.serviceWorker.ready, ms, 'no-sw');
  }
}
async function currentSub(ms) {
  const reg = await swReady(ms);
  return { reg, sub: await reg.pushManager.getSubscription() };
}
export async function subscribePush() {
  if (!pushSupported()) return false;
  const { reg, sub } = await currentSub();
  const s = sub || await within(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) }), 20000, 'subscribe timeout');
  await within(savePushSubscription(s.toJSON()), 20000, 'save timeout');
  return true;
}
let pushActive = false;
/**
 * Turn notifications on, always finishing within ~1 minute with an explicit outcome:
 * 'on' | 'unsupported' | 'ios-install' | 'denied' | 'dismissed' (prompt closed) |
 * 'pending' (prompt still unanswered, e.g. Chrome's quiet bell in the address bar) |
 * 'no-sw' (app not fully installed yet) | 'failed' (subscription or server registration failed)
 */
export async function enableNotificationsResult() {
  if (pushNeedsInstall()) return 'ios-install';
  if (!notifSupported()) return 'unsupported';
  let p;
  try { p = await within(Promise.resolve(Notification.requestPermission()), PERMISSION_WAIT_MS, 'pending'); }
  catch (e) { return e.message === 'pending' ? 'pending' : 'failed'; }
  if (p === 'denied') return 'denied';
  if (p !== 'granted') return 'dismissed';
  localStorage.setItem('mybuilding.notify', 'on');
  if (!pushSupported()) return 'unsupported';
  try { pushActive = await subscribePush(); return pushActive ? 'on' : 'failed'; }
  catch (e) { console.warn('push subscribe failed', e); pushActive = false; return e.message === 'no-sw' ? 'no-sw' : 'failed'; }
}
/** older callers: true = permission granted (as before) */
export async function enableNotifications() {
  const r = await enableNotificationsResult();
  return r === 'on' || r === 'no-sw' || r === 'failed';
}
/** Hebrew explanation + way forward for every outcome other than 'on' */
export const ENABLE_HELP = {
  unsupported: 'הדפדפן הזה לא תומך בהתראות. אפשר להמשיך להשתמש באפליקציה כרגיל, וכל ההתראות מופיעות גם בפעמון.',
  'ios-install': 'באייפון, התראות עובדות רק אחרי הוספת MyBuilding למסך הבית ופתיחה מהאייקון.',
  denied: 'ההתראות חסומות בטלפון. כדי לאפשר: הגדרות הטלפון ← הדפדפן או MyBuilding ← התראות ← לאפשר. אחר כך חוזרים לכאן.',
  dismissed: 'חלון האישור נסגר בלי בחירה. לוחצים שוב על "הפעלת התראות" ובוחרים "אפשר".',
  pending: 'חלון האישור עדיין מחכה לתשובה. מחפשים בראש המסך את השאלה על התראות, או סמל פעמון או מנעול ליד כתובת האתר, ובוחרים "אפשר". אחר כך לוחצים שוב על "הפעלת התראות".',
  'no-sw': 'האפליקציה עוד לא סיימה להיטען במלואה בטלפון. בודקים שיש חיבור לאינטרנט, סוגרים ופותחים את האפליקציה, ומנסים שוב.',
  failed: 'לא הצלחנו לרשום את הטלפון להתראות. בודקים שיש חיבור לאינטרנט ומנסים שוב בעוד רגע.',
};
export async function disableNotifications() {
  localStorage.setItem('mybuilding.notify', 'off');
  await forgetThisDevice();
}
/** sign-out: this device must stop receiving the previous resident's notifications */
export async function forgetThisDevice() {
  pushActive = false;
  if (!pushSupported()) return;
  try {
    const { sub } = await currentSub();
    if (sub) { await deletePushSubscription(sub.endpoint).catch(() => {}); await sub.unsubscribe(); }
  } catch { /* ignore */ }
}
/** after sign-in: re-register this device for the signed-in resident (if they turned notifications on) */
export async function syncPush() {
  if (!notifEnabled()) return;
  try { pushActive = await subscribePush(); } catch { pushActive = false; }
}
export const isPushActive = () => pushActive;

const CATEGORY = (type) => ['announcement', 'document', 'event_meeting', 'event_maintenance', 'event_outage'].includes(type) ? 'building'
  : ['poll', 'group_buy'].includes(type) ? 'community' : type === 'message' ? 'messages' : 'personal';
export const wantsType = (type) => { const c = CATEGORY(type); if (c === 'always') return true;
  const v = state.profile?.push_prefs?.[c]; return v === undefined ? c !== 'give' : v !== false; };

/**
 * Honest status for this device. 'on' ONLY when the OS permission is granted AND this browser holds a
 * push subscription AND the server has it. Delivery itself is verified separately (test notification).
 * → 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on'
 */
export async function pushStatus() {
  if (pushNeedsInstall()) return 'ios-install';
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'off';
  try {
    const { sub } = await within(currentSub(4000), 9000, 'sw timeout');
    if (!sub) return 'off';
    const n = await myPushDevices().catch(() => 0);
    return n > 0 ? 'on' : 'off';
  } catch { return 'off'; }
}

export async function notifyDevice(title, link = '#/notifications', body = '', type = '') {
  // push already delivers to this device → avoid a double notification
  if (pushActive || !notifEnabled() || document.visibilityState === 'visible' || !wantsType(type)) return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const opts = { body, icon: 'assets/icon-192.png', badge: 'assets/icon-192.png', lang: 'he', dir: 'rtl', data: { link }, tag: link };
    if (reg) await reg.showNotification(title, opts); else new Notification(title, opts);
  } catch { /* ignore */ }
}
