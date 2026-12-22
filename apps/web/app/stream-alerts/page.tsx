import type { Metadata } from 'next';
import { AlertSource } from '@/components/alerts/alert-source';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).alerts.title, robots: { index: false }, referrer: 'no-referrer' };
}

/** Browser-Quelle für OBS und Streamlabs. Das Token steht hinter dem Rautezeichen und kommt nie beim Server an. */
export default function Page() {
  return <AlertSource />;
}
