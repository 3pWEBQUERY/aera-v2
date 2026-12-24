'use client';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { BUY_PARAM, writeItem } from '@/lib/buy-link';
import { imagePath } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import type { ImportInvitation } from '@/lib/types';
import { INVITE_PARAM } from '@/lib/visit';
import { initials } from './creator-page';
import { useMessages } from './i18n';
import { useAction } from './use-action';

/** Persönlicher Link: Einladung aus dem Umzug von Patreon (W-1) oder Angebot zur Rückkehr (B-4). Das Token steht hinter #, damit kein Virenfilter die Einladung als geöffnet zählt. */
export function ImportInvite({ host, protocol }: { host: string; protocol: string }) {
  const t = useMessages().importInvite;
  const [token, setToken] = useState('');
  const [invite, setInvite] = useState<ImportInvitation | null>(null);
  const [missing, setMissing] = useState(false);
  const { run, error } = useAction();

  useEffect(() => {
    const value = location.hash.slice(1);
    setToken(value);
    void run('load', async () => {
      try {
        setInvite(await api<ImportInvitation>('GET', `/invites/${encodeURIComponent(value || '-')}`));
      } catch (err) {
        if (!(err instanceof ApiError) || err.status !== 404) throw err;
        setMissing(true);
      }
    });
    // Einmal beim Öffnen des Links.
  }, []);

  if (missing)
    return (
      <section className="panel">
        <div className="nothing">
          <h1>{t.missing}</h1>
          <p>{t.missingText}</p>
        </div>
      </section>
    );
  if (!invite)
    return error ? (
      <p className="err" role="alert">
        {error}
      </p>
    ) : (
      <p className="sub" role="status">
        {t.loading}
      </p>
    );
  const back = invite.kind === 'win_back';
  const { creator, tier, percent_off, duration_months } = invite;
  const price = tier?.prices.find((p) => p.billing_interval === 'month');
  const page = `${protocol}//${creator.handle}.${host}/?${INVITE_PARAM}=${encodeURIComponent(token)}`;
  return (
    <section className="panel">
      <div className="inner follow">
        <span className="face">
          {creator.avatar ? <img src={imagePath(creator.avatar)} alt="" /> : initials(creator.name)}
        </span>
        <div>
          <h1>{back ? t.backTitle(creator.name) : t.title(creator.name)}</h1>
          <p className="sub">{back ? (percent_off ? t.backText : t.backExpired) : t.text(creator.name)}</p>
        </div>
        {tier && (
          <div className="note invited-tier">
            <div className="between">
              <strong>{tier.name}</strong>
              {price && <strong>{t.monthly(formatPrice(price.amount_minor, price.currency))}</strong>}
            </div>
            {tier.benefits.length > 0 && (
              <ul className="facts">
                {tier.benefits.map((benefit) => (
                  <li key={benefit}>{benefit}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        {percent_off && duration_months && (
          <p>
            <strong>{t.discount(percent_off, duration_months)}</strong>
          </p>
        )}
        <div className="actions start">
          <a
            className="btn primary"
            href={`${page}${price?.id ? `&${BUY_PARAM}=${writeItem({ kind: 'tier', id: tier!.id, price_id: price.id, currency: price.currency })}` : ''}`}
          >
            {price?.id ? t.join : t.action(creator.name)}
          </a>
          {price?.id && (
            <a className="btn" href={page}>
              {t.action(creator.name)}
            </a>
          )}
        </div>
        {!back && <p className="sub">{t.patreon}</p>}
      </div>
    </section>
  );
}
