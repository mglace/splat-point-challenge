import Link from 'next/link';
import { createAdminClient } from '@/lib/supabase/server';
import { athleteFromToken } from '@/lib/auth';
import { getStandings } from '@/lib/standings';
import {
  renameDisplayNameAction,
  toggleDigestOptOutAction,
  quitCompetitionAction,
} from '@/app/actions/memberships';
import { updateDigestTimeAction, regenerateQrAction } from '@/app/actions/competitions';

export default async function CompetitionDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string; error?: string; sent?: string }>;
}) {
  const { id } = await params;
  const { token, error, sent } = await searchParams;
  const athlete = await athleteFromToken(token);

  if (!athlete) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">Invalid or missing link</h1>
        <p className="text-neutral-600">Use the link from your dashboard or a confirmation email.</p>
      </div>
    );
  }

  const supabase = createAdminClient();
  const { data: competition, error: competitionError } = await supabase
    .from('competitions')
    .select('*')
    .eq('id', id)
    .single();
  if (competitionError) throw competitionError;

  const isOrganizer = competition.organizer_email === athlete.email;

  const { data: membership } = await supabase
    .from('memberships')
    .select('id, display_name, digest_opt_out')
    .eq('competition_id', id)
    .eq('athlete_id', athlete.id)
    .eq('active', true)
    .maybeSingle();

  const { data: window } = await supabase
    .from('competition_windows')
    .select('id, starts_at, ends_at, label, status')
    .eq('competition_id', id)
    .eq('status', 'active')
    .maybeSingle();

  const standings = window
    ? await getStandings(supabase, id, window.starts_at, window.ends_at)
    : [];

  let myWorkouts: Array<{ id: string; splats: number; workout_at: string }> = [];
  if (window) {
    const { data } = await supabase
      .from('workouts')
      .select('id, splats, workout_at')
      .eq('athlete_id', athlete.id)
      .gte('workout_at', window.starts_at)
      .lte('workout_at', window.ends_at)
      .order('workout_at', { ascending: false });
    myWorkouts = data ?? [];
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">{competition.name}</h1>
        <p className="text-sm text-neutral-500">
          {competition.schedule === 'weekly' ? 'Weekly' : 'Fixed'} · {competition.timezone}
        </p>
      </div>

      {error === 'not-organizer' && (
        <p className="rounded bg-red-50 p-3 text-red-700">Only the organizer can do that.</p>
      )}
      {sent === 'qr' && (
        <p className="rounded bg-green-50 p-3 text-green-800">
          A fresh QR code is on its way to your inbox.
        </p>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            Standings {window ? `— ${window.label}` : ''}
          </h2>
          {window && (
            <Link
              href={`/competition/${id}/standings?token=${token}`}
              className="text-sm text-splat-orange underline"
            >
              Full standings
            </Link>
          )}
        </div>
        {!window && <p className="text-neutral-600">No active window right now.</p>}
        <ol className="space-y-1">
          {standings.slice(0, 5).map((row) => (
            <li
              key={row.membership_id}
              className={`flex justify-between rounded px-3 py-2 text-sm ${
                row.athlete_id === athlete.id ? 'bg-orange-50 font-semibold' : ''
              }`}
            >
              <span>
                #{row.rank} {row.display_name}
              </span>
              <span>{row.score} splats</span>
            </li>
          ))}
        </ol>
      </section>

      {window && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Your workouts this window</h2>
          <ul className="divide-y divide-neutral-200">
            {myWorkouts.map((w) => (
              <li key={w.id} className="flex justify-between py-2 text-sm">
                <span>{new Date(w.workout_at).toDateString()}</span>
                <span className="font-medium">{w.splats} splats</span>
              </li>
            ))}
            {myWorkouts.length === 0 && (
              <li className="py-2 text-sm text-neutral-500">Nothing logged yet this window.</li>
            )}
          </ul>
        </section>
      )}

      {membership && (
        <section className="space-y-4 rounded border border-neutral-200 p-4">
          <h2 className="text-lg font-semibold">Your settings</h2>

          <form action={renameDisplayNameAction} className="flex gap-2">
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="membershipId" value={membership.id} />
            <input type="hidden" name="competitionId" value={id} />
            <input
              name="displayName"
              defaultValue={membership.display_name}
              className="flex-1 rounded border border-neutral-300 px-3 py-2"
            />
            <button className="rounded border border-neutral-300 px-3 py-2 text-sm font-medium">
              Rename
            </button>
          </form>

          <form action={toggleDigestOptOutAction} className="flex items-center gap-2">
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="membershipId" value={membership.id} />
            <input type="hidden" name="competitionId" value={id} />
            <input type="hidden" name="optOut" value={membership.digest_opt_out ? 'off' : 'on'} />
            <button className="rounded border border-neutral-300 px-3 py-2 text-sm font-medium">
              {membership.digest_opt_out ? 'Turn digest emails on' : 'Turn digest emails off'}
            </button>
          </form>

          <form action={quitCompetitionAction}>
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="membershipId" value={membership.id} />
            <button className="rounded border border-red-300 px-3 py-2 text-sm font-medium text-red-700">
              Quit this competition
            </button>
          </form>
        </section>
      )}

      {isOrganizer && (
        <section className="space-y-4 rounded border border-neutral-200 p-4">
          <h2 className="text-lg font-semibold">Organizer settings</h2>

          <form action={updateDigestTimeAction} className="flex items-center gap-2">
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="competitionId" value={id} />
            <input
              type="time"
              name="digestTime"
              defaultValue={competition.digest_time ?? '19:30'}
              className="rounded border border-neutral-300 px-3 py-2"
            />
            <label className="flex items-center gap-1 text-sm">
              <input type="checkbox" name="digestOff" defaultChecked={!competition.digest_time} />
              Digest off
            </label>
            <button className="rounded border border-neutral-300 px-3 py-2 text-sm font-medium">
              Save
            </button>
          </form>

          <form action={regenerateQrAction}>
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="competitionId" value={id} />
            <button className="rounded border border-neutral-300 px-3 py-2 text-sm font-medium">
              Resend QR code
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
