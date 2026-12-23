import { pageLook } from '@/lib/color';
import { hostOf, imagePath } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import type { LinkPage, PostView, PublicPage } from '@/lib/types';
import type { Messages } from '@/messages';
import { initials } from './creator-page';
import { Icon, type IconName } from './icons';
import { sectionId } from './page-parts';
import { Follow, Foot, POST_ICONS, type SiteLinks } from './site';

const POSTS = 3;

/** Kompakte Seite für das Profil in sozialen Netzwerken: eigene Links, alle Angebote, neuste Beiträge (S-5). */
export function LinkSite({
  page,
  posts,
  t,
  links,
  signedIn,
  preview,
}: {
  page: Omit<PublicPage, 'page'> & { page: LinkPage };
  posts: PostView[];
  t: Messages;
  links: SiteLinks;
  signedIn?: boolean;
  preview?: boolean;
}) {
  const { creator, theme, tiers, products } = page;
  const offers = `${links.home}#${sectionId('offers')}`;
  const row = (key: string, icon: IconName, title: string, href: string, note?: string, external = false) => (
    <a key={key} className="link-row" href={href} rel={external ? 'noopener nofollow' : undefined}>
      <Icon name={icon} />
      <span>
        <strong>{title}</strong>
        {note && <small>{note}</small>}
      </span>
      <Icon name={external ? 'external' : 'right'} size={16} />
    </a>
  );
  const body = {
    header: () => [],
    links: (items: { title: string; url: string }[] = []) =>
      items.map(({ title, url }, i) =>
        row(`${i}`, 'link', title, url, hostOf(new URL(url).origin).replace(/^www\./, ''), true),
      ),
    offers: () => [
      ...tiers.map((tier) => {
        const price = tier.prices.find((p) => p.billing_interval === 'month');
        return row(
          tier.id,
          'memberships',
          tier.name,
          offers,
          price && `${formatPrice(price.amount_minor, price.currency)} ${t.page.month}`,
        );
      }),
      ...products.map(({ id, name, slug, prices: [price] }) =>
        row(id, 'shop', name, links.product(slug), price && formatPrice(price.amount_minor, price.currency)),
      ),
      ...(page.tips_enabled ? [row('tip', 'tips', t.page.tip, offers)] : []),
    ],
    posts: () =>
      posts
        .slice(0, POSTS)
        .map((post) => row(post.id, POST_ICONS[post.type], post.title, links.post(post.slug))),
  };
  const titles = { header: '', links: '', offers: t.area.sections.offers, posts: t.area.sections.posts };
  const { className, style } = pageLook(theme);
  return (
    <div className={`${className} link-page`} style={style}>
      <div className="link-in">
        {theme.logo && <img className="cp-logo" src={imagePath(theme.logo)} alt="" />}
        <div className="cp-ava">
          {creator.avatar ? <img src={imagePath(creator.avatar)} alt="" /> : initials(creator.name)}
        </div>
        <h1 className="cp-name">{creator.name}</h1>
        {creator.bio && <p className="cp-bio">{creator.bio}</p>}
        <div className="cp-act">
          <Follow page={page} t={t} links={links} signedIn={signedIn} preview={preview} />
          <a className="btn" href={links.home}>
            {t.site.wholePage}
          </a>
        </div>
        {page.page.sections.map(({ kind, content }) => {
          const rows = body[kind](content.items);
          return rows.length ? (
            <section key={kind}>
              {titles[kind] && <h2>{titles[kind]}</h2>}
              {rows}
            </section>
          ) : null;
        })}
        <Foot page={page} t={t} links={links} path="/links" />
      </div>
    </div>
  );
}
