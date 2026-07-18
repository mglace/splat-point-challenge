import { describe, expect, it } from 'vitest';
import {
  submissionConfirmation,
  duplicateSubmissionNotice,
  parseFailure,
  invalidSplatValue,
  unknownSender,
  dailyDigest,
  windowWrapUp,
  welcomeKit,
  emailVerification,
} from '../supabase/functions/_shared/templates.ts';

const footerOpts = { domain: 'splats.example.com', physicalAddress: '123 Test St' };

describe('email templates', () => {
  it('submissionConfirmation lists every matched competition and the footer', () => {
    const email = submissionConfirmation({
      ...footerOpts,
      splats: 18,
      workoutDayName: 'Tuesday',
      workoutDateLong: 'July 14, 2026',
      workoutDateShort: 'Jul 14',
      matches: [
        {
          competitionName: 'Downtown Rivalry',
          windowLabel: 'Week 29',
          windowTotal: 54,
          workoutCount: 3,
          rank: 2,
          memberCount: 6,
          gapLine: '2 splats behind Priya',
        },
      ],
      noMatches: false,
      closedWindowNotices: [],
      dashboardMagicLink: 'https://splats.example.com/dashboard?token=abc',
      createCompetitionMagicLink: 'https://splats.example.com/create-competition?token=abc',
    });
    expect(email.subject).toBe('✅ 18 splats recorded — Jul 14');
    expect(email.text).toContain('Downtown Rivalry (Week 29)');
    expect(email.text).toContain('🥈 of 6');
    expect(email.text).toContain('2 splats behind Priya');
    expect(email.text).toContain('not affiliated with Orangetheory Fitness®');
  });

  it('submissionConfirmation explains an unmatched workout', () => {
    const email = submissionConfirmation({
      ...footerOpts,
      splats: 10,
      workoutDayName: 'Monday',
      workoutDateLong: 'June 1, 2026',
      workoutDateShort: 'Jun 1',
      matches: [],
      noMatches: true,
      closedWindowNotices: [],
      dashboardMagicLink: 'https://splats.example.com/dashboard?token=abc',
      createCompetitionMagicLink: 'https://splats.example.com/create-competition?token=abc',
    });
    expect(email.text).toContain("doesn't fall inside any of your competitions' current windows");
  });

  it('duplicateSubmissionNotice', () => {
    const email = duplicateSubmissionNotice({
      ...footerOpts,
      splats: 22,
      workoutDateLong: 'July 14, 2026',
      workoutDateShort: 'Jul 14',
      dashboardMagicLink: 'https://splats.example.com/dashboard?token=abc',
    });
    expect(email.subject).toBe('Already got it! (22 splats, Jul 14)');
    expect(email.text).toContain('already on the books');
  });

  it('parseFailure and invalidSplatValue share the same subject', () => {
    const a = parseFailure({
      ...footerOpts,
      submitAddress: 'submit@splats.example.com',
      dashboardMagicLink: 'https://splats.example.com/dashboard?token=abc',
    });
    const b = invalidSplatValue({
      ...footerOpts,
      parsedValue: 999,
      submitAddress: 'submit@splats.example.com',
      dashboardMagicLink: 'https://splats.example.com/dashboard?token=abc',
    });
    expect(a.subject).toBe("Hmm, we couldn't read that one");
    expect(b.subject).toBe("Hmm, we couldn't read that one");
    expect(b.text).toContain('999 splat points');
    expect(b.text).toContain('0 to 45');
  });

  it('unknownSender points to joining instructions', () => {
    const email = unknownSender({
      ...footerOpts,
      dashboardMagicLink: 'https://splats.example.com/dashboard?token=abc',
    });
    expect(email.subject).toBe("You're not in any competitions yet");
    expect(email.text).toContain('scan it');
  });

  it('dailyDigest renders ranked standings with medals', () => {
    const email = dailyDigest({
      ...footerOpts,
      competitionName: 'Downtown Rivalry',
      windowLabel: 'Week 29',
      windowStartShort: 'Jul 13',
      windowEndShort: 'Jul 19',
      daysRemaining: 3,
      standings: [
        { displayName: 'Priya', windowTotal: 56, workoutCount: 3, rank: 1, movementArrow: '' },
        { displayName: 'Jamie', windowTotal: 54, workoutCount: 3, rank: 2, movementArrow: '▲' },
      ],
      leaderName: 'Priya',
      leaderTotal: 56,
      motivationLine: "The orange zone isn't going to visit itself.",
      dashboardLink: 'https://splats.example.com/dashboard?token=abc',
      submitAddress: 'submit@splats.example.com',
    });
    expect(email.subject).toContain('Priya leads with 56');
    expect(email.text).toContain('🥇  Priya   56 splats   (3 workouts)');
    expect(email.text).toContain('🥈  Jamie   54 splats   (3 workouts) ▲');
  });

  it('windowWrapUp differentiates recurring vs fixed', () => {
    const recurring = windowWrapUp({
      ...footerOpts,
      competitionName: 'Downtown Rivalry',
      windowLabel: 'Week 29',
      standings: [{ displayName: 'Priya', windowTotal: 56, workoutCount: 3, rank: 1 }],
      winnerName: 'Priya',
      winnerTotal: 56,
      statLine: 'Group total: 110 splats across 6 workouts.',
      recurring: true,
      nextWindowLabel: 'Week 30',
      submitAddress: 'submit@splats.example.com',
      dashboardLink: 'https://splats.example.com/dashboard?token=abc',
    });
    expect(recurring.text).toContain('Week 30 is already live');

    const fixed = windowWrapUp({
      ...footerOpts,
      competitionName: 'Summer Challenge',
      windowLabel: 'Jul 13–17, 2026',
      standings: [{ displayName: 'Priya', windowTotal: 56, workoutCount: 3, rank: 1 }],
      winnerName: 'Priya',
      winnerTotal: 56,
      statLine: 'Group total: 110 splats across 6 workouts.',
      recurring: false,
      submitAddress: 'submit@splats.example.com',
      dashboardLink: 'https://splats.example.com/dashboard?token=abc',
    });
    expect(fixed.text).toContain("That's a wrap on this competition");
  });

  it('welcomeKit describes weekly vs fixed schedules', () => {
    const weekly = welcomeKit({
      ...footerOpts,
      competitionName: 'Downtown Rivalry',
      schedule: 'weekly',
      timezone: 'America/New_York',
      slug: 'downtown-rivalry',
      submitAddress: 'submit@splats.example.com',
      digestTime: '19:30',
      dashboardLink: 'https://splats.example.com/dashboard?token=abc',
    });
    expect(weekly.text).toContain('Weekly, Monday–Sunday (America/New_York)');
    expect(weekly.text).toContain('splats.example.com/downtown-rivalry');
  });

  it('emailVerification mentions retroactive credit when present', () => {
    const email = emailVerification({
      ...footerOpts,
      competitionName: 'Downtown Rivalry',
      displayName: 'Priya',
      verificationLink: 'https://splats.example.com/verify/abc',
      retroactiveSplats: 22,
      retroactiveWorkoutCount: 1,
      submitAddress: 'submit@splats.example.com',
    });
    expect(email.text).toContain('starting with 22 splats from 1 workout(s)');
  });
});
