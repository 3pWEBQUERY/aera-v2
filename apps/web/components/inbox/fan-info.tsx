'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { imagePath } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import type { ConversationFan, InboxSettings } from '@/lib/types';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { MemberTag, useDay, useSum } from '../studio/member-parts';
import { Rules } from './creator-inbox';
import { Face } from './inbox';

/** In welchem Verhältnis der Fan zum Creator steht, in wenigen Worten. */
export function useStanding() {
  const { inbox, members } = useMessages();
  return ({ status, tier_name }: ConversationFan) =>
    status === null
      ? inbox.notMember
      : status === 'canceled'
        ? inbox.formerMember
        : (tier_name ?? members.status[status]);
}

/** Angaben zum Fan rechts vom Gespräch. Ist dort kein Platz, deckt die Spalte das Gespräch auf Wunsch zu. */
export function FanInfo({
  fan,
  name,
  settings,
  open,
  onClose,
  block,
}: {
  fan: ConversationFan;
  name: string;
  settings: InboxSettings | null;
  open: boolean;
  onClose: () => void;
  /** Schaltfläche zum Sperren. */
  block: React.ReactNode;
}) {
  const { inbox: t, members } = useMessages();
  const day = useDay();
  const sum = useSum();
  const standing = useStanding();
  const [rules, setRules] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) close.current?.focus();
  }, [open]);
  const { status } = fan;
  const facts: [string, React.ReactNode][] = [
    ...(fan.tier_name && status !== 'canceled' ? [[members.tier, fan.tier_name] as [string, string]] : []),
    ...(fan.member_since ? [[members.first, day(fan.member_since)] as [string, string]] : []),
    [t.revenue, sum(fan.total_spent)],
    [t.purchases, fan.purchases],
    ...(fan.email
      ? [[members.email, <a href={`mailto:${fan.email}`}>{fan.email}</a>] as [string, React.ReactNode]]
      : []),
  ];
  const price = settings?.paid_messages_enabled ? settings.prices[0] : undefined;
  return (
    <aside
      className={open ? 'talk-info open' : 'talk-info'}
      aria-label={t.about(name)}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open && !rules) onClose();
      }}
    >
      <button
        ref={close}
        type="button"
        className="icon-btn info-close"
        aria-label={t.aboutClose}
        onClick={onClose}
      >
        <Icon name="close" />
      </button>
      <div className="info-who">
        <Face name={name} image={fan.avatar && imagePath(fan.avatar)} />
        <h3>{name}</h3>
        {status === null || status === 'follower' ? (
          <span className="tag calm">{standing({ ...fan, tier_name: null })}</span>
        ) : (
          <MemberTag status={status} />
        )}
      </div>
      <dl>
        {facts.map(([term, value]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {status !== null && (
        <Link className="btn small" href={`/studio/mitglieder/${fan.user_id}`}>
          {fan.note_count ? t.profileNotes(fan.note_count) : t.profile}
        </Link>
      )}
      {settings && (
        <>
          <h4>{t.settings}</h4>
          <dl>
            <div>
              <dt>{t.canWrite}</dt>
              <dd>{t.rule[settings.who_can_write === 'paid_only' ? 'nobody' : settings.who_can_write][0]}</dd>
            </div>
            {price && (
              <>
                <div>
                  <dt>{t.paidPrice}</dt>
                  <dd>{formatPrice(price.amount_minor, price.currency)}</dd>
                </div>
                <div>
                  <dt>{t.replyTime}</dt>
                  <dd>{t.replyDays(settings.reply_deadline_days)}</dd>
                </div>
              </>
            )}
          </dl>
          <button type="button" className="btn small" onClick={() => setRules(true)}>
            {t.settingsEdit}
          </button>
          {rules && <Rules settings={settings} onClose={() => setRules(false)} />}
        </>
      )}
      {block && <div className="info-foot">{block}</div>}
    </aside>
  );
}
