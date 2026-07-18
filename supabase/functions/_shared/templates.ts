// Plain-text email templates, per PRD Part 7. Every send goes through one
// of these render functions so the footer, tone, and no-dead-ends rule stay
// consistent — nobody hand-assembles email bodies inline elsewhere.
import { medalOrRank } from './format.ts';

export interface RenderedEmail {
  subject: string;
  text: string;
}

export interface FooterOptions {
  domain: string;
  physicalAddress: string;
}

function footer(opts: FooterOptions): string {
  return [
    '—',
    'Splat Points Leaderboard · not affiliated with Orangetheory Fitness®',
    'To pause daily standings, manage your account, or delete your data,',
    `visit your dashboard or visit ${opts.domain}`,
    opts.physicalAddress,
  ].join('\n');
}

function withFooter(body: string, opts: FooterOptions): string {
  return `${body.trimEnd()}\n\n${footer(opts)}\n`;
}

// ---------------------------------------------------------------------------
// 1. Submission Confirmation
// ---------------------------------------------------------------------------
export interface CompetitionMatchLine {
  competitionName: string;
  windowLabel: string;
  windowTotal: number;
  workoutCount: number;
  rank: number;
  memberCount: number;
  /** e.g. "2 splats behind Jamie" / "Leading by 5" / "" */
  gapLine: string;
}

export interface ClosedWindowNotice {
  competitionName: string;
  windowLabel: string;
}

export interface SubmissionConfirmationProps extends FooterOptions {
  splats: number;
  workoutDayName: string;
  workoutDateLong: string;
  workoutDateShort: string;
  matches: CompetitionMatchLine[];
  noMatches: boolean;
  closedWindowNotices: ClosedWindowNotice[];
  dashboardMagicLink: string;
  createCompetitionMagicLink: string;
}

export function submissionConfirmation(props: SubmissionConfirmationProps): RenderedEmail {
  const lines: string[] = [];
  lines.push(
    `Nice work! Logged ${props.splats} splat points for ${props.workoutDayName}, ${props.workoutDateLong}.`
  );
  lines.push('');

  for (const m of props.matches) {
    lines.push(`${m.competitionName} (${m.windowLabel})`);
    lines.push(`  Your total: ${m.windowTotal} splats (${m.workoutCount} workouts)`);
    lines.push(`  Position:   ${medalOrRank(m.rank)} of ${m.memberCount}`);
    if (m.gapLine) lines.push(`  ${m.gapLine}`);
    lines.push('');
  }

  if (props.noMatches) {
    lines.push(
      `Heads up: this workout (${props.workoutDateLong}) doesn't fall inside any of your competitions' current windows, so it isn't counted anywhere — but it's saved in your log in case a future competition covers it.`
    );
    lines.push('');
  }

  for (const c of props.closedWindowNotices) {
    lines.push(
      `Note: ${c.competitionName}'s ${c.windowLabel} already closed, and closed standings are final — this one won't count there.`
    );
    lines.push('');
  }

  lines.push(`View your dashboard: ${props.dashboardMagicLink}`);
  lines.push(`Create a competition: ${props.createCompetitionMagicLink}`);
  lines.push('');
  lines.push("Keep 'em coming. 💦");

  return {
    subject: `✅ ${props.splats} splats recorded — ${props.workoutDateShort}`,
    text: withFooter(lines.join('\n'), props),
  };
}

// ---------------------------------------------------------------------------
// 2. Duplicate Submission Notice
// ---------------------------------------------------------------------------
export interface DuplicateSubmissionProps extends FooterOptions {
  splats: number;
  workoutDateLong: string;
  workoutDateShort: string;
  dashboardMagicLink: string;
}

export function duplicateSubmissionNotice(props: DuplicateSubmissionProps): RenderedEmail {
  const body = [
    `That workout — ${props.splats} splats on ${props.workoutDateLong} — is already on the books. No double-counting here, but we admire the enthusiasm. 😄`,
    '',
    `View your standings: ${props.dashboardMagicLink}`,
  ].join('\n');
  return {
    subject: `Already got it! (${props.splats} splats, ${props.workoutDateShort})`,
    text: withFooter(body, props),
  };
}

// ---------------------------------------------------------------------------
// 3. Parse Failure
// ---------------------------------------------------------------------------
export interface ParseFailureProps extends FooterOptions {
  submitAddress: string;
  dashboardMagicLink: string;
}

