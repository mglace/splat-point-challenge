-- Standings are always derived at read time (PRD Part 6) — never stored.
-- This function is the single source of truth so the web app, the submit@
-- confirmation email, and the digest/wrap-up cron jobs can't drift apart.
create or replace function get_standings(
  p_competition_id uuid,
  p_window_start timestamptz,
  p_window_end timestamptz
)
returns table (
  membership_id uuid,
  athlete_id uuid,
  display_name text,
  score bigint,
  workout_count bigint,
  rank bigint
)
language sql
stable
as $$
  select
    m.id as membership_id,
    m.athlete_id,
    m.display_name,
    coalesce(sum(w.splats), 0) as score,
    count(w.id) as workout_count,
    row_number() over (order by coalesce(sum(w.splats), 0) desc, m.joined_at asc) as rank
  from memberships m
  left join workouts w
    on w.athlete_id = m.athlete_id
    and w.workout_at >= p_window_start
    and w.workout_at <= p_window_end
  where m.competition_id = p_competition_id
    and m.active
  group by m.id, m.athlete_id, m.display_name, m.joined_at
  order by score desc, m.joined_at asc;
$$;

-- Returns every (competition, window) pair whose active window contains a
-- given instant, for a given athlete's memberships. Used by the submit@
-- handler to figure out which competitions a freshly-recorded workout
-- counts in.
create or replace function competitions_for_workout(
  p_athlete_id uuid,
  p_workout_at timestamptz
)
returns table (
  competition_id uuid,
  competition_name text,
  window_id uuid,
  window_label text,
  window_status text,
  window_starts_at timestamptz,
  window_ends_at timestamptz
)
language sql
stable
as $$
  select
    c.id as competition_id,
    c.name as competition_name,
    cw.id as window_id,
    cw.label as window_label,
    cw.status as window_status,
    cw.starts_at as window_starts_at,
    cw.ends_at as window_ends_at
  from memberships m
  join competitions c on c.id = m.competition_id
  join competition_windows cw on cw.competition_id = c.id
  where m.athlete_id = p_athlete_id
    and m.active
    and p_workout_at >= cw.starts_at
    and p_workout_at <= cw.ends_at;
$$;
