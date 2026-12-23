'use client';
import { IMPORT_MAX_BYTES } from '@aera/core/patreon';
import { useEffect, useId, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import type { ImportMember, Migration, Page } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm } from '../area/sheet';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { useUpload } from '../use-upload';
import { Shell } from './shell';

/** So oft schaut die Seite nach, solange Einladungen unterwegs sind. */
const REFRESH = 10_000;
const PERCENTS = [10, 20, 30, 40, 50];
const MONTHS = [1, 2, 3, 6, 12];
const NEW = 'new';
const NONE = 'none';

function Upload({ again, onDone }: { again?: boolean; onDone: (next: Migration) => void }) {
  const { studio } = useMessages();
  const t = studio.migration;
  const file = useUpload('content');
  const input = useRef<HTMLInputElement>(null);
  const [large, setLarge] = useState(false);
  const { run, pending, error } = useAction();
  const busy = file.busy || pending !== null;
  return (
    <>
      <button
        type="button"
        className={again ? 'btn' : 'btn primary'}
        aria-disabled={busy}
        onClick={() => !busy && input.current?.click()}
      >
        <Icon name="upload" size={18} />
        {busy ? t.reading : again ? t.another : t.choose}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept=".csv,text/csv"
        data-testid="patreon-file"
        onChange={async ({ target }) => {
          const chosen = target.files?.[0];
          target.value = '';
          if (!chosen) return;
          setLarge(chosen.size > IMPORT_MAX_BYTES);
          if (chosen.size > IMPORT_MAX_BYTES || !file.valid(chosen, 'file')) return;
          const media = await file.upload(chosen, 'file');
          if (media)
            await run('import', async () =>
              onDone(
                await api<Migration>('POST', '/imports', {
                  source: 'patreon_csv',
                  file_media_id: media.id,
                }),
              ),
            );
        }}
      />
      <p className="err" role="alert">
        {large ? t.tooLarge : file.error || error}
      </p>
    </>
  );
}

