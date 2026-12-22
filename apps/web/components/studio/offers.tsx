'use client';
import { useArea } from '../area/area';
import { Blank, Offers as Cards } from '../area/sections';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { Shell } from './shell';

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
      {!groups.length && <Blank text={t.offersOff} onClick={() => open({ kind: 'features' })} />}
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
        </section>
      ))}
    </Shell>
  );
}
