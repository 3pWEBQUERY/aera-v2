'use client';
import { useId } from 'react';
import { api } from '@/lib/api';
import type { WinBackStep } from '@/lib/types';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';
import { DiscountFields, readDiscount } from './discount-fields';

const DAYS = [30, 60, 90];

/** Angebote an frühere Mitglieder (B-4). Ohne Rabatt geht zu diesem Zeitpunkt nichts hinaus. */
export function WinBack({ first }: { first: WinBackStep[] }) {
  const t = useMessages().keep.winBack;
  const id = useId();
  const { say } = useArea();
  const { run, pending, error } = useAction();
  const save = (form: FormData) =>
    run('save', async () => {
      const steps = DAYS.flatMap((days) => {
        const discount = readDiscount(form, `${days}-`);
        return discount ? [{ days, ...discount }] : [];
      });
      await api('PUT', '/retention/win-back', { steps });
      say(steps.length ? t.saved : t.savedOff);
    });
  return (
    <section className="panel" aria-labelledby={`${id}-title`}>
      <header>
        <h2 id={`${id}-title`}>{t.title}</h2>
        <p className="sub">{t.text}</p>
      </header>
      <form
        className="inner stack"
        onSubmit={(event) => {
          event.preventDefault();
          void save(new FormData(event.currentTarget));
        }}
      >
        {DAYS.map((days) => {
          const step = first.find((s) => s.days === days);
          return (
            <fieldset key={days}>
              <legend>
                <strong>{t.after(days)}</strong>
              </legend>
              <DiscountFields
                prefix={`${days}-`}
                percent={step?.percent ?? 0}
                months={step?.months ?? 3}
                texts={t.fields}
              />
            </fieldset>
          );
        })}
        <p className="sub">{t.hint}</p>
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button className="btn" aria-disabled={pending !== null}>
            {t.save}
          </button>
        </div>
      </form>
    </section>
  );
}
