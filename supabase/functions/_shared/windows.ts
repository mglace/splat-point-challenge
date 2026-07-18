// Timezone-aware competition window math (D7/D9). Window boundaries are
// deterministic and DST-safe because they're computed via a real IANA tz
// database (luxon) rather than fixed-offset arithmetic. Always Monday
// 00:00:00.000 through Sunday 23:59:59.999, local to the competition's
// (locked-at-creation) timezone.
import { DateTime } from 'luxon';

export interface WindowBounds {
  startsAt: Date;
  endsAt: Date;
  label: string;
}

function mondayStartOf(dt: DateTime): DateTime {
  // Luxon weekday: 1 = Monday .. 7 = Sunday (ISO), independent of locale.
  return dt.minus({ days: dt.weekday - 1 }).startOf('day');
}

function isoWeekLabel(monday: DateTime): string {
  return `Week ${monday.weekNumber}, ${monday.weekYear}`;
}

/** The Monday–Sunday window (in `timezone`) containing `reference`. */
export function weeklyWindowContaining(timezone: string, reference: Date): WindowBounds {
  const local = DateTime.fromJSDate(reference, { zone: timezone });
  const monday = mondayStartOf(local);
  const sunday = monday.plus({ days: 6 }).endOf('day');
  return {
    startsAt: monday.toUTC().toJSDate(),
    endsAt: sunday.toUTC().toJSDate(),
    label: isoWeekLabel(monday),
  };
}

/** The window immediately following one that just ended. */
export function nextWeeklyWindow(timezone: string, previousEndsAt: Date): WindowBounds {
  const dayAfter = DateTime.fromJSDate(previousEndsAt, { zone: timezone }).plus({
    milliseconds: 1,
  });
  return weeklyWindowContaining(timezone, dayAfter.toJSDate());
}

/** A single fixed-date-range window (start/end are local calendar dates, e.g. "2026-07-13"). */
export function fixedWindow(
  timezone: string,
  startDate: string,
  endDate: string
): WindowBounds {
  const start = DateTime.fromISO(startDate, { zone: timezone }).startOf('day');
  const end = DateTime.fromISO(endDate, { zone: timezone }).endOf('day');
  const label =
    start.month === end.month
      ? `${start.toFormat('LLL d')}–${end.toFormat('d, yyyy')}`
      : `${start.toFormat('LLL d')}–${end.toFormat('LLL d, yyyy')}`;
  return { startsAt: start.toUTC().toJSDate(), endsAt: end.toUTC().toJSDate(), label };
}
