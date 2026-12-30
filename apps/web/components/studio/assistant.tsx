'use client';
import {
  BRIEF_MAX,
  DRAFT_KINDS,
  DRAFT_MAX,
  DRAFT_TONES,
  type AssistantReport,
  type DraftInput,
  type Forecast,
} from '@aera/core/assistant';
import { TRIGGERS, type Trigger } from '@aera/core/automations';
import { addDays } from '@aera/core/time';
import { formatLocale } from '@aera/core/translation';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import { useArea } from '../area/area';
import { AstraStudio } from '../astra/assistant';
import { FirstSale } from '../area/first-sale';
import { Checklist, OverviewUnavailable, TaskRows } from '../area/progress';
import { useLocale, useMessages } from '../i18n';
import { useAction } from '../use-action';
import { Shell } from './shell';
import { messageWorkflow, nextAction } from '@/lib/assistant';
import styles from './assistant.module.css';

type Kind = DraftInput['kind'];
type Compose = (kind: Kind, trigger?: Trigger) => void;

function NextSteps({ report, compose }: { report: AssistantReport; compose: Compose }) {
  const { home, creator } = useArea().data;
  const { assistant: t, studio } = useMessages();
  const tasks = home?.tasks.filter(
    (item) => !(home.first_sale === 'payout' && ['review', 'payout_requirements'].includes(item.kind)),
  );
  const action = nextAction(report);
  const trigger = action === 'after' ? 'purchased' : 'followed';
  const draft = action === 'low' ? 'offer' : action === 'quiet' ? 'post' : 'message';
  const first = home?.first_sale;
  return (
    <>
      {creator.status !== 'published' ? (
        <Checklist />
      ) : !home ? (
        <OverviewUnavailable />
      ) : (
        <>
          {first && first !== 'confirmed' && <FirstSale />}
          {!!tasks?.length && (
            <section className="panel" aria-label={studio.start}>
              <TaskRows home={{ ...home, tasks }} />
            </section>
          )}
        </>
      )}
      <section className={`panel inner stack ${styles.focus}`} aria-labelledby="next-step">
        <h2 id="next-step">{t.next}</h2>
        <p className="sub">
          {t.small} · {t.visits} {report.visits} · {t.buyers} {report.buyers}
        </p>
        {first === 'offer' || first === 'payout' || !home ? (
          <div className={styles.row}>
            <button className="btn small" type="button" onClick={() => compose('offer')}>
              {t.draft} · {t.offer}
            </button>
            <Link href="/studio/angebote" className="btn quiet small">
              {studio.offers}
            </Link>
          </div>
        ) : (
          <>
            <strong>{t[action]}</strong>
            <div className={styles.row}>
              {action === 'low' ? (
                <Link className="btn small primary" href="/studio/angebote/tests">
                  {t.test}
                </Link>
              ) : action === 'quiet' ? (
                <Link className="btn small primary" href="/studio/kurzlinks">
                  {studio.tracking}
                </Link>
              ) : (
                <Link className="btn small primary" href={`/studio/automationen?anlass=${trigger}#vorlagen`}>
                  {t.workflows}
                </Link>
              )}
              <button type="button" className="btn small" onClick={() => compose(draft, trigger)}>
                {t.draft} · {t[draft]}
              </button>
            </div>
          </>
        )}
      </section>
    </>
  );
}

