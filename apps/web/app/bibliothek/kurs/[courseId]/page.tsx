import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { Brand } from '@/components/brand';
import { Icon } from '@/components/icons';
import { Learning } from '@/components/learning';
import type { SearchParams } from '@/lib/paths';
import { getMessages, getUser, requireUser, serverApi } from '@/lib/server';
import type { LearningCourse, LearningLesson } from '@/lib/types';

interface Props {
  params: Promise<{ courseId: string }>;
  searchParams: SearchParams;
}
const UUID = /^[\da-f-]{36}$/i;
const load = cache(async (id: string) => {
  if (!UUID.test(id)) notFound();
  const path = `/bibliothek/kurs/${id}`;
  if ((await getUser())?.mfa_required) await requireUser(path);
  const course = await serverApi<LearningCourse>(`/library/courses/${id}`);
  // Gäste sehen ihren Kauf ohne Konto. Wer gar nicht angemeldet ist, meldet sich zuerst an.
  if (!course) await requireUser(path);
  return course ?? notFound();
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await load((await params).courseId)).name };
}

/** Kurs in der Bibliothek (K-2). Ohne Angabe öffnet sich die Lektion, bei der es weitergeht. */
export default async function Page({ params, searchParams }: Props) {
  const course = await load((await params).courseId);
  const { lektion } = await searchParams;
  const open = course.modules.filter((module) => module.is_open).flatMap((module) => module.lessons);
  if (lektion && !open.some(({ id }) => id === lektion)) notFound();
  const id = typeof lektion === 'string' ? lektion : (course.next_lesson_id ?? open[0]?.id);
  const [t, user, lesson] = await Promise.all([
    getMessages(),
    getUser(),
    id ? serverApi<LearningLesson>(`/library/courses/${course.id}/lessons/${id}`) : null,
  ]);
  return (
    <>
      <header className="mast">
        <Brand />
        <div className="mast-tools">
          <Link className="btn small" href="/bibliothek">
            <Icon name="library" size={18} />
            {t.library.library}
          </Link>
        </div>
      </header>
      <main id="inhalt">
        <Learning
          key={lesson?.id}
          course={course}
          lesson={lesson}
          zone={user?.time_zone ?? 'Europe/Zurich'}
          name={user?.display_name ?? ''}
        />
      </main>
    </>
  );
}
