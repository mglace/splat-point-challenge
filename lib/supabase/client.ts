import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';

/**
 * Browser client (anon key only). Used for read-only realtime subscriptions
 * on the standings view (PRD Part 5, Flow E: "Updates in real-time when new
 * workouts are submitted"). All mutations go through server actions using
 * the service-role client instead.
 */
export function createBrowserClient() {
  return createClient(env.supabaseUrl, env.supabaseAnonKey);
}
