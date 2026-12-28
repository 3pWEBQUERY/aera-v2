'use client';
import { wallTimes } from '@aera/core/time';
import { useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { useMessages } from '../i18n';
import type { Book, Frame, Player, Snapshot, Result } from '@aera/core/fm';

export type Reply = {
  affected?: number;
  changes?: { title: string; before: Result | null; after: Result | null }[];
  id?: string;
  duplicate?: boolean;
  token?: string;
  seat?: { id: string; status: string };
  result?: { total: number };
};
export type Send = (payload: object) => Promise<Reply | undefined>;
export function useSend(studio = false) {
  const router = useRouter(),
    { fm: t } = useMessages();
  const errors: Record<string, string> = {
    fm_draft: t.noticeOpenTheExistingCorrectionDraft,
    fm_free: t.noticeMakeParticipationAndEitherThe,
    fm_deadline: t.noticeCheckTheDeadlineAndGame,
    fm_world: t.noticeThisSaveBelongsToA,
    fm_identity: t.noticeCheckAndConfirmTheHighlighted,
    fm_capacity: t.noticeNoSpaceLeftOrLimit,
    fm_confirm: t.noticeConfirmTheCareerDateAnd,
    fm_slug: t.noticeThisAddressIsTakenChoose,
    fm_terms: t.noticeCheckTheOfferAndIts,
    fm_duplicate: t.noticeYouAlreadyEnteredCheckMy,
    fm_choices: t.noticeCheckTheNumberOfPlayers,
    fm_context: t.noticeCheckTheTeamSeasonLeague,
    fm_counter: t.noticeACounterDecreasedCheckThe,
    fm_target: t.noticeChooseASaveOnThe,
    fm_team: t.noticeTeamMismatchCheckLoansAnd,
    fm_missing: t.noticeSelectASaveWithClear,
    fm_buyers: t.noticeThisOfferHasBuyersReview,
    fm_private: t.noticePublishTheSelectedSaveFirst,
    fm_consent: t.noticeRemoveTheQuoteOrVerify,
    fm_player: t.noticeCheckThePlayerProfileAnd,
    fm_eligibility: t.noticeYouWereIneligibleOnThe,
    invalid_input: t.noticeCheckTheFieldsDatesAnd,
    not_found: t.noticeUnavailableReloadThePage,
    unauthorized: t.noticeSignInToContinue,
  };

  const [status, set] = useState(''),
    [busy, setBusy] = useState(false),
    lock = useRef(false);
  const send: Send = async (payload) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    set('');
    try {
      const r = await api<Reply>('POST', studio ? '/fm/studio' : '/fm/fan', payload);
      if (r.affected != null) return r;
      set(
        r.duplicate
          ? t.noticeAlreadyImported
          : r.seat?.status === 'wait'
            ? t.noticeYouAreOnTheWaiting
            : r.seat?.status === 'application'
              ? t.noticeApplicationSubmitted
              : t.saved,
      );
      router.refresh();
      return r;
    } catch (e) {
      const error = e instanceof ApiError ? e : null;
      set(
        (errors[error?.code ?? ''] ?? t.noticeCouldNotSaveCheckYour) +
          ' ' +
          Object.keys(error?.fields ?? {})
            .slice(0, 3)
            .join(', '),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return {
    send,
    busy,
    message: (
      <div role="status" className="fm-status">
        {busy
          ? '…'
          : status && (
              <button type="button" onClick={() => set('')}>
                {status} ×
              </button>
            )}
      </div>
    ),
  };
}
export function Field({
  name,
  label,
  initial = '',
  type = 'text',
  required = false,
  options,
  hint,
  max,
  min,
  placeholder,
  children,
}: {
  name: string;
  label: string;
  initial?: string | number;
  type?: string;
  required?: boolean;
  options?: readonly (string | readonly [string, string])[];
  hint?: string;
  max?: number;
  min?: number;
  placeholder?: string;
  children?: ReactNode;
}) {
  const props = { name, required, defaultValue: initial, placeholder };
  return (
    <label className="fm-field">
      <span>{label}</span>
      {children ??
        (options ? (
          <select {...props}>
            {options.map((o) => {
              const [id, title] = typeof o === 'string' ? [o, o] : o;
              return (
                <option value={id} key={id}>
                  {title}
                </option>
              );
            })}
          </select>
        ) : type === 'area' ? (
          <textarea {...props} rows={5} maxLength={max} />
        ) : (
          <input
            {...props}
            type={type}
            min={min}
            max={type === 'number' ? max : undefined}
            maxLength={type === 'text' ? max : undefined}
          />
        ))}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Check({
  name,
  label,
  initial = false,
  required = false,
  value = 'on',
}: {
  name: string;
  label: string;
  initial?: boolean;
  required?: boolean;
  value?: string;
}) {
  return (
    <label className="fm-check">
      <input type="checkbox" name={name} value={value} required={required} defaultChecked={initial} />
      {label}
    </label>
  );
}
export const field = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
export const form = (run: (f: FormData) => unknown) => (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  void run(new FormData(e.currentTarget));
};
export const playerOptions = (players: Player[]) =>
  players.map((p) => [p.id, p.name + ' · ' + (p.position ?? '') + ' #' + p.id] as const);
export const local = (iso: string | null | undefined, locale: string, timeZone?: string) =>
  iso ? new Date(iso).toLocaleString(locale, { timeZone, dateStyle: 'short', timeStyle: 'short' }) : '–';
type FMLabels = ReturnType<typeof useMessages>['fm'];
export const printDate = (day: string, t: FMLabels) =>
  new Date(day + 'T00:00:00Z').toLocaleDateString(t.intl, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
export const teamName = (group: string | undefined, t: FMLabels) =>
  group && /^\d+$/.test(group) ? t.team + ' ' + group : group;
export const clubName = (s: Snapshot) => s.clubs.find((c) => c.id === s.club)?.name ?? '–';
export const path = (b: Pick<Book, 'handle' | 'slug'>) => '/c/' + b.handle + '/vereinsheft/' + b.slug;
export const options = (frames: Frame[]) =>
  frames.map(
    (f) =>
      [
        f.id,
        '#' +
          f.episode +
          ' · ' +
          f.day +
          ' · ' +
          (f.editorial.headline || clubName(f.data)) +
          ' · v' +
          f.revision,
      ] as const,
  );
export const download = (blob: Blob, name: string) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
export const exportJson = (data: unknown) =>
  download(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), 'ovateo.fm.json');
export function Cards({ books, base = '' }: { books: Book[]; base?: string }) {
  const { fm: t } = useMessages();
  return books.length ? (
    <div className="fm-grid">
      {books.map((b) => (
        <a
          key={b.id}
          className="fm-cover-mini"
          href={base ? base + '/' + b.handle + '/' + b.slug : path(b)}
          style={{ backgroundColor: b.color }}
        >
          {b.cover && <img alt="" src={'/v1/images/' + b.cover + '/display'} />}
          <small>
            {b.featured ? '★ ' : ''}@{b.handle} · {b.archived ? t.archive : t.title}
          </small>
          <h2>{b.title}</h2>
          <p>{b.description}</p>
        </a>
      ))}
    </div>
  ) : (
    <p className="fm-card">{t.empty}</p>
  );
}

export const eventName = (k: string, t: ReturnType<typeof useMessages>['fm']) =>
  (
    ({
      debut: t.labelLeagueAppearance,
      goal: t.labelLeagueGoal,
      international: t.labelInternationalCap,
      captain: t.labelCaptain,
      retired: t.labelRetirement,
      transfer: t.streamTransfer,
      contract: t.labelContract,
      title: t.importTitles,
      award: t.labelAward,
    }) as Record<string, string>
  )[k];

export function LocalTime({
  zone,
  name,
  label,
  required = false,
  hint,
}: {
  zone: string;
  name: string;
  label: string;
  required?: boolean;
  hint?: string;
}) {
  const { fm: t } = useMessages();
  const [value, set] = useState('');
  const times = wallTimes(value, zone);
  return (
    <div className="fm-stack">
      <label className="fm-field">
        <span>
          {label} · {zone}
        </span>
        <input
          type="datetime-local"
          required={required}
          value={value}
          onChange={(event) => {
            const input = event.currentTarget;
            set(input.value);
            input.setCustomValidity(input.value && !wallTimes(input.value, zone).length ? t.skippedTime : '');
          }}
        />
        {hint && <small>{hint}</small>}
      </label>
      {value && !times.length && <p role="alert">{t.skippedTime}</p>}
      {times.length < 2 ? (
        <input name={name} type="hidden" value={times[0] ?? ''} />
      ) : (
        <Field
          key={value}
          name={name}
          required
          label={t.twiceTime}
          options={[
            ['', t.select],
            ...times.map((iso) => [iso, iso.slice(0, 16).replace('T', ' ') + ' UTC'] as const),
          ]}
        />
      )}
    </div>
  );
}
