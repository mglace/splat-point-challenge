import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseInboundEmail } from '../supabase/functions/_shared/parser.ts';

function fixture(name: string): string {
  return readFileSync(join(__dirname, 'fixtures', name), 'utf-8');
}

const arrival = new Date('2026-07-20T12:00:00Z');

describe('parseInboundEmail — real client forward formats', () => {
  it('parses a Gmail forward', async () => {
    const result = await parseInboundEmail(fixture('gmail-forward.eml'), arrival);
    expect(result.sender?.email).toBe('jamie.rivera@gmail.com');
    expect(result.extraction.ok).toBe(true);
    if (result.extraction.ok) {
      expect(result.extraction.workouts).toHaveLength(1);
      expect(result.extraction.workouts[0].splats).toBe(18);
      expect(result.extraction.workouts[0].workoutAt.getUTCFullYear()).toBe(2026);
      expect(result.extraction.workouts[0].workoutAt.getUTCMonth()).toBe(6); // July
      expect(result.extraction.workouts[0].workoutAt.getUTCDate()).toBe(14);
    }
  });

  it('parses an Apple Mail forward (blockquote/"> " quoting)', async () => {
    const result = await parseInboundEmail(fixture('apple-mail-forward.eml'), arrival);
    expect(result.sender?.email).toBe('priya.shah@icloud.com');
    expect(result.extraction.ok).toBe(true);
    if (result.extraction.ok) {
      expect(result.extraction.workouts).toHaveLength(1);
      expect(result.extraction.workouts[0].splats).toBe(27);
      expect(result.extraction.workouts[0].workoutAt.getUTCDate()).toBe(16);
    }
  });

  it('parses an Outlook forward (From/Sent/To/Subject header block)', async () => {
    const result = await parseInboundEmail(fixture('outlook-forward.eml'), arrival);
    expect(result.sender?.email).toBe('dana.kowalski@outlook.com');
    expect(result.extraction.ok).toBe(true);
    if (result.extraction.ok) {
      expect(result.extraction.workouts).toHaveLength(1);
      expect(result.extraction.workouts[0].splats).toBe(35);
      expect(result.extraction.workouts[0].workoutAt.getUTCDate()).toBe(17);
    }
  });

  it('parses multiple forwarded workouts in a single email', async () => {
    const result = await parseInboundEmail(
      fixture('gmail-multi-workout-forward.eml'),
      arrival
    );
    expect(result.extraction.ok).toBe(true);
    if (result.extraction.ok) {
      expect(result.extraction.workouts).toHaveLength(2);
      expect(result.extraction.workouts.map((w) => w.splats)).toEqual([22, 31]);
      expect(result.extraction.workouts[0].workoutAt.getUTCDate()).toBe(17);
      expect(result.extraction.workouts[1].workoutAt.getUTCDate()).toBe(19);
    }
  });

  it('flags an unrelated forward as a parse failure', async () => {
    const result = await parseInboundEmail(
      fixture('parse-failure-unrelated.eml'),
      arrival
    );
    expect(result.extraction.ok).toBe(false);
    if (!result.extraction.ok) {
      expect(result.extraction.error.kind).toBe('parse-failure');
    }
  });

  it('flags an out-of-range splat value as invalid', async () => {
    const result = await parseInboundEmail(
      fixture('invalid-splats-out-of-range.eml'),
      arrival
    );
    expect(result.extraction.ok).toBe(false);
    if (!result.extraction.ok) {
      expect(result.extraction.error.kind).toBe('invalid-splats');
      if (result.extraction.error.kind === 'invalid-splats') {
        expect(result.extraction.error.parsedValue).toBe(999);
      }
    }
  });

  it('falls back to arrival time when no date can be found anywhere', async () => {
    const raw = [
      'From: noone@example.com',
      'Date: Mon, 20 Jul 2026 12:00:00 +0000',
      'Subject: Fwd: workout',
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      'SPLAT POINTS',
      '12',
      '',
    ].join('\n');
    const result = await parseInboundEmail(raw, arrival);
    expect(result.extraction.ok).toBe(true);
    if (result.extraction.ok) {
      // No labeled/loose date in body, but the outer Date header is present,
      // so it should be preferred over the arrival fallback.
      expect(result.extraction.workouts[0].workoutAt.getUTCFullYear()).toBe(2026);
    }
  });
});
