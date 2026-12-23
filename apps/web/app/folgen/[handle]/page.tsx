import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { FollowForm } from '@/components/follow-form';
import { getMessages, requireUser } from '@/lib/server';
import { loadSite, siteLinks } from '@/lib/site';

interface Props {
  params: Promise<{ handle: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { creator } = await loadSite((await params).handle);
  return { title: (await getMessages()).site.followTitle(creator.name) };
}

/** Folgen läuft auf der Hauptdomain, denn nur dort ist man angemeldet. */
export default async function Page({ params }: Props) {
  const { handle } = await params;
  const user = await requireUser(`/folgen/${handle}`);
  const { creator } = await loadSite(handle);
  const { home } = await siteLinks(creator.handle);
  if (user.creator_id === creator.id) redirect(home);
  return <FollowForm creator={creator} home={home} />;
}