export function parseFailure(props: ParseFailureProps): RenderedEmail {
  const body = [
    "We couldn't find the splat points in that email, so nothing was recorded.",
    '',
    'WHAT USUALLY FIXES IT',
    '• Forward the original Orangetheory workout summary email itself — the one with "SPLAT POINTS" in it — rather than a screenshot, a reply, or a copy-paste.',
    '• Forward it unmodified. Editing the message can break the format.',
    '',
    `Just forward the original to ${props.submitAddress} and we'll take another swing. If it still fails, visit your dashboard for help.`,
    '',
    `View your dashboard: ${props.dashboardMagicLink}`,
  ].join('\n');
  return {
    subject: "Hmm, we couldn't read that one",
    text: withFooter(body, props),
  };
}

// ---------------------------------------------------------------------------
// 4. Invalid Splat Value
// ---------------------------------------------------------------------------
export interface InvalidSplatValueProps extends FooterOptions {
  parsedValue: number;
  submitAddress: string;
  dashboardMagicLink: string;
}

export function invalidSplatValue(props: InvalidSplatValueProps): RenderedEmail {
  const body = [
    `We read ${props.parsedValue} splat points from that email, but valid splat counts are whole numbers from 0 to 45 — so nothing was recorded.`,
    '',
    "This usually means the forward got garbled (or someone's trying to break the space-time continuum of interval training). Please forward the original Orangetheory summary email, unmodified, to " +
      `${props.submitAddress}.`,
    '',
    `View your dashboard: ${props.dashboardMagicLink}`,
  ].join('\n');
  return {
    subject: "Hmm, we couldn't read that one",
    text: withFooter(body, props),
  };
}

// ---------------------------------------------------------------------------
// 5. Unknown Sender
// ---------------------------------------------------------------------------
export interface UnknownSenderProps extends FooterOptions {
  dashboardMagicLink: string;
}

export function unknownSender(props: UnknownSenderProps): RenderedEmail {
  const body = [
    "We received your workout, but you're not a member of any competitions yet, so we didn't record it anywhere — though it's in our system.",
    '',
    'TO JOIN A COMPETITION',
    '• Ask the organizer for a QR code and scan it, or',
    '• Click a link in a confirmation email from one of your workouts (once you join a competition, future workouts will count)',
    '',
    `View options: ${props.dashboardMagicLink}`,
  ].join('\n');
  return {
    subject: "You're not in any competitions yet",
    text: withFooter(body, props),
  };
}

// ---------------------------------------------------------------------------
// 6. Daily Digest
// ---------------------------------------------------------------------------
export interface DigestStandingRow {
  displayName: string;
  windowTotal: number;
  workoutCount: number;
  rank: number;
  /** '▲' moved up, '▼' moved down, '' unchanged/no prior data */
  movementArrow: string;
}

export interface DailyDigestProps extends FooterOptions {
  competitionName: string;
  windowLabel: string;
  windowStartShort: string;
  windowEndShort: string;
  daysRemaining: number;
  standings: DigestStandingRow[];
  leaderName: string;
  leaderTotal: number;
  motivationLine: string;
  dashboardLink: string;
  submitAddress: string;
}

export function dailyDigest(props: DailyDigestProps): RenderedEmail {
  const lines: string[] = [];
  lines.push(`${props.competitionName} — ${props.windowLabel}`);
  lines.push(
    `${props.windowStartShort} – ${props.windowEndShort} · ${props.daysRemaining} day(s) remaining`
  );
  lines.push('');
  lines.push('STANDINGS');
  for (const row of props.standings) {
    lines.push(
      `${medalOrRank(row.rank)}  ${row.displayName}   ${row.windowTotal} splats   (${row.workoutCount} workouts) ${row.movementArrow}`
    );
  }
  lines.push('');
  lines.push('  🥇🥈🥉 for the top three · ▲▼ = moved up/down since yesterday');
  lines.push('');
  lines.push(props.motivationLine);
  lines.push('');
  lines.push(`Need standings on the go? View on web: ${props.dashboardLink}`);
  lines.push(`Forward workouts to: ${props.submitAddress}`);

  return {
    subject: `🏆 ${props.competitionName}: ${props.leaderName} leads with ${props.leaderTotal} — ${props.daysRemaining} day(s) left`,
    text: withFooter(lines.join('\n'), props),
  };
}

// ---------------------------------------------------------------------------
// 7. Window Wrap-Up
// ---------------------------------------------------------------------------
export interface WrapUpStandingRow {
  displayName: string;
  windowTotal: number;
  workoutCount: number;
  rank: number;
}

export interface WindowWrapUpProps extends FooterOptions {
  competitionName: string;
  windowLabel: string;
  standings: WrapUpStandingRow[];
  winnerName: string;
  winnerTotal: number;
  statLine: string;
  recurring: boolean;
  nextWindowLabel?: string;
  submitAddress: string;
  dashboardLink: string;
}

