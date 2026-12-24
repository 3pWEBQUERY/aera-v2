import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Course } from '@/components/studio/course';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { Course as CourseData } from '@/lib/types';

interface Props {
  params: Promise<{ courseId: string }>;
}

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.courses };
}

export default async function Page({ params }: Props) {
  const { courseId } = await params;
  if (!/^[\da-f-]{36}$/i.test(courseId)) notFound();
  const data = await loadArea(`/studio/kurse/${courseId}`);
  const course = data.courses.find(({ id }) => id === courseId);
  return (
    <AreaProvider data={data}>
      <Course course={course ?? (await serverApi<CourseData>(`/courses/${courseId}`)) ?? notFound()} />
    </AreaProvider>
  );
}
