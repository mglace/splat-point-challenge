// Triggered frequently via pg_cron (see
// supabase/migrations/20260717000002_cron_schedules.sql). Each invocation:
//   1. Flips any 'active' window whose ends_at has passed to 'closed'
//      (immediate — this is what makes the submit@ confirmation email's
//      "already closed" notice accurate right away).
//   2. Sends the wrap-up email for any 'closed' window that has cleared its
//      24h grace period and hasn't been wrapped up yet, rolling weekly
//      competitions over to their next window in the same pass.
// deno-lint-ignore no-explicit-any
declare const Deno: any;

import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceClient } from '../_shared/db.ts';
import { loadFunctionEnv, type FunctionEnv } from '../_shared/env.ts';
import { sendEmail } from '../_shared/mailgun.ts';
import { mintMagicLink } from '../_shared/magicLink.ts';
import { getStandings } from '../_shared/standings.ts';
import { nextWeeklyWindow } from '../_shared/windows.ts';
import { windowWrapUp, type FooterOptions } from '../_shared/templates.ts';

const GRACE_PERIOD_MS = 24 * 60 * 60 * 1000;

interface CompetitionRow {
  id: string;
  name: string;
  timezone: string;
  schedule: 'weekly' | 'fixed';
}

interface WindowRow {
  id: string;
  competition_id: string;
  starts_at: string;
  ends_at: string;
  label: string;
  status: string;
  wrapup_sent_at: string | null;
}

async function closeExpiredWindows(supabase: SupabaseClient): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('competition_windows')
    .update({ status: 'closed' })
    .eq('status', 'active')
    .lt('ends_at', now);
  if (error) throw error;
}

async function sendWrapUpForWindow(
  supabase: SupabaseClient,
  env: FunctionEnv,
  competition: CompetitionRow,
  window: WindowRow
): Promise<void> {
  const standings = await getStandings(supabase, competition.id, window.starts_at, window.ends_at);

  if (standings.length > 0) {
    const winner = standings[0];
    const totalSplats = standings.reduce((sum, r) => sum + r.score, 0);
    const totalWorkouts = standings.reduce((sum, r) => sum + r.workout_count, 0);
    const statLine = `Group total: ${totalSplats} splats across ${totalWorkouts} workouts.`;

    let nextWindowLabel: string | undefined;
    if (competition.schedule === 'weekly') {
      const next = nextWeeklyWindow(competition.timezone, new Date(window.ends_at));
      const { error: insertError } = await supabase.from('competition_windows').insert({
        competition_id: competition.id,
        starts_at: next.startsAt.toISOString(),
        ends_at: next.endsAt.toISOString(),
        label: next.label,
        status: 'active',
      });
      if (insertError) throw insertError;
      nextWindowLabel = next.label;
    }

    const footerOpts: FooterOptions = { domain: env.appDomain, physicalAddress: env.physicalAddress };
    const submitAddress = `submit@${env.appDomain}`;

    // "All members (past and current)" — unlike the digest, this is not
    // filtered to `active` memberships; someone who quit mid-window still
    // hears how it ended.
    const { data: memberships, error: membershipsError } = await supabase
      .from('memberships')
      .select('athlete_id')
      .eq('competition_id', competition.id);
    if (membershipsError) throw membershipsError;

    const athleteIds = [...new Set((memberships ?? []).map((m) => (m as { athlete_id: string }).athlete_id))];
    if (athleteIds.length > 0) {
      const { data: recipients, error: athletesError } = await supabase
        .from('athletes')
        .select('email')
        .in('id', athleteIds);
      if (athletesError) throw athletesError;

      for (const recipient of (recipients ?? []) as Array<{ email: string }>) {
        const dashboardLink = `https://${env.appDomain}/dashboard?token=${await mintMagicLink(
          supabase,
          recipient.email
        )}`;

        const email = windowWrapUp({
          ...footerOpts,
          competitionName: competition.name,
          windowLabel: window.label,
          standings: standings.map((row) => ({
            displayName: row.display_name,
            windowTotal: row.score,
            workoutCount: row.workout_count,
            rank: row.rank,
          })),
          winnerName: winner.display_name,
          winnerTotal: winner.score,
          statLine,
          recurring: competition.schedule === 'weekly',
          nextWindowLabel,
          submitAddress,
          dashboardLink,
        });

        await sendEmail({
          apiKey: env.mailgunApiKey,
          domain: env.mailgunDomain,
          from: env.mailgunSender,
          to: recipient.email,
          subject: email.subject,
          text: email.text,
          listUnsubscribeUrl: dashboardLink,
        });
      }
    }
  }

  const { error: markSentError } = await supabase
    .from('competition_windows')
    .update({ wrapup_sent_at: new Date().toISOString() })
    .eq('id', window.id);
  if (markSentError) throw markSentError;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const env = loadFunctionEnv();
  const supabase = createServiceClient();

  await closeExpiredWindows(supabase);

  const graceCutoff = new Date(Date.now() - GRACE_PERIOD_MS).toISOString();
  const { data: dueWindows, error: dueWindowsError } = await supabase
    .from('competition_windows')
    .select('id, competition_id, starts_at, ends_at, label, status, wrapup_sent_at')
    .eq('status', 'closed')
    .is('wrapup_sent_at', null)
    .lt('ends_at', graceCutoff);
  if (dueWindowsError) throw dueWindowsError;

  let wrappedUp = 0;
  for (const window of (dueWindows ?? []) as WindowRow[]) {
    const { data: competition, error: competitionError } = await supabase
      .from('competitions')
      .select('id, name, timezone, schedule')
      .eq('id', window.competition_id)
      .single();
    if (competitionError) throw competitionError;

    await sendWrapUpForWindow(supabase, env, competition as CompetitionRow, window);
    wrappedUp += 1;
  }

  return new Response(JSON.stringify({ wrappedUp }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
