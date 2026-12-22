import type { Feature } from '@aera/core/onboarding';
import { brandColors } from '@/lib/color';
import { formatPrice } from '@/lib/money';
import type { Messages } from '@/messages';

export interface PageContent {
  name: string;
  avatar: string | null;
  cover: string | null;
  color: string;
  features: Feature[];
  tier: { name: string; price: number | null } | null;
  tips: boolean;
}

export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .map((word) => [...word][0] ?? '')
    .slice(0, 2)
    .join('')
    .toUpperCase() || '?';

const Lines = ({ count }: { count: number }) => (
  <div className="ghost">
    {Array.from({ length: count }, (_, i) => (
      <i key={i} />
    ))}
  </div>
);

/** Bild der Creator-Seite als Entwurf. Richtet sich nach der eigenen Breite und ist nicht bedienbar. */
export function CreatorPage({ page, t }: { page: PageContent; t: Messages['page'] }) {
  const has = (feature: Feature) => page.features.includes(feature);
  const sells = has('memberships') || has('shop') || has('tips');
  return (
    <div className="cpage" style={brandColors(page.color)} inert>
      <div className="cp">
        <div className={page.cover ? 'cp-hero' : 'cp-hero plain'}>
          {page.cover && <img src={page.cover} alt="" />}
          <div className="cp-intro">
            <div className="cp-ava">
              {page.avatar ? <img src={page.avatar} alt="" /> : initials(page.name)}
            </div>
            <p className="cp-name">{page.name.trim() || t.yourName}</p>
            <div className="cp-act">
              <span className="bbtn">{page.tier ? t.join : t.follow}</span>
              {page.tips && <span className="bbtn line">{t.tip}</span>}
            </div>
          </div>
        </div>
        <div className="cp-main">
          <section>
            <h2>{t.about}</h2>
            <Lines count={3} />
          </section>
          {sells && (
            <section data-section="offers">
              <h2>{t.offers}</h2>
              <div className="offers">
                {page.tier && (
                  <div className="offer">
                    <h3>{page.tier.name}</h3>
                    {page.tier.price !== null && (
                      <p className="price-line">
                        {formatPrice(page.tier.price)} <small>{t.month}</small>
                      </p>
                    )}
                    <Lines count={2} />
                    <span className="bbtn">{t.join}</span>
                  </div>
                )}
                {page.tips && (
                  <div className="offer">
                    <h3>{t.tip}</h3>
                    <p className="sub">{t.tipText}</p>
                    <div className="amounts">
                      {[300, 500, 1000].map((amount) => (
                        <span key={amount}>{formatPrice(amount)}</span>
                      ))}
                    </div>
                  </div>
                )}
                {!page.tier && !page.tips && <div className="ghost-box" />}
              </div>
            </section>
          )}
          {has('posts') && (
            <section>
              <h2>{t.posts}</h2>
              <div className="cp-posts">
                <div className="ghost-box" />
                <div className="ghost-box" />
              </div>
            </section>
          )}
          <p className="cp-foot">{t.badge}</p>
        </div>
      </div>
    </div>
  );
}
