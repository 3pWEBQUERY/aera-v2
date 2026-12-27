'use client';
import {
  PROMO_CODE_MAX,
  PROMO_KINDS,
  PROMO_PERCENT_MAX,
  PROMO_PERCENT_MIN,
  promoCode,
  randomPromoCode,
  SALE_NAME_MAX,
  type PromoTarget,
} from '@aera/core/promo';
import { passLabel } from '@aera/core/passes';
import { addDays, fromLocal, toLocal } from '@aera/core/time';
import { useId, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import { postDate } from '@/lib/post-time';
import type { Page, PromoGroups, PromoCode } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm, FormSheet } from '../area/sheet';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Shell } from './shell';

const MONTHS = [1, 2, 3, 6, 12];
const TONE = { active: '', scheduled: 'plan', ended: 'calm', used_up: 'calm' };

type Kind = 'code' | 'sale' | 'gift';
type Wrong = 'code' | 'name' | 'percent' | 'last' | 'max' | 'target';

/** Legt einen Code oder eine Aktion an oder ändert Ende und Höchstzahl; der Rest steht nach dem Anlegen fest. */
function Editor({
  promo,
  sale,
  targets,
  gift,
  onDone,
  onClose,
}: {
  promo?: PromoCode;
  /** Eine Aktion gilt ohne Code für alle. */
  sale: boolean;
  targets: PromoGroups;
  gift: boolean;
  onDone: (promo: PromoCode) => void;
  onClose: () => void;
}) {
  const t = useMessages().promos;
  const { data } = useArea();
  const zone = data.user.time_zone;
  const id = useId();
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const locale = useLocale();
  const [target, setTarget] = useState(gift ? '' : 'all');
  const codeInput = useRef<HTMLInputElement>(null);
  const [made, setMade] = useState('');
  const { run, pending, error } = useAction();
  const today = toLocal(new Date(), zone).day;
  const groups = {
    ...targets,
    pass: targets.pass.map(({ id, hours }) => ({ id, name: passLabel(locale, hours) })),
  };
  const available = PROMO_KINDS.filter((key) => (!gift || key !== 'tier') && groups[key].length);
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
    const percent = gift ? 100 : Number(text('percent'));
    if (gift && !promo && !targetId) return fail('target');
    const [first, last, max] = [text('first'), text('last'), text('max')];
    if (!promo && !sale && !code.success) return fail('code');
    if (!promo && sale && !text('name')) return fail('name');
    if (
      !promo &&
      !gift &&
      !(Number.isInteger(percent) && percent >= PROMO_PERCENT_MIN && percent <= PROMO_PERCENT_MAX)
    )
      return fail('percent');
    const start = promo ? toLocal(promo.starts_at, zone).day : first || today;
    if ((sale && !last) || (last && (last < start || last < today))) return fail('last');
    if ((max || gift) && !(Number.isInteger(Number(max)) && Number(max) >= 1 && Number(max) <= 1_000_000))
      return fail('max');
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
    <FormSheet
      title={promo ? t.change(label(promo)) : sale ? t.addSale : gift ? t.gift : t.add}
      action={promo ? t.save : sale ? t.createSale : t.create}
      changed={made !== ''}
      pending={pending !== null}
      error={error}
      onClose={onClose}
      onSubmit={submit}
    >
      {gift && (
        <div className="notice">
          <strong>{t.giftTitle} · 100 %</strong>
          <p>{t.giftHint}</p>
        </div>
      )}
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
          {!gift && (
            <div className="field">
              <label htmlFor={`${id}-percent`}>{t.percent}</label>
              <input {...field('percent')} inputMode="numeric" autoComplete="off" />
              {note('percent', t.percentWrong, t.percentHint)}
            </div>
          )}
          <div className="field">
            <label htmlFor={`${id}-target`}>{t.target}</label>
            <select
              {...field('target')}
              value={target}
              onChange={(event) => {
                setTarget(event.target.value);
                if (wrong === 'target') setWrong(null);
              }}
            >
              {gift ? (
                <option disabled value="">
                  {t.choose}
                </option>
              ) : (
                <>
                  <option value="all">{t.all}</option>
                  {available.map((key) => (
                    <option key={key} value={key}>
                      {t.allOf[key]}
                    </option>
                  ))}
                </>
              )}
              {available.map((key) => (
                <optgroup key={key} label={t.groups[key]}>
                  {groups[key].map((entry) => (
                    <option key={entry.id} value={key + '/' + entry.id}>
                      {entry.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {note(
              'target',
              available.length ? t.choose : t.noneEligible,
              gift && !available.length ? t.noneEligible : '',
            )}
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
        <label htmlFor={`${id}-max`}>{sale ? t.maxSale : gift ? t.gifts : t.max}</label>
        <input
          {...field('max')}
          inputMode="numeric"
          autoComplete="off"
          defaultValue={promo?.max_redemptions ?? (gift ? '1' : '')}
        />
        {note('max', t.maxWrong, sale ? t.maxSaleHint : t.maxHint)}
      </div>
      {sale && !promo && <p className="sub">{t.saleHint}</p>}
    </FormSheet>
  );
}

/** Gespeichert ist der Moment, in dem der Code endet, also Mitternacht nach dem letzten Tag. */
const lastMoment = (ends: string) => new Date(Date.parse(ends) - 1);

const label = (promo: PromoCode) => promo.code ?? promo.name ?? '';

/** Rabattcodes und Aktionen mit Einlösungen und Umsatz (E-10). */
export function Promos({ first, targets }: { first: Page<PromoCode>; targets: PromoGroups }) {
  const { area, promos: t } = useMessages();
  const locale = useLocale();
  const { data, say } = useArea();
  const zone = data.user.time_zone;
  const [promos, setPromos] = useState(first.items);
  const [cursor, setCursor] = useState(first.next_cursor);
  const [editing, setEditing] = useState<PromoCode | Kind | null>(null);
  const [ending, setEnding] = useState<PromoCode | null>(null);
  const { run, pending, error } = useAction();

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      say(area.copied);
    } catch {
      say(area.copyFailed(text));
    }
  };
  const about = (promo: PromoCode) =>
    [
      ...(promo.code ? [] : [t.sale]),
      promo.percent === 100 ? t.giftTitle : t.percentOff(promo.percent),
      promo.pass_hours
        ? passLabel(locale, promo.pass_hours)
        : (promo.target_label ?? (promo.applies_to === 'all' ? t.all : t.allOf[promo.applies_to])),
      ...(promo.status === 'scheduled' ? [t.from(postDate(promo.starts_at, zone, locale))] : []),
      ...(promo.ends_at ? [t.until(postDate(lastMoment(promo.ends_at), zone, locale))] : []),
    ].join(' · ');
  const share = async (promo: PromoCode) => {
    const text = label(promo) + ' · ' + about(promo);
    if (navigator.share) {
      try {
        await navigator.share({ text, url: promo.url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    await copy(text + '\n' + promo.url);
  };
  const add = (
    <>
      <button type="button" className="btn primary" onClick={() => setEditing('code')}>
        <Icon name="plus" size={18} />
        {t.add}
      </button>
      <button type="button" className="btn" onClick={() => setEditing('gift')}>
        <Icon name="gift" size={18} />
        {t.gift}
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
                  {promo.code && (promo.status === 'active' || promo.status === 'scheduled') && (
                    <span className="actions start">
                      <button
                        type="button"
                        className="btn small quiet"
                        aria-label={t.copyCode + ' ' + promo.code}
                        onClick={() => void copy(label(promo))}
                      >
                        <Icon name="copy" size={16} />
                        {t.copyCode}
                      </button>
                      <button
                        type="button"
                        className="btn small quiet"
                        aria-label={t.share + ' ' + promo.code}
                        onClick={() => void share(promo)}
                      >
                        <Icon name="share" size={16} />
                        {t.share}
                      </button>
                    </span>
                  )}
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
                    onClick={() => void copy(promo.url)}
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
          targets={targets}
          gift={typeof editing === 'string' ? editing === 'gift' : editing.percent === 100}
          onClose={() => setEditing(null)}
          onDone={(saved) => {
            setEditing(null);
            if (typeof editing === 'string') {
              setPromos([saved, ...promos]);
              if (saved.code) void copy(saved.url);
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
