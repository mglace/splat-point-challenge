import type { SupabaseClient } from '@supabase/supabase-js';

export interface StandingsRow {
  membership_id: string;
  athlete_id: string;
  display_name: string;
  score: number;
  workout_count: number;
  rank: number;
}

/**
 * Thin wrapper over the get_standings() SQL function (see
 * supabase/migrations/20260717000001_standings_function.sql) so every
 * caller — the web app, the submit@ confirmation email, and the digest/
 * wrap-up cron jobs — computes standings identically. Never store a total;
 * always derive it here at read time (PRD Part 6).
 */
export async function getStandings(
  supabase: SupabaseClient,
  competitionId: string,
  windowStartsAt: string,
  windowEndsAt: string
): Promise<StandingsRow[]> {
  const { data, error } = await supabase.rpc('get_standings', {
    p_competition_id: competitionId,
    p_window_start: windowStartsAt,
    p_window_end: windowEndsAt,
  });
  if (error) throw error;
  return (data ?? []) as StandingsRow[];
}

export interface CompetitionMatch {
  competition_id: string;
  competition_name: string;
  window_id: string;
  window_label: string;
  window_status: string;
  window_starts_at: string;
  window_ends_at: string;
}

export async function competitionsForWorkout(
  supabase: SupabaseClient,
  athleteId: string,
  workoutAt: string
): Promise<CompetitionMatch[]> {
  const { data, error } = await supabase.rpc('competitions_for_workout', {
    p_athlete_id: athleteId,
    p_workout_at: workoutAt,
  });
  if (error) throw error;
  return (data ?? []) as CompetitionMatch[];
}
