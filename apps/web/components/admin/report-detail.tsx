'use client';
import { REASON_MAX } from '@aera/core/moderation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { mediaPath } from '@/lib/images';
import { postTime } from '@/lib/post-time';
import type { AdminReportDetail, User } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { VideoPlayer } from '../video-player';
import { ActionList } from './actions';
import { AdminShell } from './shell';

/** Was die Moderation vom Video nicht erfährt. */
const NO_DETAILS = {
  kind: 'video' as const,
  size_bytes: 0,
  duration_ms: null,
  width: null,
  height: null,
  alt_text: null,
};

/** Eine Meldung mit allem, was es für den Entscheid braucht (A-3 bis A-5). */
export function ReportDetail({ user, detail }: { user: User; detail: AdminReportDetail }) {
  const { admin: t, report: r } = useMessages();
  const locale = useLocale();
  const { report, text, media, actions } = detail;
  const { target, copyright_claim: claim } = report;
  const time = (at: string) => postTime(at, user.time_zone, locale);
  const open = report.status === 'open' || report.status === 'in_review';
  return (
    <AdminShell user={user} view="reports" title={t.categories[report.category]}>
      <Link className="btn quiet back" href="/admin/meldungen">
        <Icon name="back" size={16} />
        {t.reports}
      </Link>
      <div className="overview">
        <div className="case">
          <section className="panel">
            <header>
              <h2>{t.content}</h2>
              <p className="sub">
                {target ? r.target[report.target_type](target.title) : t.gone}
                {target?.creator_name && report.target_type !== 'creator' && ` ${t.by(target.creator_name)}`}
              </p>
            </header>
            <div className="inner">
              <p className="reported">{text ?? t.noText}</p>
              {media.length > 0 && (
                <div className="evidence">
                  {media.map((item) =>
                    item.kind === 'image' ? (
                      <a key={item.id} href={mediaPath(item.id)} target="_blank" rel="noopener">
                        <img src={mediaPath(item.id)} alt={item.title} />
                      </a>
                    ) : item.kind === 'video' ? (
                      <OpenVideo key={item.id} id={item.id} name={item.title} />
                    ) : (
                      <OpenFile key={item.id} id={item.id} name={item.title} />
                    ),
                  )}
                </div>
              )}
              {target?.url && (
                <div className="actions start">
                  <a className="btn small" href={target.url} target="_blank" rel="noopener">
                    <Icon name="external" size={16} />
                    {t.visit}
                  </a>
                </div>
              )}
            </div>
          </section>
          <section className="panel">
            <header>
              <h2>{t.types.report}</h2>
              <p className="sub">
                {t.reported(time(report.created_at))}
                {detail.other_reports > 0 && ` · ${t.others(detail.other_reports)}`}
              </p>
            </header>
            <dl className="inner about">
              <dt>{t.message}</dt>
              <dd>{report.description ?? t.noMessage}</dd>
              {report.reporter_email && (
                <>
                  <dt>{t.reporter}</dt>
                  <dd>{report.reporter_email}</dd>
                </>
              )}
              {claim && (
                <>
                  <dt>{t.holder}</dt>
                  <dd>{claim.rights_holder}</dd>
                  <dt>{t.work}</dt>
                  <dd>{claim.work_description}</dd>
                  {claim.original_url && (
                    <>
                      <dt>{t.original}</dt>
                      <dd>
                        <a href={claim.original_url} target="_blank" rel="noopener noreferrer nofollow">
                          {claim.original_url}
                        </a>
                      </dd>
                    </>
                  )}
                  <dt>{t.signature}</dt>
                  <dd>{claim.signature}</dd>
                </>
              )}
            </dl>
          </section>
        </div>
        <div className="case">
          <section className="panel">
            <header>
              <h2>{t.decide}</h2>
              <p className="sub">{open ? t.due(time(report.due_at)) : t.status[report.status]}</p>
            </header>
            {open && <Decide user={user} detail={detail} />}
          </section>
          {actions.length > 0 && (
            <section className="panel">
              <header>
                <h2>{t.history}</h2>
              </header>
              <ActionList items={actions} user={user} />
            </section>
          )}
        </div>
      </div>
    </AdminShell>
  );
}

