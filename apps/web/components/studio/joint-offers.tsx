'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { BundleOffer } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm, FormSheet } from '../area/sheet';
import { useLocale, useMessages } from '../i18n';
import { PriceLine } from '../page-parts';
import { PartnerFace, percentOf } from '../splits';
import { useAction } from '../use-action';

/** Zeigt die Bedingungen und lässt eigene Produkte wählen. */
function JoinSheet({
  offer,
  onDone,
  onClose,
}: {
  offer: BundleOffer;
  onDone: () => void;
  onClose: () => void;
}) {
  const messages = useMessages();
  const t = messages.packs;
  const locale = useLocale();
  const { data } = useArea();
  const products = data.products.filter(({ status }) => status === 'published');
  const [chosen, setChosen] = useState(() =>
    offer.product_ids.filter((id) => products.some((product) => product.id === id)),
  );
  const [missing, setMissing] = useState(false);
  const { run, pending, error } = useAction();
  return (
    <FormSheet
      title={offer.name}
      action={t.offerAccept}
      pending={pending !== null}
      error={error}
      onClose={onClose}
      onChange={() => setMissing(false)}
      onSubmit={() => {
        if (!chosen.length) {
          setMissing(true);
          return document.getElementById('join-products')?.focus();
        }
        void run('join', async () => {
          await api('POST', `/me/bundle-offers/${offer.id}/accept`, {
            product_ids: chosen,
            invited_at: offer.invited_at,
          });
          onDone();
        });
      }}
    >
      <PriceLine
        prices={offer.prices}
        currency={data.creator.default_currency}
        t={messages}
        locale={locale}
      />
      <p>
        <strong>{t.offerShare(percentOf(offer))}</strong>
      </p>
      {offer.description && <p>{offer.description}</p>}
      <Others offer={offer} />
      <fieldset aria-describedby="join-error">
        <legend>{t.offerPick}</legend>
        {!products.length && <p className="sub">{t.offerNoProducts}</p>}
        {products.map((product, i) => (
          <label className="check" key={product.id}>
            <input
              id={i ? undefined : 'join-products'}
              type="checkbox"
              checked={chosen.includes(product.id)}
              onChange={({ target }) =>
                setChosen((list) =>
                  target.checked ? [...list, product.id] : list.filter((id) => id !== product.id),
                )
              }
            />
            <span>{product.name}</span>
          </label>
        ))}
        <p className="err" id="join-error">
          {missing && t.offerPickMissing}
        </p>
      </fieldset>
      <p className="sub">{t.offerTerms}</p>
    </FormSheet>
  );
}

function Others({ offer }: { offer: BundleOffer }) {
  const { packs: t } = useMessages();
  const locale = useLocale();
  if (!offer.others.length) return null;
  const names = offer.others.map(({ name, creator_name }) => t.offerItem(name, creator_name));
  return <p className="sub">{t.offerOthers(new Intl.ListFormat(locale).format(names))}</p>;
}

/** Gemeinsame Bundles anderer Seiten, bei denen diese mitmachen kann oder mitmacht (P-2). */
export function JointOffers({ offers, ready }: { offers: BundleOffer[]; ready: boolean }) {
  const { packs: t, splits } = useMessages();
  const { say, refresh } = useArea();
  const [joining, setJoining] = useState<BundleOffer | null>(null);
  const [leaving, setLeaving] = useState<BundleOffer | null>(null);
  const { run, pending, error } = useAction();
  const drop = (offer: BundleOffer, done: string) =>
    run('drop', async () => {
      try {
        await api('DELETE', `/me/bundle-offers/${offer.id}`);
        say(done);
      } finally {
        setLeaving(null);
        refresh();
      }
    });
  return (
    <section className="panel" aria-labelledby="joint-bundles">
      <header>
        <h2 id="joint-bundles">{t.offers}</h2>
      </header>
      {offers.length ? (
        <ul>
          {offers.map((offer) => (
            <li className="post-row refer-row" key={offer.id}>
              <PartnerFace partner={offer.seller} />
              <span className="post-info">
                <strong>{offer.name}</strong>
                <small>
                  {t.from(offer.seller.name)} · {t.offerShare(percentOf(offer))}
                </small>
                <small>
                  {offer.status === 'active'
                    ? offer.on_sale
                      ? t.offerOnSale
                      : t.offerPaused
                    : offer.changed
                      ? t.offerChanged
                      : t.offerNew}
                </small>
              </span>
              <span className="refer-actions">
                {offer.status === 'active' || offer.changed ? (
                  <button
                    type="button"
                    className="btn small"
                    aria-label={`${t.offerLeave}: ${offer.name}`}
                    onClick={() => setLeaving(offer)}
                  >
                    {t.offerLeave}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn small"
                    aria-label={`${splits.decline}: ${offer.name}`}
                    aria-disabled={pending !== null}
                    onClick={() => void drop(offer, t.offerDeclined)}
                  >
                    {splits.decline}
                  </button>
                )}
                {offer.status === 'invited' && ready && (
                  <button
                    type="button"
                    className="btn small primary"
                    aria-label={`${t.offerOpen}: ${offer.name}`}
                    onClick={() => setJoining(offer)}
                  >
                    {t.offerOpen}
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="nothing">
          <p>{t.offersNone}</p>
        </div>
      )}
      <p className="err" role="alert">
        {error}
      </p>
      {joining && (
        <JoinSheet
          offer={joining}
          onClose={() => setJoining(null)}
          onDone={() => {
            setJoining(null);
            say(t.offerAccepted);
            refresh();
          }}
        />
      )}
      {leaving && (
        <Confirm
          title={t.offerLeaveTitle(leaving.name)}
          text={t.offerLeaveText}
          action={t.offerLeave}
          pending={pending !== null}
          onClose={() => setLeaving(null)}
          onConfirm={() => void drop(leaving, t.offerLeft)}
        />
      )}
    </section>
  );
}
