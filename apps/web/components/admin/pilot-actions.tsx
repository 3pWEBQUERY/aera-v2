'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';
import { pilotDay, type Pilot, type PilotGroup } from '@/lib/admin-pilot';
import { api, ApiError } from '@/lib/api';
import type { AdminCreator } from '@/lib/types';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';

export type Candidate = Pick<AdminCreator, 'id' | 'name' | 'handle'>;

// Bei Konflikten bleibt die Notiz im Dialog. Niemals mit einer neueren Revision blind wiederholen.
function usePilotAction(onSaved?: () => void) {
  const router = useRouter();
  const { run, pending, error, setError } = useAction();
  const {
    admin: { mentoring: t },
    crash,
  } = useMessages();
  const [refreshing, start] = useTransition();
  const [stale, setStale] = useState(false);
  function save(method: 'POST' | 'DELETE', path: string, data?: object) {
    if (refreshing || stale) return;
    void run('pilot', async () => {
      try {
        await api(method, '/admin/pilot' + path, data);
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        const code = err.status === 404 ? 'pilot_changed' : err.code;
        if (!Object.hasOwn(t.errors, code)) throw err;
        setStale(['pilot_exists', 'pilot_changed', 'pilot_full'].includes(code));
        setError(t.errors[code as keyof typeof t.errors]);
        return;
      }
      start(() => {
        onSaved?.();
        if (method === 'DELETE') router.replace('/admin/pilot');
        router.refresh();
      });
    });
  }
  const problem = (
    <>
      <p role="alert" className="err">
        {error}
      </p>
      {stale && (
        <button className="btn" type="button" onClick={() => location.reload()}>
          {crash.retry}
        </button>
      )}
    </>
  );
  return { save, problem, busy: pending !== null || refreshing, stale, setError };
}

function ContactDate({
  today,
  initial,
  disabled,
}: {
  today: string;
  initial?: string | null;
  disabled?: boolean;
}) {
  const t = useMessages().admin.mentoring;
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{t.next}</label>
      <input
        id={id}
        type="date"
        name="contact"
        disabled={disabled}
        min={today}
        defaultValue={initial && initial >= today ? initial : ''}
      />
    </div>
  );
}

export function Enrolment({
  creator,
  today,
  group,
}: {
  creator: Candidate;
  today: string;
  group: PilotGroup;
}) {
  const { admin } = useMessages();
  const t = admin.mentoring;
  const { save, problem, busy, stale } = usePilotAction();
  const application = group.applications.find((a) => a.creator_id === creator.id);
  return (
    <section className="panel pilot" aria-labelledby="pilot-join">
      <header>
        <h2 id="pilot-join">{t.enrol}</h2>
        <p className="sub">
          <Link href={`/admin/creator/${creator.id}`}>
            {creator.name} · @{creator.handle}
          </Link>
          {application && <> · {application.email}</>}
        </p>
      </header>
      {group.items.length >= 10 ? (
        <p className="inner">{t.errors.pilot_full}</p>
      ) : (
        <form
          className="inner"
          method="post"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            save('POST', '', {
              creator_id: creator.id,
              live: group.live,
              application_id: application?.id,
              consent: form.has('consent'),
              real_creator: form.has('real'),
              next_contact_on: form.get('contact') || undefined,
            });
          }}
        >
          <label className="check">
            <input type="checkbox" required name="consent" />
            {group.live ? t.consent : t.testConsent}
          </label>
          <label className="check">
            <input type="checkbox" required name="real" />
            {group.live ? t.real : t.testAccount}
          </label>
          <div className="pilot-enrol">
            <ContactDate today={today} />
            <div className="actions">
              <Link href="/admin/pilot" className="btn">
                {admin.cancel}
              </Link>
              <button className="btn primary" aria-disabled={busy || stale}>
                {t.add}
              </button>
            </div>
          </div>
          {problem}
        </form>
      )}
    </section>
  );
}

export function Checkin({ item, today }: { item: Pilot; today: string }) {
  const t = useMessages().admin.mentoring;
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn small" type="button" onClick={() => setOpen(true)}>
        {t.record}
      </button>
      {open && <CheckinDialog item={item} today={today} close={() => setOpen(false)} />}
    </>
  );
}

