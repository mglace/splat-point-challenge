'use client';

import { useActionState } from 'react';
import { joinCompetitionAction, type JoinState } from '@/app/actions/memberships';

const initialState: JoinState = { status: 'idle' };

export function JoinForm({ slug, competitionName }: { slug: string; competitionName: string }) {
  const [state, formAction, pending] = useActionState(joinCompetitionAction, initialState);

  if (state.status === 'joined' || state.status === 'check-email') {
    return (
      <div className="space-y-3 rounded border border-green-200 bg-green-50 p-4">
        <p className="font-medium text-green-800">{state.message}</p>
        {state.dashboardLink && (
          <a href={state.dashboardLink} className="text-splat-orange underline">
            Go to your dashboard
          </a>
        )}
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="slug" value={slug} />

      {state.status === 'error' && <p className="text-red-600">{state.message}</p>}

      <label className="block">
        <span className="text-sm font-medium">Your name</span>
        <input
          name="displayName"
          required
          placeholder="How you'll appear in standings"
          className="mt-1 w-full rounded border border-neutral-300 px-3 py-2"
        />
      </label>

      <label className="block">
        <span className="text-sm font-medium">Email</span>
        <input
          type="email"
          name="email"
          required
          placeholder="you@example.com"
          className="mt-1 w-full rounded border border-neutral-300 px-3 py-2"
        />
      </label>

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded bg-splat-orange px-4 py-2 font-semibold text-white disabled:opacity-50"
      >
        {pending ? 'Joining…' : `Join ${competitionName}`}
      </button>
    </form>
  );
}
