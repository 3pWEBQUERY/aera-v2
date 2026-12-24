'use client';
import { PAYOUT_COUNTRIES, type PayoutCountry } from '@aera/core/page';
import { missingDetails } from '@aera/core/payout-requirements';
import { useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import type { FeatureState } from '@/lib/types';
import { ColorPicker } from '../color-picker';
import { Dialog } from '../dialog';
import { useLocale, useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';
import { GuardianForm } from '../onboarding/guardian-form';
import { useAction } from '../use-action';
import { taskOf, useArea } from './area';
import { hostOf } from '@/lib/images';
import { errorText } from '@/messages';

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
    link_channel: t.checklist.channel,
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

/** Unter 18 geht der Link zu Stripe per E-Mail an die gesetzliche Vertretung. */
interface Invitation {
  url: string | null;
  sent_to: string | null;
}

export function PayoutBox() {
  const t = useMessages().area;
  const b = t.payoutBox;
  const locale = useLocale();
  const { data, close, refresh } = useArea();
  const { payout, user, guardian } = data;
  const rejected = payout.review_status === 'rejected';
  const [country, setCountry] = useState<PayoutCountry>('CH');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { run, pending, error } = useAction();
  const minor = guardian !== 'not_required';
  const viaGuardian = minor || payout.holder === 'guardian';
  // Mit 18 löst ein eigenes Konto jenes der gesetzlichen Vertretung ab.
  const grownUp = !minor && payout.holder === 'guardian';
  const needsAccount = payout.status === 'not_started' || grownUp;
  const needsConsent = minor && needsAccount && guardian !== 'granted';
  /** Auch ein bestätigtes Konto kann noch Angaben brauchen, sonst hält Stripe die Auszahlung später an. */
  const missing = payout.requirements_due.length > 0;
  const acts = !sentTo && !needsConsent && (payout.status !== 'active' || missing || grownUp);

  const start = () =>
    run('go', async () => {
      const { url, sent_to } = await (needsAccount
        ? api<Invitation>('POST', '/payout-account', { country, payout_currency: PAYOUT_COUNTRIES[country] })
        : api<Invitation>('POST', '/payout-account/link'));
      if (url) return location.assign(url);
      setSentTo(sent_to);
      refresh();
    });

  const [title, text] = sentTo
    ? [b.sentTitle, b.sentText(sentTo)]
    : needsConsent
      ? [b.minorTitle, b.consentFirst]
      : grownUp
        ? [b.grownUpTitle, b.grownUpText]
        : {
            not_started: minor ? [b.minorTitle, b.minorText] : [b.title, b.text],
            requirements_due: [b.dueTitle, viaGuardian ? b.minorDueText : b.dueText],
            verifying: [viaGuardian ? b.minorWaitTitle : b.waitTitle, b.waitText],
            active: missing
              ? [b.dueTitle, viaGuardian ? b.minorDueText : b.dueActiveText]
              : [b.doneTitle, b.doneText],
          }[payout.status];
  const action = viaGuardian && !grownUp ? (needsAccount ? b.send : b.sendAgain) : null;
  return (
    <Dialog title={title!} onClose={close}>
      <p role={sentTo ? 'status' : undefined}>{text}</p>
      {!sentTo && !grownUp && missing && (
        <div>
          <p className="sub">{b.due}</p>
          <ul className="facts">
            {missingDetails(payout.requirements_due, locale).map((detail) => (
              <li key={detail}>{detail}</li>
            ))}
          </ul>
        </div>
      )}
      {rejected ? (
        <p className="notice">
          {b.rejected} {payout.review_reason}
        </p>
      ) : (
        payout.status === 'active' &&
        !missing &&
        payout.review_status === 'pending' && <p className="sub">{b.reviewing}</p>
      )}
      {acts && !user.mfa_enabled && <p className="notice">{b.factor}</p>}
      {acts && user.mfa_enabled && needsAccount && (
        <div className="field">
          <label htmlFor="country">{minor ? b.minorCountry : b.country}</label>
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
            className={payout.status === 'verifying' && !grownUp ? 'btn' : 'btn primary'}
            aria-disabled={pending !== null}
            onClick={start}
          >
            {action ?? (payout.status === 'verifying' && !grownUp ? b.check : b.start)}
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
  const [color, setColor] = useState(data.theme.accent_color);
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
  const messages = useMessages();
  const t = messages.onboarding;
  const { data, refresh } = useArea();
  const [error, setError] = useState('');
  const [changed, setChanged] = useState<Partial<Record<FeatureState['key'], boolean>>>({});
  const saving = useRef(new Set<FeatureState['key']>());
  /** Jeder Schalter speichert für sich, damit zwei schnell nacheinander beide gelten. */
  async function change(key: FeatureState['key'], on: boolean) {
    if (saving.current.has(key)) return;
    saving.current.add(key);
    setError('');
    setChanged((old) => ({ ...old, [key]: on }));
    try {
      // Wer die Seite gleich verlässt, verliert die Änderung nicht.
      await api('PATCH', `/creators/me/features/${key}`, { enabled: on }, undefined, true);
      refresh();
    } catch (err) {
      if (!(err instanceof ApiError)) console.error(err);
      setChanged((old) => ({ ...old, [key]: !on }));
      setError(errorText(messages, err instanceof ApiError ? err.code : 'internal_error'));
    } finally {
      saving.current.delete(key);
    }
  }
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
              onChange={({ target }) => void change(key, target.checked)}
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
