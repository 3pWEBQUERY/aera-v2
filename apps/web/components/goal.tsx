import { goalPercent } from '@aera/core/goals';
import { formatPrice } from '@/lib/money';
import { postDate } from '@/lib/post-time';
import type { PublicGoal } from '@/lib/types';
import type { Locale, Messages } from '@/messages';
import { BuyButton } from './checkout/context';

/** Balken mit dem Stand. Über dem Ziel bleibt er voll, die Zahl daneben zählt weiter. */
export const GoalBar = ({ percent, label }: { percent: number; label: string }) => (
  <div
    className="goal-bar"
    role="progressbar"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={Math.min(100, percent)}
    aria-valuetext={label}
  >
    <i style={{ width: `${Math.min(100, percent)}%` }} />
  </div>
);

/** Betrag, Balken und Stand eines Finanzierungsziels, gleich auf der Seite und im Studio. */
export function GoalProgress({
  goal,
  t,
  locale,
  zone,
}: {
  goal: PublicGoal;
  t: Messages['goals'];
  locale: Locale;
  zone: string;
}) {
  const percent = goalPercent(goal);
  const ended = goal.state === 'ended';
  const facts = [
    percent >= 100 && t.reached,
    t.people(goal.supporters),
    ended ? t.ended : goal.ends_at && t.until(postDate(goal.ends_at, zone, locale)),
  ].filter(Boolean);
  return (
    <div className="goal-progress">
      <p className="goal-sum">
        <span>
          <strong>{formatPrice(goal.raised_minor, goal.currency)}</strong>{' '}
          {t.of(formatPrice(goal.target_minor, goal.currency))}
        </span>
        <b>{t.percent(percent)}</b>
      </p>
      <GoalBar percent={percent} label={t.progress(percent)} />
      <p className="sub">{facts.join(' · ')}</p>
    </div>
  );
}

/** Finanzierungsziel auf der Seite des Creators (E-11). */
export function SiteGoal({
  goal,
  name,
  currency,
  tips,
  offers,
  preview,
  t,
  locale,
}: {
  goal: PublicGoal;
  name: string;
  /** In dieser Währung gibt man Trinkgeld. */
  currency: string;
  tips: boolean;
  /** Sprungziel der Angebote, wenn es welche gibt und sie zum Ziel zählen. */
  offers: string | null;
  preview?: boolean;
  t: Messages['goals'];
  locale: Locale;
}) {
  const running = goal.state === 'running';
  return (
    <div className="goal">
      <h3>{goal.title}</h3>
      {goal.text && <p className="offer-text">{goal.text}</p>}
      <GoalProgress goal={goal} t={t} locale={locale} zone="Europe/Zurich" />
      {running && (tips || offers) && (
        <>
          <div className="goal-acts">
            {tips && (
              <BuyButton preview={preview} item={{ kind: 'tip', currency }}>
                {t.support}
              </BuyButton>
            )}
            {offers && (
              <a className={tips ? 'btn' : 'bbtn'} href={offers}>
                {t.offers}
              </a>
            )}
          </div>
          <p className="sub">
            {t.countsPublic[goal.counts]} {t.direct(name)}
          </p>
        </>
      )}
    </div>
  );
}
