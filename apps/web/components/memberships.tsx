'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { imagePath } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import type { ChangePreview, Price, PublicPage, RetentionOffer, Subscription } from '@/lib/types';
import type { Messages } from '@/messages';
import { Badges } from './badges';
import { initials } from './creator-page';
import { Dialog } from './dialog';
import { useLocale, useMessages } from './i18n';
import { Icon } from './icons';
import { useAction } from './use-action';

const REASONS = [
  'too_expensive',
  'not_enough_content',
  'not_using',
  'temporary',
  'technical',
  'other',
] as const;
type Texts = Messages['memberships'];
type Task = 'change' | 'pause' | 'cancel';
type Formats = { date: (iso: string | null) => string; price: (price: Price) => string };
/** Angebot im Kündigungsablauf samt dem, was es kostet. */
type Offer = RetentionOffer & { kind: NonNullable<RetentionOffer['kind']>; tier: string; cost: string };

const amount = (price: Price) => formatPrice(price.amount_minor, price.currency);
const reduced = (price: Price, percent: number): Price => ({
  ...price,
  amount_minor: price.amount_minor - Math.round((price.amount_minor * percent) / 100),
});

/** Schickt eine Änderung genau einmal, auch wenn die Antwort verloren geht und der Browser nochmals fragt. */
const useSend = (id: string) => {
  const key = useRef<string | null>(null);
  return async (action: string, body?: object) => {
    key.current ??= crypto.randomUUID();
    const result = await api<Subscription>('POST', `/subscriptions/${id}/${action}`, body, {
      'idempotency-key': key.current,
    });
    key.current = null;
    return result;
  };
};

/** Fehler der gespeicherten Zahlungsart: Hier gibt es, anders als in der Kasse, keine andere zur Wahl. */
function useMembershipAction(t: Texts) {
  const action = useAction();
  return {
    ...action,
    run: (name: string, work: () => Promise<unknown>) =>
      action.run(name, async () => {
        try {
          await work();
        } catch (err) {
          if (!(err instanceof ApiError) || err.code !== 'saved_method_failed') throw err;
          // Erst nach dem Aufräumen von run, sonst wäre der Text gleich wieder weg.
          queueMicrotask(() => action.setError(t.methodFailed));
        }
      }),
  };
}

