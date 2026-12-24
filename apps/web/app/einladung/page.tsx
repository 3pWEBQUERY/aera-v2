import type { Metadata } from 'next';
import { Brand } from '@/components/brand';
import { ImportInvite } from '@/components/import-invite';
import { creatorHost, webOrigin } from '@/lib/config';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).importInvite.pageTitle, robots: { index: false } };
}

/** Einladung aus dem Umzug von Patreon (W-1) oder Angebot zur Rückkehr (B-4). */
export default function Page() {
  return (
    <>
      <header className="mast">
        <Brand />
      </header>
      <main id="inhalt" className="column">
        <ImportInvite host={creatorHost()} protocol={new URL(webOrigin()).protocol} />
      </main>
    </>
  );
}
