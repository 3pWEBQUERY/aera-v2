import { useEffect, useState } from 'react';
import type { Destination, PublishedWebsite } from '@aera/core/website';
import { api, ApiError } from '@/lib/api';
import { websiteTheme } from '@/lib/color';
import type { ProductView, PublicCourse, PublicPage } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { SiteCourse, SiteProduct } from '../site';
import { NOWHERE } from '../studio/preview';

/** Im Editor gelten die Leserechte der gewählten Vorschau. Bestellungen und Lernfortschritt bleiben unberührt. */
export function OfferPreview({
  target,
  original,
  display,
  role = 'visitor',
  navigate,
}: {
  target: Destination;
  original: PublicPage;
  display: Pick<PublishedWebsite, 'site' | 'targets'>;
  role?: string;
  navigate: (key: string) => void;
}) {
  const t = useMessages();
  const locale = useLocale();
  const [offer, setOffer] = useState<ProductView | PublicCourse>();
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  const { handle } = original.creator;
  const product = target.key.startsWith('product:');
  const label = product ? 'Produkt' : 'Kurs';
  useEffect(() => {
    let active = true;
    const slug = target.path.slice(product ? '/produkt/'.length : '/kurs/'.length);
    const query = new URLSearchParams(
      role === 'visitor' || role === 'follower'
        ? { preview_as: role }
        : { preview_as: 'tier', tier_id: role },
    );
    const resource = product ? 'products' : 'courses';
    const path = `/creators/${handle}/${resource}/${encodeURIComponent(slug)}?${query}`;
    const unavailable = 'Dieses Angebot ist in dieser Ansicht nicht verfügbar.';
    api<ProductView | PublicCourse>('GET', path).then(
      (item) => {
        if (!active) return;
        // Nach einer Änderung der Adresse darf kein anderes Angebot an ihre Stelle treten.
        if (('modules' in item ? 'course:' : 'product:') + item.id !== target.key) setError(unavailable);
        else setOffer(item);
      },
      (err) => {
        if (active)
          setError(
            err instanceof ApiError && err.status === 404
              ? unavailable
              : 'Das Angebot konnte nicht geladen werden.',
          );
      },
    );
    return () => {
      active = false;
    };
  }, [handle, product, target.path, target.key, role, attempt]);
  if (error)
    return (
      <div className="we-hub">
        <p role="alert">{error}</p>
        <button
          className="btn small"
          onClick={() => {
            setError('');
            retry(attempt + 1);
          }}
        >
          Erneut versuchen
        </button>
      </div>
    );
  if (!offer)
    return (
      <p role="status" className="we-hub">
        {label} wird geladen …
      </p>
    );
  const shared = {
    page: websiteTheme({ ...original, website: { ...display, aliases: {} } }),
    links: { ...NOWHERE, home: original.url.replace(/\/$/, '') },
    t,
    locale,
    preview: true,
    navigate,
  };
  return 'modules' in offer ? (
    <SiteCourse course={offer} {...shared} />
  ) : (
    <SiteProduct product={offer} {...shared} />
  );
}
