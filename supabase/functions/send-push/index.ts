// Supabase Edge Function: send-push
// Called by a Database Webhook on INSERT into public.push_outbox.
// Secrets (Dashboard → Edge Functions → Secrets), never in the client:
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...), PUSH_WEBHOOK_SECRET
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically by Supabase.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string) => Deno.env.get(k) ?? '';
webpush.setVapidDetails(env('VAPID_SUBJECT') || 'mailto:admin@example.com', env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
  if (!env('PUSH_WEBHOOK_SECRET') || req.headers.get('x-push-secret') !== env('PUSH_WEBHOOK_SECRET'))
    return new Response('forbidden', { status: 403 });

  const payload = await req.json().catch(() => null);
  const id = payload?.record?.id;
  if (payload?.table !== 'push_outbox' || !id) return new Response('ignored', { status: 200 });

  // push_claim removes the row atomically → each item is sent at most once; returns this resident's devices only
  const { data: targets, error } = await db.rpc('push_claim', { p_id: id });
  if (error) return new Response(error.message, { status: 500 });

  let sent = 0;
  for (const t of targets ?? []) {
    try {
      await webpush.sendNotification(
        { endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } },
        JSON.stringify({ title: t.title, link: t.link }),
        { TTL: 60 * 60 * 12, urgency: 'normal' },
      );
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('endpoint', t.endpoint); // device gone
      else console.error('push failed', code);
    }
  }
  return Response.json({ sent });
});
