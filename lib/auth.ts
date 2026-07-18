import 'server-only';
import { createAdminClient } from '@/lib/supabase/server';
import { resolveMagicLink } from '@/lib/magicLink';

export interface AuthedAthlete {
  id: string;
  email: string;
  emailVerified: boolean;
}

/**
 * Resolves the `?token=` query param used across every protected page
 * (dashboard, create-competition, competition detail) into the athlete it
 * belongs to. Magic links are non-expiring and never tied to a session
 * (D4) — this is a plain lookup, not a cookie/JWT check.
 */
export async function athleteFromToken(token: string | undefined): Promise<AuthedAthlete | null> {
  if (!token) return null;
  const supabase = createAdminClient();
  const resolved = await resolveMagicLink(supabase, token);
  if (!resolved) return null;

  const { data, error } = await supabase
    .from('athletes')
    .select('id, email, email_verified')
    .eq('email', resolved.athleteEmail)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  return { id: data.id, email: data.email, emailVerified: data.email_verified };
}
