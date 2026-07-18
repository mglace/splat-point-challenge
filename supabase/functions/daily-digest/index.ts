// Triggered frequently (every few minutes, via pg_cron — see
// supabase/migrations/20260717000002_cron_schedules.sql) rather than once a
// day: each invocation checks every competition with a digest configured
// and sends only the ones whose local digest_time has just passed and
// haven't been sent yet today (digest_ledger enforces the "yet today" part,
// so re-invocation is naturally idempotent and catches up after a missed run).
// deno-lint-ignore no-explicit-any
declare const Deno: any;

import type { SupabaseClient } from '@supabase/supabase-js';
import { DateTime } from 'luxon';
import { createServiceClient } from '../_shared/db.ts';
import { loadFunctionEnv, type FunctionEnv } from '../_shared/env.ts';
import { sendEmail } from '../_shared/mailgun.ts';
import { mintMagicLink } from '../_shared/magicLink.ts';
import { getStandings, type StandingsRow } from '../_shared/standings.ts';
import { formatDateShort } from '../_shared/format.ts';
import { dailyDigest, type DigestStandingRow, type FooterOptions } from '../_shared/templates.ts';

interface CompetitionRow {
  id: string;
  name: string;
  timezone: string;
  digest_time: string;
}

interface WindowRow {
  id: string;
  competition_id: string;
  starts_at: string;
  ends_at: string;
  label: string;
  status: string;
}

const MOTIVATION_LINES = (gap: number, lastPlaceName: string | undefined): string[] => [
  "The orange zone isn't going to visit itself.",
  `${gap} splats separate 1st and 2nd. It's anyone's week.`,
  lastPlaceName ? `${lastPlaceName} is due for a comeback. Just saying.` : "The orange zone isn't going to visit itself.",
];

function isDueNow(digestTime: string, timezone: string): boolean {
  const [hh, mm] = digestTime.split(':').map(Number);
  const now = DateTime.now().setZone(timezone);
  const scheduled = now.set({ hour: hh, minute: mm, second: 0, millisecond: 0 });
  return now >= scheduled;
}

async function alreadySentToday(
  supabase: SupabaseClient,
  windowId: string,
  timezone: string
): Promise<boolean> {
  const today = DateTime.now().setZone(timezone).toISODate();
  const { data, error } = await supabase
    .from('digest_ledger')
    .select('id')
    .eq('competition_window_id', windowId)
    .eq('send_date', today)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

async function recordSent(
  supabase: SupabaseClient,
  windowId: string,
  timezone: string
): Promise<void> {
  const today = DateTime.now().setZone(timezone).toISODate();
  // Racing invocations both trying to send: unique(competition_window_id,
  // send_date) means only one insert wins; the loser's send already went
  // out, so this is a best-effort record, not the dedupe guard itself.
  await supabase.from('digest_ledger').insert({ competition_window_id: windowId, send_date: today });
}

function toDigestRows(
  current: StandingsRow[],
  previous: StandingsRow[]
): DigestStandingRow[] {
  const previousRankByMembership = new Map(previous.map((r) => [r.membership_id, r.rank]));
  return current.map((row) => {
    const prevRank = previousRankByMembership.get(row.membership_id);
    let movementArrow = '';
    if (prevRank !== undefined) {
      if (row.rank < prevRank) movementArrow = '▲';
      else if (row.rank > prevRank) movementArrow = '▼';
    }
    return {
      displayName: row.display_name,
      windowTotal: row.score,
      workoutCount: row.workout_count,
      rank: row.rank,
      movementArrow,
    };
  });
}

async function sendDigestForWindow(
  supabase: SupabaseClient,
  env: FunctionEnv,
  competition: CompetitionRow,
  window: WindowRow
): Promise<void> {
  const current = await getStandings(supabase, competition.id, window.starts_at, window.ends_at);
  if (current.length === 0) return;

  const nowLocal = DateTime.now().setZone(competition.timezone);
  const endOfYesterday = nowLocal.minus({ days: 1 }).endOf('day');
  const previous =
    endOfYesterday >= DateTime.fromISO(window.starts_at)
      ? await getStandings(supabase, competition.id, window.starts_at, endOfYesterday.toUTC().toISO()!)
      : [];

  const standings = toDigestRows(current, previous);
  const leader = current[0];
  const second = current[1];
  const lastPlace = current[current.length - 1];
  const gap = second ? leader.score - second.score : 0;
  const lines = MOTIVATION_LINES(gap, lastPlace?.display_name);
  const daysSinceStart = Math.floor(
    nowLocal.diff(DateTime.fromISO(window.starts_at).setZone(competition.timezone), 'days').days
  );
  const motivationLine = lines[((daysSinceStart % lines.length) + lines.length) % lines.length];

  const windowEnd = DateTime.fromISO(window.ends_at).setZone(competition.timezone);
  const daysRemaining = Math.max(0, Math.ceil(windowEnd.diff(nowLocal, 'days').days));

  const footerOpts: FooterOptions = { domain: env.appDomain, physicalAddress: env.physicalAddress };
  const submitAddress = `submit@${env.appDomain}`;

  const { data: recipientMemberships, error: membershipsError } = await supabase
    .from('memberships')
    .select('athlete_id')
    .eq('competition_id', competition.id)
    .eq('active', true)
    .eq('digest_opt_out', false);
  if (membershipsError) throw membershipsError;

  const athleteIds = (recipientMemberships ?? []).map((m) => (m as { athlete_id: string }).athlete_id);
  if (athleteIds.length === 0) return;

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

    const email = dailyDigest({
      ...footerOpts,
      competitionName: competition.name,
      windowLabel: window.label,
      windowStartShort: formatDateShort(new Date(window.starts_at), competition.timezone),
      windowEndShort: formatDateShort(new Date(window.ends_at), competition.timezone),
      daysRemaining,
      standings,
      leaderName: leader.display_name,
      leaderTotal: leader.score,
      motivationLine,
      dashboardLink,
      submitAddress,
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

  await recordSent(supabase, window.id, competition.timezone);
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const env = loadFunctionEnv();
  const supabase = createServiceClient();

  const { data: competitions, error: competitionsError } = await supabase
    .from('competitions')
    .select('id, name, timezone, digest_time')
    .not('digest_time', 'is', null);
  if (competitionsError) throw competitionsError;

  let sent = 0;
  for (const competition of (competitions ?? []) as CompetitionRow[]) {
    if (!isDueNow(competition.digest_time, competition.timezone)) continue;

    const { data: window, error: windowError } = await supabase
      .from('competition_windows')
      .select('id, competition_id, starts_at, ends_at, label, status')
      .eq('competition_id', competition.id)
      .eq('status', 'active')
      .maybeSingle();
    if (windowError) throw windowError;
    if (!window) continue;

    if (await alreadySentToday(supabase, (window as WindowRow).id, competition.timezone)) continue;

    await sendDigestForWindow(supabase, env, competition, window as WindowRow);
    sent += 1;
  }

  return new Response(JSON.stringify({ sent }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
