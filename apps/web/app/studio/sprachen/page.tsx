import { isLocale } from '@aera/core/translation';
import type { SearchParams } from '@/lib/paths';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Languages } from '@/components/studio/languages';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { PageTranslation } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.languages };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { ziel } = await searchParams;
  const data = await loadArea('/studio/sprachen');
  const translation = await serverApi<PageTranslation>(
    `/creators/me/translation${isLocale(ziel) ? `?locale=${ziel}` : ''}`,
  );
  if (!translation) redirect('/anmelden');
  return (
    <AreaProvider data={data}>
      <Languages key={translation.page_locale + translation.locale} translation={translation} />
    </AreaProvider>
  );
}
