// deno-lint-ignore no-explicit-any
declare const Deno: any;

export interface FunctionEnv {
  appDomain: string;
  mailgunApiKey: string;
  mailgunDomain: string;
  mailgunSender: string;
  mailgunWebhookSigningKey: string;
  physicalAddress: string;
}

export function loadFunctionEnv(): FunctionEnv {
  const get = (name: string): string => {
    const value = Deno.env.get(name);
    if (!value) throw new Error(`Missing environment variable: ${name}`);
    return value;
  };
  return {
    appDomain: get('APP_DOMAIN'),
    mailgunApiKey: get('MAILGUN_API_KEY'),
    mailgunDomain: get('MAILGUN_DOMAIN'),
    mailgunSender: get('MAILGUN_SENDER'),
    mailgunWebhookSigningKey: get('MAILGUN_WEBHOOK_SIGNING_KEY'),
    physicalAddress: get('PHYSICAL_MAILING_ADDRESS'),
  };
}
