import type { Metadata } from 'next';
import { FinishPopup } from '@/components/finish-popup';
import { Gate } from '@/components/gate';
import { nextPath, type SearchParams } from '@/lib/paths';

export const metadata: Metadata = { title: 'Ovateo', robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Gate>
      <FinishPopup next={nextPath((await searchParams).weiter)} />
    </Gate>
  );
}
