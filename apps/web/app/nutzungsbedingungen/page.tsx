import type { Metadata } from 'next';
import { Gate } from '@/components/gate';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).terms.title };
}

export default async function Page() {
  const t = (await getMessages()).terms;
  return (
    <Gate>
      <h1>{t.title}</h1>
      <p className="lead">{t.lead}</p>
    </Gate>
  );
}
