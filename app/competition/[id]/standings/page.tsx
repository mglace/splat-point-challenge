import Link from 'next/link';
import { createAdminClient } from '@/lib/supabase/server';
import { athleteFromToken } from '@/lib/auth';
import { getStandings } from '@/lib/standings';
import { StandingsRealtimeRefresher } from '@/components/StandingsRealtimeRefresher';

function medalOrRank(rank: number): string {
  if (rank === 1) return '🥇';
  if (rank === 2) return '🥈';
  if (rank === 3) return '🥉';
  return `#${rank}`;
}

export default async function StandingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { id } = await params;
  const { token } = await searchParams;
  const athlete = await athleteFromToken(token);

  if (!athlete) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">Invalid or missing link</h1>
      </div>
    );
  }

  const supabase = createAdminClient();
  const { data: competition, error: competitionError } = await supabase
    .from('competitions')
    .select('name')
    .eq('id', id)
    .single();
  if (competitionError) throw competitionError;

  const { data: window } = await supabase
    .from('competition_windows')
    .select('starts_at, ends_at, label')
    .eq('competition_id', id)
    .eq('status', 'active')
    .maybeSingle();

  const standings = window
    ? await getStandings(supabase, id, window.starts_at, window.ends_at)
    : [];

  return (
    <div className="space-y-6">
      <StandingsRealtimeRefresher />
      <div>
        <h1 className="text-2xl font-bold">{competition.name}</h1>
        {window && <p className="text-sm text-neutral-500">{window.label}</p>}
        <Link href={`/competition/${id}?token=${token}`} className="text-sm text-splat-orange underline">
          Back to competition
        </Link>
      </div>

      {!window && <p className="text-neutral-600">No active window right now.</p>}

      <ol className="space-y-2">
        {standings.map((row) => (
          <li
            key={row.membership_id}
            className={`flex items-center justify-between rounded border px-4 py-3 ${
              row.athlete_id === athlete.id
                ? 'border-splat-orange bg-orange-50'
                : 'border-neutral-200'
            }`}
          >
            <span className="font-medium">
              {medalOrRank(row.rank)} {row.display_name}
            </span>
            <span className="text-sm text-neutral-600">
              {row.score} splats · {row.workout_count} workouts
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
