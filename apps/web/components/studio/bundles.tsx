'use client';
import { CatalogMore, CatalogSearch, useCatalog } from '../area/catalog';
import { useArea } from '../area/area';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { OfferRow } from './offer-row';

/** Bundles des Creators. Anlegen lässt sich eines, sobald es genug dafür gibt (E-9). */
export function Bundles() {
  const t = useMessages().packs;
  const locale = useLocale();
  const { data, open } = useArea();
  const list = useCatalog('/bundles', { items: data.bundles, next_cursor: data.bundlesCursor });
  // Eines genügt, denn die anderen Teile können von einem Partner kommen (P-2).
  const enough =
    data.productsCursor ||
    data.coursesCursor ||
    [...data.products.filter((p) => !p.goods), ...data.courses].some((item) => item.status === 'published');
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
      <CatalogSearch list={list} label={t.bundles} />
      {list.items.length ? (
        <ul className="panel">
          {list.items.map((bundle) => (
            <OfferRow
              key={bundle.id}
              item={bundle}
              icon="collections"
              action={t.editBundle}
              tag={bundle.status === 'draft' ? t.draft : null}
              onClick={() => open({ kind: 'bundle', id: bundle.id, bundle })}
            >
              <small>
                {[
                  t.count(
                    bundle.partners.reduce(
                      (sum, { products }) => sum + products.length,
                      bundle.product_ids.length,
                    ),
                    bundle.course_ids.length,
                  ),
                  bundle.partners.length > 0 &&
                    t.with(
                      new Intl.ListFormat(locale).format(bundle.partners.map((row) => row.partner.name)),
                    ),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
              {bundle.partners.some(({ status }) => status === 'invited') ? (
                <small className="todo">{t.waiting}</small>
              ) : (
                bundle.status === 'published' &&
                !bundle.complete && <small className="todo">{t.incomplete}</small>
              )}
            </OfferRow>
          ))}
        </ul>
      ) : (
        !data.bundles.length && <p className="panel nothing">{enough ? t.bundlesText : t.needsProducts}</p>
      )}
      <CatalogMore list={list} />
    </section>
  );
}
