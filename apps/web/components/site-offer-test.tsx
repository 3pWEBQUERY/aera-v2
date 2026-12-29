'use client';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import type { OfferView } from '@/lib/offer-tests';
import { offerTests } from '@/messages/offer-tests';
import { BuyButton, useCheckout } from './checkout/context';
import { useLocale, useMessages } from './i18n';
import { Amount } from './page-parts';
import { useAction } from './use-action';

type Choice = 'open' | 'accept' | 'skip' | 'withdraw';

export function SiteOfferTest({
  handle,
  id,
  home,
  member,
}: {
  handle: string;
  id: string;
  home: string;
  member: boolean;
}) {
  const messages = useMessages();
  const locale = useLocale();
  const t = offerTests[locale];
  const canBuy = useCheckout();
  const [view, setView] = useState<OfferView>();
  const { pending, error, run } = useAction();
  const choose = (choice: Choice) =>
    run(choice, async () => {
      try {
        setView(
          await api<OfferView>('POST', '/creators/' + encodeURIComponent(handle) + '/offer-tests/' + id, {
            choice,
          }),
        );
      } catch (err) {
        if (err instanceof ApiError && err.status === 404)
          setView({ state: 'ended', participating: false, offer: null });
        else throw err;
      }
    });
  useEffect(() => {
    void choose('open');
  }, [id, handle]);

  const offer = view?.offer;
  return (
    <article className="article campaign" aria-busy={!!pending}>
      {!view && !error && <p role="status">{messages.checkout.loading}</p>}
      {view?.state === 'choice' && (
        <>
          <h1>{t.join}</h1>
          <p className="cp-text">{t.privacy}</p>
          <div className="cp-act">
            <button type="button" className="btn" disabled={!!pending} onClick={() => void choose('skip')}>
              {t.skip}
            </button>
            <button type="button" className="btn" disabled={!!pending} onClick={() => void choose('accept')}>
              {t.accept}
            </button>
          </div>
        </>
      )}
      {view?.state === 'ended' && (
        <>
          <h1>{t.unavailable}</h1>
          <a className="bbtn" href={home}>
            {messages.campaign.toPage}
          </a>
        </>
      )}
      {offer && (
        <>
          <h1>{offer.title}</h1>
          {offer.text && <p className="cp-text">{offer.text}</p>}
          <section className="offer">
            <h2>{offer.name}</h2>
            <Amount price={offer.price} t={messages} locale={locale} />
            <div className="cp-act">
              {!canBuy ? (
                <span>{t.unavailable}</span>
              ) : member && offer.kind === 'tier' ? (
                <span className="tag">{messages.errors.already_member}</span>
              ) : (
                <BuyButton
                  item={{
                    ...(offer.kind === 'tier'
                      ? { kind: 'tier', price_id: offer.price.id }
                      : { kind: 'product' }),
                    id: offer.id,
                    currency: offer.price.currency,
                    ...(offer.measured && { offer_test_id: id }),
                  }}
                >
                  {messages.campaign.buy[offer.kind]}
                </BuyButton>
              )}
            </div>
          </section>
        </>
      )}
      {view?.participating && (
        <div className="cp-act">
          <button
            type="button"
            className="btn small"
            disabled={!!pending}
            onClick={() => void choose('withdraw')}
          >
            {t.withdraw}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="err">
          {error}
        </p>
      )}
      {error && !view && (
        <button className="btn" type="button" onClick={() => void choose('open')}>
          {messages.crash.retry}
        </button>
      )}
    </article>
  );
}
