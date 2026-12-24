'use client';
import { useId, useState } from 'react';
import { api } from '@/lib/api';
import type { RetentionOffers } from '@/lib/types';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';
import { Toggle } from './toggle';

/** Mitgliedern nach zwei bezahlten Monaten das Jahresabo anbieten (B-6). Gilt sofort. */
export function AnnualOffer({ first }: { first: RetentionOffers }) {
  const t = useMessages().keep.annual;
  const id = useId();
  const { say } = useArea();
  const { run, error } = useAction();
  const [annual, setAnnual] = useState(first.annual);
  const change = (next: boolean) =>
    run('save', async () => {
      setAnnual(next);
      try {
        await api('PUT', '/retention/offers', { annual: next });
      } catch (err) {
        setAnnual(!next);
        throw err;
      }
      say(next ? t.saved : t.savedOff);
    });
  return (
    <section className="panel" aria-labelledby={`${id}-title`}>
      <header>
        <h2 id={`${id}-title`}>{t.title}</h2>
        <p className="sub">{t.text}</p>
      </header>
      <div className="inner stack">
        <Toggle title={t.on} text={t.onText} checked={annual} onChange={change} />
        <p className="err" role="alert">
          {error}
        </p>
      </div>
    </section>
  );
}
