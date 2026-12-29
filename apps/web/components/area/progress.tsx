'use client';
import Link from 'next/link';
import { formatPrice } from '@/lib/money';
import type { AreaData } from '@/lib/area';
import { postTime } from '@/lib/post-time';
import { may } from '@/lib/team';
import type { PublishState } from '@/lib/types';
import type { Messages } from '@/messages';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { taskAt, taskOf, useArea } from './area';
import { FirstSale, type Preview } from './first-sale';
import { useSaleProgress } from './sale-progress';
import { hostOf } from '@/lib/images';

type Item = PublishState['checklist'][number];

/** Titel, Erklärung und Beschriftung der Schaltfläche zu einem Punkt. */
function describe({ key, done }: Item, data: AreaData, area: Messages['area']): [string, string, string] {
  const t = area.checklist;
  const { user, guardian, posts, tiers, payout, creator, state } = data;
  switch (key) {
    case 'guardian_consent':
      return [
        t.guardian,
        t.guardianText[guardian],
        guardian === 'requested' ? t.guardianView : t.guardianAsk,
      ];
    case 'second_factor':
      return [
        t.factor,
        !done ? t.factorText : user.mfa_methods.includes('totp') ? t.factorDone : t.factorSpare,
        area.setUp,
      ];
    case 'first_post': {
      const draft = posts.find((p) => p.status === 'draft');
      if (done) return [t.post, t.postDone, ''];
      return draft
        ? [t.post, t.postDraft(draft.title || area.untitled), t.resume]
        : [t.post, t.postText, t.postAction];
    }
    case 'tiers_ready': {
      const open = tiers.find((tier) => tier.status === 'draft');
      if (done) return [t.tiers, t.tiersDone, ''];
      if (!open) return [t.tiersNew, t.tiersNone, t.tiersNew];
      return [t.tiers, (open.benefits.length ? t.tiersDraft : t.tiersText)(open.name), t.tiersAction];
    }
    case 'payout_account':
      return [
        t.payout,
        payout.review_status === 'rejected'
          ? t.payoutRejected
          : {
              not_started: t.payoutText,
              requirements_due: payout.holder === 'guardian' ? t.payoutGuardianDue : t.payoutDue,
              verifying: payout.holder === 'guardian' ? t.payoutGuardianWait : t.payoutWait,
              active: t.payoutDone,
            }[payout.status],
        payout.status === 'verifying' ? t.view : area.setUp,
      ];
    case 'link_channel':
      return [t.channel, done ? t.channelDone : t.channelText, t.channelAction];
    case 'publish_page':
      return [
        t.publish,
        state.can_publish ? t.publishReady(hostOf(creator.url)) : t.publishText,
        t.publishAction,
      ];
  }
}

function Row({
  title,
  text,
  state,
  action,
}: {
  title: string;
  text?: string;
  state?: 'done' | 'wait';
  action?: React.ReactNode;
}) {
  const t = useMessages().area.checklist;
  return (
    <li className={`task ${state ?? ''}`}>
      <span className="dot">
        <Icon name={state === 'wait' ? 'clock' : 'ok'} size={14} />
      </span>
      <span>
        <strong>
          {title}
          {state === 'done' && <span className="vh">, {t.done}</span>}
        </strong>
        {text && <small>{text}</small>}
      </span>
      {action}
    </li>
  );
}

/** Der Weg bis zum Livegang (MB-5, MB-6). */
export function Checklist({ lead }: { lead?: string }) {
  const t = useMessages().area;
  const { data, open } = useArea();
  const { checklist } = data.state;
  const waiting = ({ key }: Item) =>
    (key === 'guardian_consent' && data.guardian === 'requested') ||
    (key === 'payout_account' && data.payout.status === 'verifying');
  const must = checklist.filter((i) => i.required && !i.done && i.key !== 'publish_page');
  const next =
    must.find((i) => !waiting(i)) ??
    (data.state.can_publish ? checklist.find((i) => i.key === 'publish_page') : undefined);
  // Die nächste mögliche Aktion bleibt auch auf kleinen Bildschirmen über den erledigten Aufgaben.
  const ordered = next ? [next, ...checklist.filter((item) => item !== next)] : checklist;
  const before = [
    ...t.checklist.onboarding,
    ...(data.creator.cover || data.creator.avatar ? [t.checklist.look] : []),
  ];
  const total = checklist.length + before.length;
  const done = checklist.filter((i) => i.done).length + before.length;
  return (
    <section className="progress" aria-labelledby="progress-title">
      <header>
        <h2 id="progress-title">{must.length ? t.checklist.left(must.length) : t.checklist.ready}</h2>
        {lead && <p className="sub">{lead}</p>}
        <div className="meter" role="img" aria-label={t.checklist.progress(done, total)}>
          {Array.from({ length: total }, (_, i) => (
            <i key={i} className={i < done ? 'on' : ''} />
          ))}
        </div>
      </header>
      <ul>
        {ordered.map((item) => {
          const [title, text, label] = describe(item, data, t);
          const style = item === next ? 'btn small primary' : 'btn small';
          const task = taskOf(item.key, data);
          return (
            <Row
              key={item.key}
              title={title}
              text={text}
              state={item.done ? 'done' : waiting(item) ? 'wait' : undefined}
              action={
                item.done ? null : task ? (
                  <button type="button" className={style} onClick={() => open(task)}>
                    {label}
                  </button>
                ) : (
                  <a className={style} href={item.target_path} aria-label={title}>
                    {label}
                  </a>
                )
              }
            />
          );
        })}
      </ul>
      <ul className="before">
        {before.map((title) => (
          <Row key={title} title={title} state="done" />
        ))}
      </ul>
    </section>
  );
}

