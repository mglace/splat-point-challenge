function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const env = {
  get appDomain() {
    return process.env.APP_DOMAIN ?? 'splats.example.com';
  },
  get supabaseUrl() {
    return required('NEXT_PUBLIC_SUPABASE_URL');
  },
  get supabaseAnonKey() {
    return required('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  },
  get supabaseServiceRoleKey() {
    return required('SUPABASE_SERVICE_ROLE_KEY');
  },
  get mailgunApiKey() {
    return required('MAILGUN_API_KEY');
  },
  get mailgunDomain() {
    return required('MAILGUN_DOMAIN');
  },
  get mailgunSender() {
    return required('MAILGUN_SENDER');
  },
  get physicalAddress() {
    return required('PHYSICAL_MAILING_ADDRESS');
  },
};

export function dashboardUrl(token: string): string {
  return `https://${env.appDomain}/dashboard?token=${token}`;
}

export function createCompetitionUrl(token: string): string {
  return `https://${env.appDomain}/create-competition?token=${token}`;
}

export function joinUrl(slug: string): string {
  return `https://${env.appDomain}/join/${slug}`;
}

export function verifyUrl(token: string): string {
  return `https://${env.appDomain}/verify/${token}`;
}

export function submitAddress(): string {
  return `submit@${env.appDomain}`;
}
