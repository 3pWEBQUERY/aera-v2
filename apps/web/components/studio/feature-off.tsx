'use client';
import { api } from '@/lib/api';
import { useArea } from '../area/area';
import { Blank } from '../area/sections';
import { useMessages } from '../i18n';

/** Wer einen ausgeschalteten Bereich über einen alten Link öffnet, kann ihn hier wieder einschalten. */
export function FeatureOff({ feature }: { feature: 'posts' | 'inbox' }) {
  const t = useMessages().area;
  const { data, act } = useArea();
  if (data.features.some((f) => f.key === feature && f.enabled)) return null;
  return (
    <Blank
      text={feature === 'posts' ? t.empty.postsOff : t.empty.inboxOff}
      onClick={() => act(() => api('PATCH', `/creators/me/features/${feature}`, { enabled: true }), t.saved)}
    />
  );
}
