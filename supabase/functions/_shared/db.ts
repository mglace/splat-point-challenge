// Supabase auto-injects SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY into
// every Edge Function's environment — no manual secret needed for these two.
// deno-lint-ignore no-explicit-any
declare const Deno: any;

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export function createServiceClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) {
    throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set in function environment');
  }
  return createClient(url, key, { auth: { persistSession: false } });
}
