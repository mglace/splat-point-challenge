'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';

/**
 * Re-fetches the (server-rendered) standings page whenever a new workout
 * lands anywhere. Workouts aren't competition-scoped (PRD D6: a global log),
 * so there's no server-side filter to subscribe on — at friend-group scale
 * (NFR: <=200 members/competition) a broad subscription with a client-side
 * refresh is simpler than standing up a per-competition broadcast channel.
 */
export function StandingsRealtimeRefresher() {
  const router = useRouter();

  useEffect(() => {
    const supabase = createBrowserClient();
    const channel = supabase
      .channel('standings-workouts')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'workouts' }, () => {
        router.refresh();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [router]);

  return null;
}
