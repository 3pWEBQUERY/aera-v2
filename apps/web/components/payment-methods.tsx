'use client';
import { loadStripe } from '@stripe/stripe-js/pure';
import type { Stripe, StripeElements } from '@stripe/stripe-js';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { Page, PaymentMethod } from '@/lib/types';
import { appearance } from './checkout/appearance';
import { useMethodName } from './checkout/method-name';
import { Dialog } from './dialog';
import { useLocale, useMessages } from './i18n';
import { Icon } from './icons';
import { useAction } from './use-action';

const CARD_LOGOS = new Set(['amex', 'diners', 'discover', 'jcb', 'mastercard', 'unionpay', 'visa']);
const CURRENCIES = ['CHF', 'EUR', 'USD'] as const;
type Currency = (typeof CURRENCIES)[number];
type Type = PaymentMethod['type'];
const TYPES: Record<Currency, Type[]> = {
  CHF: ['card', 'twint'],
  EUR: ['card', 'sepa_debit'],
  USD: ['card'],
};
/** Bekannte Zahlungsarten, bevor eine Bank oder TWINT weiterleitet. */
const KNOWN = 'payment-methods';

const list = async () => (await api<Page<PaymentMethod>>('GET', '/me/payment-methods')).items;

/** Die neue Zahlungsart meldet Stripe an den Server, meist in ein, zwei Sekunden. */
async function waitForNew(known: string[]) {
  for (let tries = 0; tries < 20; tries++) {
    if ((await list()).some(({ id }) => !known.includes(id))) return true;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return false;
}

/** Zahlungsarten im Konto (F-3, B-1). Mit «?waehrung=CHF» öffnet sich gleich das Hinzufügen. */
export function PaymentMethods({
  methods,
  stripeKey,
  open,
  onDone,
}: {
  methods: PaymentMethod[];
  stripeKey: string | null;
  open: boolean;
  onDone: (text: string) => void;
}) {
  const t = useMessages().paymentMethods;
  const router = useRouter();
  const nameOf = useMethodName();
  const { run, pending, error, setError } = useAction();
  const [adding, setAdding] = useState<Currency | null>(null);
  const [removing, setRemoving] = useState<PaymentMethod | null>(null);
  const [waiting, setWaiting] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const name = (method: PaymentMethod) =>
    [method.wallet && t.wallets[method.wallet], nameOf(method)].filter(Boolean).join(' · ');

  async function finish(known: string[]) {
    setWaiting(true);
    try {
      if (await waitForNew(known)) onDone(t.added);
      else setError(t.late);
    } catch {
      setError(t.late);
    }
    setWaiting(false);
    router.refresh();
  }

  useEffect(() => {
    if (!open) return;
    const query = new URLSearchParams(location.search);
    const result = query.get('redirect_status');
    const currency = CURRENCIES.find((c) => c === query.get('waehrung'));
    if (!result && !currency) return;
    // Beim Neuladen soll sich nichts wiederholen, und das Geheimnis von Stripe gehört nicht in die Adresse.
    history.replaceState(history.state, '', location.pathname);
    if (result === 'succeeded') void finish(JSON.parse(sessionStorage.getItem(KNOWN) ?? '[]') as string[]);
    else if (result) setError(t.failed);
    // Wer schon eine andere Zahlungsart hat, soll sie wählen können.
    else if (stripeKey && methods.filter((m) => m.currency === currency).length < 2) setAdding(currency!);
    // Einmal beim Öffnen des Bereichs.
  }, [open]);

  return (
    <div className="inner payment-methods">
      {methods.length > 0 ? (
        <ul className="payment-list">
          {methods.map((method) => {
            const { exp_month, exp_year, brand } = method;
            // Eine Karte gilt bis zum letzten Tag des Monats.
            const expired =
              exp_month !== null && exp_year !== null && new Date(exp_year, exp_month) <= new Date();
            return (
              <li key={method.id}>
                {method.type === 'card' && brand && CARD_LOGOS.has(brand) ? (
                  <img src={`/payments/${brand}.svg`} width={58} height={38} alt="" />
                ) : (
                  <span className="payment-logo" data-type={method.type} aria-hidden="true">
                    {method.type === 'card' ? (
                      <Icon name="card" size={27} />
                    ) : method.type === 'twint' ? (
                      'TWINT'
                    ) : (
                      'SEPA'
                    )}
                  </span>
                )}
                <span className="payment-name">
                  <strong>
                    {name(method)}{' '}
                    {expired ? (
                      <span className="tag warn">{t.expired}</span>
                    ) : (
                      method.is_default && (
                        <span className="tag">
                          <Icon name="ok" size={13} />
                          {t.current}
                        </span>
                      )
                    )}
                  </strong>
                  <small>
                    {[method.currency, exp_month && exp_year && t.expires(exp_month, exp_year)]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                <span className="actions">
                  {!method.is_default && !expired && (
                    <button
                      type="button"
                      className="btn small"
                      aria-label={t.useLabel(name(method))}
                      aria-disabled={pending !== null}
                      onClick={() =>
                        run('use', async () => {
                          try {
                            await api(
                              'PATCH',
                              `/me/payment-methods/${method.id}`,
                              { is_default: true },
                              { 'idempotency-key': crypto.randomUUID() },
                            );
                            onDone(t.used(method.currency));
                          } finally {
                            router.refresh();
                          }
                        })
                      }
                    >
                      {t.use}
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    title={t.remove}
                    aria-label={t.removeLabel(name(method))}
                    onClick={() => {
                      setError('');
                      setRemoving(method);
                    }}
                  >
                    <Icon name="trash" size={18} />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="payment-empty">
          <span className="payment-art" aria-hidden="true">
            <Icon name="card" size={32} />
          </span>
          <p>{t.empty}</p>
        </div>
      )}
      <p className="err" role="alert">
        {!removing && error}
      </p>
      {waiting && <p role="status">{t.saving}</p>}
      {stripeKey ? (
        <div>
          <button
            ref={addButton}
            type="button"
            className="btn primary"
            aria-disabled={waiting}
            onClick={() => {
              if (waiting) return;
              setError('');
              setAdding(CURRENCIES.find((c) => c === methods[0]?.currency) ?? 'CHF');
            }}
          >
            <Icon name="plus" size={17} />
            {t.add}
          </button>
        </div>
      ) : (
        <p className="note">{t.unavailable}</p>
      )}

      <p className="payment-hint">
        <Icon name="lock" size={16} />
        {t.hint}
      </p>

      {adding && (
        <AddMethod
          first={adding}
          stripeKey={stripeKey!}
          onClose={() => setAdding(null)}
          onLeave={() => sessionStorage.setItem(KNOWN, JSON.stringify(methods.map((m) => m.id)))}
          onSaved={() => {
            setAdding(null);
            void finish(methods.map((m) => m.id));
          }}
        />
      )}
      {removing && (
        <Dialog title={t.removeTitle} onClose={() => setRemoving(null)}>
          <p>{t.removeText(name(removing))}</p>
          <p className="err" role="alert">
            {error}
          </p>
          <div className="actions">
            <button type="button" className="btn" autoFocus onClick={() => setRemoving(null)}>
              {t.cancel}
            </button>
            <button
              type="button"
              className="btn danger"
              aria-disabled={pending !== null}
              onClick={() =>
                run('remove', async () => {
                  await api('DELETE', `/me/payment-methods/${removing.id}`);
                  setRemoving(null);
                  router.refresh();
                  onDone(t.removed);
                  addButton.current?.focus();
                })
              }
            >
              {t.remove}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function AddMethod({
  first,
  stripeKey,
  onClose,
  onLeave,
  onSaved,
}: {
  first: Currency;
  stripeKey: string;
  onClose: () => void;
  onLeave: () => void;
  onSaved: () => void;
}) {
  const t = useMessages().paymentMethods;
  const { run, pending, error } = useAction();
  const [currency, setCurrency] = useState(first);
  const [type, setType] = useState<Type>('card');
  const [secret, setSecret] = useState<string | null>(null);
  const types = TYPES[currency];
  return (
    <Dialog title={t.add} onClose={onClose}>
      <p>{t.addText(currency)}</p>
      {secret ? (
        <MethodFields
          stripeKey={stripeKey}
          secret={secret}
          onClose={onClose}
          onLeave={onLeave}
          onSaved={onSaved}
        />
      ) : (
        <>
          <div className="field">
            <label htmlFor="method-currency">{t.currency}</label>
            <select
              id="method-currency"
              value={currency}
              onChange={({ target }) => {
                setCurrency(target.value as Currency);
                setType('card');
              }}
            >
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <fieldset className="stack payment-options">
            <legend>{t.type}</legend>
            {types.map((option) => (
              <label className="check" key={option}>
                <input
                  type="radio"
                  name="method-type"
                  checked={type === option}
                  onChange={() => setType(option)}
                />
                <span>{t.types[option]}</span>
              </label>
            ))}
          </fieldset>
          <p className="err" role="alert">
            {error}
          </p>
          <div className="actions">
            <button type="button" className="btn" onClick={onClose}>
              {t.cancel}
            </button>
            <button
              type="button"
              className="btn primary"
              aria-disabled={pending !== null}
              onClick={() =>
                run('next', async () => {
                  const { client_secret } = await api<{ client_secret: string }>(
                    'POST',
                    '/me/payment-methods',
                    { currency, type },
                    { 'idempotency-key': crypto.randomUUID() },
                  );
                  setSecret(client_secret);
                })
              }
            >
              {t.next}
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}

/** Felder in Rahmen von Stripe. Karten- und Kontodaten erreichen unseren Server nie. */
function MethodFields({
  stripeKey,
  secret,
  onClose,
  onLeave,
  onSaved,
}: {
  stripeKey: string;
  secret: string;
  onClose: () => void;
  onLeave: () => void;
  onSaved: () => void;
}) {
  const t = useMessages().paymentMethods;
  const locale = useLocale();
  const place = useRef<HTMLDivElement>(null);
  const [form, setForm] = useState<{ stripe: Stripe; elements: StripeElements } | null>(null);
  const [complete, setComplete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    let remove = () => {};
    async function load() {
      const stripe = await loadStripe(stripeKey, { locale });
      if (!stripe || !current) return;
      const elements = stripe.elements({ clientSecret: secret, appearance: appearance(place.current!) });
      const element = elements.create('payment', { layout: 'accordion' });
      element.on('change', (event) => current && setComplete(event.complete));
      element.on('ready', () => current && setForm({ stripe, elements }));
      element.on('loaderror', () => current && setError(t.failed));
      element.mount(place.current!);
      remove = () => element.destroy();
    }
    load().catch((err: unknown) => {
      console.error(err);
      if (current) setError(t.failed);
    });
    return () => {
      current = false;
      remove();
    };
  }, [stripeKey, secret, locale, t]);

  async function save() {
    if (!form || !complete || saving) return;
    setSaving(true);
    setError('');
    onLeave();
    try {
      // TWINT und manche Banken leiten weiter; die Rückkehr behandelt die Liste.
      const result = await form.stripe.confirmSetup({
        elements: form.elements,
        confirmParams: { return_url: `${location.origin}/konto/zahlungsarten` },
        redirect: 'if_required',
      });
      if (!result.error) return onSaved();
      setError(result.error.message ?? t.failed);
    } catch (err) {
      console.error(err);
      setError(t.failed);
    }
    setSaving(false);
  }

  return (
    <>
      <div className="pay" ref={place} />
      {!form && !error && <p aria-live="polite">{t.loading}</p>}
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions">
        <button type="button" className="btn" aria-disabled={saving} onClick={() => !saving && onClose()}>
          {t.cancel}
        </button>
        <button
          type="button"
          className="btn primary"
          aria-disabled={!complete || saving}
          onClick={() => void save()}
        >
          {saving ? t.saving : t.save}
        </button>
      </div>
    </>
  );
}
