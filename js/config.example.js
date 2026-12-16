export const APP_ENV = 'production';   // 'test' for the preview / test project
// Copy to js/config.js and fill in from Supabase Dashboard → Project Settings → API.
// The anon (public) key is designed to be exposed in the browser; security is enforced
// by Row Level Security in the database. NEVER put the service_role key here.
export const SUPABASE_URL = 'https://YOUR-PROJECT-REF.supabase.co';
export const SUPABASE_ANON_KEY = 'YOUR-ANON-PUBLIC-KEY';
// Web Push: public VAPID key (run: npx web-push generate-vapid-keys). Private key → Supabase secrets only.
export const VAPID_PUBLIC_KEY = '';
