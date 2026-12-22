import type { Metadata } from 'next';
import { Gate } from '@/components/gate';
import { Unsubscribe } from '@/components/unsubscribe';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).unsubscribe.pageTitle, robots: { index: false } };
}

export default function Page() {
  return (
    <Gate>
      <Unsubscribe />
    </Gate>
  );
}
