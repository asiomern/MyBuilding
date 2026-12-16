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
async function currentSub() {
  const reg = await navigator.serviceWorker.ready;
  return { reg, sub: await reg.pushManager.getSubscription() };
}
export async function subscribePush() {
  if (!pushSupported()) return false;
  const { reg, sub } = await currentSub();
  const s = sub || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) });
  await savePushSubscription(s.toJSON());
  return true;
}
let pushActive = false;
export async function enableNotifications() {
  if (!notifSupported()) return false;
  const p = await Notification.requestPermission();
  if (p !== 'granted') return false;
  localStorage.setItem('mybuilding.notify', 'on');
  try { pushActive = await subscribePush(); } catch (e) { console.warn('push subscribe failed', e); pushActive = false; }
  return true;
}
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
    const { sub } = await Promise.race([currentSub(), new Promise((_, r) => setTimeout(() => r(new Error('sw timeout')), 4000))]);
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