function Outlook({ item, today }: { item: Forecast; today: string }) {
  const { assistant: t } = useMessages();
  const locale = formatLocale(useLocale());
  const money = (minor: number) => formatPrice(minor, item.currency);
  const day = (offset: number) =>
    new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
      new Date(addDays(today, offset)),
    );
  const weeks = item.weeks_minor;
  const peak = Math.max(1, ...weeks);
  const sum = (from: number) => weeks.slice(from, from + 4).reduce((a, b) => a + b, 0);
  return (
    <article className={styles.history} aria-label={item.currency}>
      <dl className={styles.amounts}>
        <div>
          <dt>{t.before}</dt>
          <dd>{money(sum(0))}</dd>
        </div>
        <div>
          <dt>{t.small}</dt>
          <dd>{money(sum(4))}</dd>
        </div>
        <div>
          <dt>
            {t.future} · {day(0)} – {day(27)}
          </dt>
          <dd>{item.estimate_minor === null ? '—' : money(item.estimate_minor)}</dd>
        </div>
      </dl>
      {item.estimate_minor === null && <p className="sub">{t.few}</p>}
      <details>
        <summary>
          {t.history} · {item.currency}
        </summary>
        <ol>
          {weeks.map((amount, i) => (
            <li key={i}>
              <span>
                {day(i * 7 - 56)} – {day(i * 7 - 50)}
              </span>
              <span className={styles.bar} aria-hidden="true">
                <i style={{ width: `${(100 * amount) / peak}%` }} />
              </span>
              <span>{money(amount)}</span>
            </li>
          ))}
        </ol>
      </details>
    </article>
  );
}

function ForecastPanel({ report }: { report: AssistantReport }) {
  const { assistant: t, studio } = useMessages();
  return (
    <section
      id="prognose"
      aria-labelledby="forecast-title"
      className={`panel inner stack ${styles.forecast}`}
    >
      <div className="between">
        <h2 id="forecast-title">{t.forecast}</h2>
        <Link href="/studio/auswertungen" className="btn quiet small">
          {studio.stats}
        </Link>
      </div>
      {report.forecasts.length ? (
        report.forecasts.map((item) => <Outlook key={item.currency} item={item} today={report.today} />)
      ) : (
        <p>{t.few}</p>
      )}
      <p className="sub">{t.basis}</p>
    </section>
  );
}

