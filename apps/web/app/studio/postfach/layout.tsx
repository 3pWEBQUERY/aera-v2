import type { ReactNode } from 'react';
import { AreaProvider } from '@/components/area/area';
import { InboxTools, WhoCanWrite } from '@/components/inbox/creator-inbox';
import { Inbox } from '@/components/inbox/inbox';
import { FeatureOff } from '@/components/studio/feature-off';
import { Shell } from '@/components/studio/shell';
import { loadArea } from '@/lib/area';
import { loadTalks } from '@/lib/inbox-server';
import { getUser, serverApi } from '@/lib/server';
import { may } from '@/lib/team';
import type { InboxSettings, MessageTemplate, Page } from '@/lib/types';

/** Die Liste liegt im Layout, damit sie beim Wechsel des Gesprächs stehen bleibt. */
export default async function Layout({ children }: { children: ReactNode }) {
  const user = await getUser();
  // Die Seite leitet dann zur Anmeldung, denn nur sie kennt das gewählte Gespräch.
  if (!user || user.mfa_required || !may(user, 'inbox')) return children;
  const [data, talks, settings, templates] = await Promise.all([
    loadArea('/studio/postfach'),
    loadTalks('creator'),
    serverApi<InboxSettings>('/inbox/settings'),
    serverApi<Page<MessageTemplate>>('/inbox/templates?limit=100'),
  ]);
  const on = data.features.some((f) => f.key === 'inbox' && f.enabled);
  return (
    <AreaProvider data={data}>
      <Shell view="inbox">
        <FeatureOff feature="inbox" />
        {/* Ausgeschaltet bleiben bestehende Gespräche lesbar. */}
        {(on || talks.items.length > 0 || Boolean(talks.groups?.length)) && (
          <Inbox
            side="creator"
            canCreate={on && data.creator.status === 'published'}
            initial={talks}
            zone={user.time_zone}
            paid={settings?.paid_messages_enabled}
            tools={settings && <InboxTools settings={settings} templates={templates?.items ?? []} />}
            empty={settings && <WhoCanWrite settings={settings} />}
          >
            {children}
          </Inbox>
        )}
      </Shell>
    </AreaProvider>
  );
}
