import type { Metadata } from 'next';
import { Gate } from '@/components/gate';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).guardian.pageTitle, robots: { index: false } };
}

/** Rückkehr von der Ausweisprüfung bei Stripe. Das Ergebnis kommt getrennt per Webhook. */
export default async function Page() {
  const t = (await getMessages()).guardian;
  return (
    <Gate>
      <h1>{t.checkTitle}</h1>
      <p className="lead">{t.checkLead}</p>
      <p className="sub">{t.checkRetry}</p>
    </Gate>
  );
}
