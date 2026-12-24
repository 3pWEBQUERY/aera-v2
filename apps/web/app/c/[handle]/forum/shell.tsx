import type { ReactNode } from 'react';
import { CheckoutProvider } from '@/components/checkout/context';
import type { ForumShared } from '@/components/forum/parts';
import { Visit } from '@/components/visit';
import { stripeKey, webOrigin } from '@/lib/config';
import { loadForums } from '@/lib/forum';
import { getLocale, getMessages, getUser } from '@/lib/server';
import { checkoutSite, loadSite, siteLinks } from '@/lib/site';

/** Was jede Seite im Forum braucht. */
export async function forumShared(handle: string) {
  const [page, forums, links, user, t, locale] = await Promise.all([
    loadSite(handle),
    loadForums(handle),
    siteLinks(handle),
    getUser(),
    getMessages(),
    getLocale(),
  ]);
  const shared: ForumShared = { page, links, signedIn: user !== null, t, locale };
  return { shared, forums };
}

export async function ForumMain({
  shared: { page },
  children,
}: {
  shared: ForumShared;
  children: ReactNode;
}) {
  const { id, handle, name } = page.creator;
  return (
    <main id="inhalt">
      <Visit handle={handle} />
      <CheckoutProvider
        creator={{ id, handle, name }}
        stripeKey={stripeKey()}
        origin={webOrigin()}
        elsewhere={await checkoutSite(handle)}
      >
        {children}
      </CheckoutProvider>
    </main>
  );
}
