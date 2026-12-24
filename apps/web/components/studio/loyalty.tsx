'use client';
import { WELCOME_TEXT_MAX } from '@aera/core/automations';
import { BADGE_MAX, LOYALTY_MONTHS_MAX, LOYALTY_REWARDS, LOYALTY_RULES_MAX } from '@aera/core/loyalty';
import { useEffect, useId, useState } from 'react';
import { api } from '@/lib/api';
import type { LoyaltyRule, PostDraft } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm } from '../area/sheet';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { DiscountFields, readDiscount } from './discount-fields';

const PATH = '/retention/loyalty';
interface Rules {
  rules: LoyaltyRule[];
}

/** So viele Mitglieder träfe die Regel sofort; null, solange die Zahl der Monate nicht stimmt. */
function useReach(months: number) {
  const [reach, setReach] = useState<{ months: number; members: number } | null>(null);
  useEffect(() => {
    if (!valid(months)) return;
    let current = true;
    const timer = setTimeout(() => {
      api<{ members: number }>('GET', `${PATH}/reach?months=${months}`).then(
        ({ members }) => current && setReach({ months, members }),
        () => {},
      );
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [months]);
  return reach?.months === months ? reach.members : null;
}
const valid = (months: number) => Number.isInteger(months) && months >= 1 && months <= LOYALTY_MONTHS_MAX;

function Editor({
  rule,
  posts,
  inbox,
  onDone,
  onClose,
}: {
  rule?: LoyaltyRule;
  posts: PostDraft[];
  inbox: boolean;
  onDone: (rules: LoyaltyRule[]) => void;
  onClose: () => void;
}) {
  const { area, keep } = useMessages();
  const t = keep.loyalty;
  const { data } = useArea();
  const id = useId();
  const { run, pending, error } = useAction();
  const [months, setMonths] = useState(String(rule?.months ?? 6));
  const [type, setType] = useState(rule?.reward.type ?? 'badge');
  const [wrong, setWrong] = useState<'months' | 'badge' | null>(null);
  const reach = useReach(Number(months));
  const choices = {
    post: posts
      .filter((post) => !post.access.some((access) => access.kind === 'public'))
      .map((post) => ({ id: post.id, name: post.title })),
    product: data.products
      .filter((product) => product.kind !== 'license_key' && product.status === 'published')
      .map((product) => ({ id: product.id, name: product.name })),
  };
  const types = LOYALTY_REWARDS.filter(
    (key) => key === 'badge' || key === 'discount' || choices[key].length > 0 || key === rule?.reward.type,
  );

  const submit = (form: FormData) => {
    const badge = String(form.get('badge') ?? '').trim();
    const fail = (name: 'months' | 'badge') => {
      setWrong(name);
      document.getElementById(`${id}-${name}`)?.focus();
    };
    if (!valid(Number(months))) return fail('months');
    if (type === 'badge' && !badge) return fail('badge');
    const reward = {
      type,
      ...(type === 'badge' && { badge }),
      ...(type === 'discount' && readDiscount(form)),
      ...((type === 'post' || type === 'product') && { [`${type}_id`]: form.get('target') }),
    };
    const message = String(form.get('message')).trim() || null;
    void run('save', async () => {
      const body = { months: Number(months), reward, message };
      const { rules } = rule
        ? await api<Rules>('PUT', `${PATH}/${rule.id}`, body)
        : await api<Rules>('POST', PATH, body);
      onDone(rules);
    });
  };

  return (
    <Dialog title={rule ? t.change(t.after(rule.months)) : t.add} onClose={onClose}>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit(new FormData(event.currentTarget));
        }}
      >
        <div className="field">
          <label htmlFor={`${id}-months`}>{t.months}</label>
          <input
            id={`${id}-months`}
            inputMode="numeric"
            autoComplete="off"
            value={months}
            aria-invalid={wrong === 'months' || undefined}
            aria-describedby={`${id}-months-hint`}
            onChange={(event) => {
              setMonths(event.target.value);
              setWrong(null);
            }}
          />
          <p className={wrong === 'months' ? 'err' : 'sub'} id={`${id}-months-hint`} aria-live="polite">
            {wrong === 'months' ? t.monthsWrong : reach !== null && t.reach(reach)}
          </p>
        </div>
        <div className="field">
          <label htmlFor={`${id}-type`}>{t.reward}</label>
          <select
            id={`${id}-type`}
            value={type}
            onChange={(event) => setType(event.target.value as typeof type)}
          >
            {types.map((key) => (
              <option key={key} value={key}>
                {t.types[key]}
              </option>
            ))}
          </select>
        </div>
        {type === 'badge' && (
          <div className="field">
            <label htmlFor={`${id}-badge`}>{t.badge}</label>
            <input
              id={`${id}-badge`}
              name="badge"
              maxLength={BADGE_MAX}
              autoComplete="off"
              defaultValue={rule?.reward.badge}
              aria-invalid={wrong === 'badge' || undefined}
              aria-describedby={`${id}-badge-hint`}
              onChange={() => setWrong(null)}
            />
            <p className={wrong === 'badge' ? 'err' : 'sub'} id={`${id}-badge-hint`}>
              {wrong === 'badge' ? t.badgeWrong : t.badgeHint}
            </p>
          </div>
        )}
        {(type === 'post' || type === 'product') && (
          <div className="field" key={type}>
            <label htmlFor={`${id}-target`}>{t.which[type]}</label>
            <select
              id={`${id}-target`}
              name="target"
              defaultValue={rule?.reward[`${type}_id`]}
              aria-describedby={`${id}-target-hint`}
            >
              {choices[type].map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
            <p className="sub" id={`${id}-target-hint`}>
              {t.whichHint}
            </p>
          </div>
        )}
        {type === 'discount' && (
          <>
            <DiscountFields
              percent={rule?.reward.percent ?? 20}
              months={rule?.reward.months ?? 3}
              texts={t.fields}
            />
            <p className="sub">{t.discountHint}</p>
          </>
        )}
        <div className="field">
          <label htmlFor={`${id}-message`}>{t.message}</label>
          <textarea
            id={`${id}-message`}
            name="message"
            rows={3}
            maxLength={WELCOME_TEXT_MAX}
            defaultValue={rule ? (rule.message ?? '') : inbox ? t.suggestion : ''}
            aria-describedby={`${id}-message-hint`}
          />
          <p className="sub" id={`${id}-message-hint`}>
            {inbox ? t.messageHint : t.messageOff}
          </p>
        </div>
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {area.cancel}
          </button>
          <button className="btn primary" aria-disabled={pending !== null}>
            {t.save}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** Treue-Belohnungen (B-5). */
export function Loyalty({
  first,
  posts,
  inbox,
}: {
  first: LoyaltyRule[];
  posts: PostDraft[];
  inbox: boolean;
}) {
  const t = useMessages().keep.loyalty;
  const id = useId();
  const { say } = useArea();
  const [rules, setRules] = useState(first);
  const [editing, setEditing] = useState<LoyaltyRule | 'new' | null>(null);
  const [ending, setEnding] = useState<LoyaltyRule | null>(null);
  const { run, pending, error } = useAction();
  const about = ({ reward, title }: LoyaltyRule) =>
    `${t.types[reward.type]}: ${reward.type === 'discount' ? t.discount(reward.percent!, reward.months!) : title}`;
  return (
    <section className="panel" aria-labelledby={`${id}-title`}>
      <header>
        <h2 id={`${id}-title`}>{t.title}</h2>
        <p className="sub">{t.text}</p>
      </header>
      {rules.length > 0 && (
        <ul>
          {rules.map((rule) => (
            <li className="post-row short-link" key={rule.id}>
              <span className="post-info">
                <strong>{t.after(rule.months)}</strong>
                <small>
                  {about(rule)} · {t.granted(rule.granted)}
                </small>
              </span>
              <button
                type="button"
                className="icon-btn"
                aria-label={t.change(t.after(rule.months))}
                onClick={() => setEditing(rule)}
              >
                <Icon name="edit" size={18} />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={t.remove(t.after(rule.months))}
                onClick={() => setEnding(rule)}
              >
                <Icon name="trash" size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="inner stack">
        {!rules.length && <p>{t.none}</p>}
        <p className="err" role="alert">
          {error}
        </p>
        {rules.length < LOYALTY_RULES_MAX && (
          <div className="actions">
            <button type="button" className="btn" onClick={() => setEditing('new')}>
              <Icon name="plus" size={18} />
              {t.add}
            </button>
          </div>
        )}
      </div>
      {editing && (
        <Editor
          rule={editing === 'new' ? undefined : editing}
          posts={posts}
          inbox={inbox}
          onClose={() => setEditing(null)}
          onDone={(next) => {
            setRules(next);
            setEditing(null);
            say(t.saved);
          }}
        />
      )}
      {ending && (
        <Confirm
          title={t.end}
          text={t.endText}
          action={t.endNow}
          pending={pending !== null}
          onClose={() => setEnding(null)}
          onConfirm={() =>
            void run('end', async () => {
              try {
                await api('DELETE', `${PATH}/${ending.id}`);
                setRules(rules.filter((rule) => rule.id !== ending.id));
                say(t.ended);
              } finally {
                setEnding(null);
              }
            })
          }
        />
      )}
    </section>
  );
}
