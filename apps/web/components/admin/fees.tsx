'use client';
import { FEE_KINDS, PLANS } from '@aera/core/flags';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { parsePrice, priceText } from '@/lib/money';
import type { AdminCreator, FeeRule, User } from '@/lib/types';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { useNumbers } from '../studio/stats';
import { useAction } from '../use-action';
import { PlatformShell } from './platform';

type Change = Pick<FeeRule, 'plan' | 'item_kind'> & { fee_bps?: number; creator?: AdminCreator };

/** Plattformgebühr je Tarif und Art, dazu Ausnahmen für einzelne Creator (A-9). */
export function Fees({
  user,
  rules,
  creator,
}: {
  user: User;
  rules: FeeRule[];
  creator: AdminCreator | null;
}) {
  const { admin: t, payments } = useMessages();
  const { percent } = useNumbers();
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [change, setChange] = useState<Change | null>(null);
  const exceptions = rules.filter((rule) => rule.creator_id);
  const end = (rule: FeeRule) =>
    run(rule.id, async () => {
      await api('DELETE', `/admin/fee-rules/${rule.id}`);
      router.refresh();
    });
  return (
    <PlatformShell user={user} tab="fees">
      <section className="panel" aria-labelledby="fees-title">
        <header>
          <h2 id="fees-title">{t.feesTitle}</h2>
          <p className="sub">{t.feesText}</p>
        </header>
        <table className="fees">
          <thead>
            <tr>
              <th scope="col">{t.feeKind}</th>
              {PLANS.map((plan) => (
                <th scope="col" key={plan}>
                  {t.plans[plan]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FEE_KINDS.map((item_kind) => (
              <tr key={item_kind}>
                <th scope="row">{payments.kind[item_kind]}</th>
                {PLANS.map((plan) => {
                  const rule = rules.find(
                    (r) => !r.creator_id && r.plan === plan && r.item_kind === item_kind,
                  );
                  const value = rule ? percent(rule.fee_bps) : '–';
                  return (
                    <td key={plan}>
                      <button
                        type="button"
                        className="btn small"
                        aria-label={t.changeFee(payments.kind[item_kind], t.plans[plan], value)}
                        onClick={() => setChange({ plan, item_kind, fee_bps: rule?.fee_bps })}
                      >
                        {value}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="panel" aria-labelledby="exceptions-title">
        <header className="with-tag">
          <div>
            <h2 id="exceptions-title">{t.exceptions}</h2>
            <p className="sub">{creator ? t.exceptionFor(creator.name) : t.exceptionsText}</p>
          </div>
          {creator && (
            <button
              type="button"
              className="btn small"
              onClick={() =>
                setChange({
                  plan: PLANS.find((plan) => plan === creator.plan) ?? 'standard',
                  item_kind: 'subscription',
                  creator,
                })
              }
            >
              {t.addException}
            </button>
          )}
        </header>
        {exceptions.length ? (
          <ul className="entries">
            {exceptions.map((rule) => (
              <li key={rule.id}>
                <div>
                  <strong>
                    <Link href={`/admin/creator/${rule.creator_id}`}>{rule.creator_name}</Link>
                  </strong>
                  <small>
                    {payments.kind[rule.item_kind]}, {t.plans[rule.plan]}
                  </small>
                </div>
                <strong>{percent(rule.fee_bps)}</strong>
                <button
                  type="button"
                  className="btn small"
                  aria-disabled={pending !== null}
                  onClick={() => end(rule)}
                >
                  {t.endRule}
                  <span className="vh">
                    : {rule.creator_name}, {payments.kind[rule.item_kind]}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="nothing">{t.noExceptions}</p>
        )}
        <p className="err in-panel" role="alert">
          {error}
        </p>
      </section>
      {change && <FeeDialog change={change} onClose={() => setChange(null)} />}
    </PlatformShell>
  );
}

function FeeDialog({ change, onClose }: { change: Change; onClose: () => void }) {
  const { admin: t, payments } = useMessages();
  const router = useRouter();
  const { run, pending, error } = useAction();
  const { creator, plan } = change;
  const [kind, setKind] = useState(change.item_kind);
  // Ein Basispunkt ist ein Hundertstel Prozent, wie ein Rappen ein Hundertstel Franken.
  const [value, setValue] = useState(change.fee_bps === undefined ? '' : priceText(change.fee_bps));
  const [wrong, setWrong] = useState(false);
  return (
    <Dialog
      title={creator ? t.exceptionTitle(creator.name) : t.feeTitle(payments.kind[kind], t.plans[plan])}
      onClose={onClose}
    >
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const fee_bps = parsePrice(value.replace('%', ''));
          const bad = fee_bps === null || fee_bps > 10_000;
          setWrong(bad);
          if (bad) return event.currentTarget.querySelector('input')?.focus();
          void run('fee', async () => {
            const body = { plan, item_kind: kind, fee_bps, creator_id: creator?.id };
            await api('POST', '/admin/fee-rules', body);
            onClose();
            router.refresh();
          });
        }}
      >
        <p>{t.feeText}</p>
        {creator && (
          <div className="field">
            <label htmlFor="fee-kind">{t.feeKind}</label>
            <select
              id="fee-kind"
              value={kind}
              onChange={({ target }) => setKind(target.value as FeeRule['item_kind'])}
            >
              {FEE_KINDS.map((key) => (
                <option key={key} value={key}>
                  {payments.kind[key]}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="fee-value">{t.feeValue}</label>
          <input
            id="fee-value"
            inputMode="decimal"
            autoComplete="off"
            value={value}
            onChange={({ target }) => {
              setValue(target.value);
              setWrong(false);
            }}
            aria-invalid={wrong}
            aria-describedby="fee-error"
          />
          <p className="err" id="fee-error" role="alert">
            {wrong ? t.feeWrong : error}
          </p>
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {t.cancel}
          </button>
          <button className="btn primary" aria-disabled={pending !== null}>
            {t.save}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