/** Zuordnung der Stufen und Wechselrabatt. */
function Mapping({ migration, onDone }: { migration: Migration; onDone: (next: Migration) => void }) {
  const { studio } = useMessages();
  const t = studio.migration;
  const { data, say } = useArea();
  const id = useId();
  const { run, pending, error } = useAction();
  const own = data.tiers.filter((tier) => tier.status !== 'archived');
  const guess = (name: string) => own.find((tier) => tier.name.toLowerCase() === name.toLowerCase())?.id;
  const mapped = migration.status !== 'needs_mapping';
  return (
    <section className="panel" aria-labelledby={`${id}-title`}>
      <header>
        <h2 id={`${id}-title`}>{t.tiers}</h2>
        <p className="sub">{t.tiersText}</p>
      </header>
      <form
        className="inner stack"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const percent = Number(form.get('percent')) || null;
          void run('save', async () => {
            onDone(
              await api<Migration>('PATCH', `/imports/${migration.id}`, {
                tier_mapping: migration.tiers.map((tier) => {
                  const choice = String(form.get(tier.id));
                  return choice === NEW
                    ? { import_tier_id: tier.id, create_tier: true }
                    : { import_tier_id: tier.id, tier_id: choice === NONE ? null : choice };
                }),
                discount_percent: percent,
                discount_months: percent && Number(form.get('months')),
              }),
            );
            say(t.saved);
          });
        }}
      >
        {migration.tiers.map((tier) => (
          <div className="field map-tier" key={tier.id}>
            <label htmlFor={`${id}-${tier.id}`}>
              {tier.name}
              <small>
                {[
                  tier.amount_minor && tier.currency && formatPrice(tier.amount_minor, tier.currency),
                  t.count(tier.member_count),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </label>
            <select
              id={`${id}-${tier.id}`}
              name={tier.id}
              // Nach dem Speichern gibt es die neue Stufe, dann soll sie gewählt sein.
              key={tier.tier_id}
              defaultValue={tier.tier_id ?? (mapped ? NONE : (guess(tier.name) ?? NEW))}
            >
              {!tier.tier_id && <option value={NEW}>{t.create}</option>}
              {own.map((mine) => (
                <option key={mine.id} value={mine.id}>
                  {mine.name}
                </option>
              ))}
              <option value={NONE}>{t.noTier}</option>
            </select>
          </div>
        ))}
        <fieldset className="discount">
          <legend>{t.discount}</legend>
          <p className="sub">{t.discountText}</p>
          <div className="discount-row">
            <div className="field">
              <label htmlFor={`${id}-percent`}>{t.percent}</label>
              <select
                id={`${id}-percent`}
                name="percent"
                defaultValue={mapped ? (migration.discount_percent ?? 0) : 20}
              >
                <option value={0}>{t.noDiscount}</option>
                {PERCENTS.map((n) => (
                  <option key={n} value={n}>
                    {n} %
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor={`${id}-months`}>{t.months}</label>
              <select id={`${id}-months`} name="months" defaultValue={migration.discount_months ?? 3}>
                {MONTHS.map((n) => (
                  <option key={n} value={n}>
                    {t.month(n)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </fieldset>
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button className="btn primary" aria-disabled={pending !== null}>
            {t.save}
          </button>
        </div>
      </form>
    </section>
  );
}

/** Umzug von Patreon (W-1). */
export function PatreonImport({
  first,
  members,
}: {
  first: Migration | null;
  members: Page<ImportMember> | null;
}) {
  const { studio } = useMessages();
  const t = studio.migration;
  const { data, say, refresh } = useArea();
  const { user, creator, state } = data;
  const [migration, setMigration] = useState(first);
  const [list, setList] = useState(members ?? { items: [], next_cursor: null });
  const [consent, setConsent] = useState(false);
  const [asking, setAsking] = useState(false);
  const { run, pending, error } = useAction();
  const id = migration?.id;

  const show = async (next: Migration) => {
    setMigration(next);
    setList(await api<Page<ImportMember>>('GET', `/imports/${next.id}/members?limit=100`));
  };
  const sending = migration?.status === 'inviting';
  useEffect(() => {
    if (!sending || !id) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible')
        void api<Migration>('GET', `/imports/${id}`)
          .then(show)
          .catch(() => {});
    }, REFRESH);
    return () => clearInterval(timer);
  }, [sending, id]);

  if (!migration)
    return (
      <Shell view="import">
        <section className="panel" aria-labelledby="import-start">
          <header>
            <h2 id="import-start">{t.start}</h2>
            <p className="sub">{t.startText}</p>
          </header>
          <div className="inner stack">
            <ol className="steps-list">
              {t.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <div>
              <Upload onDone={(next) => void show(next)} />
            </div>
            <p className="sub">{t.privacy}</p>
          </div>
        </section>
      </Shell>
    );

  const left = migration.member_count - migration.invited_count;
  const draft = data.tiers.find(
    (tier) => tier.status === 'draft' && migration.tiers.some((m) => m.tier_id === tier.id),
  );
  /** Was vor dem Einladen noch fehlt, das Wichtigste zuerst. */
  const missing: [text: string, link?: [label: string, href: string]] | null =
    migration.status === 'needs_mapping'
      ? [t.needsMapping]
      : draft
        ? [t.needsTier(draft.name), [t.toOffers, '/studio/angebote']]
        : creator.status !== 'published'
          ? [t.needsPage, [t.toPage, '/seite']]
          : !state.paid_offers_visible
            ? [t.needsPayout, [t.toPayout, '/seite?aufgabe=payout_account']]
            : !user.mfa_verified
              ? user.mfa_enabled
                ? [
                    studio.domains.confirm,
                    [studio.domains.confirmAction, '/anmelden/bestaetigen?vorab=1&weiter=%2Fstudio%2Fumzug'],
                  ]
                : [studio.domains.factor, [studio.domains.factorAction, '/konto/sicherheit']]
              : null;
  return (
    <Shell view="import">
      <section className="panel" aria-labelledby="import-state">
        <header>
          <h2 id="import-state">{t.count(migration.member_count)}</h2>
          <p className="sub" role="status">
            {sending
              ? t.sending(migration.invited_count)
              : t.result(migration.invited_count, migration.joined_count)}
          </p>
        </header>
        <div className="inner">
          <div>
            <Upload
              again
              onDone={(next) => {
                void show(next);
                say(t.updated);
              }}
            />
          </div>
        </div>
      </section>
      <Mapping
        key={migration.tiers.map((tier) => tier.id).join()}
        migration={migration}
        onDone={(next) => {
          setMigration(next);
          refresh();
        }}
      />
      {(migration.status === 'ready' || migration.status === 'needs_mapping') && left > 0 && (
        <section className="panel" aria-labelledby="import-invite">
          <header>
            <h2 id="import-invite">{t.invite}</h2>
            <p className="sub">{t.inviteText}</p>
          </header>
          <div className="inner stack">
            {missing ? (
              <div className="note between">
                <p>{missing[0]}</p>
                {missing[1] && (
                  <a className="btn" href={missing[1][1]}>
                    {missing[1][0]}
                  </a>
                )}
              </div>
            ) : (
              <>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={({ target }) => setConsent(target.checked)}
                  />
                  <span>
                    <strong>{t.consent}</strong>
                    <small>{t.consentText}</small>
                  </span>
                </label>
                <div className="actions">
                  <button
                    type="button"
                    className="btn primary"
                    disabled={!consent}
                    onClick={() => setAsking(true)}
                  >
                    {t.send}
                  </button>
                </div>
              </>
            )}
            <p className="err" role="alert">
              {error}
            </p>
          </div>
        </section>
      )}
      <section className="panel" aria-labelledby="import-members">
        <header>
          <h2 id="import-members">{studio.migration.members}</h2>
        </header>
        <ul>
          {list.items.map((member) => {
            const place = member.joined
              ? 'joined'
              : member.unsubscribed
                ? 'unsubscribed'
                : member.queued
                  ? 'queued'
                  : member.opened_at
                    ? 'opened'
                    : member.invited_at
                      ? 'invited'
                      : 'open';
            return (
              <li className="post-row short-link" key={member.id}>
                <span className="post-info">
                  <strong>{member.name ?? member.email}</strong>
                  <small>
                    {[
                      member.name && member.email,
                      migration.tiers.find((tier) => tier.id === member.import_tier_id)?.name,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                <span className={`tag ${place === 'joined' ? 'plan' : 'calm'}`}>{t.states[place]}</span>
              </li>
            );
          })}
        </ul>
      </section>
      {list.next_cursor && (
        <button
          type="button"
          className="btn small more"
          aria-disabled={pending !== null}
          onClick={() =>
            void run('more', async () => {
              const next = await api<Page<ImportMember>>(
                'GET',
                `/imports/${migration.id}/members?limit=100&cursor=${list.next_cursor}`,
              );
              setList({ items: [...list.items, ...next.items], next_cursor: next.next_cursor });
            })
          }
        >
          {t.more}
        </button>
      )}
      {asking && (
        <Confirm
          title={t.askTitle}
          text={t.askText(left)}
          action={t.send}
          pending={pending !== null}
          onClose={() => setAsking(false)}
          onConfirm={() =>
            void run('invite', async () => {
              try {
                await show(
                  await api<Migration>('POST', `/imports/${migration.id}/invite`, {
                    consent_confirmed: true,
                  }),
                );
                say(t.sent);
              } finally {
                setAsking(false);
              }
            })
          }
        />
      )}
    </Shell>
  );
}
