'use client';
import { BUNDLE_MIN } from '@aera/core/passes';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { OfferRow } from './offer-row';

/** Bundles des Creators. Anlegen lässt sich eines, sobald es genug dafür gibt (E-9). */
export function Bundles() {
  const t = useMessages().packs;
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
      {data.bundles.length ? (
        <ul className="panel">
          {data.bundles.map((bundle) => (
            <OfferRow
              key={bundle.id}
              item={bundle}
              icon="collections"
              action={t.editBundle}
              tag={bundle.status === 'draft' ? t.draft : null}
              onClick={() => open({ kind: 'bundle', id: bundle.id })}
            >
              <small>{t.count(bundle.product_ids.length, bundle.course_ids.length)}</small>
              {bundle.status === 'published' && !bundle.complete && (
                <small className="todo">{t.incomplete}</small>
              )}
            </OfferRow>
          ))}
        </ul>
      ) : (
        <p className="panel nothing">{enough ? t.bundlesText : t.needsProducts}</p>
      )}
    </section>
  );
}
