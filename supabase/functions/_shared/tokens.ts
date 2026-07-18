// Opaque random tokens for magic links (never expire, D4) and email
// verification links (expire after 24h, see migrations). Uses Web Crypto's
// getRandomValues, available as a global in Deno and Node 19+.
export function generateToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
