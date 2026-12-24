'use client';
import { SPLIT_KINDS, SPLIT_MAX_BPS, SPLIT_MIN_BPS, SPLIT_ROLE_MAX, SPLIT_SCOPES } from '@aera/core/splits';
import type { SplitKind, SplitScope } from '@aera/core/splits';
import { useId, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { formatPrice, parsePrice } from '@/lib/money';
import type { BundleOffer, GuestPost, MySplits, Split, SplitShare } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm, FormSheet } from '../area/sheet';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { percentOf, ReceivedSplits, SecondFactorLink, SplitFace, SplitHint, useAbout } from '../splits';
import { useAction } from '../use-action';
import { GuestPosts } from './guest-posts';
import { JointOffers } from './joint-offers';
import { useDay } from './member-parts';
import { Shell } from './shell';

const EXAMPLE = 10_00;

/** Bietet jemandem einen Anteil an. */
function ShareDialog({ onDone, onClose }: { onDone: (split: Split) => void; onClose: () => void }) {
  const { area, splits: t } = useMessages();
  const { data } = useArea();
  const id = useId();
  const [scope, setScope] = useState<SplitScope>('post');
  const [kinds, setKinds] = useState<SplitKind[]>([...SPLIT_KINDS]);
  const [percent, setPercent] = useState('');
  const [wrong, setWrong] = useState<{ field: string; text: string } | null>(null);
  const { run, pending, error } = useAction();
  const targets = {
    post: data.posts.map(({ id: value, title }) => ({ value, name: title || area.untitled })),
    product: data.products
      .filter(({ status }) => status !== 'archived')
      .map(({ id: value, name }) => ({ value, name })),
    course: data.courses
      .filter(({ status }) => status !== 'archived')
      .map(({ id: value, name }) => ({ value, name })),
  };
  const none = { post: t.noPosts, product: t.noProducts, course: t.noCourses };
  const options = scope === 'page' ? [] : targets[scope];
  // «25» sind 2500 Basispunkte, so wie 25 Franken 2500 Rappen sind.
  const bps = parsePrice(percent);
  const valid = bps !== null && bps >= SPLIT_MIN_BPS && bps <= SPLIT_MAX_BPS;
  const show = (field: string, code: string) => {
    setWrong({ field, text: t.wrong[code] ?? t.wrong[field === 'to' ? 'not_found' : 'target']! });
    document.getElementById(`${id}-${field}`)?.focus();
  };
  const problem = (field: string) => (
    <p className="err" id={`${id}-${field}-error`}>
      {wrong?.field === field && wrong.text}
    </p>
  );
  const described = (field: string) => ({
    id: `${id}-${field}`,
    'aria-invalid': wrong?.field === field,
    'aria-describedby': `${id}-${field}-hint ${id}-${field}-error`,
  });
  return (
    <FormSheet
      title={t.share}
      action={t.send}
      pending={pending !== null}
      error={error}
      onClose={onClose}
      onChange={() => setWrong(null)}
      onSubmit={(form) => {
        const to = String(form.get('to') ?? '').trim();
        const target = String(form.get('target') ?? '');
        if (!to) return show('to', 'required');
        if (scope !== 'page' && !target) return show('target', 'target');
        if (scope === 'page' && !kinds.length) return show('kinds', 'kinds');
        if (!valid) return show('percent', 'percent');
        void run('send', async () => {
          try {
            onDone(
              await api<Split>('POST', '/splits', {
                to,
                scope,
                share_bps: bps,
                role: String(form.get('role') ?? '').trim() || null,
                ...(scope === 'page' ? { kinds } : { [`${scope}_id`]: target }),
              }),
            );
          } catch (err) {
            if (!(err instanceof ApiError)) throw err;
            const { to: person, share_bps, post_id, product_id, course_id } = err.fields;
            if (person) return show('to', person);
            if (share_bps) return show('percent', share_bps);
            if (post_id || product_id || course_id) return show('target', 'target');
            throw err;
          }
        });
      }}
    >
      <div className="field">
        <label htmlFor={`${id}-to`}>{t.to}</label>
        <input
          name="to"
          maxLength={254}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          {...described('to')}
        />
        <p className="sub" id={`${id}-to-hint`}>
          {t.toHint}
        </p>
        {problem('to')}
      </div>
      <fieldset className="field">
        <legend>{t.what}</legend>
        <div className="radios">
          {(['post', 'product', 'course', 'page'] satisfies (typeof SPLIT_SCOPES)[number][]).map((option) => (
            <label key={option}>
              <input type="radio" name="scope" checked={scope === option} onChange={() => setScope(option)} />
              {t.scope[option]}
            </label>
          ))}
        </div>
      </fieldset>
      {scope === 'page' ? (
        <fieldset className="field">
          <legend>{t.kinds}</legend>
          {SPLIT_KINDS.map((kind, i) => (
            <label className="check" key={kind}>
              <input
                type="checkbox"
                id={i ? undefined : `${id}-kinds`}
                aria-describedby={`${id}-kinds-error`}
                checked={kinds.includes(kind)}
                onChange={({ target }) =>
                  setKinds((list) =>
                    SPLIT_KINDS.filter((one) => (one === kind ? target.checked : list.includes(one))),
                  )
                }
              />
              <span>{t.kind[kind]}</span>
            </label>
          ))}
          {problem('kinds')}
        </fieldset>
      ) : (
        <div className="field">
          <label htmlFor={`${id}-target`}>{t[scope]}</label>
          {options.length ? (
            <select key={scope} name="target" defaultValue="" {...described('target')}>
              <option value="">{t.pick}</option>
              {options.map(({ value, name }) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          ) : (
            <p className="sub">{none[scope]}</p>
          )}
          <p className="sub" id={`${id}-target-hint`}>
            {scope === 'post' && t.postNote}
          </p>
          {problem('target')}
        </div>
      )}
      <div className="field short-field">
        <label htmlFor={`${id}-percent`}>{t.percent}</label>
        <input
          inputMode="decimal"
          autoComplete="off"
          value={percent}
          onChange={({ target }) => setPercent(target.value)}
          {...described('percent')}
        />
        <p className="sub" id={`${id}-percent-hint`}>
          {t.percentHint}{' '}
          {valid &&
            t.example(
              formatPrice(Math.floor((EXAMPLE * bps) / 10_000), data.creator.default_currency),
              formatPrice(EXAMPLE, data.creator.default_currency),
            )}
        </p>
        {problem('percent')}
      </div>
      <div className="field">
        <label htmlFor={`${id}-role`}>{t.role}</label>
        <input
          id={`${id}-role`}
          name="role"
          maxLength={SPLIT_ROLE_MAX}
          aria-describedby={`${id}-role-hint`}
        />
        <p className="sub" id={`${id}-role-hint`}>
          {t.roleHint}
        </p>
      </div>
    </FormSheet>
  );
}

/** Kooperationen: Umsatz teilen, gemeinsame Bundles, Gast-Beiträge (P-1 bis P-4). */
export function Collab({
  first,
  mine,
  offers,
  hosting,
  writing,
  income,
}: {
  first: Split[];
  mine: MySplits;
  offers: BundleOffer[];
  hosting: GuestPost[];
  writing: GuestPost[];
  /** Null ohne zweiten Faktor. */
  income: SplitShare[] | null;
}) {
  const { splits: t, payments } = useMessages();
  const { data, say, open } = useArea();
  const { user } = data;
  const about = useAbout();
  const day = useDay();
  const [items, setItems] = useState(first);
  const [adding, setAdding] = useState(false);
  const [ending, setEnding] = useState<Split | null>(null);
  const { run, pending, error } = useAction();
  const nameOf = ({ partner, email }: Split) => partner?.name ?? email ?? '';
  const drop = (split: Split, done: string) =>
    run('drop', async () => {
      try {
        await api('DELETE', `/splits/${split.id}`);
        setItems((list) => list.filter(({ id }) => id !== split.id));
        say(done);
      } finally {
        setEnding(null);
      }
    });
  const secured = user.mfa_verified;
  const needsPayout =
    mine.items.length + offers.length > 0 ||
    writing.some(({ status, share_bps }) => status === 'invited' && share_bps > 0);
  return (
    <Shell
      view="collab"
      actions={
        secured && (
          <button type="button" className="btn" onClick={() => setAdding(true)}>
            <Icon name="plus" size={18} />
            {t.share}
          </button>
        )
      }
    >
      <p className="sub">{t.lead}</p>
      {!secured && (
        <SplitHint text={[t.secure]}>
          <SecondFactorLink user={user} path="/studio/kooperationen" />
        </SplitHint>
      )}
      {secured && !mine.payout_ready && needsPayout && (
        <SplitHint text={t.needsPayout}>
          <button type="button" className="btn primary" onClick={() => open({ kind: 'payout' })}>
            {t.needsPayoutAction}
          </button>
        </SplitHint>
      )}
      <section className="panel" aria-labelledby="splits-given">
        <header>
          <h2 id="splits-given">{t.given}</h2>
        </header>
        {items.length ? (
          <ul>
            {items.map((split) => (
              <li className="post-row refer-row" key={split.id}>
                <SplitFace split={split} />
                <span className="post-info">
                  <strong>{nameOf(split)}</strong>
                  <small>{t.of(percentOf(split), about(split))}</small>
                  <small>
                    {[
                      split.role,
                      t.status[split.status],
                      split.accepted_at
                        ? t.since(day(split.accepted_at))
                        : split.status === 'invited' && t.until(day(split.expires_at!)),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                {split.status !== 'declined' && (
                  <span className="refer-actions">
                    <button
                      type="button"
                      className="btn small"
                      aria-label={`${split.status === 'active' ? t.end : split.status === 'expired' ? t.remove : t.withdraw}: ${nameOf(split)}, ${about(split)}`}
                      aria-disabled={pending !== null}
                      onClick={() =>
                        split.status === 'active' ? setEnding(split) : void drop(split, t.withdrawn)
                      }
                    >
                      {split.status === 'active' ? t.end : split.status === 'expired' ? t.remove : t.withdraw}
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="nothing">
            <p>{t.givenNone}</p>
          </div>
        )}
      </section>
      <p className="err" role="alert">
        {error}
      </p>
      <section className="panel" aria-labelledby="splits-received">
        <header>
          <h2 id="splits-received">{t.received}</h2>
        </header>
        {mine.items.length ? (
          <ReceivedSplits mine={mine} user={user} say={say} />
        ) : (
          <div className="nothing">
            <p>{t.receivedNone}</p>
          </div>
        )}
      </section>
      <JointOffers offers={offers} ready={secured && mine.payout_ready} />
      <GuestPosts hosting={hosting} writing={writing} payoutReady={mine.payout_ready} />
      {income &&
        (income.length > 0 || [...mine.items, ...offers].some(({ status }) => status === 'active')) && (
          <section className="panel" aria-labelledby="splits-income">
            <header>
              <h2 id="splits-income">{t.income}</h2>
            </header>
            {income.length ? (
              <ul className="rows inner-rows">
                {income.map((share) => (
                  <li className="between" key={share.id}>
                    <span>
                      <strong>{share.label || payments.kind[share.kind]}</strong>
                      <small>
                        {[t.incomeFrom(share.creator_name), share.role, share.paid_at && day(share.paid_at)]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </span>
                    <span className="worth">
                      <strong>
                        {formatPrice(share.amount_minor - share.returned_minor, share.currency)}
                      </strong>
                      <small>
                        {share.returned_minor
                          ? t.incomeReturned(formatPrice(share.returned_minor, share.currency))
                          : share.transfer_status && payments.transferStatus[share.transfer_status]}
                      </small>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="nothing">{t.incomeNone}</p>
            )}
          </section>
        )}
      {adding && (
        <ShareDialog
          onClose={() => setAdding(false)}
          onDone={(split) => {
            setItems((list) => [split, ...list]);
            setAdding(false);
            say(t.sent);
          }}
        />
      )}
      {ending && (
        <Confirm
          title={t.endTitle(nameOf(ending))}
          text={t.endText}
          action={t.end}
          pending={pending !== null}
          onClose={() => setEnding(null)}
          onConfirm={() => void drop(ending, t.ended)}
        />
      )}
    </Shell>
  );
}
