// Pure helpers (no DOM, no network) – unit-tested in tests/frontend.test.mjs

export class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s));

export function escapeHtml(v) {
  return String(v).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const fmt = (v) => v == null || v === false ? '' : Array.isArray(v) ? v.map(fmt).join('')
  : v instanceof Raw ? v.s : escapeHtml(v);

/** Tagged template that escapes every interpolation unless wrapped with raw()/html`` */
export function html(strings, ...vals) {
  return new Raw(strings.reduce((acc, s, i) => acc + s + (i < vals.length ? fmt(vals[i]) : ''), ''));
}

export function timeAgo(date, now = new Date()) {
  const d = new Date(date), s = Math.round((now - d) / 1000);
  if (s < 45) return 'עכשיו';
  const m = Math.round(s / 60); if (m < 60) return m === 1 ? 'לפני דקה' : `לפני ${m} דקות`;
  const h = Math.round(m / 60); if (h < 24) return h === 1 ? 'לפני שעה' : h === 2 ? 'לפני שעתיים' : `לפני ${h} שעות`;
  const days = Math.round(h / 24); if (days < 7) return days === 1 ? 'אתמול' : `לפני ${days} ימים`;
  return d.toLocaleDateString('he-IL', { day: 'numeric', month: 'short', year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined });
}

export const fmtDate = (d) => d ? new Date(d).toLocaleDateString('he-IL', { day: 'numeric', month: 'short' }) : '';

export const KINDS = {
  general:      { label: 'הודעה',        icon: 'chat',     color: 'teal' },
  announcement: { label: 'הודעת ועד',     icon: 'megaphone', color: 'amber' },
  lend:         { label: 'להשאלה',       icon: 'tool',     color: 'blue' },
  give:         { label: 'מסירה/מכירה',  icon: 'gift',     color: 'pink' },
  help:         { label: 'עזרה הדדית',   icon: 'heart',    color: 'green' },
  lost_found:   { label: 'אבדות ומציאות', icon: 'search',   color: 'violet' },
};
export const CATEGORIES = {
  general: [['', 'כללי'], ['event', 'אירוע'], ['recommendation', 'המלצה'], ['question', 'שאלה']],
  help: [['packages', 'קבלת חבילות'], ['shopping', 'עזרה בקניות'], ['pets', 'חיות מחמד'], ['tech', 'סיוע טכני'], ['other', 'אחר']],
  lost_found: [['lost', 'אבד'], ['found', 'נמצא']],
  give: [['free', 'למסירה'], ['sale', 'למכירה']],
};
export const categoryLabel = (kind, cat) => (CATEGORIES[kind] || []).find(([k]) => k === cat)?.[1] || '';

export const POST_STATUS = { open: 'פתוח', closed: 'סגור', available: 'זמין', lent: 'מושאל' };
export const closedLabel = (kind, cat) => ({ give: cat === 'sale' ? 'נמכר' : 'נמסר', help: 'טופל', lost_found: 'טופל' }[kind] || 'סגור');
export const ISSUE_STATUS = { new: 'חדש', in_progress: 'בטיפול', done: 'הושלם' };
export const REQUEST_STATUS = { pending: 'ממתין', approved: 'אושר', declined: 'נדחה', returned: 'הוחזר', cancelled: 'בוטל' };
export const ROLES = { resident: 'דייר/ת', committee: 'ועד הבית', admin: 'מנהל/ת' };

export function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 5 ? 'לילה טוב' : h < 12 ? 'בוקר טוב' : h < 17 ? 'צהריים טובים' : h < 21 ? 'ערב טוב' : 'לילה טוב';
}

/** Validates & trims a form object against simple rules. Returns {values, error}. */
export function validate(values, rules) {
  const out = {};
  for (const [key, r] of Object.entries(rules)) {
    let v = values[key];
    if (typeof v === 'string') v = v.trim();
    if (r.required && (v === '' || v == null)) return { error: `${r.label} הוא שדה חובה` };
    if (typeof v === 'string' && r.min && v.length < r.min) return { error: `${r.label} קצר מדי (לפחות ${r.min} תווים)` };
    if (typeof v === 'string' && r.max && v.length > r.max) return { error: `${r.label} ארוך מדי (עד ${r.max} תווים)` };
    if (r.number && v !== '' && v != null) { v = Number(v); if (!Number.isFinite(v) || v < 0) return { error: `${r.label} אינו מספר תקין` }; }
    if (r.number && (v === '' || v == null)) v = null;
    out[key] = v;
  }
  return { values: out };
}

/** Maps Postgres/Supabase errors to friendly Hebrew messages. */
export function friendlyError(e) {
  const m = (e?.message || String(e || '')).toLowerCase();
  if (m.includes('taken')) return 'אופס, מישהו הקדים אותך. החניה כבר נתפסה';
  if (m.includes('48 שעות')) return 'אפשר לפרסם חניה עד 48 שעות מראש';
  if (m.includes('invalid login credentials')) return 'אימייל או סיסמה שגויים';
  if (m.includes('email not confirmed')) return 'יש לאשר את כתובת האימייל (נשלח אליך מייל)';
  if (m.includes('user already registered')) return 'כתובת האימייל כבר רשומה. נסו להתחבר';
  if (m.includes('email address') && m.includes('invalid')) return 'כתובת האימייל אינה תקינה או שאינה מתקבלת. נסו כתובת אחרת';
  if (m.includes('rate limit') || m.includes('too many')) return 'בוצעו יותר מדי ניסיונות. המתינו מעט ונסו שוב';
  if (m.includes('password should be')) return 'הסיסמה חייבת להכיל לפחות 6 תווים';
  if (m.includes('row-level security') || m.includes('forbidden') || m.includes('only ')) return 'אין לך הרשאה לבצע פעולה זו';
  if (m.includes('failed to fetch') || m.includes('network')) return 'אין חיבור לשרת. בדקו את החיבור לאינטרנט';
  if (m.includes('קוד הזמנה')) return 'קוד ההזמנה שגוי';
  if (m.includes('duplicate key')) return 'הפריט כבר קיים';
  if (m.includes('violates') || m.includes('constraint') || m.includes('immutable')) return 'הפעולה לא הושלמה. נסו שוב או פנו לוועד הבית';
  return e?.message || 'אירעה שגיאה. נסו שוב';
}

export const fmtDateTime = (d) => d ? new Date(d).toLocaleString('he-IL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
export const fmtTime = (d) => d ? new Date(d).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) : '';
export const fmtMoney = (n) => '₪' + Number(n).toLocaleString('he-IL', { maximumFractionDigits: 2 });
/** value for <input type=datetime-local> in local time */
export const toLocalInput = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
export const EVENT_KINDS = { event: 'אירוע קהילתי', meeting: 'אסיפת דיירים', maintenance: 'עבודות תחזוקה', outage: 'הפסקת מים/חשמל' };
export const DOC_CATEGORIES = { protocol: 'פרוטוקול', regulation: 'תקנון', contract: 'חוזה', finance: 'כספים', other: 'אחר' };
export const TRADES = ['אינסטלטור', 'חשמלאי', 'מנעולן', 'טכנאי מזגנים', 'הנדימן', 'צבעי', 'ניקיון', 'גינון', 'הדברה', 'טכנאי מעליות', 'אחר'];
