import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Discord } from '@/components/studio/discord';
import { loadArea } from '@/lib/area';
import type { SearchParams } from '@/lib/paths';
import { getMessages, serverApi } from '@/lib/server';
import type { DiscordSettings } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).discord.title };
}

/** Nach dem Verbinden führt die API mit `discord` hierher zurück. */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const data = await loadArea('/studio/discord');
  const [settings, { discord }] = await Promise.all([serverApi<DiscordSettings>('/discord'), searchParams]);
  return (
    <AreaProvider data={data}>
      <Discord
        settings={settings ?? { available: false, server: null }}
        result={typeof discord === 'string' ? discord : undefined}
      />
    </AreaProvider>
  );
}
