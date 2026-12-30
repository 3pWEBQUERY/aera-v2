'use client';
import { formatLocale } from '@aera/core/translation';
import { wishFee } from '@aera/core/goals';
import { useEffect, useId, useState } from 'react';
import { GIFT_MESSAGE_MAX, GIFT_MONTHS, GIFT_NAME_MAX, type GiftMonths } from '@aera/core/gifts';
import { usableCredit } from '@aera/core/growth';
import { cleanPromoCode } from '@aera/core/promo';
import { includedVat, vatPercent } from '@aera/core/vat';
import { api, apiAsVisitor, ApiError } from '@/lib/api';
import { formatPrice, parsePrice, priceText } from '@/lib/money';
import { creatorReturn } from '@/lib/paths';
import { checkoutLogin } from './return';
import type { Checkout, CheckoutQuote } from '@/lib/types';
import { inviteToken, promoFromAddress, purchaseSource, referralCode } from '@/lib/visit';
import { errorText } from '@/messages';
import { useLocale, useMessages } from '../i18n';
import { useMethodName } from './method-name';
import { useAction } from '../use-action';
import type { BuyItem } from './context';
import { codeOf, type Shop } from './dialog';
import { PromoField } from './promo-field';

function returnPage(handle: string, item: BuyItem) {
  const tag = document.querySelector<HTMLElement>('[data-fm-book]');
  if (!tag) {
    if (['paid_message', 'message_unlock', 'request', 'booking', 'group_session'].includes(item.kind))
      return {};
    return { creator_return: creatorReturn(handle, new URL(location.href)) };
  }
  const q = new URLSearchParams(location.search);
  return {
    football: {
      slug: tag.dataset.fmBook,
      seat: 'seat' in item ? item.seat : undefined,
      episode: Number(q.get('episode') || tag.dataset.fmEpisode) || undefined,
      stand: q.get('stand') || undefined,
      section: q.get('section') || undefined,
      detail: q.get('detail') || undefined,
    },
  };
}
const TIPS = [300, 500, 1000, 2000];
const CURRENCIES = ['CHF', 'EUR', 'USD'];

