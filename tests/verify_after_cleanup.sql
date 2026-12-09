-- READ ONLY. Run after cleanup: confirms no test data remains and the app's structure is intact.
select 'משתמשי בדיקה שנשארו (צריך 0)' as check_name,
       (select count(*) from auth.users where email ~* '^mybuilding\.test\.')::text as result
union all select 'בנייני בדיקה שנשארו (צריך 0)', (select count(*) from public.buildings where name like '[TEST]%')::text
union all select 'קבצי בדיקה שנשארו באחסון', (select count(*) from storage.objects where bucket_id in ('building-media','avatars'))::text
union all select 'טבלאות האפליקציה (צריך 24)', (select count(*) from pg_tables where schemaname='public')::text
union all select 'טבלאות בלי RLS (צריך 0)', (select count(*) from pg_tables where schemaname='public' and not rowsecurity)::text
union all select 'כללי הרשאה (RLS policies)', (select count(*) from pg_policies where schemaname in ('public','storage'))::text
union all select 'פונקציות האפליקציה', (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public')::text
union all select 'טריגרים', (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and not t.tgisinternal)::text
union all select 'באקטים של אחסון', (select string_agg(id || (case when public then ' (ציבורי!)' else ' (פרטי)' end), ', ') from storage.buckets);
