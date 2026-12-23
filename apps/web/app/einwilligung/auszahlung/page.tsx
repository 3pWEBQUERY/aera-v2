import type { Metadata } from 'next';
import { Gate } from '@/components/gate';
import { GuardianPayout } from '@/components/guardian-payout';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).guardian.payout.pageTitle, robots: { index: false } };
}

/** Auszahlungskonto auf den Namen der gesetzlichen Vertretung: Ziel der E-Mail und Rückkehr von Stripe. */
export default function Page() {
  return (
    <Gate>
      <GuardianPayout />
    </Gate>
  );
}
