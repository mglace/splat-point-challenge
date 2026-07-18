import type { SupabaseClient } from '@supabase/supabase-js';
import { generateToken } from './tokens.ts';

/**
 * Mints a magic link token for an athlete. Non-expiring by design (D4) —
 * validation is a plain lookup, no signature or expiry check. A fresh token
 * is minted on every confirmation/verification email rather than reusing
 * one, so an old email forwarded to someone else doesn't silently grant a
 * still-live session beyond what that email already exposed.
 */
export async function mintMagicLink(
  supabase: SupabaseClient,
  athleteEmail: string
): Promise<string> {
  const token = generateToken(32);
  const { error } = await supabase
    .from('magic_links')
    .insert({ athlete_email: athleteEmail.toLowerCase().trim(), token });
  if (error) throw error;
  return token;
}

export interface MagicLinkAthlete {
  athleteEmail: string;
}

export async function resolveMagicLink(
  supabase: SupabaseClient,
  token: string
): Promise<MagicLinkAthlete | null> {
  if (!token) return null;
  const { data, error } = await supabase
    .from('magic_links')
    .select('athlete_email')
    .eq('token', token)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  await supabase
    .from('magic_links')
    .update({ last_used_at: new Date().toISOString() })
    .eq('token', token);

  return { athleteEmail: data.athlete_email as string };
}
