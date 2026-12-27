'use client';
import { COMMUNITY_REASON_MAX } from '@aera/core/forum';
import { useId, useState } from 'react';
import { api } from '@/lib/api';
import { Sheet } from '../area/sheet';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';

export type EntryRef = { thread_id: string } | { comment_id: string };

/** Fragt nach einer Begründung. Zum Melden, Entfernen und Sperren. */
export function ReasonDialog({
  title,
  text,
  action,
  danger = false,
  required = false,
  extra,
  categories = false,
  onSend,
  onClose,
}: {
  title: string;
  text: React.ReactNode;
  action: string;
  danger?: boolean;
  required?: boolean;
  /** Weitere Felder über der Begründung. */
  extra?: React.ReactNode;
  categories?: boolean;
  onSend: (reason: string | undefined) => Promise<unknown>;
  onClose: () => void;
}) {
  const t = useMessages();
  const id = useId();
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const { run, pending, error } = useAction();
  const [category, setCategory] = useState('');
  const prefix = category ? category + ' · ' : '';
  return (
    <Sheet
      title={title}
      onClose={onClose}
      onSubmit={() => {
        setMissing(required && !reason.trim());
        if (required && !reason.trim()) return document.getElementById(id)?.focus();
        void run('send', async () => {
          await onSend([category, reason.trim()].filter(Boolean).join(' · ') || undefined);
          onClose();
        });
      }}
      footer={
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {t.area.cancel}
          </button>
          <button className={danger ? 'btn danger' : 'btn primary'} aria-disabled={pending !== null}>
            {action}
          </button>
        </div>
      }
    >
      <p>{text}</p>
      {extra}
      {categories && (
        <div className="field">
          <label htmlFor={id + '-category'}>{t.forum.inbox.category}</label>
          <select
            id={id + '-category'}
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="">—</option>
            {t.forum.inbox.categories.map((value) => (
              <option key={value} disabled={reason.length + value.length + 3 > COMMUNITY_REASON_MAX}>
                {value}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="field">
        <label htmlFor={id}>{required ? t.forum.reason : t.forum.reasonOptional}</label>
        <textarea
          id={id}
          rows={3}
          maxLength={COMMUNITY_REASON_MAX - prefix.length}
          value={reason}
          aria-invalid={missing}
          aria-describedby={`${id}-fehler`}
          onChange={({ target }) => setReason(target.value)}
        />
        <p className="err" role="alert" id={`${id}-fehler`}>
          {missing ? t.forum.reasonMissing : error}
        </p>
      </div>
    </Sheet>
  );
}

/** Meldet einen Eintrag der Moderation. Rechtswidriges geht an Ovateo (A-3). */
export function ReportEntry({
  target,
  illegal,
  onDone,
  onClose,
}: {
  target: EntryRef;
  /** Meldeformular der Plattform zu diesem Eintrag. */
  illegal: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const f = useMessages().forum;
  return (
    <ReasonDialog
      categories
      title={f.report.title}
      text={
        <>
          {f.report.text} <a href={illegal}>{f.report.illegal}</a>
        </>
      }
      action={f.report.send}
      onSend={async (reason) => {
        await api('POST', '/community-reports', { ...target, reason });
        onDone();
      }}
      onClose={onClose}
    />
  );
}

const DAYS = [1, 7, 30, null] as const;
/** Schaltet jemanden stumm oder sperrt die Person (FO-14). */
export function BanDialog({
  handle,
  person,
  text,
  onDone,
  onClose,
}: {
  handle: string;
  person: { user_id: string; name: string };
  /** Was es bedeutet, wo es nicht um ein Forum geht. */
  text?: Record<'mute' | 'ban', string>;
  onDone: () => void;
  onClose: () => void;
}) {
  const f = useMessages().forum.moderation;
  const [kind, setKind] = useState<'mute' | 'ban'>('mute');
  const [days, setDays] = useState<number | null>(7);
  return (
    <ReasonDialog
      title={f.banTitle(person.name)}
      text={(text ?? f.banText)[kind]}
      action={f.banAction[kind]}
      danger
      required
      extra={
        <>
          <fieldset>
            <legend>{f.banKind}</legend>
            <div className="radios">
              {(['mute', 'ban'] as const).map((key) => (
                <label key={key}>
                  <input type="radio" name="kind" checked={kind === key} onChange={() => setKind(key)} />
                  {f.banKinds[key]}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="field">
            <label htmlFor="ban-days">{f.banDays}</label>
            <select
              id="ban-days"
              value={days ?? ''}
              onChange={({ target }) => setDays(target.value ? Number(target.value) : null)}
            >
              {DAYS.map((n) => (
                <option key={n} value={n ?? ''}>
                  {n ? f.days(n) : f.forever}
                </option>
              ))}
            </select>
          </div>
        </>
      }
      onSend={async (reason) => {
        await api('POST', `/creators/${handle}/moderation/bans`, {
          user_id: person.user_id,
          kind,
          reason,
          days,
        });
        onDone();
      }}
      onClose={onClose}
    />
  );
}
