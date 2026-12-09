# MyBuilding – הקהילה של הבניין

אפליקציית ווב קהילתית לדיירי בניין מגורים: לוח הודעות, השאלת חפצים, עזרה הדדית, מסירה ומכירה, אבדות ומציאות, דיווח תקלות, חניות, בעלי מקצוע, רכישות קבוצתיות, סקרים, לוח שנה, ועד הבית והודעות פרטיות. כל אלה מסתנכרנים בזמן אמת בין כל הדיירים. יש גם חיפוש, תמונת פרופיל, הדרכת הצטרפות, משוב, התראות Push ומצב טקסט גדול.

> **מצב נוכחי (2026-12-09):** שלבים 1–4 הושלמו ונבדקו. העבודה מושהית לפני פרסום ב-GitHub Pages. להמשך עבודה ראו [SESSION_HANDOFF.md](SESSION_HANDOFF.md).

- **Frontend:** HTML, CSS ו-JavaScript (ES Modules), בלי שלב build. מתאים לאירוח ב-GitHub Pages.
- **Backend:** Supabase (PostgreSQL, Auth, Realtime, Storage). כל ההרשאות נאכפות במסד הנתונים באמצעות Row Level Security.

מסמכים נוספים: [PROJECT_SPEC.md](PROJECT_SPEC.md) · [ARCHITECTURE.md](ARCHITECTURE.md) · [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) · [DATABASE_SCHEMA.sql](DATABASE_SCHEMA.sql) · [GAP_ANALYSIS.md](GAP_ANALYSIS.md) · [PILOT_PLAN.md](PILOT_PLAN.md) · [BACKUP.md](BACKUP.md) · [PUSH_SETUP.md](PUSH_SETUP.md)

**הסדר להקמה מאפס:** מריצים ב-SQL Editor את `DATABASE_SCHEMA.sql`, אחריו את `migrations/002_stage3.sql`, `003_fix_parking_request.sql` ו-`004_stage4.sql`. מפתחות סודיים לא נכנסים לקוד: הם נשמרים בתיקייה `secrets/`, שמוחרגת מ-Git, וב-Supabase Secrets.

---

## חיבור ל-Supabase (פעם אחת, כ-10 דקות)

1. **יצירת פרויקט:** נכנסים ל-[supabase.com](https://supabase.com), לוחצים New project ושומרים את סיסמת מסד הנתונים.
2. **הרצת הסכמה:** בתפריט הצד בוחרים **SQL Editor** ואז **New query**, מדביקים את **כל** התוכן של `DATABASE_SCHEMA.sql` ולוחצים **Run**. התוצאה המצופה היא `Success. No rows returned`.
   לאחר מכן, באותו אופן, מריצים את **`migrations/002_stage3.sql`**, שמוסיף את מודולי שלב 3: חניות, בעלי מקצוע, רכישות קבוצתיות, סקרים, לוח שנה, ועד הבית והודעות פרטיות.
   הסקריפט יוצר את הטבלאות, הטריגרים, מדיניות ה-RLS, את דלי התמונות הפרטי `building-media` ואת הרישום ל-Realtime.
3. **מפתחות:** ב-**Project Settings → API** מעתיקים לקובץ `js/config.js`:
   ```js
   export const SUPABASE_URL = 'https://xxxx.supabase.co';
   export const SUPABASE_ANON_KEY = 'eyJ...';   // המפתח anon / public בלבד
   ```
   > ⚠️ **אסור** להכניס לקוד את מפתח ה-`service_role`. מפתח ה-anon נועד מלכתחילה לחשיפה בדפדפן, וההגנה על הנתונים נאכפת על ידי RLS.
4. **הגדרות אימות:** ב-**Authentication → URL Configuration**:
   - **Site URL:** כתובת האתר, למשל `https://USERNAME.github.io/MyBuilding/`.
   - **Redirect URLs:** מוסיפים גם את `http://localhost:8080/` לפיתוח מקומי.
   - אישור אימייל (Confirm email) מופעל כברירת מחדל. לבדיקות מהירות אפשר לכבות אותו ב-**Authentication → Providers → Email**.
5. **Realtime:** הסקריפט מוסיף את הטבלאות ל-publication בשם `supabase_realtime`. אפשר לוודא זאת ב-**Database → Publications**.
6. **מנהל מערכת (אופציונלי):** אחרי שנרשמתם, מריצים ב-SQL Editor:
   ```sql
   update public.profiles set is_platform_admin = true
   where id = (select id from auth.users where email = 'YOUR@EMAIL');
   ```

## הרצה מקומית

```bash
npm install          # מתקין את PGlite לבדיקות בלבד; האפליקציה עצמה לא צריכה התקנה
npm run serve        # http://localhost:8080
```
מודולי ES לא נטענים מ-`file://`, ולכן צריך שרת. כל שרת סטטי מתאים, למשל `python -m http.server 8080`.

## בדיקות

```bash
npm test
```
- `tests/db.test.mjs`: מריץ את `DATABASE_SCHEMA.sql` בתוך **PGlite**, שהוא PostgreSQL אמיתי שרץ ב-WebAssembly, על גבי מימוש מינימלי (stub) של הסכמות `auth` ו-`storage` של Supabase. הבדיקה מוודאת את RLS, את הטריגרים, את ההתראות ואת היסטוריית השינויים בשם שלושה משתמשים בשני בניינים.
- `tests/frontend.test.mjs`: בודק שכל קובצי ה-JS תקינים תחבירית, שכל import מצביע על export קיים, שהקלט עובר escaping (הגנה מ-XSS) ושעזרי הוולידציה והפורמט עובדים כמצופה.

הבדיקות **אינן** מכסות את Realtime, את Storage ואת Auth של Supabase עצמו, וגם לא דפדפן אמיתי. את אלה בודקים לפי [רשימת בדיקות הקבלה](DEVELOPMENT_PLAN.md#בדיקות-קבלה-ידניות).

## פריסה ל-GitHub Pages

```bash
git init && git add . && git commit -m "MyBuilding MVP"
git remote add origin https://github.com/USERNAME/MyBuilding.git
git push -u origin main
```
ב-GitHub בוחרים **Settings → Pages → Deploy from a branch → main / root**. הקובץ `.nojekyll` כבר קיים בפרויקט. אחרי הפריסה מעדכנים את Site URL ב-Supabase (שלב 4).

## מבנה הפרויקט

```
index.html            מעטפת האפליקציה
css/styles.css        עיצוב (Mobile First, RTL)
js/config.js          כתובת ומפתח anon של Supabase
js/supabase.js        יצירת הלקוח
js/app.js             נתב (hash router), טעינת הקשר וערוצי Realtime גלובליים
js/api.js             שכבת הנתונים: כל הקריאות ל-Supabase
js/realtime.js        מנויי Realtime לכל מסך
js/state.js           מצב הסשן (משתמש, בניין נוכחי, דיירים)
js/ui.js              אייקונים, הודעות קופצות, דיאלוגים, תמונות
js/lib/format.js      עזרים טהורים: escaping, תאריכים, תוויות, ולידציה
js/views/*.js         מסך לכל נתיב
sw.js, manifest.webmanifest   PWA בסיסי (מטמון למעטפת האפליקציה בלבד)
DATABASE_SCHEMA.sql   סכמה מלאה: טבלאות, RLS, טריגרים, Storage, Realtime
tests/                בדיקות אוטומטיות
```