/** Audio und Dateien brauchen einen Link, der nur kurz gilt. */
export const OpenVideo = ({ id, name }: { id: string; name: string }) => (
  <VideoPlayer media={{ ...NO_DETAILS, id, title: name, file_name: name }} artist="" />
);

export function OpenFile({ id, name }: { id: string; name: string }) {
  const t = useMessages().admin;
  const { run, error } = useAction();
  return (
    <div>
      <button
        type="button"
        className="btn small"
        onClick={() =>
          run('open', async () => {
            const { url } = await api<{ url: string }>('POST', `/media/${id}/link`);
            location.assign(url);
          })
        }
      >
        <Icon name="file" size={16} />
        {t.openFile(name)}
      </button>
      <p className="err" role="alert">
        {error && t.fileFailed}
      </p>
    </div>
  );
}

const DISMISS = 'dismiss';

function Decide({ user, detail: { report, options } }: { user: User; detail: AdminReportDetail }) {
  const t = useMessages().admin;
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [choice, setChoice] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [missing, setMissing] = useState<'choice' | 'reason' | null>(null);
  const dismiss = choice === DISMISS;
  const mine = report.assigned_to === user.id;
  const update = (body: object) => api('PATCH', `/admin/reports/${report.id}`, body);

  function submit(form: HTMLFormElement) {
    const chosen = options[Number(choice)];
    const lacks = !choice ? 'choice' : !dismiss && !text.trim() ? 'reason' : null;
    setMissing(lacks);
    if (lacks || (!dismiss && !chosen)) {
      form.querySelector<HTMLElement>(lacks === 'reason' ? 'textarea' : 'input:not(:disabled)')?.focus();
      return;
    }
    void run('decide', async () => {
      if (dismiss) await update({ status: 'dismissed', note: text.trim() || undefined });
      else {
        const { target_type, target_id, action } = chosen!;
        await api('POST', '/admin/moderation-actions', {
          report_id: report.id,
          target_type,
          target_id,
          action,
          reason: text,
        });
      }
      router.refresh();
    });
  }
  return (
    <>
      <div className="inner">
        {report.assigned_to && <p role="status">{mine ? t.taken : t.takenOther}</p>}
        {!mine && (
          <div className="actions start">
            <button
              type="button"
              className="btn small"
              aria-disabled={pending !== null}
              onClick={() =>
                run('take', async () => {
                  await update({ status: 'in_review', assigned_to: user.id });
                  router.refresh();
                })
              }
            >
              {t.take}
            </button>
          </div>
        )}
      </div>
      <form
        className="inner"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit(event.currentTarget);
        }}
      >
        <fieldset aria-describedby="choice-error">
          <legend>{t.choose}</legend>
          <div className="radios">
            {options.map(({ target_type, action, active }, i) => (
              <label key={i}>
                <input
                  type="radio"
                  name="decision"
                  disabled={active}
                  checked={choice === String(i)}
                  onChange={() => setChoice(String(i))}
                />
                {(t.choices[action] as Record<string, string>)[target_type]}
                {active && ` (${t.activeNow})`}
              </label>
            ))}
            <label>
              <input type="radio" name="decision" checked={dismiss} onChange={() => setChoice(DISMISS)} />
              {t.dismiss}
            </label>
          </div>
          <p className="err" id="choice-error" role="alert">
            {missing === 'choice' && t.missingChoice}
          </p>
        </fieldset>
        <div className="field">
          <label htmlFor="reason">{dismiss ? t.note : t.reason}</label>
          <textarea
            id="reason"
            rows={4}
            maxLength={REASON_MAX}
            value={text}
            onChange={({ target }) => {
              setText(target.value);
              setMissing(null);
            }}
            aria-invalid={missing === 'reason'}
            aria-describedby="reason-hint reason-error"
          />
          <p className="sub" id="reason-hint">
            {dismiss ? t.noteHint : t.reasonHint}
          </p>
          <p className="err" id="reason-error" role="alert">
            {missing === 'reason' ? t.missingReason : error}
          </p>
        </div>
        <div className="actions start">
          <button className={dismiss ? 'btn primary' : 'btn danger'} aria-disabled={pending !== null}>
            {dismiss ? t.applyDismiss : t.apply}
          </button>
        </div>
      </form>
    </>
  );
}
