'use server';

import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/server';
import { athleteFromToken } from '@/lib/auth';
import { mintMagicLink } from '@/lib/magicLink';
import { sendEmail } from '@/lib/mailgun';
import { env, dashboardUrl, verifyUrl } from '@/lib/env';
import { emailVerification } from '../../supabase/functions/_shared/templates';
import { getStandings } from '../../supabase/functions/_shared/standings';

export interface JoinState {
  status: 'idle' | 'joined' | 'check-email' | 'error';
  message?: string;
  dashboardLink?: string;
}

export async function joinCompetitionAction(
  _prevState: JoinState,
  formData: FormData
): Promise<JoinState> {
  const slug = String(formData.get('slug') ?? '');
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const displayName = String(formData.get('displayName') ?? '').trim();

  if (!email || !email.includes('@') || !displayName) {
    return { status: 'error', message: 'Enter your name and a valid email address.' };
  }

  const supabase = createAdminClient();
  const { data: competition, error: competitionError } = await supabase
    .from('competitions')
    .select('id, name')
    .eq('slug', slug)
    .single();
  if (competitionError) throw competitionError;

  const { data: existingAthlete, error: athleteSelectError } = await supabase
    .from('athletes')
    .select('id, email, email_verified')
    .eq('email', email)
    .maybeSingle();
  if (athleteSelectError) throw athleteSelectError;

  let athlete = existingAthlete;
  let isNewAthlete = false;
  if (!athlete) {
    isNewAthlete = true;
    const { data: created, error: insertError } = await supabase
      .from('athletes')
      .insert({ email, email_verified: false })
      .select('id, email, email_verified')
      .single();
    if (insertError) throw insertError;
    athlete = created;
  }

  const { error: membershipError } = await supabase.from('memberships').insert({
    competition_id: competition.id,
    athlete_id: athlete.id,
    display_name: displayName,
  });
  if (membershipError && membershipError.code !== '23505') throw membershipError;
  const alreadyJoined = membershipError?.code === '23505';

  // Existing, already-verified athletes get an on-page link (D4: no email
  // needed to prove a mailbox they've already proven). Brand-new athletes
  // must verify before the web dashboard trusts them.
  if (!isNewAthlete && athlete.email_verified) {
    const dashboardLink = dashboardUrl(await mintMagicLink(supabase, athlete.email));
    return {
      status: 'joined',
      message: alreadyJoined ? "You're already in this one!" : "You've joined!",
      dashboardLink,
    };
  }

  const verificationToken = crypto.randomUUID().replace(/-/g, '');
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const { error: verificationError } = await supabase.from('email_verifications').insert({
    athlete_id: athlete.id,
    competition_id: competition.id,
    verification_token: verificationToken,
    expires_at: expiresAt,
  });
  if (verificationError) throw verificationError;

  const { data: activeWindow } = await supabase
    .from('competition_windows')
    .select('starts_at, ends_at')
    .eq('competition_id', competition.id)
    .eq('status', 'active')
    .maybeSingle();

  let retroactiveSplats = 0;
  let retroactiveWorkoutCount = 0;
  if (activeWindow) {
    const standings = await getStandings(supabase, competition.id, activeWindow.starts_at, activeWindow.ends_at);
    const mine = standings.find((s) => s.athlete_id === athlete!.id);
    retroactiveSplats = mine?.score ?? 0;
    retroactiveWorkoutCount = mine?.workout_count ?? 0;
  }

  const email_ = emailVerification({
    domain: env.appDomain,
    physicalAddress: env.physicalAddress,
    competitionName: competition.name,
    displayName,
    verificationLink: verifyUrl(verificationToken),
    retroactiveSplats,
    retroactiveWorkoutCount,
    submitAddress: `submit@${env.appDomain}`,
  });

  await sendEmail({
    apiKey: env.mailgunApiKey,
    domain: env.mailgunDomain,
    from: env.mailgunSender,
    to: athlete.email,
    subject: email_.subject,
    text: email_.text,
  });

  return { status: 'check-email', message: `Check ${athlete.email} to verify and see your dashboard.` };
}

export async function renameDisplayNameAction(formData: FormData): Promise<void> {
  const token = String(formData.get('token') ?? '');
  const membershipId = String(formData.get('membershipId') ?? '');
  const newName = String(formData.get('displayName') ?? '').trim();
  const competitionId = String(formData.get('competitionId') ?? '');

  const athlete = await athleteFromToken(token);
  if (!athlete || !newName) redirect(`/competition/${competitionId}?token=${token}`);

  const supabase = createAdminClient();
  const { error } = await supabase
    .from('memberships')
    .update({ display_name: newName })
    .eq('id', membershipId)
    .eq('athlete_id', athlete!.id);
  if (error) throw error;

  redirect(`/competition/${competitionId}?token=${token}`);
}

export async function toggleDigestOptOutAction(formData: FormData): Promise<void> {
  const token = String(formData.get('token') ?? '');
  const membershipId = String(formData.get('membershipId') ?? '');
  const competitionId = String(formData.get('competitionId') ?? '');
  const optOut = formData.get('optOut') === 'on';

  const athlete = await athleteFromToken(token);
  if (!athlete) redirect(`/competition/${competitionId}?token=${token}`);

  const supabase = createAdminClient();
  const { error } = await supabase
    .from('memberships')
    .update({ digest_opt_out: optOut })
    .eq('id', membershipId)
    .eq('athlete_id', athlete!.id);
  if (error) throw error;

  redirect(`/competition/${competitionId}?token=${token}`);
}

export async function quitCompetitionAction(formData: FormData): Promise<void> {
  const token = String(formData.get('token') ?? '');
  const membershipId = String(formData.get('membershipId') ?? '');

  const athlete = await athleteFromToken(token);
  if (!athlete) redirect('/dashboard?error=invalid-link');

  const supabase = createAdminClient();
  const { error } = await supabase
    .from('memberships')
    .update({ active: false })
    .eq('id', membershipId)
    .eq('athlete_id', athlete!.id);
  if (error) throw error;

  redirect(`/dashboard?token=${token}`);
}
