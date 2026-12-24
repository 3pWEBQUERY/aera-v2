'use client';
import { api } from '@/lib/api';
import { useArea } from '../area/area';
import { Blank } from '../area/sections';
import { useMessages } from '../i18n';

/** Wer einen ausgeschalteten Bereich über einen alten Link öffnet, kann ihn hier wieder einschalten. */
export function FeatureOff({
  feature,
}: {
  feature: 'posts' | 'inbox' | 'stream_tools' | 'forum' | 'courses';
}) {
  const t = useMessages().area;
  const { data, act } = useArea();
  if (data.features.some((f) => f.key === feature && f.enabled)) return null;
  const text = {
    posts: t.empty.postsOff,
    inbox: t.empty.inboxOff,
    stream_tools: t.empty.alertsOff,
    forum: t.empty.forumOff,
    courses: t.empty.coursesOff,
  }[feature];
  if (data.user.team) return <p className="panel nothing">{text[0]}</p>;
  return (
    <Blank
      text={text}
      onClick={() => act(() => api('PATCH', `/creators/me/features/${feature}`, { enabled: true }), t.saved)}
    />
  );
}
