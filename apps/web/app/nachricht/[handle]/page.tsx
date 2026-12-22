import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Brand } from '@/components/brand';
import { FirstMessage } from '@/components/inbox/fan-inbox';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import { loadSite, siteLinks } from '@/lib/site';
import type { ContactOptions } from '@/lib/types';

interface Props {
  params: Promise<{ handle: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { creator } = await loadSite((await params).handle);
  return { title: (await getMessages()).inbox.firstTitle(creator.name) };
}

/** Erste Nachricht an einen Creator. Läuft auf der Hauptdomain, denn nur dort ist man angemeldet. */
export default async function Page({ params }: Props) {
  const { handle } = await params;
  const user = await requireUser(`/nachricht/${handle}`);
  const { creator } = await loadSite(handle);
  if (user.creator_id === creator.id) redirect('/studio/postfach');
  const contact = await serverApi<ContactOptions>(`/creators/${creator.handle}/contact`);
  if (!contact) redirect(`/anmelden?weiter=${encodeURIComponent(`/nachricht/${handle}`)}`);
  if (contact.conversation_id) redirect(`/postfach/${contact.conversation_id}`);
  return (
    <>
      <header className="mast">
        <Brand />
      </header>
      <main id="inhalt" className="column">
        <FirstMessage
          creator={creator}
          contact={contact}
          home={siteLinks(creator.handle).home}
          named={Boolean(user.display_name)}
        />
      </main>
    </>
  );
}
