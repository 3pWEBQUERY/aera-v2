import type { Metadata } from 'next';
import { StreamModeration } from '@/components/alerts/moderation';
import { Brand } from '@/components/brand';
import { LanguageSwitch } from '@/components/i18n';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).stream.messages, robots: { index: false }, referrer: 'no-referrer' };
}

/** Freigabe bezahlter Nachrichten ohne Konto. Das Token steht hinter dem Rautezeichen. */
export default function Page() {
  return (
    <div className="stream-release">
      <Brand />
      <main id="inhalt">
        <StreamModeration />
      </main>
      <LanguageSwitch />
    </div>
  );
}
