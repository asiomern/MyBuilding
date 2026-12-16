// Unit tests for V2 pure helpers (js/lib/time.js).
import { durationText, remainingText, dayName, nextQuarter, at, isSoon, hhmm, timeValueText } from '../js/lib/time.js';
let pass = 0, fail = 0;
const eq = (a, b, m) => { const c = a === b; c ? pass++ : fail++; if (!c) console.log(`FAIL  ${m}: got "${a}", want "${b}"`); };
const H = 3600e3, M = 60e3;

eq(durationText(H), 'שעה', '1h'); eq(durationText(2 * H), 'שעתיים', '2h'); eq(durationText(3 * H), '3 שעות', '3h');
eq(durationText(3.5 * H), '3 שעות וחצי', '3.5h'); eq(durationText(H + 15 * M), 'שעה ורבע', '1:15');
eq(durationText(2 * H + 45 * M), 'שעתיים ושלושה רבעים', '2:45'); eq(durationText(45 * M), '45 דקות', '45m');
eq(durationText(H + 10 * M), 'שעה ו-10 דקות', '1:10'); eq(durationText(M), 'דקה', '1m');

const now = new Date(2026, 11, 16, 14, 7);
eq(remainingText(new Date(now.getTime() + 2 * H + 5 * M), now), 'נותרו שעתיים', '2h left');
eq(remainingText(new Date(now.getTime() + 40 * M), now), 'נותרו 40 דקות', '40m left');
eq(remainingText(new Date(now.getTime() + 3 * M), now), 'פחות מ-5 דקות', '<5m');
eq(remainingText(new Date(now.getTime() + 5 * H), now), 'נותרו 5 שעות', '5h');
eq(remainingText(new Date(now.getTime() - M), now), 'הזמן הסתיים', 'past');
eq(isSoon(new Date(now.getTime() + 14 * M), now), true, 'soon <15m'); eq(isSoon(new Date(now.getTime() + 20 * M), now), false, 'not soon');

eq(dayName(at(0, 9, 0, now), now), 'היום', 'today'); eq(dayName(at(1, 9, 0, now), now), 'מחר', 'tomorrow');
eq(dayName(at(2, 9, 0, now), now), 'מחרתיים', 'day after');
eq(hhmm(nextQuarter(now)), '14:15', 'next quarter 14:07'); eq(hhmm(nextQuarter(new Date(2026, 11, 16, 14, 15))), '14:30', 'next quarter on the dot');
eq(hhmm(nextQuarter(new Date(2026, 11, 16, 23, 50))), '00:00', 'next quarter past midnight');
eq(at(1, 2, 0, now).getDate(), 17, 'at(+1) date'); eq(timeValueText(14, 30), 'השעה 14 ו-30 דקות', 'spoken time');
// month rollover
eq(at(1, 8, 0, new Date(2026, 11, 31, 10)).getMonth(), 0, 'Dec 31 + 1 = January');

console.log(`\nfrontend V2: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
