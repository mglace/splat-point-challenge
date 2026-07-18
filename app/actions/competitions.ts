'use server';

import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/server';
import { athleteFromToken } from '@/lib/auth';
import { mintMagicLink } from '@/lib/magicLink';
import { sendEmail } from '@/lib/mailgun';
import { generateJoinQrPng } from '@/lib/qr';
import { slugify } from '@/lib/slug';
import { env, createCompetitionUrl, dashboardUrl } from '@/lib/env';
import { welcomeKit } from '../../supabase/functions/_shared/templates';
import {
  weeklyWindowContaining,
  fixedWindow,
} from '../../supabase/functions/_shared/windows';

async function uniqueSlug(supabase: ReturnType<typeof createAdminClient>, name: string) {
  const base = slugify(name);
  let candidate = base;
  let suffix = 2;
  // Small friend-group scale (NFR: <=200 members/competition) — a linear
  // probe is simpler than a clever allocation scheme and this loop runs at
  // most a handful of times in practice.
  for (;;) {
    const { data } = await supabase.from('competitions').select('id').eq('slug', candidate).maybeSingle();
    if (!data) return candidate;
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
}

/**
 * Bootstraps a first-time organizer who has no prior magic link yet (no
 * workout ever forwarded to submit@). Not one of the PRD's 9 catalogued
 * templates — just a minimal "here's your link" email, since /create
 * competition otherwise has no entry point for someone brand new to the
 * product.
 */
export async function requestCreateCompetitionLinkAction(formData: FormData): Promise<void> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    redirect('/create-competition?error=invalid-email');
  }

  const supabase = createAdminClient();
  const { data: existing } = await supabase.from('athletes').select('id').eq('email', email).maybeSingle();
  if (!existing) {
    const { error } = await supabase.from('athletes').insert({ email, email_verified: true });
    if (error) throw error;
  }

  const token = await mintMagicLink(supabase, email);
  const link = createCompetitionUrl(token);

  await sendEmail({
    apiKey: env.mailgunApiKey,
    domain: env.mailgunDomain,
    from: env.mailgunSender,
    to: email,
    subject: 'Your link to create a Splat Points competition',
    text: `Click below to set up your competition:\n\n  ${link}\n\nThis link also works as your dashboard link going forward.\n`,
  });

  redirect(`/create-competition?sent=${encodeURIComponent(email)}`);
}

export async function createCompetitionAction(formData: FormData): Promise<void> {
  const token = String(formData.get('token') ?? '');
  const athlete = await athleteFromToken(token);
  if (!athlete) {
    redirect('/create-competition?error=invalid-link');
  }

  const name = String(formData.get('name') ?? '').trim();
  const timezone = String(formData.get('timezone') ?? 'America/New_York').trim();
  const schedule = String(formData.get('schedule') ?? 'weekly') as 'weekly' | 'fixed';
  const startDate = String(formData.get('startDate') ?? '');
  const endDate = String(formData.get('endDate') ?? '');
  const digestTime = String(formData.get('digestTime') ?? '19:30');

  if (!name) redirect(`/create-competition?token=${token}&error=missing-name`);
  if (schedule === 'fixed' && (!startDate || !endDate)) {
    redirect(`/create-competition?token=${token}&error=missing-dates`);
  }

  const supabase = createAdminClient();
  const slug = await uniqueSlug(supabase, name);

  const window =
    schedule === 'weekly'
      ? weeklyWindowContaining(timezone, new Date())
      : fixedWindow(timezone, startDate, endDate);

  const { data: competition, error: competitionError } = await supabase
    .from('competitions')
    .insert({
      name,
      slug,
      organizer_email: athlete!.email,
      timezone,
      schedule,
      fixed_starts_at: schedule === 'fixed' ? startDate : null,
      fixed_ends_at: schedule === 'fixed' ? endDate : null,
      digest_time: digestTime,
    })
    .select('id')
    .single();
  if (competitionError) throw competitionError;

  const now = new Date();
  const status = now < window.startsAt ? 'upcoming' : now > window.endsAt ? 'closed' : 'active';

  const { error: windowError } = await supabase.from('competition_windows').insert({
    competition_id: competition.id,
    starts_at: window.startsAt.toISOString(),
    ends_at: window.endsAt.toISOString(),
    label: window.label,
    status,
  });
  if (windowError) throw windowError;

  const qrPng = await generateJoinQrPng(slug);
  const dashboardLink = dashboardUrl(await mintMagicLink(supabase, athlete!.email));

  const email = welcomeKit({
    domain: env.appDomain,
    physicalAddress: env.physicalAddress,
    competitionName: name,
    schedule,
    timezone,
    startDate: schedule === 'fixed' ? startDate : undefined,
    endDate: schedule === 'fixed' ? endDate : undefined,
    slug,
    submitAddress: `submit@${env.appDomain}`,
    digestTime,
    dashboardLink,
  });

  await sendEmail({
    apiKey: env.mailgunApiKey,
    domain: env.mailgunDomain,
    from: env.mailgunSender,
    to: athlete!.email,
    subject: email.subject,
    text: email.text,
    attachments: [{ filename: `${slug}-join-qr.png`, content: qrPng, contentType: 'image/png' }],
  });

  redirect(`/competition/${competition.id}?token=${token}`);
}

