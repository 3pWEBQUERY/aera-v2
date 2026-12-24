'use client';
import { PRICE_MAX } from '@aera/core/onboarding';
import { useState } from 'react';
import { api } from '@/lib/api';
import { parsePrice, priceText } from '@/lib/money';
import type { StreamMessages as Data } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm } from '../area/sheet';
import { useMessages } from '../i18n';
import { Toggle } from '../studio/toggle';
import { useAction } from '../use-action';
import { LinkBox } from './link-box';
import { PendingMessages } from './pending-messages';
import { usePending } from './use-pending';

const MODERATOR = '/stream-messages/moderator-link';

/** Bezahlte Nachrichten im Stream (SW-3): Freigabe, Vorlesen, Mindestbetrag und Link für die Moderation. */
export function StreamMessages({ initial }: { initial: Data }) {
  const messages = useMessages();
  const { alerts, stream: t, area } = messages;
  const { data, say } = useArea();
  const { run, pending, error } = useAction();
  const currency = data.creator.default_currency;
  const [settings, setSettings] = useState(initial.settings);
  const least = initial.settings.min_amounts.find((m) => m.currency === currency);
  const [minimum, setMinimum] = useState(least ? priceText(least.amount_minor) : '');
  const [wrong, setWrong] = useState(false);
  const [link, setLink] = useState('');
  const [asking, setAsking] = useState(false);
  const waiting = usePending(
    initial.pending,
    async () => (await api<Data>('GET', '/stream-messages')).pending,
    (id, approve) => api('POST', `/stream-messages/${id}/decision`, { approve }),
    { active: settings.approval || initial.pending.length > 0 },
  );

  const save = (change: Partial<Data['settings']>) =>
    run('save', async () => {
      const { approval, read_aloud, min_amounts } = { ...settings, ...change };
      const next = await api<Data>('PUT', '/stream-messages/settings', { approval, read_aloud, min_amounts });
      setSettings(next.settings);
      say(area.saved);
    });
  function saveMinimum() {
    const amount_minor = parsePrice(minimum);
    if (minimum.trim() && (!amount_minor || amount_minor > PRICE_MAX)) {
      setWrong(true);
      return document.getElementById('message-minimum')?.focus();
    }
    void save({
      min_amounts: [
        ...settings.min_amounts.filter((m) => m.currency !== currency),
        ...(amount_minor ? [{ currency, amount_minor }] : []),
      ],
    });
  }
  const createLink = () =>
    run('link', async () => {
      const { url } = await api<{ url: string }>('POST', MODERATOR);
      setSettings((old) => ({ ...old, moderator_link: true }));
      setAsking(false);
      setLink(url);
    });
  const problem = error || waiting.error;
  return (
    <section className="panel stream-panel" aria-labelledby="stream-messages">
      <header>
        <h2 id="stream-messages">{t.messages}</h2>
      </header>
      {waiting.items.length > 0 ? (
        <PendingMessages items={waiting.items} timeZone={data.user.time_zone} onDecide={waiting.decide} />
      ) : (
        settings.approval && <p className="stream-empty">{t.nonePending}</p>
      )}
      <div className="inner">
        <p className="sub">{t.messagesIntro}</p>
        {problem && (
          <p className="err" role="alert">
            {problem}
          </p>
        )}
        <Toggle
          title={t.approval}
          text={t.approvalHint}
          checked={settings.approval}
          onChange={(approval) => void save({ approval })}
        />
        <Toggle
          title={t.readAloud}
          text={t.readAloudHint}
          checked={settings.read_aloud}
          onChange={(read_aloud) => void save({ read_aloud })}
        />
        <form
          noValidate
          className="field"
          onSubmit={(event) => {
            event.preventDefault();
            saveMinimum();
          }}
        >
          <label htmlFor="message-minimum">{t.minimum}</label>
          <div className="stream-minimum">
            <span className="affix">
              <span className="before">{currency}</span>
              <input
                id="message-minimum"
                inputMode="decimal"
                autoComplete="off"
                value={minimum}
                onChange={({ target }) => {
                  setMinimum(target.value);
                  setWrong(false);
                }}
                aria-invalid={wrong}
                aria-describedby="message-minimum-hint message-minimum-error"
              />
            </span>
            <button className="btn" aria-disabled={pending !== null}>
              {area.save}
            </button>
          </div>
          <small id="message-minimum-hint">{t.minimumHint}</small>
          <p className="err" id="message-minimum-error">
            {wrong && alerts.minimumInvalid}
          </p>
        </form>
        <div className="between">
          <span>
            <strong>{t.moderatorLink}</strong>
            <small>{settings.moderator_link ? t.moderatorOn : t.moderatorHint}</small>
          </span>
          <span className="actions">
            {settings.moderator_link && (
              <button
                type="button"
                className="btn small"
                aria-disabled={pending !== null}
                onClick={() =>
                  run('revoke', async () => {
                    await api('DELETE', MODERATOR);
                    setSettings((old) => ({ ...old, moderator_link: false }));
                    say(t.moderatorRevoked);
                  })
                }
              >
                {t.moderatorRevoke}
              </button>
            )}
            <button
              type="button"
              className="btn small"
              aria-disabled={pending !== null}
              onClick={() => (settings.moderator_link ? setAsking(true) : createLink())}
            >
              {settings.moderator_link ? alerts.renew : t.moderatorCreate}
            </button>
          </span>
        </div>
      </div>
      {asking && (
        <Confirm
          title={alerts.renewTitle}
          text={error || t.moderatorRenew}
          action={alerts.renew}
          pending={pending !== null}
          onClose={() => setAsking(false)}
          onConfirm={createLink}
        />
      )}
      {link && (
        <LinkBox
          title={t.moderatorLink}
          text={t.moderatorText}
          steps={[]}
          url={link}
          onClose={() => setLink('')}
        />
      )}
    </section>
  );
}
