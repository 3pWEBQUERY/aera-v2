import type { Studio } from '@aera/core/fm';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { FootballStudio } from '@/components/fm/studio';
import { loadArea } from '@/lib/area';
import { webOrigin } from '@/lib/config';
import { getMessages, serverApi } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).fm.title };
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ book?: string; at?: string; view?: string }>;
}) {
  const { book, at, view } = await searchParams;
  const data = await loadArea('/studio/vereinsheft');
  if (!data.football) notFound();
  const studio = await serverApi<Studio>(
    '/fm/studio' +
      (book ? '?book=' + encodeURIComponent(book) + (at ? '&at=' + encodeURIComponent(at) : '') : ''),
    'null',
  );
  if (!studio) notFound();
  const url = new URL(webOrigin());
  url.hostname = url.hostname === '127.0.0.1' ? 'fm.localhost' : 'fm.' + url.hostname;
  return (
    <AreaProvider data={data}>
      <FootballStudio
        key={(book ?? '') + (at ?? '') + (view ?? '')}
        selected={book}
        studio={studio}
        origin={url.origin}
        images={view === 'photos'}
      />
    </AreaProvider>
  );
}
