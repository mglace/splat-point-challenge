// Mailgun REST client + inbound webhook signature verification. Uses global
// `fetch` and Web Crypto, both available in Deno and Node 18+, so this file
// needs no runtime-specific imports.

export interface EmailAttachment {
  filename: string;
  content: Uint8Array;
  contentType: string;
}

export interface SendEmailOptions {
  apiKey: string;
  domain: string;
  from: string;
  to: string;
  subject: string;
  text: string;
  /** Required on bulk sends (digest, wrap-up) for CAN-SPAM compliance. */
  listUnsubscribeUrl?: string;
  /** e.g. the join QR PNG on the organizer's welcome kit email. */
  attachments?: EmailAttachment[];
}

export async function sendEmail(opts: SendEmailOptions): Promise<void> {
  const form = new FormData();
  form.set('from', opts.from);
  form.set('to', opts.to);
  form.set('subject', opts.subject);
  form.set('text', opts.text);
  if (opts.listUnsubscribeUrl) {
    form.set('h:List-Unsubscribe', `<${opts.listUnsubscribeUrl}>`);
  }
  for (const attachment of opts.attachments ?? []) {
    form.append(
      'attachment',
      new Blob([attachment.content as BlobPart], { type: attachment.contentType }),
      attachment.filename
    );
  }

  const response = await fetch(`https://api.mailgun.net/v3/${opts.domain}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`api:${opts.apiKey}`)}`,
    },
    body: form,
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Mailgun send failed (${response.status}): ${body}`);
  }
}

export interface WebhookSignature {
  timestamp: string;
  token: string;
  signature: string;
}

/**
 * Verifies Mailgun's inbound webhook signature (HMAC-SHA256 of
 * `timestamp + token`, keyed by the account's webhook signing key). This is
 * the only auth on submit@ — there's no Supabase JWT, so a forged webhook
 * request without a valid signature must never write a workout.
 * https://documentation.mailgun.com/en/latest/user_manual.html#webhooks
 */
export async function verifyMailgunSignature(
  signingKey: string,
  sig: WebhookSignature
): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(signingKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(sig.timestamp + sig.token)
  );
  const expected = Array.from(new Uint8Array(mac))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return timingSafeEqual(expected, sig.signature.toLowerCase());
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
