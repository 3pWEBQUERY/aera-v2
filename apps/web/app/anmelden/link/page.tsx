import type { Metadata } from 'next';
import { Gate } from '@/components/gate';
import { VerifyLink } from '@/components/verify-link';
import { nextPath, type SearchParams } from '@/lib/paths';

export const metadata: Metadata = { title: 'Ovateo', robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Gate>
      <VerifyLink next={nextPath((await searchParams).weiter)} />
    </Gate>
  );
}
