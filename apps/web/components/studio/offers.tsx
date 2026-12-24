'use client';
import { api } from '@/lib/api';
import { useArea } from '../area/area';
import { Blank, Offers as Cards } from '../area/sections';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Bundles } from './bundles';
import { DiscountFields, readDiscount } from './discount-fields';
import { Passes } from './passes';
import { Shell } from './shell';

/** Rabatt für Mitglieder, denen es zu teuer wird (B-2). */
function RetentionDiscount() {
  const t = useMessages().studio.retention;
  const { data, say, refresh } = useArea();
  const { run, pending, error } = useAction();
  const saved = data.creator.retention_discount;
  return (
    <section className="panel" aria-labelledby="retention">
      <header>
        <h3 id="retention">{t.title}</h3>
        <p className="sub">{t.text}</p>
      </header>
      <form
        className="inner stack"
        onSubmit={(event) => {
          event.preventDefault();
          const retention_discount = readDiscount(new FormData(event.currentTarget));
          void run('save', async () => {
            await api('PATCH', '/creators/me', { retention_discount });
            say(retention_discount ? t.saved : t.off);
            refresh();
          });
        }}
      >
        <DiscountFields percent={saved?.percent ?? 0} months={saved?.months ?? 3} texts={t} />
        <p className="sub">{t.note}</p>
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button className="btn" aria-disabled={pending !== null}>
            {t.save}
          </button>
        </div>
      </form>
    </section>
  );
}

/** Stufen, Produkte und Trinkgeld, jeweils nur, was eingeschaltet ist. */
export function Offers() {
  const { area, studio: t } = useMessages();
  const { data, open } = useArea();
  const on = (key: string) => data.features.some((f) => f.key === key && f.enabled);
  const groups = [
    on('memberships') && {
      key: 'tiers' as const,
      title: t.memberships,
      add: data.tiers.length ? area.empty.tier[2] : null,
      kind: 'tier' as const,
    },
    on('shop') && {
      key: 'products' as const,
      title: t.products,
      add: data.products.length ? area.empty.product[2] : null,
      kind: 'product' as const,
    },
    on('tips') && { key: 'tips' as const, title: t.tips, add: null, kind: 'tier' as const },
  ].filter((group) => group !== false);
  return (
    <Shell view="offers">
      {!groups.length && !on('courses') && (
        <Blank text={t.offersOff} onClick={() => open({ kind: 'features' })} />
      )}
      {groups.map(({ key, title, add, kind }) => (
        <section key={key} className="group" aria-labelledby={`offers-${key}`}>
          <div className="between">
            <h2 id={`offers-${key}`}>{title}</h2>
            {add && (
              <button type="button" className="btn small" onClick={() => open({ kind })}>
                <Icon name="plus" size={16} />
                {add}
              </button>
            )}
          </div>
          <Cards only={key} />
          {key === 'tiers' && data.tiers.length > 0 && <RetentionDiscount />}
        </section>
      ))}
      {((on('shop') && data.products.length > 0) || (on('courses') && data.courses.length > 0)) && (
        <Bundles />
      )}
      {on('posts') && <Passes />}
    </Shell>
  );
}
