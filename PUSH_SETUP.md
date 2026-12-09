# הפעלת התראות Push (כשהאפליקציה סגורה)

התראות Push עובדות כך:
1. כשנוצרת התראה לדייר, השרת בודק את ההעדפות שלו. ההתראה נשלחת לרשימת השליחה (`push_outbox`) רק אם יש לדייר מכשיר רשום, ורק אם הסוג הזה לא כבוי אצלו.
2. Webhook של מסד הנתונים מפעיל את הפונקציה `send-push`.
3. הפונקציה לוקחת את הפריט מרשימת השליחה פעם אחת בלבד ושולחת אותו רק למכשירים של אותו דייר.

**פרטיות:** בהודעה פרטית נשלח רק שם השולח, בלי תוכן ההודעה.

**סודות:** המפתח הפרטי והסוד של ה-Webhook נמצאים בקובץ `secrets/vapid.json` במחשב שלך. אסור להעלות אותם ל-GitHub (התיקייה מוחרגת ב-`.gitignore`). מקומם רק ב-Supabase Secrets. המפתח הציבורי בלבד נמצא ב-`js/config.js`, וזה תקין.

## שלב 1: הפונקציה
1. Supabase Dashboard ← **Edge Functions** ← **Deploy a new function** ← **Via Editor**.
2. שם הפונקציה: `send-push`.
3. מוחקים את הקוד לדוגמה ומדביקים את כל התוכן של `supabase/functions/send-push/index.ts`.
4. לוחצים **Deploy**.
5. בהגדרות הפונקציה (**Details / Settings**) מכבים את **Enforce JWT verification**. הפונקציה מאמתת את הקריאה בעצמה, עם סוד ייעודי.

## שלב 2: סודות
Edge Functions ← **Secrets** ← **Add new secret**. מוסיפים ארבעה סודות. את הערכים מעתיקים מהקובץ `secrets/vapid.json`:

| שם | ערך |
|---|---|
| `VAPID_PUBLIC_KEY` | `publicKey` |
| `VAPID_PRIVATE_KEY` | `privateKey` |
| `PUSH_WEBHOOK_SECRET` | `pushWebhookSecret` |
| `VAPID_SUBJECT` | `mailto:` ואחריו כתובת אימייל ליצירת קשר, למשל `mailto:admin@yourdomain.com` |

## שלב 3: Webhook
1. Database ← **Webhooks** ← **Create a new hook**. אם תופיע בקשה להפעיל את התוסף `pg_net`, מאשרים.
2. Name: `send_push`.
3. Table: `push_outbox`. Events: **Insert** בלבד.
4. Type: **Supabase Edge Functions**. Function: `send-push`. Method: `POST`.
5. ב-**HTTP Headers** מוסיפים כותרת בשם `x-push-secret`. הערך הוא `pushWebhookSecret` מהקובץ.
6. לוחצים **Create webhook**.

## בדיקה
1. בטלפון אמיתי: פרופיל ← מסמנים "לקבל התראה לטלפון" ← מאשרים את ההרשאה.
2. סוגרים את האפליקציה לגמרי.
3. מחשבון אחר שולחים לדייר הודעה פרטית.
4. אמורה להופיע התראה "הודעה חדשה מ…". לחיצה עליה פותחת את השיחה.

## תמיכה במכשירים
| מכשיר | מצב |
|---|---|
| Android עם Chrome, Edge, Samsung Internet או Firefox | נתמך |
| מחשב עם Chrome, Edge או Firefox | נתמך |
| מחשב עם Safari (macOS 13 ומעלה) | נתמך |
| iPhone/iPad עם iOS 16.4 ומעלה | נתמך **רק** אחרי "הוספה למסך הבית" ופתיחה מהאייקון |
| iPhone עם iOS ישן יותר | לא נתמך. ההתראות יופיעו רק בתוך האפליקציה |

## תקלות נפוצות
- **לא מגיעה התראה:**
  - ב-Edge Functions ← `send-push` ← **Logs**:
    - שגיאת 403 פירושה שהסוד ב-Webhook לא זהה לסוד ב-Secrets.
    - שגיאת 500 פירושה שחסר סוד VAPID.
  - ב-Database ← Webhooks בודקים שה-Webhook פעיל.
- **התראה הגיעה פעם אחת ואחר כך הפסיקה:** ייתכן שהמכשיר ביטל את ההרשאה. הפונקציה מוחקת אוטומטית מכשירים שהמנוי שלהם פג (שגיאה 404 או 410).
