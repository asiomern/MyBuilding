// The ONLY place e2e tests get their Supabase target from. Refuses to run against production.
import * as cfg from '../env/config.test.js';
const PROD_REF = 'vyldjgkmhjxfzfmfjzba';
if (cfg.APP_ENV !== 'test' || cfg.SUPABASE_URL.includes(PROD_REF)) {
  console.error('✖ REFUSED: e2e tests may only run against the TEST project (env/config.test.js).');
  process.exit(1);
}
export const SUPABASE_URL = cfg.SUPABASE_URL;
export const SUPABASE_ANON_KEY = cfg.SUPABASE_ANON_KEY;
