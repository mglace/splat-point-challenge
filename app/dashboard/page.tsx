import Link from 'next/link';
import { createAdminClient } from '@/lib/supabase/server';
import { athleteFromToken } from '@/lib/auth';
import { getStandings } from '@/lib/standings';
import { DateTime } from 'luxon';

interface DashboardCompetition {
  id: string;
  name: string;
  slug: string;
  rank: number | null;
  memberCount: number;
  score: number;
  daysRemaining: number | null;
  windowLabel: string | null;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const athlete = await athleteFromToken(token);

  if (!athlete) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">Invalid or missing link</h1>
        <p className="text-neutral-600">
          This dashboard link isn&apos;t valid. Forward a workout to your submit address to get a
          fresh one, or use the link from your most recent confirmation email.
        </p>
        <Link href="/" className="text-splat-orange underline">
          Back home
        </Link>
      </div>
    );
  }

  const supabase = createAdminClient();

  const { data: memberships, error: membershipsError } = await supabase
    .from('memberships')
    .select('id, display_name, competitions(id, name, slug)')
    .eq('athlete_id', athlete.id)
    .eq('active', true);
  if (membershipsError) throw membershipsError;

  const competitions: DashboardCompetition[] = [];
  for (const membership of memberships ?? []) {
    const competition = (membership as unknown as { competitions: { id: string; name: string; slug: string } })
      .competitions;
    if (!competition) continue;

    const { data: window } = await supabase
      .from('competition_windows')
      .select('starts_at, ends_at, label')
      .eq('competition_id', competition.id)
      .eq('status', 'active')
      .maybeSingle();

    if (!window) {
      competitions.push({
        id: competition.id,
        name: competition.name,
        slug: competition.slug,
        rank: null,
        memberCount: 0,
        score: 0,
        daysRemaining: null,
        windowLabel: null,
      });
      continue;
    }

    const standings = await getStandings(supabase, competition.id, window.starts_at, window.ends_at);
    const mine = standings.find((s) => s.athlete_id === athlete.id);
    const daysRemaining = Math.max(
      0,
      Math.ceil(DateTime.fromISO(window.ends_at).diff(DateTime.now(), 'days').days)
    );

    competitions.push({
      id: competition.id,
      name: competition.name,
      slug: competition.slug,
      rank: mine?.rank ?? null,
      memberCount: standings.length,
      score: mine?.score ?? 0,
      daysRemaining,
      windowLabel: window.label,
    });
  }

  const { data: workouts, error: workoutsError } = await supabase
    .from('workouts')
    .select('id, splats, workout_at')
    .eq('athlete_id', athlete.id)
    .order('workout_at', { ascending: false })
    .limit(25);
  if (workoutsError) throw workoutsError;

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Your dashboard</h1>
        <Link
          href={`/create-competition?token=${token}`}
          className="rounded bg-splat-orange px-3 py-1.5 text-sm font-semibold text-white"
        >
          Create a competition
        </Link>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Your competitions</h2>
        {competitions.length === 0 && (
          <p className="text-neutral-600">
            Not in any competitions yet — scan a friend&apos;s QR code to join one.
          </p>
        )}
        <ul className="space-y-2">
          {competitions.map((c) => (
            <li key={c.id} className="rounded border border-neutral-200 p-4">
              <div className="flex items-center justify-between">
                <Link href={`/competition/${c.id}?token=${token}`} className="font-semibold">
                  {c.name}
                </Link>
                {c.rank && (
                  <span className="text-sm text-neutral-600">
                    #{c.rank} of {c.memberCount} · {c.score} splats
                  </span>
                )}
              </div>
              {c.windowLabel && (
                <p className="text-sm text-neutral-500">
                  {c.windowLabel} · {c.daysRemaining} day(s) remaining
                </p>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Recent workouts</h2>
        <ul className="divide-y divide-neutral-200">
          {(workouts ?? []).map((w) => (
            <li key={w.id} className="flex justify-between py-2 text-sm">
              <span>{new Date(w.workout_at).toDateString()}</span>
              <span className="font-medium">{w.splats} splats</span>
            </li>
          ))}
          {(workouts ?? []).length === 0 && (
            <li className="py-2 text-sm text-neutral-500">No workouts logged yet.</li>
          )}
        </ul>
      </section>
    </div>
  );
}