/** Erster Schritt: Betrag, Konto und Zustimmungen. */
export function Details({
  shop,
  item: initial,
  onLabel,
  onStart,
  onClose,
}: {
  shop: Shop;
  item: BuyItem;
  onLabel: (label: string) => void;
  onStart: (checkout: Checkout) => void;
  onClose: () => void;
}) {
  const messages = useMessages();
  const methodName = useMethodName();
  const t = messages.checkout;
  const locale = useLocale();
  const id = useId();
  const [item, setItem] = useState(initial);
  const [quote, setQuote] = useState<(CheckoutQuote & { for: BuyItem; asked: string }) | null>(null);
  const [failure, setFailure] = useState('');
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [sender, setSender] = useState('');
  const [recipient, setRecipient] = useState('');
  const [email, setEmail] = useState('');
  const [age, setAge] = useState(false);
  const [waiver, setWaiver] = useState(false);
  const [method, setMethod] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [key, setKey] = useState<string>(() => crypto.randomUUID());
  const { run, pending, error } = useAction();
  const [needsSignIn, setNeedsSignIn] = useState(false);
  /** Code, mit dem die Kasse rechnet, und was im Feld steht. */
  const [promo, setPromo] = useState(promoFromAddress);
  const [promoDraft, setPromoDraft] = useState(promo);
  const [promoReason, setPromoReason] = useState('');

  const { currency } = item;
  const contribution = item.kind === 'wish' ? item : null;
  const [anonymous, setAnonymous] = useState(true);
  const tip = item.kind === 'tip';
  const letter = item.kind === 'paid_message' ? item : null;
  const wish = item.kind === 'request' ? item : null;
  const call = item.kind === 'booking' ? item : null;
  const session = item.kind === 'group_session' ? item : null;
  const meeting = call ?? session;
  const gift = item.kind === 'gift' ? item : null;
  const question = item.kind === 'question' ? item : null;
  /** Hat einen festen Preis, der nicht aus der Liste der Preise kommt. */
  const cart = item.kind === 'cart' ? item : null;
  const priced = cart ?? letter ?? wish ?? meeting ?? gift ?? question;
  const body = {
    creator_id: shop.creator.id,
    currency,
    item: {
      kind: item.kind,
      ...(cart && cart.cart),
      ...(contribution && { amount_minor: contribution.amount_minor }),
      ...('id' in item && { id: item.id }),
      ...('price_id' in item && { price_id: item.price_id }),
      ...(letter && { seal: letter.seal }),
      ...(wish && { answers: wish.answers, partnership: wish.partnership }),
      ...(call && { start: call.start, topic: call.topic }),
      ...(gift && { months: gift.months }),
      ...(question && { blocks: question.blocks, author_name: question.author_name }),
    },
  };

  const waiverText = letter
    ? [t.waiverMessage, t.waiverMessageText]
    : wish
      ? [t.waiverRequest, t.waiverRequestText]
      : meeting
        ? [call ? t.waiverCall : t.waiverSession, t.waiverCallText(meeting.cancel_hours)]
        : question
          ? [t.waiverQuestion, t.waiverQuestionText]
          : [t.waiver, t.waiverText];
  const sells = ['tier', 'post', 'product', 'bundle', 'pass', 'course'].includes(item.kind);
  const promoCode = sells && promo ? { promo_code: promo } : {};
  /** Ohne gültigen Code gilt wieder der normale Preis. */
  const refusePromo = (err: unknown) => {
    const reason = err instanceof ApiError && err.fields.promo_code;
    if (!reason || !promo) return false;
    setPromoReason(reason);
    setPromo('');
    return true;
  };
  const applyPromo = (text: string) => {
    const code = cleanPromoCode(text);
    setPromoReason('');
    setPromoDraft(code);
    setPromo(code);
  };

  useEffect(() => {
    let current = true;
    api<CheckoutQuote>('POST', '/checkout/quote', {
      ...body,
      item: { ...body.item, ...(item.kind === 'tip' && { amount_minor: item.amount_minor ?? TIPS[1] }) },
      age_confirmed: false,
      withdrawal_waiver: false,
      ...inviteToken(),
      ...promoCode,
    })
      .then((next) => {
        if (!current) return;
        // Ein Code ändert nur den Preis; Betrag und Zahlungsart bleiben, wie sie gewählt sind.
        if (quote?.for !== item) {
          setAmount(priceText(next.total.amount_minor + (next.credit?.amount_minor ?? 0)));
          setMethod(next.saved_methods[0]?.id ?? null);
        }
        setQuote({ ...next, for: item, asked: promo });
        onLabel(next.item_label);
      })
      .catch((err: unknown) => {
        if (current && !refusePromo(err)) setFailure(errorText(messages, codeOf(err)));
      });
    return () => {
      current = false;
    };
    // Nur eine andere Währung oder Zahlweise und ein Rabattcode ändern das Angebot.
  }, [item, promo]);

  if (failure) {
    return (
      <>
        <p role="alert">{failure}</p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {t.close}
          </button>
        </div>
      </>
    );
  }
  if (!quote) return <p aria-live="polite">{t.loading}</p>;

  const { prices, buyer, saved_methods } = quote;
  const redeeming = Boolean(quote.gift_code_id);
  const signForGift = redeeming && !buyer;
  const refreshing = quote.asked !== promo || quote.for !== item;

  const price = prices.find(
    (p) => p.currency === currency && (!('price_id' in item) || p.id === item.price_id),
  );
  const interval =
    price?.billing_interval === 'year' ? 'year' : price?.billing_interval === 'month' ? 'month' : null;
  const { trial } = quote;
  const free = tip || price?.model === 'pay_what_you_want';
  const chosen = free ? parsePrice(amount) : null;
  const credit = free
    ? usableCredit(chosen ?? 0, quote.credit_balance?.amount_minor ?? 0)
    : (quote.credit?.amount_minor ?? 0);
  const total = free ? chosen && chosen - credit : quote.total.amount_minor;
  const currencies = tip
    ? CURRENCIES
    : priced
      ? priced.currencies
      : [...new Set(prices.map((p) => p.currency))];
  const intervals = prices.filter((p) => p.currency === currency && p.billing_interval !== 'once');
  const chooseCurrency = (next: string) => {
    if (item.kind !== 'tier') return setItem({ ...item, currency: next });
    const same = prices.filter((p) => p.currency === next);
    const match = same.find((p) => p.billing_interval === price?.billing_interval) ?? same[0];
    if (match?.id) setItem({ ...item, currency: next, price_id: match.id });
  };
  const discountable = sells && price?.model === 'fixed';
  const start = () =>
    run('start', async () => {
      setFields({});
      setNeedsSignIn(false);
      try {
        const checkout = await apiAsVisitor<Checkout>(
          '/checkout',
          {
            ...body,
            ...returnPage(shop.creator.handle, item),
            item: {
              ...body.item,
              ...(cart && { expected: quote.total.amount_minor }),
              ...(free && { amount_minor: chosen ?? undefined }),
              ...(contribution && { anonymous }),
              ...((tip || gift || contribution) && message.trim() && { message: message.trim() }),
              ...(gift && sender.trim() && { sender_name: sender.trim() }),
              ...(gift && recipient.trim() && { recipient_email: recipient.trim() }),
            },
            ...(!buyer && { email: email.trim() }),
            ...(method && { payment_method_id: method }),
            age_confirmed: buyer?.age_confirmed || age,
            withdrawal_waiver: waiver,
            ...purchaseSource(),
            ...('offer_test_id' in item && { offer_test_id: item.offer_test_id }),
            ...inviteToken(),
            ...referralCode(),
            ...promoCode,
            ...(quote.gift_code_id && { gift_code_id: quote.gift_code_id }),
          },
          { 'idempotency-key': key },
        );
        setKey(crypto.randomUUID());
        onStart(checkout);
      } catch (err) {
        // Ohne Antwort zählt der nächste Versuch als derselbe Kauf, sonst als neuer.
        if (err instanceof ApiError && err.code !== 'offline') setKey(crypto.randomUUID());
        if (err instanceof ApiError && err.code === 'sign_in_first') setNeedsSignIn(true);
        if (refusePromo(err)) return;
        if (err instanceof ApiError && Object.keys(err.fields).length) setFields(err.fields);
        throw err;
      }
    });
  const invalid = (...names: string[]) =>
    names.some((name) => Object.keys(fields).some((field) => field.endsWith(name))) || undefined;

  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (refreshing || signForGift) return;
        // Ein getippter, noch nicht eingelöster Code soll niemandem entgehen.
        if (discountable && cleanPromoCode(promoDraft) !== promo) return applyPromo(promoDraft);
        void start();
      }}
    >
      {cart && quote.delivery && (
        <section className="shop-box">
          {quote.delivery.lines.map((l, i) => (
            <div key={i} className="shop-row">
              <span>
                {l.qty} × {l.name} {l.label}
              </span>
              <strong>{formatPrice(l.amount, currency)}</strong>
            </div>
          ))}
          <div className="shop-row">
            <span>{quote.delivery.method}</span>
            <strong>{formatPrice(quote.delivery.postage, currency)}</strong>
          </div>
          <small>
            {[
              cart.cart.address.name,
              cart.cart.address.street,
              cart.cart.address.zip + ' ' + cart.cart.address.city,
              cart.cart.address.country,
            ].join(', ')}
          </small>
        </section>
      )}
      {intervals.length > 1 && (
        <div className="segments" role="group" aria-label={t.interval}>
          {intervals.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={option.id === price?.id}
              onClick={() => item.kind === 'tier' && option.id && setItem({ ...item, price_id: option.id })}
            >
              {option.billing_interval === 'year' ? t.year : t.month}
            </button>
          ))}
        </div>
      )}
      {currencies.length > 1 && (
        <div className="segments" role="group" aria-label={t.currency}>
          {currencies.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={option === currency}
              onClick={() => chooseCurrency(option)}
            >
              {option}
            </button>
          ))}
        </div>
      )}
      {free && (
        <div className="field">
          <label htmlFor={`${id}-amount`}>
            {t.amount} ({currency})
          </label>
          {tip && (
            <div className="choices">
              {TIPS.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={chosen === value}
                  onClick={() => setAmount(priceText(value))}
                >
                  {formatPrice(value, currency)}
                </button>
              ))}
            </div>
          )}
          <input
            id={`${id}-amount`}
            inputMode="decimal"
            autoComplete="off"
            required
            value={amount}
            aria-invalid={invalid('amount_minor')}
            aria-describedby={price ? `${id}-least` : undefined}
            onChange={({ target }) => setAmount(target.value)}
          />
          {price && (
            <small id={`${id}-least`}>{t.amountHint(formatPrice(price.amount_minor, currency))}</small>
          )}
        </div>
      )}
      {contribution && (
        <>
          <strong>{messages.wishes.test}</strong>
          <div className="between">
            {messages.wishes.amount}
            <b>{formatPrice(contribution.amount_minor, currency)}</b>
          </div>
          <div className="between">
            {messages.wishes.fee}
            <b>{formatPrice(wishFee(contribution.amount_minor), currency)}</b>
          </div>
          <small>{messages.wishes.info}</small>
          <label className="check">
            <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />
            {messages.wishes.anonymous}
          </label>
        </>
      )}
      {(tip || contribution) && (
        <div className="field">
          <label htmlFor={`${id}-message`}>{t.message}</label>
          <textarea
            id={`${id}-message`}
            rows={2}
            maxLength={300}
            value={message}
            aria-describedby={tip ? `${id}-message-hint` : undefined}
            onChange={({ target }) => setMessage(target.value)}
          />
          {tip && <small id={`${id}-message-hint`}>{t.messageHint}</small>}
        </div>
      )}
      {gift && (
        <>
          {gift.months && (
            <div className="field">
              <label htmlFor={`${id}-months`}>{messages.gifts.months}</label>
              <select
                id={`${id}-months`}
                value={gift.months}
                onChange={({ target }) => setItem({ ...gift, months: Number(target.value) as GiftMonths })}
              >
                {GIFT_MONTHS.map((months) => (
                  <option key={months} value={months}>
                    {messages.gifts.month(months)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="field">
            <label htmlFor={`${id}-sender`}>{messages.gifts.sender}</label>
            <input
              id={`${id}-sender`}
              maxLength={GIFT_NAME_MAX}
              value={sender}
              aria-describedby={`${id}-sender-hint`}
              onChange={({ target }) => setSender(target.value)}
            />
            <small id={`${id}-sender-hint`}>{messages.gifts.senderHint}</small>
          </div>
          <div className="field">
            <label htmlFor={`${id}-recipient`}>{messages.gifts.recipient}</label>
            <input
              id={`${id}-recipient`}
              type="email"
              autoComplete="off"
              value={recipient}
              aria-invalid={invalid('recipient_email')}
              aria-describedby={`${id}-recipient-hint`}
              onChange={({ target }) => setRecipient(target.value)}
            />
            <small id={`${id}-recipient-hint`}>{messages.gifts.recipientHint}</small>
          </div>
          <div className="field">
            <label htmlFor={`${id}-words`}>{messages.gifts.message}</label>
            <textarea
              id={`${id}-words`}
              rows={2}
              maxLength={GIFT_MESSAGE_MAX}
              value={message}
              onChange={({ target }) => setMessage(target.value)}
            />
          </div>
        </>
      )}
      {letter && <p>{t.deadline(shop.creator.name, letter.days)}</p>}
      {question && <p>{t.answerUntil(shop.creator.name, question.until)}</p>}
      {wish && <p>{t.delivery(shop.creator.name, wish.days)}</p>}
      {meeting && (
        <p>
          <strong>{meeting.when}</strong>
          <br />
          {messages.calls.fan.promise(shop.creator.name)}
        </p>
      )}
      {signForGift ? (
        <p className="notice">{messages.promos.signGift}</p>
      ) : buyer ? (
        <p className="sub">{t.buyer(buyer.email)}</p>
      ) : (
        <div className="field">
          <label htmlFor={`${id}-email`}>{gift ? messages.gifts.email : t.email}</label>
          <input
            id={`${id}-email`}
            type="email"
            autoComplete="email"
            required
            value={email}
            aria-invalid={invalid('email')}
            aria-describedby={`${id}-email-hint`}
            onChange={({ target }) => setEmail(target.value)}
          />
          <small id={`${id}-email-hint`}>{gift ? messages.gifts.emailHint : t.emailHint}</small>
        </div>
      )}
      {saved_methods.length > 0 && (
        <fieldset className="field">
          <legend>{t.method}</legend>
          {[...saved_methods, null].map((saved) => (
            <label className="check" key={saved?.id ?? 'other'}>
              <input
                type="radio"
                name={`${id}-method`}
                checked={method === (saved?.id ?? null)}
                onChange={() => setMethod(saved?.id ?? null)}
              />
              <span>{saved ? methodName(saved) : t.otherMethod}</span>
            </label>
          ))}
        </fieldset>
      )}
      {!signForGift && !buyer?.age_confirmed && (
        <label className="check">
          <input
            type="checkbox"
            required
            checked={age}
            aria-invalid={invalid('age_confirmed')}
            onChange={({ target }) => setAge(target.checked)}
          />
          <span>{t.age}</span>
        </label>
      )}
      {!tip && !gift && !contribution && (!cart || cart.cart.lines.some((l) => !l.variant)) && (
        <label className="check">
          <input
            type="checkbox"
            required
            checked={waiver}
            aria-invalid={invalid('withdrawal_waiver')}
            onChange={({ target }) => setWaiver(target.checked)}
          />
          <span>
            <strong>{cart ? t.downloadNow : waiverText[0]}</strong>
            <small>{waiverText[1]}</small>
          </span>
        </label>
      )}
      {discountable && (
        <PromoField
          quote={quote}
          interval={interval}
          draft={promoDraft}
          asked={promo}
          reason={promoReason}
          onDraft={(code) => {
            setPromoDraft(code);
            setPromoReason('');
          }}
          onApply={applyPromo}
        />
      )}
      {quote.sale && quote.discount && (
        <p className="ok-line">
          {interval === 'year'
            ? messages.promoField.year(quote.sale.name, formatPrice(quote.discount.amount_minor, currency))
            : quote.discount_months
              ? messages.promoField.months(
                  quote.sale.name,
                  formatPrice(quote.discount.amount_minor, currency),
                  quote.discount_months,
                )
              : messages.promoField.once(quote.sale.name, formatPrice(quote.discount.amount_minor, currency))}
        </p>
      )}
      {quote.discount && quote.discount_months && !quote.promo_code && !quote.sale && (
        <p className="ok-line">
          {t.discount(formatPrice(quote.discount.amount_minor, currency), quote.discount_months)}
        </p>
      )}
      {credit > 0 && <p className="ok-line">{t.credit(formatPrice(credit, currency))}</p>}
      <div className="sum">
        <span>{trial ? messages.trial.today : t.total}</span>
        <strong>
          {total === null ? '' : formatPrice(total, currency)}
          {interval && !trial && <small> {t.per[interval]}</small>}
        </strong>
      </div>
      {trial && interval && (
        <p className="ok-line">
          {messages.trial.then[interval](
            new Intl.DateTimeFormat(formatLocale(locale), {
              day: 'numeric',
              month: 'long',
            }).format(new Date(trial.ends_at)),
            formatPrice(trial.then.amount_minor, currency),
          )}
        </p>
      )}
      {credit > 0 && total === 0 && <p className="sub">{t.covered}</p>}
      {total !== null && total > 0 && quote.tax_rate_bps && (
        <p className="sub fine">
          {t.vat(
            vatPercent(quote.tax_rate_bps),
            formatPrice(includedVat(total, quote.tax_rate_bps), currency),
          )}
        </p>
      )}
      <p className="sub fine">
        {gift && `${messages.gifts[gift.months ? 'once' : 'oncePost']} `}
        {quote.access_hours && `${messages.rules.rentFor(messages.rules.hours[quote.access_hours])}. `}
        {interval && `${t.renews[interval]} `}
        {quote.discount &&
          price &&
          interval &&
          `${(interval === 'year' ? messages.promoField.afterYear : t.after)(formatPrice(price.amount_minor, currency))} `}
        {quote.legal_name && `${t.seller(quote.legal_name, quote.legal_address)} `}
        <a href={`${shop.origin}/nutzungsbedingungen`} target="_blank" rel="noopener">
          {t.terms}
        </a>{' '}
        <a href={`${shop.origin}/datenschutz`} target="_blank" rel="noopener">
          {t.privacy}
        </a>
      </p>
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions">
        {(needsSignIn || signForGift) && (
          <a
            className="btn"
            href={`${shop.origin}/anmelden?weiter=${encodeURIComponent(
              checkoutLogin(shop.creator.handle, new URL(location.href), promo),
            )}`}
          >
            {t.signIn}
          </a>
        )}
        {!signForGift && (
          <button className="btn primary" disabled={refreshing} aria-disabled={pending !== null}>
            {redeeming
              ? messages.promos.redeemGift
              : method && trial
                ? messages.trial.start
                : credit > 0 && total === 0
                  ? t.redeem
                  : method && total !== null
                    ? t.pay(formatPrice(total, currency))
                    : t.toPayment}
          </button>
        )}
      </div>
    </form>
  );
}
