'use client';
import { PAYOUT_COUNTRIES, type PayoutCountry } from '@aera/core/page';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { FeatureState } from '@/lib/types';
import { ColorPicker } from '../color-picker';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';
import { GuardianForm } from '../onboarding/guardian-form';
import { useAction } from '../use-action';
import { taskOf, useArea } from './area';
import { hostOf } from './head';

export function PublishBox() {
  const t = useMessages().area;
  const b = t.publishBox;
  const { data, open, close, say, refresh } = useArea();
  const { state, creator } = data;
  const { run, pending, error } = useAction();
  const missing = state.checklist.filter((i) => i.required && !i.done && i.key !== 'publish_page');
  const names = {
    guardian_consent: t.checklist.guardian,
    second_factor: t.checklist.factor,
    first_post: t.checklist.post,
    tiers_ready: t.checklist.tiers,
    payout_account: t.checklist.payout,
    publish_page: t.checklist.publish,
  };
  const waitsForPayout =
    !state.paid_offers_visible && state.checklist.some((i) => i.key === 'payout_account' && !i.done);
  return (
    <Dialog title={missing.length ? b.missingTitle : b.title} onClose={close}>
      {missing.length ? (
        <>
          <p>{b.missingText}</p>
          <ul className="rows">
            {missing.map((item) => {
              const task = taskOf(item.key, data);
              return (
                <li key={item.key} className="between">
                  <strong>{names[item.key]}</strong>
                  {task ? (
                    <button
                      type="button"
                      className="btn small"
                      aria-label={`${t.overview.open}: ${names[item.key]}`}
                      onClick={() => open(task)}
                    >
                      {t.overview.open}
                    </button>
                  ) : (
                    <a
                      className="btn small"
                      href={item.target_path}
                      aria-label={`${t.overview.open}: ${names[item.key]}`}
                    >
                      {t.overview.open}
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <>
          <p>{b.text(hostOf(creator.url))}</p>
          {waitsForPayout && <p className="note">{b.paid}</p>}
        </>
      )}
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions">
        <button type="button" className="btn" onClick={close}>
          {missing.length ? t.close : t.cancel}
        </button>
        {!missing.length && (
          <button
            type="button"
            className="btn primary"
            aria-disabled={pending !== null}
            onClick={() =>
              run('publish', async () => {
                await api('POST', '/creators/me/publish');
                close();
                refresh();
                say(b.done);
              })
            }
          >
            {t.publish}
          </button>
        )}
      </div>
    </Dialog>
  );
}

export function PayoutBox() {
  const t = useMessages().area;
  const b = t.payoutBox;
  const { data, close, refresh } = useArea();
  const { payout, user, guardian } = data;
  const rejected = payout.review_status === 'rejected';
  const [country, setCountry] = useState<PayoutCountry>('CH');
  const { run, pending, error } = useAction();
  const go = (path: string, body?: object) =>
    run('go', async () => location.assign((await api<{ url: string }>('POST', path, body)).url));
  const minor = guardian !== 'not_required' && payout.status === 'not_started';
  const [title, text] = minor
    ? [b.minorTitle, b.minorText]
    : {
        not_started: [b.title, b.text],
        requirements_due: [b.dueTitle, b.dueText],
        verifying: [b.waitTitle, b.waitText],
        active: [b.doneTitle, b.doneText],
      }[payout.status];
  const acts = !minor && payout.status !== 'active';
  return (
    <Dialog title={title!} onClose={close}>
      <p>{text}</p>
      {rejected ? (
        <p className="notice">
          {b.rejected} {payout.review_reason}
        </p>
      ) : (
        payout.status === 'active' &&
        payout.review_status === 'pending' && <p className="sub">{b.reviewing}</p>
      )}
      {payout.status === 'requirements_due' && <p className="sub">{b.due(payout.requirements_due.length)}</p>}
      {acts && !user.mfa_enabled && <p className="notice">{b.factor}</p>}
      {acts && user.mfa_enabled && payout.status === 'not_started' && (
        <div className="field">
          <label htmlFor="country">{b.country}</label>
          <select
            id="country"
            value={country}
            onChange={({ target }) => setCountry(target.value as PayoutCountry)}
          >
            {Object.entries(b.countries).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
      )}
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions">
        <button type="button" className="btn" onClick={close}>
          {t.close}
        </button>
        {rejected && (
          <button
            type="button"
            className="btn"
            aria-disabled={pending !== null}
            onClick={() =>
              run('review', async () => {
                await api('POST', '/creators/me/review-request');
                refresh();
              })
            }
          >
            {b.reviewAgain}
          </button>
        )}
        {acts && !user.mfa_enabled && (
          <a className="btn primary" href="/konto/sicherheit">
            {b.factorAction}
          </a>
        )}
        {acts && user.mfa_enabled && (
          <button
            type="button"
            className={payout.status === 'verifying' ? 'btn' : 'btn primary'}
            aria-disabled={pending !== null}
            onClick={() =>
              payout.status === 'not_started'
                ? go('/payout-account', { country, payout_currency: PAYOUT_COUNTRIES[country] })
                : go('/payout-account/link')
            }
          >
            {payout.status === 'verifying' ? b.check : b.start}
          </button>
        )}
      </div>
    </Dialog>
  );
}

export function GuardianBox() {
  const t = useMessages();
  const { data, close, refresh } = useArea();
  return (
    <Dialog title={t.area.checklist.guardian} onClose={close}>
      <GuardianForm
        id="guardian-dialog"
        status={data.guardian}
        onSent={() => {
          close();
          refresh();
        }}
      >
        {({ pending }) => (
          <div className="actions">
            <button type="button" className="btn" onClick={close}>
              {t.area.close}
            </button>
            <button className="btn primary" aria-disabled={pending}>
              {data.guardian === 'requested' ? t.onboarding.guardianAgain : t.onboarding.guardianSend}
            </button>
          </div>
        )}
      </GuardianForm>
    </Dialog>
  );
}

export function ColorBox() {
  const t = useMessages();
  const { data, close, refresh } = useArea();
  const [color, setColor] = useState(data.color);
  const { run, pending, error } = useAction();
  return (
    <Dialog title={t.area.color} onClose={close}>
      <ColorPicker value={color} onChange={setColor} />
      <p className="sub">{t.onboarding.colorHint}</p>
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions">
        <button type="button" className="btn" onClick={close}>
          {t.area.cancel}
        </button>
        <button
          type="button"
          className="btn primary"
          aria-disabled={pending !== null}
          onClick={() =>
            run('save', async () => {
              await api('PATCH', '/creators/me/theme', { accent_color: color });
              close();
              refresh();
            })
          }
        >
          {t.area.save}
        </button>
      </div>
    </Dialog>
  );
}

/** Schalter der Bereiche. Sie wirken sofort. */
export function FeatureSwitches() {
  const t = useMessages().onboarding;
  const { data, refresh } = useArea();
  const { run, error } = useAction();
  const [changed, setChanged] = useState<Partial<Record<FeatureState['key'], boolean>>>({});
  return (
    <div>
      {data.features
        .filter((f) => f.available)
        .map(({ key, enabled }) => (
          <label className="switch-row" key={key}>
            <Icon name={key as IconName} />
            <span>
              <strong>{t.features[key][0]}</strong>
              <small>{t.features[key][1]}</small>
            </span>
            <input
              className="switch"
              type="checkbox"
              role="switch"
              checked={changed[key] ?? enabled}
              onChange={({ target }) => {
                const on = target.checked;
                void run(key, async () => {
                  setChanged((old) => ({ ...old, [key]: on }));
                  try {
                    await api('PATCH', `/creators/me/features/${key}`, { enabled: on });
                    refresh();
                  } catch (err) {
                    setChanged((old) => ({ ...old, [key]: !on }));
                    throw err;
                  }
                });
              }}
            />
          </label>
        ))}
      <p className="err" role="alert">
        {error}
      </p>
    </div>
  );
}

export function FeatureBox() {
  const t = useMessages().area;
  const { close } = useArea();
  return (
    <Dialog title={t.studioView.functions} onClose={close}>
      <p className="sub">{t.studioView.functionsText}</p>
      <FeatureSwitches />
      <div className="actions">
        <button type="button" className="btn" onClick={close}>
          {t.close}
        </button>
      </div>
    </Dialog>
  );
}

export function OfferBox() {
  const t = useMessages().area;
  const { data, open, close, refresh } = useArea();
  const { run, error } = useAction();
  const tips = data.features.some((f) => f.key === 'tips' && f.enabled);
  const tile = (icon: IconName, [name, hint]: string[], onClick: () => void) => (
    <button type="button" className="tile" onClick={onClick}>
      <Icon name={icon} />
      <span>
        <strong>{name}</strong>
        <small>{hint}</small>
      </span>
    </button>
  );
  return (
    <Dialog title={t.offerChoice} onClose={close}>
      {tile('memberships', t.createTier, () => open({ kind: 'tier' }))}
      {tile('shop', t.createProduct, () => open({ kind: 'product' }))}
      {!tips &&
        tile('tips', t.tips, () =>
          run('tips', async () => {
            await api('PATCH', '/creators/me/features/tips', { enabled: true });
            close();
            refresh();
          }),
        )}
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions">
        <button type="button" className="btn" onClick={close}>
          {t.cancel}
        </button>
      </div>
    </Dialog>
  );
}
