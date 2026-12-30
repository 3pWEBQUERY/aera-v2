'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { ReactionCount } from '@/lib/types';
import { useAction } from './use-action';

/** Herz und Emoji-Auswahl verwenden denselben optimistischen Stand. */
export function useReactions(
  path: `/posts/${string}` | `/comments/${string}`,
  initial: ReactionCount[],
  onChange?: (counts: ReactionCount[]) => void,
) {
  const [counts, setCounts] = useState(initial);
  const { run, error, pending } = useAction();
  const toggle = (emoji: string) =>
    run(emoji, async () => {
      const previous = counts.find((c) => c.emoji === emoji);
      const mine = previous?.mine ?? false;
      const count = (previous?.count ?? 0) + (mine ? -1 : 1);
      const next = [
        ...counts.filter((c) => c.emoji !== emoji),
        ...(count > 0 ? [{ emoji, count, mine: !mine }] : []),
      ];
      setCounts(next);
      try {
        await (mine
          ? api('DELETE', `${path}/reaction?emoji=${encodeURIComponent(emoji)}`)
          : api('PUT', `${path}/reaction`, { emoji }));
        onChange?.(next);
      } catch (err) {
        setCounts(counts);
        throw err;
      }
    });
  return { counts, toggle, error, pending };
}
