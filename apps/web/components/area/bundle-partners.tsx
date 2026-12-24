'use client';
import { SPLIT_MAX_BPS, SPLIT_MIN_BPS } from '@aera/core/splits';
import { parsePrice } from '@/lib/money';
import type { BundlePartner } from '@/lib/types';
import { useMessages } from '../i18n';
import { PartnerFace, percentOf, SecondFactorLink } from '../splits';
import { useArea } from './area';

/** Einladung, die erst mit dem Speichern hinausgeht. */
export interface Invite {
  to: string;
  percent: string;
}

/** Was an einer Einladung fehlt; leer, wenn alles da ist. */
export function useInviteError() {
  const { wrong } = useMessages().splits;
  return ({ to, percent }: Invite) => {
    // «25» sind 2500 Basispunkte, so wie 25 Franken 2500 Rappen sind.
    const bps = parsePrice(percent);
    if (!to.trim()) return wrong.not_found!;
    return bps === null || bps < SPLIT_MIN_BPS || bps > SPLIT_MAX_BPS ? wrong.percent! : '';
  };
}

/** Andere Creator, die eigene Produkte in das Bundle geben (P-2). */
export function BundlePartners({
  partners,
  invites,
  draft,
  error,
  onRemove,
  onInvites,
  onDraft,
  onError,
}: {
  partners: BundlePartner[];
  invites: Invite[];
  draft: Invite;
  error?: string;
  onRemove: (id: string) => void;
  onInvites: (invites: Invite[]) => void;
  onDraft: (draft: Invite) => void;
  onError: (text: string) => void;
}) {
  const { packs: t } = useMessages();
  const { user } = useArea().data;
  const problem = useInviteError();
  const add = () => {
    const missing = problem(draft);
    if (missing) {
      onError(missing);
      return document.getElementById('bundle-partner-to')?.focus();
    }
    onInvites([...invites, draft]);
    onDraft({ to: '', percent: '' });
    document.getElementById('bundle-partner-to')?.focus();
  };
  return (
    <fieldset className="joint">
      <legend>{t.partners}</legend>
      <p className="sub">{t.partnersText}</p>
      {partners.length + invites.length > 0 && (
        <ul>
          {partners.map((row) => (
            <li className="post-row" key={row.id}>
              <PartnerFace partner={row.partner} />
              <span className="post-info">
                <strong>{row.partner.name}</strong>
                <small>
                  {[
                    `${percentOf(row)} %`,
                    ...row.products.map(({ name }) => name),
                    row.status === 'invited' && t.partnerInvited,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
              <button
                type="button"
                className="btn small"
                aria-label={`${t.partnerRemove}: ${row.partner.name}`}
                onClick={() => onRemove(row.id)}
              >
                {t.partnerRemove}
              </button>
            </li>
          ))}
          {invites.map((invite) => (
            <li className="post-row" key={invite.to}>
              <PartnerFace partner={{ name: invite.to, avatar: null }} />
              <span className="post-info">
                <strong>{invite.to}</strong>
                <small>
                  {invite.percent} % · {t.partnerSoon}
                </small>
              </span>
              <button
                type="button"
                className="btn small"
                aria-label={`${t.partnerRemove}: ${invite.to}`}
                onClick={() => onInvites(invites.filter((one) => one !== invite))}
              >
                {t.partnerRemove}
              </button>
            </li>
          ))}
        </ul>
      )}
      {user.mfa_verified ? (
        <div className="joint-add">
          <div className="field">
            <label htmlFor="bundle-partner-to">{t.partnerTo}</label>
            <input
              id="bundle-partner-to"
              maxLength={254}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={Boolean(error)}
              aria-describedby="bundle-partner-error"
              value={draft.to}
              onChange={({ target }) => onDraft({ ...draft, to: target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="bundle-partner-percent">{t.partnerPercent}</label>
            <input
              id="bundle-partner-percent"
              inputMode="decimal"
              autoComplete="off"
              aria-describedby="bundle-partner-hint bundle-partner-error"
              value={draft.percent}
              onChange={({ target }) => onDraft({ ...draft, percent: target.value })}
            />
          </div>
          <button type="button" className="btn" onClick={add}>
            {t.partnerAdd}
          </button>
        </div>
      ) : (
        <>
          <p className="sub">{t.partnerSecure}</p>
          <SecondFactorLink user={user} path="/studio/angebote" />
        </>
      )}
      <p className="err" id="bundle-partner-error">
        {error}
      </p>
      {user.mfa_verified && (
        <p className="sub" id="bundle-partner-hint">
          {t.partnerPercentHint} {t.partnerNote}
        </p>
      )}
    </fieldset>
  );
}