/** Offene Aufgaben; jede führt an die passende Stelle. */
export function TaskRows({ home }: { home: NonNullable<AreaData['home']> }) {
  const { area: t, inbox } = useMessages();
  const locale = useLocale();
  const { data, open } = useArea();
  return (
    <ul>
      {home.tasks.map((item) => {
        const task = taskAt(item.target_path, data);
        const label = `${t.overview.open}: ${item.title}`;
        return (
          <Row
            key={item.title}
            title={item.title}
            text={
              item.due_at
                ? `${inbox.due} ${inbox.dueBy(postTime(item.due_at, data.user.time_zone, locale))}`
                : undefined
            }
            action={
              ['paid_message_due', 'request_due', 'call_soon', 'question_due', 'members_fading'].includes(
                item.kind,
              ) ? (
                <Link className="btn small" aria-label={label} href={item.target_path}>
                  {t.overview.open}
                </Link>
              ) : (
                task && (
                  <button type="button" className="btn small" aria-label={label} onClick={() => open(task)}>
                    {t.overview.open}
                  </button>
                )
              )
            }
          />
        );
      })}
      {!home.tasks.length && (
        <Row
          title={t.overview.none}
          text={may(data.user, 'editorial') ? t.overview.noneText : undefined}
          state="done"
          action={
            may(data.user, 'editorial') && (
              <button type="button" className="btn small" onClick={() => open({ kind: 'post' })}>
                {t.checklist.postAction}
              </button>
            )
          }
        />
      )}
    </ul>
  );
}

/** Ersetzt die Checkliste, sobald die Seite öffentlich ist (MB-9). */
export function Overview({ home, onPreview }: { home: NonNullable<AreaData['home']>; onPreview?: Preview }) {
  const t = useMessages().area;
  const { hidden } = useSaleProgress(useArea().data.creator);
  const guide = !hidden && home.first_sale;
  // In der Seitenübersicht ersetzt der hervorgehobene Schritt die identische Aufgabe.
  const featured = home.tasks.find(({ kind }) =>
    guide === 'payout'
      ? kind === 'payout_requirements' || kind === 'review'
      : guide === 'offer' && kind === 'checklist',
  );
  const tasks = home.tasks.filter((task) => task !== featured);
  const numbers: [string, string][] = [
    [t.overview.revenue, home.revenue_month.map((m) => formatPrice(m.amount_minor, m.currency)).join(' + ')],
    [t.overview.members, String(home.new_members_month)],
    [t.overview.followers, String(home.new_followers_month)],
  ];
  return (
    <section className="progress" aria-labelledby="progress-title">
      <header>
        <h2 id="progress-title">{t.overview.title}</h2>
        <p className="sub">{t.overview.lead}</p>
      </header>
      <dl className="numbers">
        {numbers.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {home.first_sale && <FirstSale onPreview={onPreview} />}
      {(tasks.length > 0 || !guide) && (
        <>
          <h3 className="vh">{t.overview.tasks}</h3>
          <TaskRows home={{ ...home, tasks }} />
        </>
      )}
    </section>
  );
}

export function OverviewUnavailable() {
  const { area, crash } = useMessages();
  const { refresh } = useArea();
  return (
    <div className="panel inner" role="status">
      <p>{area.overviewUnavailable}</p>
      <button type="button" className="btn small" onClick={refresh}>
        {crash.retry}
      </button>
    </div>
  );
}

export function Progress({ lead, onPreview }: { lead?: string; onPreview?: Preview }) {
  const { home, creator } = useArea().data;
  if (home) return <Overview home={home} onPreview={onPreview} />;
  return creator.status === 'published' ? <OverviewUnavailable /> : <Checklist lead={lead} />;
}
