// Pure time helpers for V2 (no DOM). Unit-tested in tests/frontend.v2.test.mjs.
const HE_DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
export const pad = (n) => String(n).padStart(2, '0');
export const hhmm = (d) => { d = new Date(d); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const ddmm = (d) => { d = new Date(d); return `${d.getDate()}.${d.getMonth() + 1}`; };
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const dayDiff = (a, b) => Math.round((startOfDay(a) - startOfDay(b)) / 864e5);

/** "היום" / "מחר" / "מחרתיים" / "יום שלישי 18.12" */
export function dayName(d, now = new Date()) {
  const n = dayDiff(d, now);
  return n === 0 ? 'היום' : n === 1 ? 'מחר' : n === 2 ? 'מחרתיים' : n === -1 ? 'אתמול' : `יום ${HE_DAYS[new Date(d).getDay()]} ${ddmm(d)}`;
}

/** Hebrew duration: "שעה", "שעתיים", "3 שעות וחצי", "שעה ורבע", "45 דקות" */
export function durationText(ms) {
  const total = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(total / 60), m = total % 60;
  const hs = h === 0 ? '' : h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : `${h} שעות`;
  if (!m) return hs || '0 דקות';
  if (!h) return m === 1 ? 'דקה' : `${m} דקות`;
  const ms_ = m === 30 ? 'וחצי' : m === 15 ? 'ורבע' : m === 45 ? 'ושלושה רבעים' : `ו-${m} דקות`;
  return `${hs} ${ms_}`;
}

/** Countdown without seconds: "נותרו 2 שעות", "נותרו 40 דקות", "פחות מ-5 דקות" */
export function remainingText(end, now = new Date()) {
  const min = Math.floor((new Date(end) - now) / 60000);
  if (min < 0) return 'הזמן הסתיים';
  if (min < 5) return 'פחות מ-5 דקות';
  if (min < 60) return `נותרו ${min} דקות`;
  const h = Math.floor(min / 60);
  return `נותרו ${h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : `${h} שעות`}`;
}
export const isSoon = (end, now = new Date()) => new Date(end) - now < 15 * 60000;

/** Date on day `offset` (0 today) at h:m, local time (residents are in Israel). */
export function at(offset, h, m, now = new Date()) {
  const d = startOfDay(now); d.setDate(d.getDate() + offset); d.setHours(h, m, 0, 0); return d;
}
/** Next quarter hour from now, e.g. 14:07 -> 14:15 */
export function nextQuarter(now = new Date()) {
  const d = new Date(now); d.setSeconds(0, 0); d.setMinutes(Math.ceil((d.getMinutes() + 1) / 15) * 15); return d;
}
export const MAX_AHEAD_MS = 48 * 3600e3;

/** Spoken Hebrew value for screen readers: "14:30" -> "14 ו-30 דקות" */
export const timeValueText = (h, m) => `השעה ${h}${m ? ` ו-${m} דקות` : ' בדיוק'}`;
