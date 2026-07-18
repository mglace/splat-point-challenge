import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { mintMagicLink } from '@/lib/magicLink';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
): Promise<Response> {
  const { token } = await params;
  const supabase = createAdminClient();

  const { data: verification, error } = await supabase
    .from('email_verifications')
    .select('id, athlete_id, expires_at, verified_at')
    .eq('verification_token', token)
    .maybeSingle();
  if (error) throw error;

  const url = new URL(request.url);
  if (!verification) {
    return NextResponse.redirect(new URL('/?error=invalid-verification', url));
  }
  if (new Date(verification.expires_at) < new Date()) {
    return NextResponse.redirect(new URL('/?error=expired-verification', url));
  }

  if (!verification.verified_at) {
    const { error: verifyError } = await supabase
      .from('email_verifications')
      .update({ verified_at: new Date().toISOString() })
      .eq('id', verification.id);
    if (verifyError) throw verifyError;

    const { error: athleteError } = await supabase
      .from('athletes')
      .update({ email_verified: true })
      .eq('id', verification.athlete_id);
    if (athleteError) throw athleteError;
  }

  const { data: athlete, error: athleteSelectError } = await supabase
    .from('athletes')
    .select('email')
    .eq('id', verification.athlete_id)
    .single();
  if (athleteSelectError) throw athleteSelectError;

  const dashboardToken = await mintMagicLink(supabase, athlete.email);
  return NextResponse.redirect(new URL(`/dashboard?token=${dashboardToken}`, url));
}
