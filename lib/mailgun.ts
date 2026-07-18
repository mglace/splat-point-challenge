import 'server-only';

// Same Mailgun client the Edge Functions use — see supabase/functions/_shared/mailgun.ts.
export { sendEmail } from '../supabase/functions/_shared/mailgun.ts';
export type { SendEmailOptions, EmailAttachment } from '../supabase/functions/_shared/mailgun.ts';
