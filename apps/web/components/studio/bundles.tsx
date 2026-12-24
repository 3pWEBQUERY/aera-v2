'use client';
import { BUNDLE_MIN } from '@aera/core/passes';
import { imagePath } from '@/lib/images';
import { useArea } from '../area/area';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { PriceLine } from '../page-parts';

/** Bundles des Creators. Anlegen lässt sich eines, sobald es genug dafür gibt (E-9). */
export function Bundles() {
  const messages = useMessages();
  const locale = useLocale();
  const t = messages.packs;
  const { data, open } = useArea();
  const enough =
    [...data.products, ...data.courses].filter((item) => item.status === 'published').length >= BUNDLE_MIN;
  return (
    <section className="group" aria-labelledby="bundles">
      <div className="between">
        <h2 id="bundles">{t.bundles}</h2>
        {enough && (
          <button type="button" className="btn small" onClick={() => open({ kind: 'bundle' })}>
            <Icon name="plus" size={16} />
            {t.addBundle}
          </button>
        )}
      </div>
      {!data.bundles.length && <p className="sub">{enough ? t.bundlesText : t.needsProducts}</p>}
      {data.bundles.length > 0 && (
        <div className="offers">
          {data.bundles.map((bundle) => (
            <div className="offer" key={bundle.id}>
              {bundle.cover && <img className="pic" src={imagePath(bundle.cover)} alt="" />}
              {bundle.status === 'draft' && <span className="tag warn">{t.draft}</span>}
              <h3>{bundle.name}</h3>
              <PriceLine
                prices={bundle.prices}
                currency={data.creator.default_currency}
                t={messages}
                locale={locale}
              />
              <p className="sub">{t.count(bundle.product_ids.length, bundle.course_ids.length)}</p>
              {bundle.status === 'published' && !bundle.complete && <p className="todo">{t.incomplete}</p>}
              <button
                type="button"
                className="btn small"
                aria-label={`${bundle.name}: ${t.editBundle}`}
                onClick={() => open({ kind: 'bundle', id: bundle.id })}
              >
                <Icon name="edit" size={16} />
                {t.editBundle}
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
