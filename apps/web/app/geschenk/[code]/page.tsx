import { giftPath } from '@aera/core/gifts';
import { creatorUrl } from '@aera/core/page';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Brand } from '@/components/brand';
import { GiftCard } from '@/components/gift';
import { webOrigin } from '@/lib/config';
import { getMessages, getUser, serverApi } from '@/lib/server';
import type { Gift } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).gifts.title, robots: { index: false } };
}

/** Geschenkte Mitgliedschaft (E-10). Die Adresse geht als Link von Hand zu Hand. */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const [gift, user] = await Promise.all([serverApi<Gift>(`/gifts/${encodeURIComponent(code)}`), getUser()]);
  if (!gift) notFound();
  return (
    <>
      <header className="mast">
        <Brand />
      </header>
      <main id="inhalt" className="column">
        <GiftCard
          first={gift}
          signIn={
            user && !user.mfa_required
              ? null
              : `/anmelden${user ? '/bestaetigen' : ''}?weiter=${encodeURIComponent(giftPath(gift.code))}`
          }
          page={creatorUrl(webOrigin(), gift.creator.handle)}
          zone={user?.time_zone ?? 'Europe/Zurich'}
        />
      </main>
    </>
  );
}
