import Link from 'next/link';
import { Gate } from '@/components/gate';
import { getMessages } from '@/lib/server';

export default async function NotFound() {
  const t = (await getMessages()).notFound;
  return (
    <Gate>
      <h1>{t.title}</h1>
      <p className="lead">{t.lead}</p>
      <Link className="btn primary" href="/">
        {t.back}
      </Link>
    </Gate>
  );
}
