// Pure, runtime-agnostic text extraction over an already-MIME-parsed email
// body. No Deno or Node globals here on purpose: this file is imported
// unmodified by the Deno edge function (supabase/functions/submit-email)
// and by the Node/vitest test suite (tests/parser.test.ts), so the same
// logic is what gets exercised in both places.

export interface ParsedWorkout {
  splats: number;
  workoutAt: Date;
}

export type ExtractionFailure =
  | { kind: 'parse-failure' }
  | { kind: 'invalid-splats'; parsedValue: number };

export type ExtractionResult =
  | { ok: true; workouts: ParsedWorkout[] }
  | { ok: false; error: ExtractionFailure };

const FORWARD_BANNER_RE =
  /-{2,}\s*forwarded message\s*-{2,}|begin forwarded message:?/gi;

// Outlook/Gmail/Apple Mail all inject a "From: ... Sent: ... To: ... Subject: ..."
// block (or "On <date>, <name> wrote:") when a message is forwarded/replied.
// These lines can contain incidental numbers/dates that would confuse the
// splat/date extractors, so we drop them before scanning.
const HEADER_BLOCK_RE =
  /^(from|sent|to|cc|subject|date):.*$/gim;
const ON_WROTE_RE = /^on .+ wrote:\s*$/gim;
const QUOTE_PREFIX_RE = /^>+\s?/gm;

function cleanBody(raw: string): string {
  return raw
    .replace(FORWARD_BANNER_RE, '\n')
    .replace(ON_WROTE_RE, '\n')
    .replace(HEADER_BLOCK_RE, '')
    .replace(QUOTE_PREFIX_RE, '')
    .replace(/\r\n/g, '\n');
}

// "SPLAT POINTS" as a label, value on the same line or the next non-blank
// line (the common OTF layout: "SPLAT POINTS\n18"). Bounded to at most one
// line break so it can't reach past a blank line into an unrelated number
// (e.g. the year in "Class Date: July 14, 2026" sitting just above).
const SPLATS_BEFORE_RE = /splat\s*points?[:\s]*\n?[ \t]*\b(\d{1,3})\b/i;
// Inline phrasing like "18 Splat Points" or "18 total Splat Points" — the
// number must sit on the same line, immediately before the label.
const SPLATS_AFTER_RE = /\b(\d{1,3})\b[ \t]*(?:total\s+)?splat\s*points?/i;

function extractSplatsFromChunk(chunk: string): number | null {
  const beforeMatch = chunk.match(SPLATS_BEFORE_RE);
  if (beforeMatch) return Number(beforeMatch[1]);
  const afterMatch = chunk.match(SPLATS_AFTER_RE);
  if (afterMatch) return Number(afterMatch[1]);
  return null;
}

const LABELED_DATE_RE =
  /(?:workout|class)\s*date[:\s]+([A-Za-z]+)\s+(\d{1,2}),?\s*(\d{4})/i;
const LOOSE_DATE_RE = /\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\b/;

const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

// Parses "Month Day, Year" as UTC noon — deliberately not `new Date(str)`,
// whose handling of non-ISO strings depends on the host's local timezone.
// A date-only value like this carries no real time-of-day, so noon UTC is a
// neutral choice that can't roll over to the wrong calendar day when later
// compared against timezone-aware window boundaries.
function parseMonthDayYear(monthName: string, day: string, year: string): Date | null {
  const monthIndex = MONTHS.indexOf(monthName.toLowerCase());
  if (monthIndex === -1) return null;
  return new Date(Date.UTC(Number(year), monthIndex, Number(day), 12, 0, 0));
}

function extractDateFromChunk(chunk: string): Date | null {
  const labeled = chunk.match(LABELED_DATE_RE);
  if (labeled) {
    const parsed = parseMonthDayYear(labeled[1], labeled[2], labeled[3]);
    if (parsed) return parsed;
  }
  const loose = chunk.match(LOOSE_DATE_RE);
  if (loose) {
    const parsed = parseMonthDayYear(loose[1], loose[2], loose[3]);
    if (parsed) return parsed;
  }
  return null;
}

// A chain of forwards (someone catching up on several workouts at once)
// repeats real structural markers per original message: a forward banner
// and/or the OTF template's own section header. Splitting on those is far
// more reliable than any fixed character offset, since it tracks the
// actual boundaries the mail clients and the OTF template put there.
const CHUNK_BOUNDARY_RE =
  /-{2,}\s*forwarded message\s*-{2,}|begin forwarded message:?|your workout summary/gi;

function splitIntoWorkoutChunks(rawBody: string): string[] {
  const boundaries = [...rawBody.matchAll(CHUNK_BOUNDARY_RE)].map((m) => m.index!);
  if (boundaries.length <= 1) return [rawBody];

  const chunks: string[] = [];
  for (let i = 0; i < boundaries.length; i++) {
    const end = i === boundaries.length - 1 ? rawBody.length : boundaries[i + 1];
    chunks.push(rawBody.slice(boundaries[i], end));
  }
  return chunks;
}

export interface ExtractOptions {
  /** Date header from the (possibly innermost) forwarded message, if known. */
  headerDate?: Date;
  /** Time the email arrived at submit@, last-resort fallback. */
  arrivalDate: Date;
}

export function extractWorkouts(
  rawBody: string,
  options: ExtractOptions
): ExtractionResult {
  const chunks = splitIntoWorkoutChunks(rawBody).map(cleanBody);

  const workouts: ParsedWorkout[] = [];
  let sawSplatsKeyword = false;

  for (const chunk of chunks) {
    if (!/splat\s*points?/i.test(chunk)) continue;
    sawSplatsKeyword = true;

    const splats = extractSplatsFromChunk(chunk);
    if (splats === null) continue;

    if (!Number.isInteger(splats) || splats < 0 || splats > 45) {
      return { ok: false, error: { kind: 'invalid-splats', parsedValue: splats } };
    }

    const workoutAt =
      extractDateFromChunk(chunk) ?? options.headerDate ?? options.arrivalDate;

    workouts.push({ splats, workoutAt });
  }

  if (!sawSplatsKeyword || workouts.length === 0) {
    return { ok: false, error: { kind: 'parse-failure' } };
  }

  return { ok: true, workouts };
}
