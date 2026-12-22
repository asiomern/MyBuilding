// Writes PRIVACY_POLICY_DRAFT.md from js/views/privacy-text.js (the single source of the policy text).
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { VERSION, UPDATED, CONTACT, SECTIONS } = await import(pathToFileURL(join(ROOT, 'js/views/privacy-text.js')).href);
const out = [`# מדיניות פרטיות: MyBuilding`, `**עודכנה לאחרונה: ${UPDATED}** · גרסה ${VERSION}`, '',
  `**בקצרה:** אנחנו שומרים רק מה שצריך כדי שהאפליקציה תעבוד. שכנים מבניינים אחרים לא רואים כלום מהבניין שלכם, המייל שלכם לא מוצג לשכנים, ולא נאסף מיקום. אפשר לבקש למחוק את החשבון במייל.`, '',
  `**האחראי על המידע:** ${CONTACT.name}, ${CONTACT.email}`, ''];
SECTIONS.forEach(([t, ps], i) => {
  out.push(`## ${i + 1}. ${t}`);
  for (const p of ps) { if (Array.isArray(p)) p[1].forEach((li) => out.push('- ' + li)); else out.push(p); out.push(''); }
});
out.push(`## ${SECTIONS.length + 1}. יצירת קשר`, `${CONTACT.name}, ${CONTACT.email}`, '');
writeFileSync(join(ROOT, 'PRIVACY_POLICY_DRAFT.md'), out.join('\n').replace(/\n{3,}/g, '\n\n'));
console.log('PRIVACY_POLICY_DRAFT.md written,', SECTIONS.length + 1, 'sections');
