# סביבות

| קובץ | סביבה | מתי |
|---|---|---|
| `js/config.js` | **ייצור (דיירים אמיתיים)** | האתר החי: https://asiomern.github.io/MyBuilding/ |
| `env/config.test.js` | **בדיקות** (פרויקט Supabase `mybuilding-test`, דיירים פיקטיביים בלבד) | תצוגה מקדימה, והרצה מקומית עם `npm run serve:test` |

- `tools/publish-preview.mjs` מעתיק את האתר לתיקייה זמנית, מחליף את `js/config.js` ב-`env/config.test.js` ומפרסם למאגר התצוגה המקדימה.
- הכלי **מסרב לפרסם** אם הכתובת שייכת לפרויקט הייצור (`vyldjgkmhjxfzfmfjzba`), או אם `APP_ENV` אינו `'test'`.
- **אסור** להעתיק נתונים אמיתיים לפרויקט הבדיקות.
- לפרויקט הבדיקות יש מפתחות VAPID **נפרדים**, ב-`secrets/vapid.test.json`.
