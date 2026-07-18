import { athleteFromToken } from '@/lib/auth';
import { createCompetitionAction, requestCreateCompetitionLinkAction } from '@/app/actions/competitions';

const ERROR_MESSAGES: Record<string, string> = {
  'invalid-link': 'That link is invalid or expired. Request a new one below.',
  'invalid-email': 'Enter a valid email address.',
  'missing-name': 'Give your competition a name.',
  'missing-dates': 'Fixed competitions need a start and end date.',
};

export default async function CreateCompetitionPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string; sent?: string }>;
}) {
  const { token, error, sent } = await searchParams;
  const athlete = await athleteFromToken(token);

  if (!athlete) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">Create a competition</h1>
        {sent ? (
          <p className="rounded bg-green-50 p-3 text-green-800">Check {sent} for your link.</p>
        ) : (
          <>
            <p className="text-neutral-600">
              New here? Enter your email and we&apos;ll send you a link to set up your
              competition — it doubles as your dashboard link going forward.
            </p>
            {error && <p className="text-red-600">{ERROR_MESSAGES[error] ?? error}</p>}
            <form action={requestCreateCompetitionLinkAction} className="flex gap-2">
              <input
                type="email"
                name="email"
                required
                placeholder="you@example.com"
                className="flex-1 rounded border border-neutral-300 px-3 py-2"
              />
              <button className="rounded bg-splat-orange px-4 py-2 font-semibold text-white">
                Email me a link
              </button>
            </form>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Create a competition</h1>
      {error && <p className="text-red-600">{ERROR_MESSAGES[error] ?? error}</p>}
      <form action={createCompetitionAction} className="space-y-4">
        <input type="hidden" name="token" value={token} />

        <label className="block">
          <span className="text-sm font-medium">Name</span>
          <input
            name="name"
            required
            placeholder="Downtown Rivalry"
            className="mt-1 w-full rounded border border-neutral-300 px-3 py-2"
          />
        </label>

        <label className="block">
          <span className="text-sm font-medium">Timezone (IANA)</span>
          <input
            name="timezone"
            defaultValue="America/New_York"
            className="mt-1 w-full rounded border border-neutral-300 px-3 py-2"
          />
          <span className="text-xs text-neutral-500">Locked once created — can&apos;t be changed later.</span>
        </label>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Schedule</legend>
          <label className="flex items-center gap-2">
            <input type="radio" name="schedule" value="weekly" defaultChecked />
            Weekly (Monday–Sunday, recurring)
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="schedule" value="fixed" />
            Fixed date range
          </label>
        </fieldset>

        <div className="grid grid-cols-2 gap-4">
          <label className="block">
            <span className="text-sm font-medium">Start date (fixed only)</span>
            <input type="date" name="startDate" className="mt-1 w-full rounded border border-neutral-300 px-3 py-2" />
          </label>
          <label className="block">
            <span className="text-sm font-medium">End date (fixed only)</span>
            <input type="date" name="endDate" className="mt-1 w-full rounded border border-neutral-300 px-3 py-2" />
          </label>
        </div>

        <label className="block">
          <span className="text-sm font-medium">Daily digest time</span>
          <input
            type="time"
            name="digestTime"
            defaultValue="19:30"
            className="mt-1 w-full rounded border border-neutral-300 px-3 py-2"
          />
        </label>

        <button className="rounded bg-splat-orange px-4 py-2 font-semibold text-white">
          Create competition
        </button>
      </form>
    </div>
  );
}
