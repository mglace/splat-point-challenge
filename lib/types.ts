export interface Athlete {
  id: string;
  email: string;
  email_verified: boolean;
  created_at: string;
}

export type CompetitionSchedule = 'weekly' | 'fixed';

export interface Competition {
  id: string;
  name: string;
  slug: string;
  organizer_email: string;
  timezone: string;
  schedule: CompetitionSchedule;
  fixed_starts_at: string | null;
  fixed_ends_at: string | null;
  digest_time: string | null;
  created_at: string;
}

export type WindowStatus = 'upcoming' | 'active' | 'closed';

export interface CompetitionWindow {
  id: string;
  competition_id: string;
  starts_at: string;
  ends_at: string;
  label: string;
  status: WindowStatus;
  wrapup_sent_at: string | null;
  created_at: string;
}

export interface Membership {
  id: string;
  competition_id: string;
  athlete_id: string;
  display_name: string;
  digest_opt_out: boolean;
  active: boolean;
  joined_at: string;
}

export interface Workout {
  id: string;
  athlete_id: string;
  splats: number;
  workout_at: string;
  email_fingerprint: string;
  raw_email_ref: string | null;
  created_at: string;
}
