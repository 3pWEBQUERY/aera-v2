import type { Metadata } from 'next';
import { Booked } from '@/components/booked';
import { Gate } from '@/components/gate';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).linkSite.booking.pageTitle, robots: { index: false } };
}

export default function Page() {
  return (
    <Gate>
      <Booked />
    </Gate>
  );
}