export function Memberships({
  items,
  timeZone,
  now,
}: {
  items: Subscription[];
  timeZone: string;
  now: number;
}) {
  const t = useMessages().memberships;
  const locale = useLocale() === 'de' ? 'de-CH' : 'en-GB';
  const router = useRouter();
  const [open, setOpen] = useState<{ task: Task; item: Subscription; price?: string } | null>(null);
  const [toast, setToast] = useState('');
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(timer);
  }, [toast]);
  const formats: Formats = {
    date: (iso) =>
      iso ? new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone }).format(new Date(iso)) : '',
    price: (price) => `${formatPrice(price.amount_minor, price.currency)} ${t.per[price.billing_interval]}`,
  };
  const done = (text: string) => {
    setOpen(null);
    setToast(text);
    router.refresh();
    // Die Schaltfläche, die den Dialog öffnete, gibt es danach meist nicht mehr.
    requestAnimationFrame(() => title.current?.focus());
  };
  const running = items.filter((item) => item.status !== 'canceled');
  const past = items.filter((item) => item.status === 'canceled');

  return (
    <>
      {items.length === 0 && (
        <div className="blank">
          <Icon name="card" size={26} />
          <span>
            <strong>{t.empty}</strong>
            <small>{t.emptyText}</small>
          </span>
        </div>
      )}
      <div className="memberships" ref={title} tabIndex={-1}>
        {running.map((item) => (
          <Card
            key={item.id}
            item={item}
            now={now}
            formats={formats}
            onTask={(task, price) => setOpen({ task, item, price })}
            onDone={done}
          />
        ))}
      </div>
      {past.length > 0 && (
        <section className="group" aria-labelledby="frueher">
          <h2 id="frueher">{t.past}</h2>
          <ul className="panel payments">
            {past.map((item) => (
              <li key={item.id}>
                <span>
                  <strong>{item.creator.name}</strong>
                  <small>{item.tier.name}</small>
                </span>
                <span className="tag calm">{t.ended}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {open?.task === 'change' && (
        <ChangeDialog
          item={open.item}
          first={open.price}
          formats={formats}
          onClose={() => setOpen(null)}
          onDone={done}
        />
      )}
      {open?.task === 'pause' && <PauseDialog item={open.item} onClose={() => setOpen(null)} onDone={done} />}
      {open?.task === 'cancel' && (
        <CancelDialog item={open.item} formats={formats} onClose={() => setOpen(null)} onDone={done} />
      )}
      <div className="toast" role="status">
        {toast}
      </div>
    </>
  );
}

function Card({
  item,
  now,
  formats: { date, price },
  onTask,
  onDone,
}: {
  item: Subscription;
  now: number;
  formats: Formats;
  onTask: (task: Task, price?: string) => void;
  onDone: (text: string) => void;
}) {
  const { memberships: t, trial } = useMessages();
  const { run, pending, error } = useMembershipAction(t);
  const send = useSend(item.id);
  const { creator, tier, status } = item;
  const act = (action: string, text: string, body?: object) =>
    run(action, async () => {
      await send(action, body);
      onDone(text);
    });
  const button = (label: string, onClick: () => void) => (
    <button
      key={label}
      type="button"
      className="btn small"
      aria-label={t.of(label, creator.name)}
      aria-disabled={pending !== null}
      onClick={onClick}
    >
      {label}
    </button>
  );
  const late = status === 'past_due';
  const state = item.cancel_at_period_end
    ? t.ends(date(item.current_period_end))
    : status === 'paused'
      ? t.paused(date(item.resumes_at))
      : late
        ? item.grace_ends_at && Date.parse(item.grace_ends_at) > now
          ? t.open(date(item.grace_ends_at))
          : t.openEnded
        : item.trial_ends_at
          ? trial.running(date(item.trial_ends_at))
          : t.next(date(item.current_period_end));
  const cancel = button(t.actions.cancel, () => onTask('cancel'));

  return (
    <article className="panel membership" aria-label={creator.name}>
      <div className="person">
        <span className="face" aria-hidden="true">
          {creator.avatar ? <img src={imagePath(creator.avatar)} alt="" /> : initials(creator.name)}
        </span>
        <span>
          <strong>{creator.name}</strong>
          <small>
            {tier.name}, {price(item.price)}
          </small>
          <Badges list={item.badges} />
        </span>
      </div>
      <p className={late ? 'err' : 'sub'}>
        <span>{state}</span>
        {item.discount && !item.cancel_at_period_end && (
          <span>
            {t.discounted(
              item.discount.percent_off,
              date(item.discount.ends_at),
              price(reduced(item.price, item.discount.percent_off)),
            )}
          </span>
        )}
        {item.pending_price && !item.cancel_at_period_end && (
          <span>
            {t.switching(
              date(item.current_period_end),
              `${item.pending_tier_name}, ${price(item.pending_price)}`,
            )}
          </span>
        )}
      </p>
      {item.annual_offer && (
        <div className="note between">
          <span>
            {t.annual(formatPrice(item.annual_offer.saving.amount_minor, item.annual_offer.saving.currency))}
          </span>
          {button(t.annualShow, () => onTask('change', item.annual_offer!.price_id))}
        </div>
      )}
      <div className="actions start">
        {item.cancel_at_period_end
          ? button(t.actions.keep, () => act('resume', t.toast.resumed))
          : status === 'paused'
            ? [button(t.actions.resume, () => act('resume', t.toast.resumed)), cancel]
            : late
              ? [button(t.actions.retry, () => act('retry-payment', t.toast.retried)), cancel]
              : [
                  item.pending_price
                    ? button(t.actions.undo, () =>
                        act('change', t.toast.resumed, { tier_id: tier.id, price_id: item.price.id }),
                      )
                    : button(t.actions.change, () => onTask('change')),
                  button(t.actions.pause, () => onTask('pause')),
                  cancel,
                ]}
        {!item.cancel_at_period_end && (
          <Link
            className={`btn small${late ? ' primary' : ''}`}
            href={`/konto/zahlungsarten?waehrung=${item.price.currency}`}
            aria-label={t.of(t.actions.method, creator.name)}
          >
            {t.actions.method}
          </Link>
        )}
      </div>
      <p className="err" role="alert">
        {error}
      </p>
    </article>
  );
}

interface TaskProps {
  item: Subscription;
  onClose: () => void;
  onDone: (text: string) => void;
}

/** Stufen und Zahlweisen in der Währung der Mitgliedschaft. Was es kostet und ab wann, sagt die API. */
function ChangeDialog({
  item,
  first,
  formats: { date, price },
  onClose,
  onDone,
}: TaskProps & {
  formats: Formats;
  /** Dieser Preis ist schon gewählt. */
  first?: string;
}) {
  const t = useMessages().memberships;
  const name = useId();
  const { run, pending, error } = useMembershipAction(t);
  const send = useSend(item.id);
  const [options, setOptions] = useState<{ tier: string; title: string; price: Price }[] | null>(null);
  const [chosen, setChosen] = useState<{ tier_id: string; price_id: string } | null>(null);
  const [preview, setPreview] = useState<ChangePreview | null>(null);
  const ask = async (next: NonNullable<typeof chosen>) => {
    setChosen(next);
    setPreview(null);
    setPreview(await api<ChangePreview>('POST', `/subscriptions/${item.id}/change-preview`, next));
  };
  const load = useRef(() =>
    run('load', async () => {
      const page = await api<PublicPage>('GET', `/creators/${item.creator.handle}`);
      const found = page.tiers.flatMap((tier) =>
        tier.prices
          .filter((p) => p.currency === item.price.currency && p.id !== item.price.id)
          .map((p) => ({ tier: tier.id, title: tier.name, price: p })),
      );
      setOptions(found);
      const wanted = found.find((o) => o.price.id === first);
      if (wanted) await ask({ tier_id: wanted.tier, price_id: wanted.price.id! });
    }),
  );
  useEffect(() => void load.current(), []);

  const choose = (next: NonNullable<typeof chosen>) => {
    if (pending) return;
    void run('preview', () => ask(next));
  };
  const next = options?.find((o) => o.price.id === chosen?.price_id);
  const due = preview && formatPrice(preview.due_now.amount_minor, preview.due_now.currency);
  const now = Boolean(preview?.due_now.amount_minor);

  return (
    <Dialog title={t.changeTitle} onClose={onClose}>
      {!options && !error && <p role="status">{t.loading}</p>}
      {options?.length === 0 && <p>{t.changeEmpty}</p>}
      {options && options.length > 0 && (
        <fieldset>
          <legend className="sub">
            {t.current}: {item.tier.name}, {price(item.price)}
          </legend>
          <div className="radios">
            {options.map((option) => (
              <label key={option.price.id}>
                <input
                  type="radio"
                  name={name}
                  checked={chosen?.price_id === option.price.id}
                  onChange={() => choose({ tier_id: option.tier, price_id: option.price.id! })}
                />
                <span className="grow">{option.title}</span>
                <span>{price(option.price)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <p role="status">
        {preview &&
          next &&
          (now
            ? t.dueNow(due!, price(next.price))
            : t.dueLater(date(preview.effective_at), price(next.price)))}
      </p>
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>
          {t.close}
        </button>
        {preview && chosen && (
          <button
            type="button"
            className="btn primary"
            aria-disabled={pending !== null}
            onClick={() =>
              run('change', async () => {
                await send('change', chosen);
                onDone(now ? t.toast.changed : t.toast.scheduled);
              })
            }
          >
            {now ? t.payAndChange(due!) : t.changeLater}
          </button>
        )}
      </div>
    </Dialog>
  );
}

function PauseDialog({ item, onClose, onDone }: TaskProps) {
  const t = useMessages().memberships;
  const name = useId();
  const { run, pending, error } = useMembershipAction(t);
  const send = useSend(item.id);
  const [months, setMonths] = useState(1);
  return (
    <Dialog title={t.pauseTitle} onClose={onClose}>
      <p>{t.pauseText}</p>
      <fieldset>
        <legend className="sub">{t.duration}</legend>
        <div className="radios">
          {[1, 2, 3].map((n) => (
            <label key={n}>
              <input type="radio" name={name} checked={months === n} onChange={() => setMonths(n)} />
              {t.months(n)}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>
          {t.close}
        </button>
        <button
          type="button"
          className="btn primary"
          aria-disabled={pending !== null}
          onClick={() =>
            run('pause', async () => {
              await send('pause', { months });
              onDone(t.toast.paused);
            })
          }
        >
          {t.actions.pause}
        </button>
      </div>
    </Dialog>
  );
}

/** Kündigen geht in zwei Klicks (F-5). Wer einen Grund nennt, sieht dazu einmal ein passendes Angebot (B-2). */
function CancelDialog({ item, formats: { date, price }, onClose, onDone }: TaskProps & { formats: Formats }) {
  const t = useMessages().memberships;
  const id = useId();
  const { run, pending, error } = useMembershipAction(t);
  const send = useSend(item.id);
  const [reason, setReason] = useState<(typeof REASONS)[number] | null>(null);
  const [comment, setComment] = useState('');
  const [offer, setOffer] = useState<Offer | null>(null);
  const heading = useRef<HTMLParagraphElement>(null);

  /** Was das Angebot kostet, sagt bei einem Wechsel die API. Fehlt die Antwort, gibt es kein Angebot. */
  const priced = async (answer: RetentionOffer): Promise<Offer | null> => {
    const { kind, tier_id, price_id, percent_off, duration_months } = answer;
    if (!kind) return null;
    if (kind === 'pause') return { ...answer, kind, tier: '', cost: '' };
    if (kind === 'discount') {
      const cost = [
        t.discountText(item.creator.name, percent_off!, duration_months!),
        t.discountDue(
          date(item.current_period_end),
          amount(reduced(item.price, percent_off!)),
          amount(item.price),
        ),
      ].join(' ');
      return { ...answer, kind, tier: '', cost };
    }
    try {
      const [page, preview] = await Promise.all([
        api<PublicPage>('GET', `/creators/${item.creator.handle}`),
        api<ChangePreview>('POST', `/subscriptions/${item.id}/change-preview`, { tier_id, price_id }),
      ]);
      const tier = page.tiers.find((x) => x.id === tier_id)!;
      const next = price(tier.prices.find((p) => p.id === price_id)!);
      const { due_now, effective_at } = preview;
      const cost = due_now.amount_minor
        ? t.dueNow(formatPrice(due_now.amount_minor, due_now.currency), next)
        : t.dueLater(date(effective_at), next);
      return { ...answer, kind, tier: tier.name, cost };
    } catch {
      return null;
    }
  };

  const cancel = () =>
    run('cancel', async () => {
      let feedback_id = offer?.feedback_id;
      if (reason && !offer) {
        const answer = await api<RetentionOffer>('POST', `/subscriptions/${item.id}/cancel-reason`, {
          reason,
          ...(comment.trim() && { comment: comment.trim() }),
        });
        feedback_id = answer.feedback_id;
        const next = await priced(answer);
        if (next) {
          setOffer(next);
          requestAnimationFrame(() => heading.current?.focus());
          return;
        }
      }
      await send('cancel', { ...(feedback_id && { feedback_id }) });
      onDone(t.toast.canceled);
    });

  if (offer) {
    const [title, text] = t.offer[offer.kind];
    return (
      <Dialog key="angebot" title={title!} onClose={onClose}>
        <p ref={heading} tabIndex={-1}>
          {[text, offer.cost].filter(Boolean).join(' ')}
        </p>
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" className="btn" aria-disabled={pending !== null} onClick={cancel}>
            {t.cancelAnyway}
          </button>
          <button
            type="button"
            className="btn primary"
            aria-disabled={pending !== null}
            onClick={() =>
              run('accept', async () => {
                await send('accept-offer', { feedback_id: offer.feedback_id });
                onDone(
                  {
                    pause: t.toast.paused,
                    lower_tier: t.toast.scheduled,
                    annual: t.toast.changed,
                    discount: t.toast.discount,
                  }[offer.kind],
                );
              })
            }
          >
            {offer.kind === 'lower_tier' ? t.accept.lower_tier(offer.tier) : t.accept[offer.kind]}
          </button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog key="grund" title={t.cancelTitle} onClose={onClose}>
      <p>{item.status === 'past_due' ? t.cancelNow : t.cancelText(date(item.current_period_end))}</p>
      <fieldset>
        <legend className="sub">{t.reason}</legend>
        <div className="radios">
          {REASONS.map((value) => (
            <label key={value}>
              <input type="radio" name={id} checked={reason === value} onChange={() => setReason(value)} />
              {t.reasons[value]}
            </label>
          ))}
        </div>
      </fieldset>
      {(reason === 'other' || reason === 'technical') && (
        <div className="field">
          <label htmlFor={`${id}-text`}>{t.comment}</label>
          <textarea
            id={`${id}-text`}
            rows={3}
            maxLength={1000}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
        </div>
      )}
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>
          {t.close}
        </button>
        <button type="button" className="btn danger" aria-disabled={pending !== null} onClick={cancel}>
          {t.actions.cancel}
        </button>
      </div>
    </Dialog>
  );
}
