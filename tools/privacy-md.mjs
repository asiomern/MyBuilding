// Writes the legal documents as Markdown from their single sources (the same texts the app shows):
//   js/views/privacy-text.js → PRIVACY_POLICY.md · terms-text.js → TERMS_OF_USE.md · accessibility-text.js → ACCESSIBILITY.md
import { writeFileSync, rmSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
for (const [src, out] of [['privacy-text.js', 'PRIVACY_POLICY.md'], ['terms-text.js', 'TERMS_OF_USE.md'], ['accessibility-text.js', 'ACCESSIBILITY.md']]) {
  const { TITLE, VERSION, EFFECTIVE, CONTACT, CONTACT_TEXT, INTRO, SECTIONS } = await import(pathToFileURL(join(ROOT, 'js/views', src)).href);
  const head = VERSION ? `**${EFFECTIVE ? 'בתוקף מ-' + EFFECTIVE : 'טיוטה: תאריך הכניסה לתוקף ייקבע בפרסום'}** · גרסה ${VERSION}` : '';
  const md = [`# ${TITLE}: MyBuilding`, head, '', `**בקצרה:** ${INTRO}`, '', `**לפניות:** ${CONTACT.name}, ${CONTACT.email}`, ''];
  SECTIONS.forEach(([t, ps], i) => {
    md.push(`## ${i + 1}. ${t}`);
    for (const p of ps) { if (Array.isArray(p)) p[1].forEach((li) => md.push('- ' + li)); else md.push(p); md.push(''); }
  });
  md.push(`## ${SECTIONS.length + 1}. יצירת קשר`, CONTACT_TEXT, '', `${CONTACT.name}, ${CONTACT.email}`, '');
  writeFileSync(join(ROOT, out), md.join('\n').replace(/\n{3,}/g, '\n\n'));
  console.log(out, 'written,', SECTIONS.length + 1, 'sections');
}
