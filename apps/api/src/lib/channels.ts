import { channelUrl, playerUrl, type Platform } from '@aera/core/channels';
import type { DbLike, integration_accounts } from '@aera/db';
import { liveChannels, shownChannels } from '@aera/db/channels';

/** Schema `PublicChannel`: ein verknüpfter Kanal als Link, auch wenn gerade nichts läuft. */
export const channelViews = async (db: DbLike, creatorId: string) =>
  (await shownChannels(db, creatorId)).map((account) => {
    const platform = account.platform as Platform;
    return {
      platform,
      channel: account.title,
      url: channelUrl(platform, account.login, account.external_id),
    };
  });

/** Schema `LiveChannel`: was gerade läuft, mit dem Player der Plattform (SA-2). */
export const liveView = (account: integration_accounts) => {
  const platform = account.platform as Platform;
  return {
    platform,
    channel: account.title,
    title: account.live_title,
    url: channelUrl(platform, account.login, account.external_id),
    player_url: playerUrl(platform, account.login, account.live_video_id),
    started_at: account.live_started_at!,
  };
};
export const liveViews = async (db: DbLike, creatorId: string) =>
  (await liveChannels(db, creatorId)).map(liveView);
