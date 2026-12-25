import type { OverlayShow } from '@aera/core/stream';
import { formatPrice } from '@/lib/money';
import { use } from 'react';
import { loadMessages } from '@/messages';

/** Liste der Unterstützer oder Finanzierungsziel, wie sie im Stream aussieht. Masse in `--u`, einem Hundertstel der Breite der Quelle. */
export function OverlayCard({ kind, period, design, locale, items, goal }: OverlayShow) {
  const { stream: t, goals } = use(loadMessages(locale));
  const List = kind === 'top' ? 'ol' : 'ul';
  const card = {
    className: design.background ? 'overlay-card' : 'overlay-card bare',
    style: { background: design.background ?? undefined, color: design.color },
  };
  if (kind === 'goal') {
    if (!goal) return null;
    const { percent, amounts } = goal;
    const sum = (minor: number) => formatPrice(minor, amounts!.currency);
    return (
      <div {...card}>
        <strong>{goal.title}</strong>
        <p className="overlay-goal">
          <b>{goals.percent(percent)}</b>
          {amounts && (
            <span>
              {sum(amounts.raised_minor)} {goals.of(sum(amounts.target_minor))}
            </span>
          )}
        </p>
        <div className="overlay-bar" aria-hidden="true">
          <i style={{ width: `${Math.min(100, percent)}%` }} />
        </div>
        <p>
          {[
            percent >= 100 && goals.reached,
            goal.state === 'ended' && goals.ended,
            goals.people(goal.supporters),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
    );
  }
  return (
    <div {...card}>
      <strong>{kind === 'top' ? t.topTitle[period] : t.recentTitle}</strong>
      {items.length ? (
        <List>
          {items.map(({ name, amount }, index) => (
            <li key={index}>
              {kind === 'top' && <span className="overlay-rank">{index + 1}</span>}
              <span className="overlay-name">{name || t.nobody}</span>
              {amount && (
                <span className="overlay-sum">{formatPrice(amount.amount_minor, amount.currency)}</span>
              )}
            </li>
          ))}
        </List>
      ) : (
        <p>{t.nobodyYet}</p>
      )}
    </div>
  );
}