function CheckinDialog({ item, today, close }: { item: Pilot; today: string; close: () => void }) {
  const { admin } = useMessages();
  const t = admin.mentoring;
  const [stop, setStop] = useState(false);
  const [revision] = useState(item.revision);
  const { save, problem, busy, stale, setError } = usePilotAction(close);
  return (
    <Dialog title={t.record} onClose={() => !busy && close()}>
      <form
        className="stack pilot"
        method="post"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const note = String(form.get('note') ?? '').trim();
          if (!note) {
            setError(t.missingNote);
            event.currentTarget.querySelector('textarea')?.focus();
            return;
          }
          save('POST', `/${item.id}/checkins`, {
            revision,
            note,
            blocker: stop ? null : String(form.get('blocker') ?? '').trim() || null,
            next_contact_on: stop ? null : form.get('contact') || null,
            payout_received_on: form.get('payout') || null,
            stop,
          });
        }}
      >
        <strong>
          {item.name} · @{item.handle}
        </strong>
        <div className="field">
          <label htmlFor="pilot-note">{t.note}</label>
          <textarea
            id="pilot-note"
            name="note"
            rows={3}
            maxLength={1000}
            required
            aria-describedby="pilot-note-hint"
          />
          <small id="pilot-note-hint">{t.privacy}</small>
        </div>
        <div hidden={stop}>
          <div className="stack">
            <div className="field">
              <label htmlFor="pilot-blocker">{t.blocker}</label>
              <input
                id="pilot-blocker"
                name="blocker"
                defaultValue={item.blocker ?? ''}
                maxLength={180}
                disabled={stop}
              />
            </div>
            <ContactDate today={today} initial={item.next_contact_on} disabled={stop} />
          </div>
        </div>
        {item.first_sale_at && (
          <div className="field">
            <label htmlFor="pilot-paid">{t.received}</label>
            <input
              id="pilot-paid"
              name="payout"
              type="date"
              min={pilotDay(item.first_sale_at)}
              max={today}
              defaultValue={item.payout_received_on ?? ''}
              aria-describedby="pilot-paid-hint"
            />
            <small id="pilot-paid-hint">{t.bank}</small>
          </div>
        )}
        <label className="check">
          <input type="checkbox" checked={stop} onChange={(event) => setStop(event.target.checked)} />
          {t.stop}
        </label>
        {stop && <p className="notice">{t.stopHint}</p>}
        {problem}
        <div className="actions">
          <button className="btn" type="button" onClick={close} disabled={busy}>
            {admin.cancel}
          </button>
          <button className={stop ? 'btn danger' : 'btn primary'} aria-disabled={busy || stale}>
            {stop ? t.end : admin.save}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

type Removal = { item: Pilot } | { application: PilotGroup['applications'][number] };

export function RemovalButton(props: Removal) {
  const { admin, accounts } = useMessages();
  const t = admin.mentoring;
  const [path, setPath] = useState('');
  const { save, problem, busy, stale } = usePilotAction(() => setPath(''));
  const removing = 'item' in props;
  const creator = removing ? props.item : props.application;
  const title = removing ? t.erase : t.reject;
  return (
    <>
      <button
        type="button"
        className="btn small quiet"
        onClick={() =>
          setPath(
            removing
              ? `/${props.item.id}?revision=${props.item.revision}`
              : `/applications/${props.application.creator_id}?application_id=${props.application.id}`,
          )
        }
      >
        {title}
      </button>
      {path && (
        <Dialog title={title} onClose={() => !busy && setPath('')}>
          <div className="stack pilot">
            <strong>
              {creator.name} · @{creator.handle}
            </strong>
            <p>{removing ? t.eraseHint : t.rejectHint}</p>
            {problem}
            <div className="actions">
              <button type="button" className="btn" disabled={busy} onClick={() => setPath('')}>
                {admin.cancel}
              </button>
              <button
                type="button"
                className="btn danger"
                aria-disabled={busy || stale}
                onClick={() => save('DELETE', path)}
              >
                {accounts.remove}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
