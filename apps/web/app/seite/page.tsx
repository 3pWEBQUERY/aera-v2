import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Brand } from '@/components/brand';
import { CreatorPage } from '@/components/creator-page';
import { DraftTasks } from '@/components/draft-tasks';
import { pageOf } from '@/components/onboarding/form';
import { creatorHost } from '@/lib/config';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { Onboarding } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).page.title };
}

/** Ziel des Onboardings: die eigene Seite als Entwurf. «Mein Bereich» (MB-1 bis MB-9) baut hier weiter. */
export default async function Page() {
  const user = await requireUser('/seite');
  const data = await serverApi<Onboarding>('/onboarding');
  if (!data?.completed) redirect('/start');
  const t = (await getMessages()).page;
  return (
    <>
      <header className="mast">
        <Brand />
        <Link className="btn" href="/konto">
          {t.account}
        </Link>
      </header>
      <main id="inhalt">
        <div className="column">
          <p className="between draft-line">
            <span className="tag warn">{t.draft}</span>
            <span className="sub">
              {data.handle}.{creatorHost()}
            </span>
          </p>
          <DraftTasks user={user} consent={data.guardian_consent_status} />
        </div>
        <CreatorPage page={pageOf(data)} t={t} />
      </main>
    </>
  );
}
