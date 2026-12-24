import type { OverlayShow } from '@aera/core/stream';
import { formatPrice } from '@/lib/money';
import { messages } from '@/messages';

/** Liste der Unterstützer, wie sie im Stream aussieht. Masse in `--u`, einem Hundertstel der Breite der Quelle. */
export function OverlayCard({ kind, period, design, locale, items }: OverlayShow) {
  const t = messages[locale].stream;
  const List = kind === 'top' ? 'ol' : 'ul';
  return (
    <div
      className={design.background ? 'overlay-card' : 'overlay-card bare'}
      style={{ background: design.background ?? undefined, color: design.color }}
    >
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