function Writer({
  ai,
  kind,
  onKind,
  trigger,
  onTrigger,
}: {
  ai: boolean;
  kind: Kind;
  onKind: (kind: Kind) => void;
  trigger: Trigger;
  onTrigger: (trigger: Trigger) => void;
}) {
  const { assistant: t, area, automations, studio } = useMessages();
  const locale = useLocale();
  const { data, open, say } = useArea();
  const [tone, setTone] = useState<DraftInput['tone']>('warm');
  const [brief, setBrief] = useState('');
  const [consent, setConsent] = useState(false);
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState<{ text: string; kind: Kind; ai: boolean }>();
  const field = useRef<HTMLTextAreaElement>(null);
  const { run, pending, error } = useAction();
  const ready = brief.trim().length >= 3 && pending === null;
  const generate = (withAI: boolean) => {
    if (!ready || (withAI && (!ai || !consent))) return;
    void run('draft', async () => {
      setFailed(false);
      try {
        const draft = withAI
          ? await api<{ text: string }>('POST', '/studio/assistant/draft', {
              kind,
              tone,
              brief,
              locale,
              consent: true,
            } satisfies DraftInput)
          : { text: t[`${kind}Text`].replace('[X]', () => brief.trim()) };
        setResult({ text: draft.text, kind, ai: withAI });
        requestAnimationFrame(() => field.current?.focus());
      } catch (err) {
        if (err instanceof ApiError && [409, 503].includes(err.status)) setFailed(true);
        else throw err;
      } finally {
        if (withAI) setConsent(false);
      }
    });
  };
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      say(area.copied);
    } catch {
      field.current?.focus();
      field.current?.select();
    }
  };
  return (
    <section className={`panel inner stack ${styles.writer}`} id="entwurf" aria-labelledby="writer-title">
      <h2 id="writer-title">{t.draft}</h2>
      <div className={styles.fields}>
        <label className="field">
          {t.kind}
          <select disabled={!!pending} value={kind} onChange={(e) => onKind(e.target.value as Kind)}>
            {DRAFT_KINDS.map((k) => (
              <option value={k} key={k}>
                {t[k]}
              </option>
            ))}
          </select>
        </label>
        {ai && (
          <label className="field">
            {t.tone}
            <select
              disabled={!!pending}
              value={tone}
              onChange={(e) => setTone(e.target.value as DraftInput['tone'])}
            >
              {DRAFT_TONES.map((k) => (
                <option value={k} key={k}>
                  {t[k]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="field">
        <label htmlFor="brief">{t.brief}</label>
        <textarea
          rows={3}
          id="brief"
          readOnly={!!pending}
          value={brief}
          maxLength={BRIEF_MAX}
          onChange={(e) => {
            setBrief(e.target.value);
            setConsent(false);
          }}
        />
      </div>
      {ai ? (
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={consent}
            disabled={!!pending}
            onChange={(e) => setConsent(e.target.checked)}
          />
          {t.consent}
        </label>
      ) : (
        <p className="sub">{t.offline}</p>
      )}
      <div className={styles.row} aria-busy={!!pending}>
        {ai && (
          <button
            type="button"
            className="btn primary"
            disabled={!ready || !consent}
            onClick={() => generate(true)}
          >
            {pending ? '…' : t.ai}
          </button>
        )}
        <button type="button" className="btn" disabled={!ready} onClick={() => generate(false)}>
          {t.local}
        </button>
      </div>
      {(failed || error) && (
        <p role="alert" className="err">
          {failed ? t.unavailable : error}
        </p>
      )}
      {result && (
        <>
          <div className="field">
            <label htmlFor="result">
              {t.result} · {t[result.kind]}
              {result.ai && ' · OpenAI'}
            </label>
            <textarea
              id="result"
              ref={field}
              rows={7}
              value={result.text}
              maxLength={DRAFT_MAX}
              readOnly={!!pending}
              onChange={(e) => setResult({ ...result, text: e.target.value })}
            />
            <p className="sub">{t.review}</p>
          </div>
          {result.kind === 'message' && (
            <label className="field">
              {automations.trigger}
              <select value={trigger} onChange={(e) => onTrigger(e.target.value as Trigger)}>
                {TRIGGERS.map((k) => (
                  <option key={k} value={k}>
                    {automations.triggers[k]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className={styles.row}>
            <button
              type="button"
              className="btn small"
              disabled={!result.text.trim()}
              onClick={() => void copy(result.text)}
            >
              {area.copy}
            </button>
            {result.kind === 'message' && (
              <button
                type="button"
                className="btn small primary"
                disabled={!result.text.trim()}
                onClick={() =>
                  open({
                    kind: 'automation',
                    first: messageWorkflow(automations.names[trigger], trigger, [0, result.text]),
                  })
                }
              >
                {t.transfer}
              </button>
            )}
            {result.kind === 'post' && data.features.some((f) => f.key === 'posts' && f.enabled) && (
              <button
                type="button"
                className="btn small primary"
                disabled={!result.text.trim()}
                onClick={() => open({ kind: 'post', initialText: result.text })}
              >
                {t.open} · {t.post}
              </button>
            )}
            {result.kind === 'offer' && (
              <Link href="/studio/angebote/tests" className="btn small">
                {t.test}
              </Link>
            )}
            {result.kind === 'campaign' && (
              <Link href="/studio/aktionsseiten" className="btn small">
                {studio.campaigns}
              </Link>
            )}
            {result.kind === 'pitch' && (
              <Link href="/kooperationen" className="btn small">
                {studio.collab}
              </Link>
            )}
          </div>
        </>
      )}
    </section>
  );
}

export function CreatorAssistant({ report, initial }: { report: AssistantReport; initial: string }) {
  const { assistant: t } = useMessages();
  const [kind, setKind] = useState<Kind>(DRAFT_KINDS.find((k) => k === initial) ?? 'post');
  const [trigger, setTrigger] = useState<Trigger>('member_started');
  const compose: Compose = (format, event) => {
    setKind(format);
    if (event) setTrigger(event);
    document.getElementById('brief')?.focus();
  };
  return (
    <Shell
      view="assistant"
      actions={
        <Link href="/studio/automationen#vorlagen" className="btn small">
          {t.workflows}
        </Link>
      }
    >
      <AstraStudio />
      {!report.live && <p className="note">{t.practice}</p>}
      <NextSteps report={report} compose={compose} />
      <div className={styles.columns}>
        <Writer ai={report.ai} kind={kind} onKind={setKind} trigger={trigger} onTrigger={setTrigger} />
        <ForecastPanel report={report} />
      </div>
    </Shell>
  );
}