export function windowWrapUp(props: WindowWrapUpProps): RenderedEmail {
  const lines: string[] = [];
  lines.push(`${props.competitionName} — ${props.windowLabel} FINAL RESULTS`);
  lines.push('');
  for (const row of props.standings) {
    lines.push(
      `${medalOrRank(row.rank)}  ${row.displayName}   ${row.windowTotal} splats   (${row.workoutCount} workouts)`
    );
  }
  lines.push('');
  lines.push(`👑 Congratulations, ${props.winnerName}!`);
  lines.push(props.statLine);
  lines.push('');
  if (props.recurring) {
    lines.push(
      `${props.nextWindowLabel} is already live — same rules, clean slate.`
    );
    lines.push(`Keep forwarding to ${props.submitAddress}. Defend the crown (or take it).`);
  } else {
    lines.push("That's a wrap on this competition. Thanks for playing!");
  }
  lines.push('');
  lines.push(`View on web: ${props.dashboardLink}`);

  return {
    subject: `🏁 Final: ${props.winnerName} takes ${props.windowLabel} with ${props.winnerTotal} splats!`,
    text: withFooter(lines.join('\n'), props),
  };
}

// ---------------------------------------------------------------------------
// 8. Welcome Kit (QR Email)
// ---------------------------------------------------------------------------
export interface WelcomeKitProps extends FooterOptions {
  competitionName: string;
  schedule: 'weekly' | 'fixed';
  timezone: string;
  startDate?: string;
  endDate?: string;
  slug: string;
  submitAddress: string;
  digestTime: string;
  dashboardLink: string;
}

export function welcomeKit(props: WelcomeKitProps): RenderedEmail {
  const scheduleLine =
    props.schedule === 'weekly'
      ? `Weekly, Monday–Sunday (${props.timezone})`
      : `${props.startDate} – ${props.endDate} (${props.timezone})`;

  const lines = [
    'Your competition is ready.',
    '',
    `  Name:      ${props.competitionName}`,
    `  Schedule:  ${scheduleLine}`,
    `  Address:   ${props.domain}/${props.slug}`,
    '',
    'HOW FRIENDS JOIN',
    'Share the attached QR code (screenshot it, text it, print it and tape it to your locker). Scanning it opens a join form — they enter their email and name. Done.',
    '',
    'HOW EVERYONE SCORES',
    'Forward Orangetheory workout summary emails to:',
    `    ${props.submitAddress}`,
    'One forward, and it counts in every competition you\'re in. Forwarding the same workout twice never double-counts.',
    '',
    'DAILY STANDINGS',
    `Everyone gets the leaderboard by email at ${props.digestTime} each day the competition is active. Anyone can view anytime on the web dashboard.`,
    '',
    'YOUR ORGANIZER SETTINGS',
    'Log in to your dashboard to:',
    '  • Change the daily standings delivery time',
    '  • Pause daily standings',
    '  • Regenerate and resend the QR code',
    '',
    "Timezone and dates are locked in, and scores come straight from everyone's workout emails. Nobody (including you) can edit them.",
    '',
    'May the most splats win. 💪',
    '',
    `View on web: ${props.dashboardLink}`,
  ];

  return {
    subject: `🔥 ${props.competitionName} is live — here's your QR code`,
    text: withFooter(lines.join('\n'), props),
  };
}

// ---------------------------------------------------------------------------
// 9. Email Verification (New Member)
// ---------------------------------------------------------------------------
export interface EmailVerificationProps extends FooterOptions {
  competitionName: string;
  displayName: string;
  verificationLink: string;
  retroactiveSplats: number;
  retroactiveWorkoutCount: number;
  submitAddress: string;
}

export function emailVerification(props: EmailVerificationProps): RenderedEmail {
  const lines: string[] = [];
  lines.push(`Welcome to ${props.competitionName}, ${props.displayName}!`);
  lines.push('');
  lines.push('Click the link below to verify your email and access your dashboard:');
  lines.push(`  ${props.verificationLink}`);
  lines.push('');
  lines.push("Once verified, you'll see:");
  lines.push(`  • Current standings for ${props.competitionName}`);
  lines.push('  • All your workouts and scores');
  lines.push('  • Settings to manage your competitions');

  if (props.retroactiveSplats > 0) {
    lines.push('');
    lines.push(
      `Good news: your recent workouts already count. You're starting with ${props.retroactiveSplats} splats from ${props.retroactiveWorkoutCount} workout(s) in this window. 🔥`
    );
  }

  lines.push('');
  lines.push('HOW TO SCORE');
  lines.push('Forward your Orangetheory workout summary emails to:');
  lines.push(`    ${props.submitAddress}`);
  lines.push('');
  lines.push(
    "That's it. One forward counts in every competition you're in, and duplicates are ignored automatically."
  );
  lines.push('');
  lines.push('Got questions? View help on your dashboard.');

  return {
    subject: `Verify your email for ${props.competitionName}`,
    text: withFooter(lines.join('\n'), props),
  };
}
