import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Courses } from '@/components/studio/courses';
import { loadArea } from '@/lib/area';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.courses };
}

export default async function Page() {
  return (
    <AreaProvider data={await loadArea('/studio/kurse')}>
      <Courses />
    </AreaProvider>
  );
}
