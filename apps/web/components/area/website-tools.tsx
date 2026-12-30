'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { ManagedWishlist } from '@/lib/types';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { WishManager } from '../wishlist/manager';
import { useArea } from './area';
import { Status } from './head';
import { Menu } from './menu';
import { Progress } from './progress';
import { Offers, Posts, Shop } from './sections';

/** Die Inhalte bleiben unabhängig vom Website-Entwurf direkt bearbeitbar. */
export function WebsiteTools({ wishlist }: { wishlist: ManagedWishlist | null }) {
  const { area: t, wishes } = useMessages();
  const { data, refresh } = useArea();
  const live = data.creator.status === 'published';
  const names = {
    overview: live ? 'Seitenübersicht' : 'Einrichtung',
    posts: t.sections.posts,
    offers: t.sections.offers,
    shop: t.sections.shop,
    wishlist: wishes.title,
  };
  const [panel, setPanel] = useState<keyof typeof names>();
  const close = () => setPanel(undefined);
  return (
    <>
      <Menu
        className="btn small"
        button={
          <>
            <Icon name="edit" size={15} />
            Inhalte
            <Icon name="down" size={14} />
          </>
        }
      >
        <button type="button" onClick={() => setPanel('overview')}>
          <Icon name="page" />
          {names.overview}
        </button>
        <button type="button" onClick={() => setPanel('posts')}>
          <Icon name="posts" />
          {names.posts}
        </button>
        <button type="button" onClick={() => setPanel('offers')}>
          <Icon name="memberships" />
          {names.offers}
        </button>
        <button type="button" onClick={() => setPanel('shop')}>
          <Icon name="shop" />
          {names.shop}
        </button>
        {wishlist && (
          <button type="button" onClick={() => setPanel('wishlist')}>
            <Icon name="heart" />
            {names.wishlist}
          </button>
        )}
        <Link href="/seite?ansicht=klassisch">
          <Icon name="person" />
          Profil &amp; klassische Seite
        </Link>
        <Link href="/studio/website">
          <Icon name="art" />
          Website-Editor öffnen
        </Link>
      </Menu>
      {panel && (
        <Dialog title={names[panel]} onClose={close} className="we-owner-content">
          <button type="button" className="icon-btn we-owner-close" aria-label={t.close} onClick={close}>
            <Icon name="close" />
          </button>
          {panel === 'overview' && (
            <>
              {live && <Status />}
              {live || !data.state.can_publish ? (
                <Progress lead={t.checklist.lead} />
              ) : (
                <p>{t.checklist.publishReady(data.creator.url)}</p>
              )}
            </>
          )}
          {panel === 'posts' && <Posts />}
          {panel === 'offers' && <Offers />}
          {panel === 'shop' && <Shop />}
          {panel === 'wishlist' && wishlist && <WishManager first={wishlist} changed={refresh} />}
        </Dialog>
      )}
    </>
  );
}
