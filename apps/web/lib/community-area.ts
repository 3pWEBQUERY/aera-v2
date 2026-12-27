import 'server-only';
import type { ForumKind } from '@aera/core/forum';
import { loadArea } from './area';
import type { QueueItem } from './community';
import { loadForumSettings } from './forum';
import { serverApi } from './server';
import type { Page } from './types';

/** Foren oder Kanäle im Studio, dazu ob in der Moderation etwas wartet. */
export async function loadCommunityArea(kind: ForumKind, create = false) {
  const [data, forums] = await Promise.all([
    loadArea(`/studio/${kind}${create ? '/neu' : ''}`),
    loadForumSettings(kind),
  ]);
  const { handle, status } = data.creator;
  const waits = async (state: QueueItem['status'] | 'reported') =>
    Boolean(
      (
        await serverApi<Page<QueueItem>>(
          `/creators/${handle}/moderation/queue?status=${state}&channel=${kind}&limit=1`,
        )
      )?.items.length,
    );
  // Ohne veröffentlichte Seite gibt es noch nichts zu moderieren.
  const [pending, reported] =
    status === 'published' && forums.length
      ? await Promise.all([waits('pending'), waits('reported')])
      : [false, false];
  return { data, view: { kind, forums, pending, reported } };
}
