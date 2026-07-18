import Link from 'next/link';

export default function HomePage() {
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">🔥 Splat Points Leaderboard</h1>
      <p className="text-neutral-600">
        Forward your Orangetheory workout summary email to{' '}
        <code className="rounded bg-neutral-100 px-1 py-0.5">
          submit@{process.env.APP_DOMAIN ?? 'splats.example.com'}
        </code>{' '}
        to start scoring. Everything else — creating a competition, joining one, and
        checking standings — happens here on the web.
      </p>
      <div className="flex gap-4">
        <Link
          href="/create-competition"
          className="rounded bg-splat-orange px-4 py-2 font-semibold text-white"
        >
          Create a competition
        </Link>
      </div>
      <p className="text-sm text-neutral-500">
        Already have a magic link or a QR code from a friend? Use that instead — it
        takes you straight to your dashboard or their competition.
      </p>
    </div>
  );
}
