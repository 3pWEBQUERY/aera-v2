'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { CampaignDetail, Milestone, MilestoneChange, Proposal } from '@aera/core/market';
import { api, ApiError } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import { sponsorCopy } from '@/lib/sponsor-copy';
import { useLocale } from '../i18n';
import { openDesk } from './market-shared';
import s from './ecosystem.module.css';
import m from './market.module.css';
import c from './sponsor-center.module.css';

type Event = { key: string; date: string; title: string; partner: Proposal; task?: Milestone; href?: string };
export function SponsorCenter({ data, disabled }: { data: CampaignDetail; disabled: boolean }) {
  const locale = useLocale();
  const t = sponsorCopy(locale);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, fail] = useState('');
  const [filter, choose] = useState('');
  const { row, owner } = data;
  const partners = data.proposals.filter((p) => p.invoices?.length);
  if (!partners.length) return null;
  const show = filter && partners.some((p) => p.id === filter) ? filter : '';
  const active = show ? partners.filter((p) => p.id === show) : partners;
  const writable = !['hidden', 'archived'].includes(row.state);
  const busy = disabled || pending;
  const requestPath = (id: string) => (owner ? '/anfragen/' : '/studio/anfragen/') + id;
  const date = (iso: string, clock = false) =>
    new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
      ...(clock && { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }),
    }).format(new Date(iso));
  function change(input: MilestoneChange, form?: HTMLFormElement) {
    if (busy) return;
    fail('');
    start(async () => {
      try {
        await api('POST', '/me/partnerships/milestones', input);
        form?.reset();
        router.refresh();
      } catch (err) {
        fail(t(err instanceof ApiError && err.code === 'revision_changed' ? 'stale' : 'failed'));
      }
    });
  }
  const events: Event[] = [];
  for (const partner of active) {
    for (const task of partner.milestones ?? []) {
      events.push({ key: task.id, date: task.day, title: task.title, partner, task });
    }
    for (const invoice of partner.invoices ?? []) {
      const request =
        invoice.period === 1 ? partner.order : partner.followups.find((x) => x.period === invoice.period);
      const open = request && ['open', 'accepted', 'delivering'].includes(request.state);
      if (request && (!open || !invoice.due)) continue;
      if (!request && !writable) continue;
      events.push({
        key: partner.id + '-' + invoice.period,
        date: invoice.due ?? invoice.start,
        partner,
        title: t(request ? 'due' : 'book') + ' · ' + t('month') + ' ' + invoice.period,
        href: request
          ? requestPath(request.id)
          : owner && invoice.start === partner.next_period
            ? openDesk(row.id, partner.id)
            : undefined,
      });
    }
  }
  events.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
  return (
    <section className={s.box}>
      <div className={s.row}>
        <h2>{t('calendar')}</h2>
        {partners.length > 1 && (
          <label className={s.field}>
            Creator
            <select value={show} onChange={(e) => choose(e.target.value)}>
              <option value="">∑ {partners.length}</option>
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  @{p.handle}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {!!events.length && (
        <ol className={c.agenda}>
          {events.map(({ key, date: day, title, partner, task, href }) => (
            <li key={key} data-done={task?.done}>
              <time dateTime={day}>{date(day, day.includes('T'))}</time>
              <div>
                <small>@{partner.handle}</small>
                {task ? (
                  <label className={m.check}>
                    <input
                      type="checkbox"
                      checked={task.done}
                      disabled={!writable || busy}
                      onChange={(e) =>
                        change({
                          action: 'set',
                          proposal: partner.id,
                          id: task.id,
                          revision: task.revision,
                          done: e.target.checked,
                        })
                      }
                    />
                    <span>{task.title}</span>
                  </label>
                ) : href ? (
                  <a href={href}>{title} →</a>
                ) : (
                  <strong>{title}</strong>
                )}
              </div>
              {task && writable && task.creator_side !== owner && (
                <button
                  type="button"
                  className="btn small"
                  disabled={busy}
                  onClick={() => {
                    if (confirm(t('remove') + ' · ' + task.title + '?'))
                      change({
                        action: 'remove',
                        proposal: partner.id,
                        id: task.id,
                        revision: task.revision,
                      });
                  }}
                >
                  {t('remove')}
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
      {writable && (
        <details className={m.more}>
          <summary>+ {t('newDate')}</summary>
          <form
            key={show}
            className={c.form}
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const fields = new FormData(form);
              change(
                {
                  action: 'add',
                  title: String(fields.get('title')),
                  day: String(fields.get('day')),
                  proposal: String(fields.get('proposal')),
                },
                form,
              );
            }}
          >
            {active.length > 1 ? (
              <label className={s.field}>
                Creator
                <select required name="proposal" defaultValue="">
                  <option value="" disabled>
                    —
                  </option>
                  {active.map((p) => (
                    <option key={p.id} value={p.id}>
                      @{p.handle}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <input type="hidden" name="proposal" value={active[0]!.id} />
            )}
            <label className={s.field}>
              {t('appointment')}
              <input name="title" required maxLength={120} pattern=".*\S.*" autoComplete="off" />
            </label>
            <label className={s.field}>
              {t('day')}
              <input name="day" type="date" required min="2000-01-01" max="2199-12-31" />
            </label>
            <button type="submit" disabled={busy} className="btn primary">
              {t('newDate')}
            </button>
          </form>
        </details>
      )}
      {error && (
        <p role="alert">
          {error} <a href="">{t('reload')}</a>
        </p>
      )}
      <div className={c.accounts}>
        <h3>{t('billing')}</h3>
        {row.months > 1 && <small>{t('separate')}</small>}
        {active.map((p) => {
          const invoices = p.invoices ?? [];
          const paid = invoices.reduce((sum, x) => sum + x.paid, 0);
          return (
            <details key={p.id} open={active.length === 1}>
              <summary>
                <strong>@{p.handle}</strong> · {formatPrice(paid, row.currency)} /{' '}
                {formatPrice(p.amount * row.months, row.currency)}
              </summary>
              <ol className={c.ledger}>
                {invoices.map((x) => (
                  <li key={x.period}>
                    <div>
                      {x.request ? (
                        <a href={requestPath(x.request)}>
                          {t('month')} {x.period} ↗
                        </a>
                      ) : (
                        <strong>
                          {t('month')} {x.period}
                        </strong>
                      )}
                      <small>{date(x.paid_at ?? x.start)}</small>
                    </div>
                    <span data-paid={x.status === 'paid'}>{t(x.status)}</span>
                    <div>
                      <strong>{formatPrice(x.request ? x.paid : p.amount, row.currency)}</strong>
                      {!!x.refunded && (
                        <small>
                          {t('refund')} · {formatPrice(x.refunded, row.currency)}
                        </small>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </details>
          );
        })}
      </div>
      {active.some((p) => p.sales) && (
        <section className={c.accounts}>
          <h3>{t('sales')}</h3>
          {active
            .filter((p) => p.sales)
            .map((p) => (
              <div key={p.id} className={s.row}>
                <div>
                  <strong>@{p.handle}</strong>
                  {!owner && !p.placement?.linked?.share_sales && <small> · {t('onlyYou')}</small>}
                </div>
                {p.sales!.length ? (
                  p.sales!.map((x) => (
                    <strong key={x.currency}>
                      {x.count} · {formatPrice(x.amount, x.currency)}
                    </strong>
                  ))
                ) : (
                  <span>0</span>
                )}
              </div>
            ))}
          <small>{t('scope')}</small>
        </section>
      )}
    </section>
  );
}
