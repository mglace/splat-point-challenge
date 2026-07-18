// Bridges a raw RFC822 email (as delivered by Mailgun's inbound webhook, or
// loaded from a .eml fixture in tests) into the pure extraction logic in
// extract.ts. This file is the "parser spike" deliverable: it's exercised
// identically by the Deno edge function and by tests/parser.test.ts, the
// only difference being where the raw bytes come from.
import PostalMime from 'postal-mime';
import { extractWorkouts, type ExtractionResult } from './extract.ts';

export interface ParsedSender {
  email: string;
}

export interface ParsedEmailResult {
  sender: ParsedSender | null;
  subject: string;
  extraction: ExtractionResult;
  providerMessageId: string | null;
}

export async function parseInboundEmail(
  raw: string | ArrayBuffer,
  arrivalDate: Date = new Date()
): Promise<ParsedEmailResult> {
  const parser = new PostalMime();
  const email = await parser.parse(raw as any);

  const senderAddress = email.from?.address ?? null;
  const body = email.text ?? stripHtml(email.html ?? '');
  const headerDate = email.date ? new Date(email.date) : undefined;

  const extraction = extractWorkouts(body, {
    headerDate: headerDate && !Number.isNaN(headerDate.getTime()) ? headerDate : undefined,
    arrivalDate,
  });

  return {
    sender: senderAddress ? { email: senderAddress.toLowerCase() } : null,
    subject: email.subject ?? '',
    extraction,
    providerMessageId: email.messageId ?? null,
  };
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
