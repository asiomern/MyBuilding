-- PREVIEW ONLY – reads, never deletes. Shows exactly what tests/cleanup_test_data.sql would remove,
-- and whether any safety check would stop it. Run in Supabase → SQL Editor.
with t as (
  select id, email from auth.users
  where email ~* '^mybuilding\.test\.[a-z0-9]+\.[a-z0-9]+@example\.com$'
), b as (
  select id, name from public.buildings
  where created_by in (select id from t) and name like '[TEST]%'
)
select 'משתמש בדיקה שיימחק' as what, email as item from t
union all
select 'בניין בדיקה שיימחק', name from b
union all
select '⚠ עצירה: דייר אמיתי בבניין בדיקה', b.name
  from public.memberships m join b on b.id = m.building_id where m.user_id not in (select id from t)
union all
select '⚠ עצירה: משתמש בדיקה יצר בניין שאינו [TEST]', x.name
  from public.buildings x where x.created_by in (select id from t) and x.id not in (select id from b)
union all
select '⚠ עצירה: משתמש בדיקה חבר בבניין אמיתי', x.name
  from public.memberships m join public.buildings x on x.id = m.building_id
  where m.user_id in (select id from t) and m.building_id not in (select id from b)
union all
select 'סה"כ משתמשים שיישארו (לא נוגעים)', (select count(*) from auth.users) - (select count(*) from t) || ''
union all
select 'סה"כ בניינים שיישארו (לא נוגעים)', (select count(*) from public.buildings) - (select count(*) from b) || ''
order by 1;
