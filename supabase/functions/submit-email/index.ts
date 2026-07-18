// Handles Mailgun's inbound webhook for submit@{APP_DOMAIN}. This is the
// entire "email submission" surface of the product (PRD Part 4) — every
// other command moved to the web app.
// deno-lint-ignore no-explicit-any
declare const Deno: any;

import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceClient } from '../_shared/db.ts';
import { loadFunctionEnv, type FunctionEnv } from '../_shared/env.ts';
import { parseInboundEmail } from '../_shared/parser.ts';
import { verifyMailgunSignature, sendEmail } from '../_shared/mailgun.ts';
import { computeFingerprint } from '../_shared/fingerprint.ts';
import { mintMagicLink } from '../_shared/magicLink.ts';
import { getStandings, competitionsForWorkout } from '../_shared/standings.ts';
import { formatDayName, formatDateLong, formatDateShort } from '../_shared/format.ts';
import {
  submissionConfirmation,
  duplicateSubmissionNotice,
  parseFailure as parseFailureTemplate,
  invalidSplatValue,
  unknownSender,
  type FooterOptions,
  type CompetitionMatchLine,
} from '../_shared/templates.ts';
import type { ParsedWorkout } from '../_shared/extract.ts';

interface AthleteRow {
  id: string;
  email: string;
  email_verified: boolean;
}

async function getOrCreateAthlete(
  supabase: SupabaseClient,
  email: string
): Promise<AthleteRow> {
  const normalized = email.toLowerCase().trim();
  const { data: existing, error: selectError } = await supabase
    .from('athletes')
    .select('id, email, email_verified')
    .eq('email', normalized)
    .maybeSingle();
  if (selectError) throw selectError;
  if (existing) return existing as AthleteRow;

  // Forwarding to submit@ is itself proof of mailbox control (D3), so
  // athletes created this way are auto-verified — verification is only
  // required for brand-new members who joined via the public web form.
  const { data: created, error: insertError } = await supabase
    .from('athletes')
    .insert({ email: normalized, email_verified: true })
    .select('id, email, email_verified')
    .single();
  if (insertError) throw insertError;
  return created as AthleteRow;
}

