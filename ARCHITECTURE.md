# ארכיטקטורה

## סקירה
```
דפדפן (GitHub Pages, קבצים סטטיים)
 ├─ views/*  ← router (app.js) ← state.js
 │     │
 │     ├─ api.js ───────── supabase-js ── HTTPS ──► PostgREST ─► PostgreSQL (RLS + טריגרים)
 │     ├─ realtime.js ──── WebSocket ─────────────► Realtime   ─┘ (כפוף ל-RLS)
 │     └─ api.uploadImages ────────────────────────► Storage (דלי פרטי, policies לפי בניין)
 └─ Auth: supabase-js שומר את הסשן (JWT) ומרענן אותו אוטומטית
```
אין שרת משלנו. **כל כללי ההרשאה נמצאים במסד הנתונים**, והלקוח רק משקף אותם בממשק (למשל מסתיר כפתורים). לקוח עוין שפונה ל-API ישירות מקבל את אותן הגבלות בדיוק.

## עקרונות
1. **בניין = גבול אבטחה.** בכל טבלת תוכן יש עמודה `building_id`. כל מדיניות קריאה עוברת דרך `is_member(building_id)`, כלומר חברות מאושרת.
2. **הרשאות לפי בניין.** התפקיד שמור ב-`memberships.role` ולא בפרופיל. אותו אדם יכול להיות ועד בבניין אחד ודייר באחר.
3. **פונקציות `SECURITY DEFINER`** (`is_member`, `is_manager`, `is_building_admin`, `shares_building`) מונעות רקורסיה של RLS על `memberships`.
4. **מה ש-RLS לא יכול לבטא נאכף בטריגרים** (`guard_*`): חסימת שינוי של `author_id` או `building_id`, נעיצה והודעות ועד רק לוועד, סטטוס תקלה רק לוועד, מבקש יכול רק לבטל, תפקידים רק למנהל, ותמיד נשאר לפחות מנהל אחד. בנוסף `author_id` נקבע תמיד לפי `auth.uid()`, כך שאי אפשר להתחזות.
5. **יצירה והצטרפות רק דרך RPC** (`create_building`, `request_join`). הרשאת INSERT ישירה ל-`buildings` ול-`memberships` נשללה. `request_join` מחזיר רק את שם הבניין, כך שקוד הזמנה לא חושף נתונים.
6. **התראות והיסטוריה נכתבות רק על ידי טריגרים.** אין למשתמשים הרשאת INSERT לטבלאות האלה, ולכן אי אפשר לזייף אותן.

## מודל נתונים
```
auth.users 1─1 profiles
buildings 1─* memberships *─1 auth.users        (role, status, display_name, apartment)
buildings 1─* posts      1─* comments           (kind: general|announcement|lend|give|help|lost_found)
                         1─* post_requests      (השאלה / הצעת עזרה / עניין)
buildings 1─* issues     1─* comments
auth.users 1─* notifications
audit_log   (כל INSERT/UPDATE/DELETE על posts, issues, memberships, post_requests)
storage.objects  path = <building_id>/<user_id>/<uuid>.<ext>
```
כל הפרסומים (לוח, השאלה, עזרה, מסירה, אבדות) נשמרים בטבלה אחת, `posts`, עם `kind` ו-`category`. כך התגובות, החיפוש, ה-Realtime והנעיצה עובדים אותו דבר בכל המודולים. תקלות נשמרות בטבלה נפרדת כי יש להן מחזור חיים וכללי הרשאה אחרים.

## Frontend
- **בלי build ובלי framework:** ES Modules נטענים ישירות, ו-supabase-js מגיע מ-jsDelivr (`+esm`). זה מתאים ל-GitHub Pages ומקל על תחזוקה.
- **נתב hash** (`#/post/:id`), כי GitHub Pages לא תומך ב-rewrite. לכל view יש `render(root, {params, query, isCurrent})`.
- **תבנית `html```** (`lib/format.js`) מבצעת escaping אוטומטי לכל ערך שמוכנס, כדי למנוע XSS. רק `html```/`raw()` מקוננים מוכנסים כמו שהם.
- **Realtime:** `realtime.watch()` פותח ערוץ שנסגר אוטומטית במעבר מסך. ערוצים גלובליים (התראות, חברות בבניין) חיים לאורך כל הסשן. העדכונים מוחלים מקומית (`applyChange`) כדי לחסוך טעינות מחדש.
- **תמונות:** כיווץ בצד הלקוח ל-1600px אם הקובץ גדול מ-1.5MB, העלאה לדלי פרטי והצגה עם Signed URL לשעה.
- **PWA:** `sw.js` שומר במטמון רק את מעטפת האפליקציה (network-first). נתונים משותפים לא נשמרים במטמון לעולם.

## הרחבה עתידית
- מודול חדש: טבלה עם `building_id`, מדיניות שעושה שימוש חוזר ב-`is_member`/`is_manager`, טריגר `audit`, הוספה ל-publication, view חדש ושורה ב-`ROUTES`.
- התראות Push: Edge Function שמאזינה ל-`notifications` (Database Webhook) ושולחת Web Push. מפתחות VAPID נשמרים כ-secrets בצד השרת.
- אם הקוד יגדל משמעותית, אפשר לעבור ל-Vite או TypeScript בלי לשנות את ה-backend.
