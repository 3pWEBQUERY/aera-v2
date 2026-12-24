'use client';
import {
  PROMO_CODE_MAX,
  PROMO_PERCENT_MAX,
  PROMO_PERCENT_MIN,
  promoCode,
  randomPromoCode,
  SALE_NAME_MAX,
  type PromoTarget,
} from '@aera/core/promo';
import { addDays, fromLocal, toLocal } from '@aera/core/time';
import { useId, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import { postDate } from '@/lib/post-time';
import type { Page, PostDraft, PromoCode } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm } from '../area/sheet';
import { Dialog } from '../dialog';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Shell } from './shell';

const MONTHS = [1, 2, 3, 6, 12];
const TONE = { active: '', scheduled: 'plan', ended: 'calm', used_up: 'calm' };

type Kind = 'code' | 'sale';
type Wrong = 'code' | 'name' | 'percent' | 'last' | 'max';

/** Legt einen Code oder eine Aktion an oder ändert Ende und Höchstzahl; der Rest steht nach dem Anlegen fest. */
function Editor({
  promo,
  sale,
  posts,
  onDone,
  onClose,
}: {
  promo?: PromoCode;
  /** Eine Aktion gilt ohne Code für alle. */
  sale: boolean;
  posts: PostDraft[];
  onDone: (promo: PromoCode) => void;
  onClose: () => void;
}) {
  const { area, promos: t } = useMessages();
  const { data } = useArea();
  const zone = data.user.time_zone;
  const id = useId();
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [target, setTarget] = useState('all');
  const codeInput = useRef<HTMLInputElement>(null);
  const [made, setMade] = useState('');
  const { run, pending, error } = useAction();
  const today = toLocal(new Date(), zone).day;
  const groups = {
    tier: data.tiers.map((tier) => ({ id: tier.id, name: tier.name })),
    post: posts
      .filter((post) => post.access.some((rule) => rule.kind === 'purchase'))
      .map((post) => ({ id: post.id, name: post.title })),
    product: data.products.map((product) => ({ id: product.id, name: product.name })),
  };
  const [kind, targetId] = target.split('/') as [PromoTarget, string | undefined];
  const field = (name: Wrong) => ({
    id: `${id}-${name}`,
    name,
    'aria-invalid': wrong === name || undefined,
    'aria-describedby': `${id}-${name}-hint`,
    onChange: () => wrong === name && setWrong(null),
  });
  const note = (name: Wrong, message: string, hint = '') => (
    <p className={wrong === name ? 'err' : 'sub'} id={`${id}-${name}-hint`}>
      {wrong === name ? message : hint}
    </p>
  );
  const fail = (name: Wrong) => {
    setWrong(name);
    document.getElementById(`${id}-${name}`)?.focus();
  };

  const submit = (form: FormData) => {
    const text = (name: string) => String(form.get(name) ?? '').trim();
    const code = promoCode.safeParse(text('code'));
    const percent = Number(text('percent'));
    const [first, last, max] = [text('first'), text('last'), text('max')];
    if (!promo && !sale && !code.success) return fail('code');
    if (!promo && sale && !text('name')) return fail('name');
    if (
      !promo &&
      !(Number.isInteger(percent) && percent >= PROMO_PERCENT_MIN && percent <= PROMO_PERCENT_MAX)
    )
      return fail('percent');
    const start = promo ? toLocal(promo.starts_at, zone).day : first || today;
    if ((sale && !last) || (last && (last < start || last < today))) return fail('last');
    if (max && !(Number.isInteger(Number(max)) && Number(max) >= 1)) return fail('max');
    const limits = {
      ends_at: last ? fromLocal(addDays(last, 1), '00:00', zone).toISOString() : null,
      max_redemptions: max ? Number(max) : null,
    };
    void run('save', async () => {
      try {
        onDone(
          promo
            ? await api<PromoCode>('PATCH', `/promo-codes/${promo.id}`, limits)
            : await api<PromoCode>('POST', '/promo-codes', {
                ...limits,
                ...(sale ? { name: text('name') } : { code: code.data }),
                percent,
                applies_to: kind,
                ...(targetId && { [`${kind}_id`]: targetId }),
                ...((kind === 'all' || kind === 'tier') && { months: Number(text('months')) }),
                ...(first > today && { starts_at: fromLocal(first, '00:00', zone).toISOString() }),
              }),
        );
      } catch (err) {
        if (err instanceof ApiError && err.code === 'promo_code_taken') setWrong('code');
        throw err;
      }
    });
  };

  return (
    <Dialog title={promo ? t.change(label(promo)) : sale ? t.addSale : t.add} onClose={onClose}>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit(new FormData(event.currentTarget));
        }}
      >
        {!promo && (
          <>
            {sale ? (
              <div className="field">
                <label htmlFor={`${id}-name`}>{t.name}</label>
                <input {...field('name')} maxLength={SALE_NAME_MAX} autoComplete="off" />
                {note('name', t.nameWrong, t.nameHint)}
              </div>
            ) : (
              <div className="field">
                <label htmlFor={`${id}-code`}>{t.code}</label>
                <div className="promo-row">
                  <input
                    {...field('code')}
                    ref={codeInput}
                    maxLength={PROMO_CODE_MAX}
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      const code = randomPromoCode();
                      codeInput.current!.value = code;
                      setMade(code);
                      if (wrong === 'code') setWrong(null);
                    }}
                  >
                    {t.generate}
                  </button>
                </div>
                <span className="vh" role="status">
                  {made && t.generated(made)}
                </span>
                {note('code', t.codeWrong, t.codeHint)}
              </div>
            )}
            <div className="field">
              <label htmlFor={`${id}-percent`}>{t.percent}</label>
              <input {...field('percent')} inputMode="numeric" autoComplete="off" />
              {note('percent', t.percentWrong, t.percentHint)}
            </div>
            <div className="field">
              <label htmlFor={`${id}-target`}>{t.target}</label>
              <select id={`${id}-target`} value={target} onChange={(event) => setTarget(event.target.value)}>
                <option value="all">{t.all}</option>
                {(['tier', 'post', 'product'] as const)
                  .filter((key) => groups[key].length)
                  .map((key) => (
                    <option key={key} value={key}>
                      {t.allOf[key]}
                    </option>
                  ))}
                {(['tier', 'post', 'product'] as const)
                  .filter((key) => groups[key].length)
                  .map((key) => (
                    <optgroup key={key} label={t.groups[key]}>
                      {groups[key].map((entry) => (
                        <option key={entry.id} value={`${key}/${entry.id}`}>
                          {entry.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
              </select>
            </div>
            {(kind === 'all' || kind === 'tier') && (
              <div className="field">
                <label htmlFor={`${id}-months`}>{t.months}</label>
                <select id={`${id}-months`} name="months" aria-describedby={`${id}-months-hint`}>
                  {MONTHS.map((n) => (
                    <option key={n} value={n}>
                      {t.month(n)}
                    </option>
                  ))}
                </select>
                <p className="sub" id={`${id}-months-hint`}>
                  {t.monthsHint}
                </p>
              </div>
            )}
          </>
        )}
        <div className="discount-row">
          {!promo && (
            <div className="field">
              <label htmlFor={`${id}-first`}>{t.first}</label>
              <input id={`${id}-first`} name="first" type="date" min={today} />
            </div>
          )}
          <div className="field">
            <label htmlFor={`${id}-last`}>{sale ? t.lastSale : t.last}</label>
            <input
              {...field('last')}
              type="date"
              min={today}
              defaultValue={promo?.ends_at ? toLocal(lastMoment(promo.ends_at), zone).day : ''}
            />
          </div>
        </div>
        {note('last', sale ? t.lastMissing : t.lastWrong)}
        <div className="field">
          <label htmlFor={`${id}-max`}>{sale ? t.maxSale : t.max}</label>
          <input
            {...field('max')}
            inputMode="numeric"
            autoComplete="off"
            defaultValue={promo?.max_redemptions ?? ''}
          />
          {note('max', t.maxWrong, sale ? t.maxSaleHint : t.maxHint)}
        </div>
        {sale && !promo && <p className="sub">{t.saleHint}</p>}
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {area.cancel}
          </button>
          <button className="btn primary" aria-disabled={pending !== null}>
            {promo ? t.save : sale ? t.createSale : t.create}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** Gespeichert ist der Moment, in dem der Code endet, also Mitternacht nach dem letzten Tag. */
const lastMoment = (ends: string) => new Date(Date.parse(ends) - 1);

const label = (promo: PromoCode) => promo.code ?? promo.name ?? '';

/** Rabattcodes und Aktionen mit Einlösungen und Umsatz (E-10). */
export function Promos({ first, posts }: { first: Page<PromoCode>; posts: PostDraft[] }) {
  const { area, promos: t } = useMessages();
  const locale = useLocale();
  const { data, say } = useArea();
  const zone = data.user.time_zone;
  const [promos, setPromos] = useState(first.items);
  const [cursor, setCursor] = useState(first.next_cursor);
  const [editing, setEditing] = useState<PromoCode | Kind | null>(null);
  const [ending, setEnding] = useState<PromoCode | null>(null);
  const { run, pending, error } = useAction();

  const copy = ({ url }: PromoCode) =>
    navigator.clipboard.writeText(url).then(
      () => say(area.copied),
      () => say(area.copyFailed(url)),
    );
  const about = (promo: PromoCode) =>
    [
      ...(promo.code ? [] : [t.sale]),
      t.percentOff(promo.percent),
      promo.target_label ?? (promo.applies_to === 'all' ? t.all : t.allOf[promo.applies_to]),
      ...(promo.status === 'scheduled' ? [t.from(postDate(promo.starts_at, zone, locale))] : []),
      ...(promo.ends_at ? [t.until(postDate(lastMoment(promo.ends_at), zone, locale))] : []),
    ].join(' · ');
  const add = (
    <>
      <button type="button" className="btn" onClick={() => setEditing('code')}>
        <Icon name="plus" size={18} />
        {t.add}
      </button>
      <button type="button" className="btn" onClick={() => setEditing('sale')}>
        <Icon name="plus" size={18} />
        {t.addSale}
      </button>
    </>
  );
  return (
    <Shell view="promos" actions={promos.length ? add : undefined}>
      <section className="panel" aria-label={t.title}>
        {promos.length ? (
          <ul>
            {promos.map((promo) => (
              <li className="post-row short-link code-row" key={promo.id}>
                <span className="post-info">
                  <strong>
                    {label(promo)}{' '}
                    <span className={`tag ${TONE[promo.status]}`}>{t.status[promo.status]}</span>
                  </strong>
                  <small>{about(promo)}</small>
                </span>
                <span className="short-result">
                  <strong>{t.used(promo.redemptions, promo.max_redemptions)}</strong>
                  {promo.revenue.length > 0 && (
                    <small>
                      {promo.revenue.map((sum) => formatPrice(sum.amount_minor, sum.currency)).join(' · ')}
                    </small>
                  )}
                </span>
                {promo.code && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t.copy(promo.code)}
                    onClick={() => void copy(promo)}
                  >
                    <Icon name="copy" size={18} />
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t.change(label(promo))}
                  onClick={() => setEditing(promo)}
                >
                  <Icon name="edit" size={18} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t.archive(label(promo))}
                  onClick={() => setEnding(promo)}
                >
                  <Icon name="archive" size={18} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="nothing">
            <p>{t.none}</p>
            {add}
          </div>
        )}
      </section>
      {cursor && (
        <button
          type="button"
          className="btn small more"
          aria-disabled={pending !== null}
          onClick={() =>
            void run('more', async () => {
              const next = await api<Page<PromoCode>>('GET', `/promo-codes?limit=100&cursor=${cursor}`);
              setPromos([...promos, ...next.items]);
              setCursor(next.next_cursor);
            })
          }
        >
          {t.more}
        </button>
      )}
      <p className="err" role="alert">
        {error}
      </p>
      {promos.some((promo) => promo.code) && <p className="sub">{t.linkHint}</p>}
      {editing && (
        <Editor
          promo={typeof editing === 'string' ? undefined : editing}
          sale={typeof editing === 'string' ? editing === 'sale' : !editing.code}
          posts={posts}
          onClose={() => setEditing(null)}
          onDone={(saved) => {
            setEditing(null);
            if (typeof editing === 'string') {
              setPromos([saved, ...promos]);
              if (saved.code) void copy(saved);
              else say(t.planned);
            } else {
              setPromos(promos.map((promo) => (promo.id === saved.id ? saved : promo)));
              say(t.saved);
            }
          }}
        />
      )}
      {ending && (
        <Confirm
          title={t.archiveTitle(label(ending))}
          text={ending.code ? t.archiveText : t.archiveSaleText}
          action={t.archiveAction}
          pending={pending !== null}
          onClose={() => setEnding(null)}
          onConfirm={() =>
            void run('archive', async () => {
              try {
                await api('DELETE', `/promo-codes/${ending.id}`);
                setPromos(promos.filter((promo) => promo.id !== ending.id));
                say(ending.code ? t.archived : t.archivedSale);
              } finally {
                setEnding(null);
              }
            })
          }
        />
      )}
    </Shell>
  );
}
