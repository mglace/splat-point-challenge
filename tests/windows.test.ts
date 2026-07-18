import { describe, expect, it } from 'vitest';
import {
  weeklyWindowContaining,
  nextWeeklyWindow,
  fixedWindow,
} from '../supabase/functions/_shared/windows.ts';

describe('weeklyWindowContaining', () => {
  it('resolves to the Monday-Sunday window in the competition timezone', () => {
    // Wed Jul 15 2026, 10:00 America/New_York (UTC-4 during DST)
    const reference = new Date('2026-07-15T14:00:00Z');
    const { startsAt, endsAt, label } = weeklyWindowContaining(
      'America/New_York',
      reference
    );
    expect(startsAt.toISOString()).toBe('2026-07-13T04:00:00.000Z'); // Mon 00:00 EDT
    expect(endsAt.toISOString()).toBe('2026-07-20T03:59:59.999Z'); // Sun 23:59:59.999 EDT
    expect(label).toMatch(/Week 29/);
  });

  it('is stable regardless of what time of day the reference instant is', () => {
    const early = weeklyWindowContaining('America/New_York', new Date('2026-07-13T04:00:01Z'));
    const late = weeklyWindowContaining('America/New_York', new Date('2026-07-20T03:59:00Z'));
    expect(early.startsAt.toISOString()).toBe(late.startsAt.toISOString());
    expect(early.endsAt.toISOString()).toBe(late.endsAt.toISOString());
  });
});

describe('nextWeeklyWindow', () => {
  it('rolls over to the following Monday-Sunday window', () => {
    const week1 = weeklyWindowContaining('America/New_York', new Date('2026-07-15T14:00:00Z'));
    const week2 = nextWeeklyWindow('America/New_York', week1.endsAt);
    expect(week2.startsAt.toISOString()).toBe('2026-07-20T04:00:00.000Z');
    expect(week2.endsAt.toISOString()).toBe('2026-07-27T03:59:59.999Z');
  });
});

describe('fixedWindow', () => {
  it('spans local calendar dates start-of-day to end-of-day', () => {
    const { startsAt, endsAt, label } = fixedWindow(
      'America/New_York',
      '2026-07-13',
      '2026-07-17'
    );
    expect(startsAt.toISOString()).toBe('2026-07-13T04:00:00.000Z');
    expect(endsAt.toISOString()).toBe('2026-07-18T03:59:59.999Z');
    expect(label).toBe('Jul 13–17, 2026');
  });
});