export async function updateDigestTimeAction(formData: FormData): Promise<void> {
  const token = String(formData.get('token') ?? '');
  const competitionId = String(formData.get('competitionId') ?? '');
  const digestOff = formData.get('digestOff') === 'on';
  const digestTime = String(formData.get('digestTime') ?? '');

  const athlete = await athleteFromToken(token);
  if (!athlete) redirect('/dashboard?error=invalid-link');

  const supabase = createAdminClient();
  const { data: competition, error } = await supabase
    .from('competitions')
    .select('organizer_email')
    .eq('id', competitionId)
    .single();
  if (error) throw error;
  if (competition.organizer_email !== athlete!.email) {
    redirect(`/competition/${competitionId}?token=${token}&error=not-organizer`);
  }

  const { error: updateError } = await supabase
    .from('competitions')
    .update({ digest_time: digestOff ? null : digestTime || '19:30' })
    .eq('id', competitionId);
  if (updateError) throw updateError;

  redirect(`/competition/${competitionId}?token=${token}`);
}

export async function regenerateQrAction(formData: FormData): Promise<void> {
  const token = String(formData.get('token') ?? '');
  const competitionId = String(formData.get('competitionId') ?? '');

  const athlete = await athleteFromToken(token);
  if (!athlete) redirect('/dashboard?error=invalid-link');

  const supabase = createAdminClient();
  const { data: competition, error } = await supabase
    .from('competitions')
    .select('*')
    .eq('id', competitionId)
    .single();
  if (error) throw error;
  if (competition.organizer_email !== athlete!.email) {
    redirect(`/competition/${competitionId}?token=${token}&error=not-organizer`);
  }

  const qrPng = await generateJoinQrPng(competition.slug);
  const dashboardLink = dashboardUrl(await mintMagicLink(supabase, athlete!.email));

  const email = welcomeKit({
    domain: env.appDomain,
    physicalAddress: env.physicalAddress,
    competitionName: competition.name,
    schedule: competition.schedule,
    timezone: competition.timezone,
    startDate: competition.fixed_starts_at ?? undefined,
    endDate: competition.fixed_ends_at ?? undefined,
    slug: competition.slug,
    submitAddress: `submit@${env.appDomain}`,
    digestTime: competition.digest_time ?? 'off',
    dashboardLink,
  });

  await sendEmail({
    apiKey: env.mailgunApiKey,
    domain: env.mailgunDomain,
    from: env.mailgunSender,
    to: athlete!.email,
    subject: email.subject,
    text: email.text,
    attachments: [
      { filename: `${competition.slug}-join-qr.png`, content: qrPng, contentType: 'image/png' },
    ],
  });

  redirect(`/competition/${competitionId}?token=${token}&sent=qr`);
}
