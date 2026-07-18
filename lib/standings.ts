import 'server-only';

// Single source of truth for standings queries lives in the shared module
// so the Next.js app and the Deno edge functions can't drift apart.
export { getStandings, competitionsForWorkout } from '../supabase/functions/_shared/standings.ts';
export type { StandingsRow, CompetitionMatch } from '../supabase/functions/_shared/standings.ts';
