import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';

/**
 * Service-role client for server actions / route handlers. Never import
 * this from a client component — it bypasses RLS entirely, which is
 * exactly what the server-side membership/competition mutations need
 * (there is no end-user session; auth is magic-link-token based, checked
 * explicitly in each action).
 */
export function createAdminClient() {
  return createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: { persistSession: false },
  });
}
