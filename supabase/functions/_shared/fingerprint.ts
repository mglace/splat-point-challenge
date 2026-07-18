// D10: fingerprint = hash(athleteEmail + workoutAt + splats). Uses Web
// Crypto's SubtleCrypto, which is available as a global in both the Deno
// edge function runtime and Node 19+ (no polyfill needed either place).

function toDayKey(workoutAt: Date): string {
  return workoutAt.toISOString().slice(0, 10); // YYYY-MM-DD
}

export async function computeFingerprint(
  athleteEmail: string,
  workoutAt: Date,
  splats: number
): Promise<string> {
  // Workout timestamps aren't always parsed to the same precision (a label
  // like "July 14, 2026" carries no time-of-day), so the fingerprint keys
  // on the calendar day rather than the exact instant — two forwards of the
  // same workout should collide even if one parse resolved to midnight and
  // another to an arrival timestamp.
  const material = `${athleteEmail.toLowerCase().trim()}|${toDayKey(workoutAt)}|${splats}`;
  const bytes = new TextEncoder().encode(material);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