async function reply(
  env: FunctionEnv,
  to: string,
  rendered: { subject: string; text: string }
): Promise<void> {
  await sendEmail({
    apiKey: env.mailgunApiKey,
    domain: env.mailgunDomain,
    from: env.mailgunSender,
    to,
    subject: rendered.subject,
    text: rendered.text,
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const env = loadFunctionEnv();
  const form = await req.formData();

  // Mailgun's webhook signature is the only auth here — there's no
  // Supabase JWT on this route (see supabase/config.toml verify_jwt=false).
  const timestamp = String(form.get('timestamp') ?? '');
  const token = String(form.get('token') ?? '');
  const signature = String(form.get('signature') ?? '');
  const validSignature = await verifyMailgunSignature(env.mailgunWebhookSigningKey, {
    timestamp,
    token,
    signature,
  });
  if (!validSignature) {
    return new Response('Invalid signature', { status: 401 });
  }

  const providerMessageId = String(
    form.get('Message-Id') ?? form.get('message-id') ?? `mailgun-token:${token}`
  );

  const supabase = createServiceClient();

  // Idempotency guard against Mailgun retries (NFR: idempotent webhooks).
  const { error: ledgerError } = await supabase
    .from('inbound_message_ledger')
    .insert({ provider_message_id: providerMessageId });
  if (ledgerError) {
    if (ledgerError.code === '23505') {
      return new Response('Already processed', { status: 200 });
    }
    throw ledgerError;
  }

  // Everything from here on can fail partway through (a Mailgun send, a
  // transient DB error). If that happens, the ledger row must NOT survive —
  // otherwise Mailgun's retry of this same delivery would hit "Already
  // processed" above and the submission would be silently dropped forever,
  // rather than idempotency doing its actual job of deduping a retry of a
  // delivery that already fully succeeded.
  try {
    return await processSubmission(supabase, env, form, providerMessageId);
  } catch (err) {
    await supabase.from('inbound_message_ledger').delete().eq('provider_message_id', providerMessageId);
    console.error('submit-email processing failed, ledger entry rolled back', err);
    return new Response('Internal error', { status: 500 });
  }
});

async function processSubmission(
  supabase: SupabaseClient,
  env: FunctionEnv,
  form: FormData,
  providerMessageId: string
): Promise<Response> {
  const rawMimeField = form.get('body-mime');
  const rawMime =
    typeof rawMimeField === 'string' ? rawMimeField : await (rawMimeField as File).text();

  const parsed = await parseInboundEmail(rawMime, new Date());

  if (!parsed.sender) {
    // No usable From address — nothing to reply to or record against.
    return new Response('No sender address found', { status: 200 });
  }

  const senderEmail = parsed.sender.email;
  const athlete = await getOrCreateAthlete(supabase, senderEmail);

  const dashboardLink = `https://${env.appDomain}/dashboard?token=${await mintMagicLink(
    supabase,
    senderEmail
  )}`;
  const createCompetitionLink = `https://${env.appDomain}/create-competition?token=${await mintMagicLink(
    supabase,
    senderEmail
  )}`;
  const submitAddress = `submit@${env.appDomain}`;
  const footerOpts: FooterOptions = { domain: env.appDomain, physicalAddress: env.physicalAddress };

  if (!parsed.extraction.ok) {
    const rendered =
      parsed.extraction.error.kind === 'parse-failure'
        ? parseFailureTemplate({ ...footerOpts, submitAddress, dashboardMagicLink: dashboardLink })
        : invalidSplatValue({
            ...footerOpts,
            parsedValue: parsed.extraction.error.parsedValue,
            submitAddress,
            dashboardMagicLink: dashboardLink,
          });
    await reply(env, senderEmail, rendered);
    return new Response('OK', { status: 200 });
  }

  const { count: membershipCount, error: membershipError } = await supabase
    .from('memberships')
    .select('id', { count: 'exact', head: true })
    .eq('athlete_id', athlete.id)
    .eq('active', true);
  if (membershipError) throw membershipError;

  const results: Array<{ workout: ParsedWorkout; duplicate: boolean }> = [];
  for (const workout of parsed.extraction.workouts) {
    const fingerprint = await computeFingerprint(senderEmail, workout.workoutAt, workout.splats);
    const { error: insertError } = await supabase.from('workouts').insert({
      athlete_id: athlete.id,
      splats: workout.splats,
      workout_at: workout.workoutAt.toISOString(),
      email_fingerprint: fingerprint,
      raw_email_ref: providerMessageId,
    });
    const duplicate = Boolean(insertError && insertError.code === '23505');
    if (insertError && !duplicate) throw insertError;
    results.push({ workout, duplicate });
  }

  // Someone forwarding a workout with zero active memberships gets pointed
  // at how to join instead of a confirmation full of competitions they're
  // not in — the workout is still recorded to their global log either way.
  if (!membershipCount) {
    await reply(
      env,
      senderEmail,
      unknownSender({ ...footerOpts, dashboardMagicLink: dashboardLink })
    );
    return new Response('OK', { status: 200 });
  }

  for (const { workout, duplicate } of results) {
    if (duplicate) {
      await reply(
        env,
        senderEmail,
        duplicateSubmissionNotice({
          ...footerOpts,
          splats: workout.splats,
          workoutDateLong: formatDateLong(workout.workoutAt, 'UTC'),
          workoutDateShort: formatDateShort(workout.workoutAt, 'UTC'),
          dashboardMagicLink: dashboardLink,
        })
      );
      continue;
    }

    const matches = await competitionsForWorkout(
      supabase,
      athlete.id,
      workout.workoutAt.toISOString()
    );
    const activeMatches = matches.filter((m) => m.window_status === 'active');
    const closedMatches = matches.filter((m) => m.window_status === 'closed');

    const matchLines: CompetitionMatchLine[] = [];
    for (const m of activeMatches) {
      const standings = await getStandings(
        supabase,
        m.competition_id,
        m.window_starts_at,
        m.window_ends_at
      );
      const mine = standings.find((s) => s.athlete_id === athlete.id);
      if (!mine) continue;
      const leader = standings[0];

      let gapLine = '';
      if (mine.rank === 1) {
        const second = standings[1];
        gapLine = second ? `Leading by ${mine.score - second.score}` : '';
      } else {
        gapLine = `${leader.score - mine.score} splats behind ${leader.display_name}`;
      }

      matchLines.push({
        competitionName: m.competition_name,
        windowLabel: m.window_label,
        windowTotal: mine.score,
        workoutCount: mine.workout_count,
        rank: mine.rank,
        memberCount: standings.length,
        gapLine,
      });
    }

    await reply(
      env,
      senderEmail,
      submissionConfirmation({
        ...footerOpts,
        splats: workout.splats,
        workoutDayName: formatDayName(workout.workoutAt, 'UTC'),
        workoutDateLong: formatDateLong(workout.workoutAt, 'UTC'),
        workoutDateShort: formatDateShort(workout.workoutAt, 'UTC'),
        matches: matchLines,
        noMatches: matches.length === 0,
        closedWindowNotices: closedMatches.map((m) => ({
          competitionName: m.competition_name,
          windowLabel: m.window_label,
        })),
        dashboardMagicLink: dashboardLink,
        createCompetitionMagicLink: createCompetitionLink,
      })
    );
  }

  return new Response('OK', { status: 200 });
}
