// Which environment this build talks to. 'production' = real residents. The preview build replaces this file.
export const APP_ENV = 'production';
// Supabase connection. The publishable key is designed to be public (browser-safe);
// data is protected by Row Level Security. NEVER put a secret / service_role key here.
export const SUPABASE_URL = 'https://vyldjgkmhjxfzfmfjzba.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_7AlKsyMyZgE4WUw3e7aNfw_ivCgjwS_';
// Web Push public key (VAPID). Public by design; the private key lives only in Supabase secrets.
export const VAPID_PUBLIC_KEY = 'BDmr1wYHx4-SUV0aj9NpyKHLzWmSLcgJRKe9Lgr4IJL6ByPn0C5_ASEMkC7REJ5ZkLGcucFwnf3eBQKLNFT3S58';
