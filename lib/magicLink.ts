import 'server-only';

// Single source of truth for magic link minting/resolution lives in the
// shared module so the Next.js app and the Deno edge functions (which mint
// links for confirmation/verification emails) can't drift apart.
export { mintMagicLink, resolveMagicLink } from '../supabase/functions/_shared/magicLink.ts';
export type { MagicLinkAthlete } from '../supabase/functions/_shared/magicLink.ts';
