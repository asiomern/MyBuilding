// supabase-js 2.121.0, served from the app itself (js/vendor, MIT, loaded by index.html as a classic deferred
// script → window.supabase). One cached file instead of a chain of CDN modules re-checked on every start.
const { createClient } = globalThis.supabase;
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const isConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && !SUPABASE_URL.includes('YOUR-'));
export const sb = isConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, flowType: 'pkce' } }) // pkce: email links return ?code=… (keeps the #/ router intact)
  : null;
export const BUCKET = 'building-media';
