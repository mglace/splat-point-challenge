import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Splat Points Leaderboard',
  description: 'Friendly Orangetheory competition tracking for friend groups.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <main className="mx-auto max-w-2xl px-4 py-8">{children}</main>
      </body>
    </html>
  );
}
