// no-op: the real "server-only" package throws unconditionally unless
// Next.js's bundler aliases it away for server-side code; vitest runs
// outside that bundler, so tests get this stub instead.
export {};
