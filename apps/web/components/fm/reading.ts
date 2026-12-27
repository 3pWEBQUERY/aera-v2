import { useSearchParams } from 'next/navigation';
import { useState } from 'react';

export const filterKeys = [
  'teamFilter',
  'rosterSource',
  'matchTeam',
  'albumView',
  'findPlayer',
  'findMatch',
  'leagueFilter',
  'allTime',
  'byClub',
  'comparePlayers',
  'xMetric',
  'yMetric',
  'minutesMin',
  'analysisPeriod',
  'growthMetric',
  'growthTeam',
  'growthCohort',
  'growthLines',
  'growthSign',
  'place',
  'matchState',
  'watchlist',
  'rosterOrder',
  'playerRole',
  'tableSide',
  'spell',
  'roleFM',
  'stickers',
  'volume',
  'videoOnly',
  'quizIssue',
  'quizAll',
] as const;
export function useReadingFilter(key: (typeof filterKeys)[number]) {
  const query = useSearchParams();
  const [value, setValue] = useState(query.get(key) ?? '');
  function update(next: string) {
    setValue(next);
    const url = new URL(location.href);
    if (next) url.searchParams.set(key, next);
    else url.searchParams.delete(key);
    // Keep this entry and its native scroll position when readers open a detail page.
    window.history.replaceState(null, '', url);
  }
  return [value, update] as const;
}
