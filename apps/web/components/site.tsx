import { Sponsorship } from '@/components/sponsorship';
import { PostArchive } from './website/post-archive';
import { GiftSpotlight } from './website/gift-spotlight';
import { PostRecommendations } from './website/post-recommendations';
import { archiveHref, type ArchiveData, type Recommendations } from '@/lib/post-archive';
import { Blocks, WebsiteFrame, frameVars, homeHero, previewLink } from './website/view';
import { managedAreas, type ContentLayout, type extraSections } from '@aera/core/website';
import { ContentList, WebsiteOffersList } from './website/content';
import { SliderSection } from './website/slider';
import { EpisodeList } from './episodes/public';
import { LanguageSwitch } from './i18n';
import { PlatformBadge } from './brand';
import { GoodsBuy, AddDownload, GoodsPrice } from './shop/cart';
import { ProductGallery } from './shop/product-gallery';
import { ShareButton } from './link-parts';
import { PageLogo, PageName } from './page-logo';
import { CoverImage } from './cover-image';
import { sponsoringUrl, type PageEvent, type Question } from '@aera/core/page';
import { pageLook } from '@/lib/color';
import { siteSections } from '@/lib/site-sections';
import { duration, fileSize } from '@/lib/files';
import { glassPath, imagePath, mediaPath } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import { postDate, postTime } from '@/lib/post-time';
import type {
  BundleView,
  Collection,
  CommentPage,
  CourseView,
  PostView,
  ProductView,
  PublicCourse,
  PublicPage,
} from '@/lib/types';
import type { Locale, Messages } from '@/messages';
import { MeetingTime } from './calls/meeting-time';
import { BuyButton } from './checkout/context';
import { initials } from './creator-page';
import { PublicWishlist } from './wishlist/public';
import { SiteGoal } from './goal';
import { FeedPost } from './feed-post';
import { ChannelLinks, LivePlayer } from './live-now';
import { CreatorSignIn, JoinButton } from './join';
import { behindGlass, firstImage, GuestName, PostCard, PostTiles } from './post-tiles';
import { RichText } from './rich-text';
import { Icon, LESSON_ICONS } from './icons';
import { AudioPlayer } from './audio-player';
import { VideoPlayer } from './video-player';
import { PostDiscussion } from './comments';
import { FileDownload, PollBox } from './post-media';
import {
  Benefits,
  eventDate,
  priceIn,
  Amount,
  PriceLine,
  sectionId,
  TIP_AMOUNTS,
  TipHead,
  type SiteSection,
} from './page-parts';
import { TierCard, trialLabel } from './tier-card';
import { SectionTabs } from './section-tabs';
import { menuTabs, savedMenu, type MenuTab } from '@/lib/page-menu';
import { Tooltip } from './tooltip';
import { ProfileMenuButton, ProfileSurface } from './profile-rail';

/** Wohin die Links der Seite führen; in der Ansicht als Fan bleiben sie dort. */
export interface SiteLinks {
  website?: (d: import('@aera/core/website').Destination) => string;
  home: string;
  sections?: MenuTab[];
  /** Übersicht der Foren. */
  forum?: string;
  chat?: string;
  /** Kompakte Link-Seite. */
  links?: string;
  post: (slug: string) => string;
  product: (slug: string) => string;
  /** Produkt aus einem Beitrag im selben Editor öffnen. */
  previewProduct?: (id: string) => void;
  bundle: (slug: string) => string;
  course: (slug: string) => string;
  /** Lernansicht eines Kurses, zu dem man Zugang hat. */
  learn: (id: string) => string;
  /** Dateien und Schlüssel nach dem Kauf. */
  delivery: (id: string) => string;
  /** Liste nach einem Suchwort, Schlagwort oder einer Sammlung. */
  list: (chosen: { suche: string } | { schlagwort: string } | { sammlung: string }) => string;
  /** Was die Suche an der Adresse stehen lassen muss. */
  keep?: Record<string, string>;
  follow: string | null;
  message: string | null;
  /** Formular für eine Wunsch-Anfrage. */
  request: ((offerId: string) => string) | null;
  /** Zeit für einen Video-Call wählen. */
  call: ((offerId: string) => string) | null;
  /** Gruppen-Session ansehen und einen Platz kaufen. */
  group: ((sessionId: string) => string) | null;
  /** Mitgliederbereich und Anmeldung auf der Hauptdomain. */
  members?: string;
  enter?: (path?: string) => string;
  /** Anmelden und danach zurück zum Beitrag. */
  signIn: (slug: string) => string | null;
  older: string | null;
  /** Meldet die Seite oder den Beitrag. Fehlt in der Ansicht als Fan. */
  report?: (path?: string) => string;
  /** Startseite von Ovateo, für den Hinweis und die Rechtstexte im Seitenfuss. */
  platform?: string;
}
interface Shared {
  t: Messages;
  locale: Locale;
  links: SiteLinks;
  /** Fehlt in Ansichten, die nur zeigen; dann fehlt auch der Weg in den Mitgliederbereich. */
  signedIn?: boolean;
  /** Ansicht als Fan: Schaltflächen zeigen sich, bleiben aber ohne Wirkung. */
  preview?: boolean;
}

type PageHead = Pick<
  PublicPage,
  'creator' | 'theme' | 'website' | 'show_platform_badge' | 'podcast_enabled' | 'locale' | 'locales'
>;
/** Beiträge auf der Seite und in ihren Listen. */
type ListShared = Shared & {
  page: PageHead & Pick<PublicPage, 'tiers' | 'page'>;
  posts: PostView[];
  /** Kennungen der Beiträge, die auf der eigenen Leseliste stehen. */
  saved?: string[];
};
type PostHead = PageHead & Partial<Pick<PublicPage, 'passes'>>;

/** Im Studio hat die Vorschau eine eigene Kopfzeile. */
const PreviewBack = ({ page: { creator, theme }, links }: { page: PageHead; links: SiteLinks }) => (
  <a className={theme.logo ? 'cp-home-link' : 'btn quiet back'} href={links.home}>
    <Icon name="back" size={16} />
    <PageLogo theme={theme} />
    <span>{creator.name}</span>
  </a>
);

/** Hinweis auf Ovateo (S-7), Impressum, Datenschutz und Link zum Melden (A-3). Ob der Hinweis erscheint, entscheidet die API nach dem Tarif. */
export const Foot = ({
  page,
  t,
  links,
  path,
}: {
  page: PageHead;
  t: Messages;
  links: SiteLinks;
  path?: string;
}) =>
  (page.show_platform_badge || links.report) && (
    <p className="cp-foot">
      {page.show_platform_badge && <PlatformBadge label={t.page.badge} href={links.platform} />}
      <span className="cp-legal">
        {links.follow && <LanguageSwitch published={page.locales} className="cp-language" />}
        {links.platform && (
          <>
            <a href={`${links.platform}/impressum`}>{t.page.imprint}</a>
            <a href={`${links.platform}/datenschutz`}>{t.page.privacy}</a>
          </>
        )}
        {links.report && (
          <a href={links.report(path)} rel="nofollow">
            {t.report.link}
          </a>
        )}
      </span>
    </p>
  );

/** Anmelden und Registrieren, für Angemeldete der Weg in den Mitgliederbereich (F-12). */
const MemberLinks = ({
  creator,
  t,
  links,
  signedIn,
  path,
}: Pick<Shared, 't' | 'links' | 'signedIn'> & {
  creator: PublicPage['creator'];
  /** Wo es nach dem Anmelden weitergeht, ab der Startseite des Creators. */
  path?: string;
}) =>
  signedIn === undefined || !links.follow || !links.members ? null : (
    <div className="cp-member">
      {signedIn ? (
        <>
          <ProfileMenuButton />
          <a className="btn small" href={links.members}>
            <Icon name="home" size={16} />
            {t.member.area}
          </a>
        </>
      ) : (
        <>
          <CreatorSignIn handle={creator.handle} href={links.enter?.(path) ?? ''} label={t.site.signIn} />
          <JoinButton className="btn small" creator={creator} href={links.follow}>
            {t.join.register}
          </JoinButton>
        </>
      )}
    </div>
  );

export function Follow({
  page,
  t,
  links,
  signedIn,
  preview,
  className = 'bbtn',
}: Omit<Shared, 'locale'> & { page: Pick<PublicPage, 'creator'>; className?: string }) {
  if (page.creator.following) {
    return (
      <span className="tag">
        <Icon name="ok" size={14} /> {t.site.following}
      </span>
    );
  }
  return preview || !links.follow ? (
    <button type="button" className={className}>
      {t.page.follow}
    </button>
  ) : signedIn ? (
    <a className={className} href={links.follow}>
      {t.page.follow}
    </a>
  ) : (
    <JoinButton className={className} creator={page.creator} href={links.follow}>
      {t.page.follow}
    </JoinButton>
  );
}

/** Website und Studio verwenden dieselben Kontaktaktionen. In der Vorschau bleiben sie ohne Wirkung. */
export function contactButtons(page: PublicPage, shared: Shared, inHero = true) {
  const { t, links, preview } = shared;
  const messageClass = inHero ? 'action subtle' : 'bbtn line';
  return {
    follow: <Follow page={page} {...shared} className={inHero ? 'action' : 'bbtn'} />,
    message:
      page.messages_enabled &&
      (preview ? (
        <button type="button" className={messageClass}>
          {t.page.message}
        </button>
      ) : (
        links.message && (
          <a className={messageClass} href={links.message}>
            {t.page.message}
          </a>
        )
      )),
  };
}

/** Suche in Titeln und freiem Text. Ohne `action` bleibt sie auf derselben Adresse. */
const SiteSearch = ({ t, links, value }: { t: Messages; links: SiteLinks; value?: string }) => (
  <form role="search" className="search">
    {Object.entries(links.keep ?? {}).map(([name, kept]) => (
      <input key={name} type="hidden" name={name} value={kept} />
    ))}
    <input
      type="search"
      name="suche"
      aria-label={t.site.search}
      placeholder={t.site.search}
      maxLength={100}
      defaultValue={value}
      required
    />
    <button className="icon-btn" aria-label={t.studio.searchAction}>
      <Icon name="search" size={18} />
    </button>
  </form>
);
/** Ab so vielen Beiträgen lohnt sich eine Suche. */
const SEARCH_FROM = 6;

const PostGrid = ({ posts, page, saved = [], list, ...shared }: ListShared & { list?: boolean }) => {
  const { t, locale, links, signedIn, preview } = shared;
  const { theme, creator } = page;
  const { post_display: display } = theme;
  const design = signedIn === undefined && !links.website ? undefined : page.website;
  const article = design?.site.article;
  const listedPosts =
    article?.forum === false
      ? posts.map((post) => ({ ...post, comments_enabled: false, comment_count: null }))
      : posts;
  const club = design?.targets.find((d) => d.key === 'hub:club');
  // Beitreten, solange es Stufen gibt und man noch keine hat, sonst wenigstens folgen.
  const joinable =
    page.tiers.length > 0 &&
    !creator.membership_tier_id &&
    (club || (!design && page.page.sections.some(({ kind }) => kind === 'offers')));
  const action = joinable ? (
    <a
      className="pill"
      href={
        club
          ? (links.website?.(club) ?? links.home + club.path)
          : `${list ? links.home : ''}#${sectionId('offers')}`
      }
    >
      {t.page.join}
    </a>
  ) : (
    !creator.membership_tier_id && !creator.following && <Follow page={page} className="pill" {...shared} />
  );
  return (
    <>
      <PostTiles
        display={display}
        columns={
          article?.list === 'card'
            ? 1
            : article?.list === 'slider'
              ? (article.cols ?? 1)
              : article?.list === 'grid'
                ? article.cols
                : undefined
        }
        slider={article?.list === 'slider' ? t.site.posts : undefined}
        autoplaySeconds={article?.autoplaySeconds}
        sliderNav={article?.sliderNav}
        sliderRadius={article?.sliderRadius}
        sliderSize={article?.sliderSize}
      >
        {listedPosts.map((post) =>
          display.view === 'feed' ? (
            <FeedPost
              key={post.id}
              post={post}
              by={creator}
              display={display}
              t={t}
              locale={locale}
              action={action}
              heading={list ? 'h2' : 'h3'}
              href={links.post(post.slug)}
              tag={(name) => links.list({ schlagwort: name })}
              signIn={links.signIn(post.slug)}
              report={links.report?.(`/beitrag/${post.slug}`)}
              signedIn={signedIn}
              saved={saved.includes(post.id)}
              preview={preview}
            />
          ) : (
            <PostCard
              key={post.id}
              post={post}
              discussion={!!design}
              by={creator}
              display={display}
              t={t}
              locale={locale}
              href={links.post(post.slug)}
            />
          ),
        )}
      </PostTiles>
      {links.older && (
        <a className="btn small more" href={links.older}>
          {t.site.more}
        </a>
      )}
    </>
  );
};

/** Bild des Bundles, sonst das erste Bild aus seinem Inhalt. */
function BundleArt({ bundle, size = 26 }: { bundle: BundleView; size?: number }) {
  const cover = bundle.cover ?? [...bundle.products, ...bundle.courses].find((item) => item.cover)?.cover;
  return cover ? <img src={imagePath(cover)} alt={cover.alt ?? ''} /> : <Icon name="shop" size={size} />;
}

/** «mit Jon und Eva»: wer ausser dieser Seite noch im Bundle steckt; leer, wenn niemand. */
const withOthers = (bundle: BundleView, handle: string, t: Messages, locale: Locale) => {
  const names = [bundle.seller, ...bundle.partners]
    .filter((side) => side.handle !== handle)
    .map((side) => side.name);
  return names.length ? t.packs.with(new Intl.ListFormat(locale).format(names)) : '';
};

export const shelfCards = ({
  handle,
  bundles = [],
  products,
  currency,
  t,
  locale,
  links,
}: {
  handle: string;
  bundles?: BundleView[];
  products: ProductView[];
  currency: string;
  t: Messages;
  locale: Locale;
  links: SiteLinks;
}) => [
  ...bundles.map((bundle) => ({
    id: bundle.id,
    label: bundle.name,
    content: (
      <a
        className="post"
        key={bundle.id}
        // Ein gemeinsames Bundle verkauft immer die Seite, der es gehört.
        href={bundle.seller.handle === handle ? links.bundle(bundle.slug) : bundle.url}
      >
        <span className="art">
          <BundleArt bundle={bundle} />
          {(bundle.owned || bundle.sold_out) && (
            <span className="lock">{bundle.owned ? t.site.owned : t.site.soldOut}</span>
          )}
        </span>
        <strong>{bundle.name}</strong>
        <small className="sub">
          {[
            t.packs.count(bundle.products.length, bundle.courses.length),
            withOthers(bundle, handle, t, locale),
          ]
            .filter(Boolean)
            .join(' · ')}
        </small>
        <PriceLine prices={bundle.prices} currency={currency} t={t} locale={locale} />
      </a>
    ),
  })),
  ...products.map((product) => ({
    id: product.id,
    label: product.name,
    keywords: product.prices.map((price) => formatPrice(price.amount_minor, price.currency)).join(' '),
    content: (
      <a
        className="post"
        key={product.id}
        href={links.product(product.slug)}
        {...(links.previewProduct &&
          previewLink('product:' + product.id, () => links.previewProduct?.(product.id)))}
      >
        <span className="art">
          {product.cover ? (
            <img src={imagePath(product.cover)} alt="" />
          ) : (
            <Icon name={product.goods ? 'shop' : product.kind === 'license_key' ? 'key' : 'file'} size={26} />
          )}
          {(product.owned || product.sold_out) && (
            <span className="lock">{product.owned ? t.site.owned : t.site.soldOut}</span>
          )}
        </span>
        <strong>{product.name}</strong>
        {product.goods ? (
          <GoodsPrice product={product} currency={currency} />
        ) : (
          <PriceLine prices={product.prices} currency={currency} t={t} locale={locale} />
        )}
      </a>
    ),
  })),
];

const Shelf = ({ layout, ...props }: Parameters<typeof shelfCards>[0] & { layout?: ContentLayout }) => (
  <ContentList layout={layout} label={props.t.site.shop} className="cp-posts shelf">
    {shelfCards(props).map((item) => item.content)}
  </ContentList>
);

/** Kurse nebeneinander, mit Preis oder den Stufen, die sie enthalten (K-4). */
const Courses = ({
  courses,
  layout,
  currency,
  t,
  locale,
  links,
}: Pick<Shared, 't' | 'locale' | 'links'> & {
  courses: CourseView[];
  currency: string;
  layout?: ContentLayout;
}) => (
  <ContentList layout={layout} label={t.area.sections.courses} className="cp-posts shelf">
    {courses.map((course) => (
      <a className="post" key={course.id} href={links.course(course.slug)}>
        <span className="art">
          {course.cover ? <img src={imagePath(course.cover)} alt="" /> : <Icon name="education" size={26} />}
          {course.owned && <span className="lock">{t.site.owned}</span>}
        </span>
        <strong>{course.name}</strong>
        <small className="sub">{t.courses.lessons(course.lesson_count)}</small>
        {course.prices.length ? (
          <PriceLine prices={course.prices} currency={currency} t={t} locale={locale} />
        ) : (
          course.tiers[0] && <small className="sub">{t.courses.site.inTier(course.tiers[0].name)}</small>
        )}
      </a>
    ))}
  </ContentList>
);

/** Auf öffentlichen Seiten stehen Kopf und Fuss ausserhalb des jeweiligen Inhaltslayouts. */
export function SiteFrame({
  page,
  links,
  t,
  signedIn,
  path,
  active,
  look = pageLook(page.theme),
  hideHeader,
  footer,
  children,
}: Pick<Shared, 'links' | 't' | 'signedIn'> & {
  page: PageHead;
  path?: string;
  active?: SiteSection;
  look?: ReturnType<typeof pageLook>;
  hideHeader?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  if (signedIn === undefined)
    return (
      <div {...look}>
        {page.website && links.website ? (
          <WebsiteFrame {...page.website} home={links.home} resolve={links.website}>
            {children}
          </WebsiteFrame>
        ) : (
          children
        )}
      </div>
    );
  const Surface = signedIn && !hideHeader ? ProfileSurface : 'div';
  if (page.website && !hideHeader) {
    return (
      <Surface {...look} className={look.className + ' cp-public'}>
        <WebsiteFrame
          {...page.website}
          publicMain
          home={links.home}
          message={links.message}
          account={<MemberLinks creator={page.creator} t={t} links={links} signedIn={signedIn} path={path} />}
        >
          {children}
        </WebsiteFrame>
        {footer ?? (
          <footer
            style={
              {
                '--ow-inset': (page.website.site.style.inset ?? 5) + 'cqi',
                '--ow-footer-divider':
                  (page.website.site.footerDivider ?? page.website.site.style.sectionDivider) ? '1px' : '0px',
              } as React.CSSProperties
            }
          >
            <Foot page={page} t={t} links={links} path={path} />
          </footer>
        )}
      </Surface>
    );
  }
  return (
    <Surface {...look} className={`${look.className} cp-public`}>
      {!hideHeader && (
        <header className="cp-header">
          <nav className="cp-nav" aria-label={t.home.nav.label}>
            <a className="cp-brand" href={links.home}>
              <PageLogo theme={page.theme} />
              <span>{page.creator.name}</span>
            </a>
            <LanguageSwitch published={page.locales} className="btn small quiet cp-language" />
            <MemberLinks creator={page.creator} t={t} links={links} signedIn={signedIn} path={path} />
          </nav>
          {links.sections && links.sections.length > 0 && (
            <div className="cp-sections">
              <SectionTabs items={links.sections} home={links.home} active={active} />
            </div>
          )}
        </header>
      )}
      <main id="inhalt">{children}</main>
      {footer ?? (
        <footer>
          <Foot page={page} t={t} links={links} path={path} />
        </footer>
      )}
    </Surface>
  );
}

function SiteProfile({ page, path, ...shared }: Shared & { page: PublicPage; path?: string }) {
  const { creator } = page;
  const { t, links, locale } = shared;
  return (
    <div className={creator.cover ? 'cp-hero' : 'cp-hero plain'}>
      {creator.cover && (
        <span className="cover-frame">
          <CoverImage image={creator.cover} />
        </span>
      )}
      <div className="cp-intro cp-profile">
        <div className="cp-ava">
          {creator.avatar ? <img src={imagePath(creator.avatar)} alt="" /> : initials(creator.name)}
        </div>
        {path ? (
          <a className="product-creator" href={links.home}>
            <PageName theme={page.theme}>
              <span className="cp-name">{creator.name}</span>
            </PageName>
          </a>
        ) : (
          <PageName theme={page.theme}>
            <h1 className="cp-name">{creator.name}</h1>
          </PageName>
        )}
        {creator.bio && <p className="cp-bio">{creator.bio}</p>}
        <dl className="cp-stats">
          <div>
            <dt>{t.site.members}</dt>
            <dd>{page.member_count.toLocaleString(locale)}</dd>
          </div>
          <div>
            <dt>{t.site.posts}</dt>
            <dd>{page.post_count.toLocaleString(locale)}</dd>
          </div>
        </dl>
        <div className="cp-act">
          <Follow page={page} {...shared} />
          {page.messages_enabled &&
            (links.message ? (
              <a className="bbtn line" href={links.message}>
                {t.page.message}
              </a>
            ) : (
              <button type="button" className="bbtn line">
                {t.page.message}
              </button>
            ))}
          {page.forum_enabled &&
            (links.forum ? (
              <a className="bbtn line" href={links.forum}>
                {t.forum.title}
              </a>
            ) : (
              <button type="button" className="bbtn line">
                {t.forum.title}
              </button>
            ))}
          {page.chat_enabled &&
            (links.chat ? (
              <a className="bbtn line" href={links.chat}>
                {t.chat.title}
              </a>
            ) : (
              <button type="button" className="bbtn line">
                {t.chat.title}
              </button>
            ))}
          {page.fan_referrals_enabled && creator.following && links.platform && (
            <a className="bbtn line" href={`${links.platform}/empfehlen`}>
              {t.siteGrowth.invite}
            </a>
          )}
        </div>
        <ChannelLinks channels={page.channels} profiles={page.theme.social_links} />
      </div>
    </div>
  );
}

/** Gleiche Karten und Kaufaktionen auf Start- und Link-Seite. */
export function offerCards(
  page: Omit<PublicPage, 'page'>,
  { t, locale, links, preview }: Shared,
  anchors = false,
) {
  const { creator, tiers, passes, pass_ends_at, request_offers, call_offers, group_offers } = page;
  const memberships = tiers.map((tier) => {
    const months = tier.prices.filter((p) => p.billing_interval === 'month');
    const price = months.find((p) => p.currency === creator.default_currency) ?? months[0];
    return {
      id: tier.id,
      label: tier.name,
      keywords: [
        price && formatPrice(price.amount_minor, price.currency),
        ...tier.benefits,
        !creator.membership_tier_id && trialLabel(tier, t.trial),
      ]
        .filter(Boolean)
        .join(' '),
      content: (
        <TierCard key={tier.id} tier={tier}>
          <h3 id={anchors ? 'stufe-' + tier.id : undefined}>{tier.name}</h3>
          {price && <Amount price={price} t={t} locale={locale} />}
          {tier.trial_days && !creator.membership_tier_id && (
            <p className="ok-line">{trialLabel(tier, t.trial)}</p>
          )}
          <Benefits list={tier.benefits} />
          <div className="offer-acts">
            {tier.giftable && tier.member_limit === null && price && (
              <Tooltip text={t.gifts.giveTier(tier.name)}>
                <BuyButton
                  preview={preview}
                  className="btn gift-btn"
                  item={{
                    kind: 'gift',
                    id: tier.id,
                    months: 3,
                    currency: price.currency,
                    currencies: months.map((p) => p.currency),
                  }}
                  label={t.gifts.giveTier(tier.name)}
                >
                  <Icon name="gift" size={20} />
                </BuyButton>
              </Tooltip>
            )}
            {creator.membership_tier_id === tier.id ? (
              <span className="tag">
                <Icon name="ok" size={14} /> {t.checkout.yourTier}
              </span>
            ) : (
              // Eine laufende Mitgliedschaft wechselt man im Konto, nicht mit einem zweiten Kauf.
              (preview || !creator.membership_tier_id) &&
              price && (
                <BuyButton
                  preview={preview}
                  item={{
                    kind: 'tier',
                    id: tier.id,
                    price_id: price.id ?? '',
                    currency: price.currency,
                  }}
                  label={`${t.page.join}: ${tier.name}`}
                >
                  {t.page.join}
                </BuyButton>
              )
            )}
          </div>
        </TierCard>
      ),
    };
  });
  const other = [
    ...passes.flatMap((pass) => {
      const price = priceIn(pass.prices, creator.default_currency);
      const label = t.packs.pass(t.packs.times[pass.hours]);
      return price
        ? [
            {
              id: pass.id,
              label,
              content: (
                <div className="offer" key={pass.id}>
                  <h3>{label}</h3>
                  <Amount price={price} t={t} locale={locale} />
                  <p className="sub">{t.packs.passText}</p>
                  {pass_ends_at && (
                    <p className="ok-line">
                      {t.packs.passUntil(postTime(pass_ends_at, 'Europe/Zurich', locale))}
                    </p>
                  )}
                  <BuyButton preview={preview} item={{ kind: 'pass', id: pass.id, currency: price.currency }}>
                    {pass_ends_at ? t.packs.passMore : t.packs.passBuy}
                  </BuyButton>
                </div>
              ),
            },
          ]
        : [];
    }),
    ...request_offers.map((offer) => {
      const price = offer.prices.find((p) => p.currency === creator.default_currency) ?? offer.prices[0]!;
      const label = t.requests.fan.orderLabel(offer.title);
      return {
        id: offer.id,
        label: offer.title,
        keywords: offer.description ?? undefined,
        content: (
          <div className="offer" key={offer.id}>
            <h3>{offer.title}</h3>
            <p className="price-line">{formatPrice(price.amount_minor, price.currency)}</p>
            {offer.description && <p className="offer-text">{offer.description}</p>}
            <p className="sub">{t.requests.days(offer.delivery_days)}</p>
            {links.request ? (
              <a className="bbtn" aria-label={label} href={links.request(offer.id)}>
                {t.requests.fan.order}
              </a>
            ) : (
              <button type="button" className="bbtn" aria-label={label}>
                {t.requests.fan.order}
              </button>
            )}
          </div>
        ),
      };
    }),
    ...call_offers.map((offer) => {
      const price = offer.prices.find((p) => p.currency === creator.default_currency) ?? offer.prices[0]!;
      const label = t.calls.fan.bookLabel(offer.title);
      return {
        id: offer.id,
        label: offer.title,
        keywords: offer.description ?? undefined,
        content: (
          <div className="offer" key={offer.id}>
            <h3>{offer.title}</h3>
            <p className="price-line">{formatPrice(price.amount_minor, price.currency)}</p>
            {offer.description && <p className="offer-text">{offer.description}</p>}
            <p className="sub">{t.calls.minutes(offer.minutes)}</p>
            {links.call ? (
              <a className="bbtn" aria-label={label} href={links.call(offer.id)}>
                {t.calls.fan.book}
              </a>
            ) : (
              <button type="button" className="bbtn" aria-label={label}>
                {t.calls.fan.book}
              </button>
            )}
          </div>
        ),
      };
    }),
    ...group_offers.map((offer) => {
      const price = offer.prices.find((p) => p.currency === creator.default_currency) ?? offer.prices[0]!;
      // Wer schon einen Platz hat, findet ihn auch bei einer ausgebuchten Session.
      const [text, label] = offer.seats_left
        ? [t.groups.fan.book, t.groups.fan.bookLabel(offer.title)]
        : [t.groups.fan.view, t.groups.fan.viewLabel(offer.title)];
      return {
        id: offer.id,
        label: offer.title,
        keywords: offer.description ?? undefined,
        content: (
          <div className="offer" key={offer.id}>
            <h3>{offer.title}</h3>
            <p className="price-line">{formatPrice(price.amount_minor, price.currency)}</p>
            <p>
              <strong>
                <MeetingTime at={offer.starts_at} />
              </strong>
            </p>
            {offer.description && <p className="offer-text">{offer.description}</p>}
            <p className="sub">
              {t.groups.kind(t.calls.duration(offer.minutes))}
              <br />
              {t.groups.left(offer.seats_left, offer.seats)}
            </p>
            {links.group ? (
              <a className="bbtn" aria-label={label} href={links.group(offer.id)}>
                {text}
              </a>
            ) : (
              <button type="button" className="bbtn" aria-label={label}>
                {text}
              </button>
            )}
          </div>
        ),
      };
    }),

    ...(page.tips_enabled
      ? [
          {
            id: 'tip',
            label: t.page.tip,
            content: (
              <div key="tip" className="offer">
                <TipHead t={t.page} />
                <div className="amounts">
                  {TIP_AMOUNTS.map((amount) => {
                    const price = formatPrice(amount, creator.default_currency);
                    return (
                      <BuyButton
                        key={amount}
                        preview={preview}
                        className="btn"
                        item={{ kind: 'tip', currency: creator.default_currency, amount_minor: amount }}
                        label={t.checkout.tipAmount(price)}
                      >
                        {price}
                      </BuyButton>
                    );
                  })}
                </div>
                <BuyButton preview={preview} item={{ kind: 'tip', currency: creator.default_currency }}>
                  {t.page.tip}
                </BuyButton>
              </div>
            ),
          },
        ]
      : []),
  ];
  return { memberships, other };
}

/** Dieselben Aktionen im frei platzierten Stream und auf der bisherigen Creator-Seite. */
export function streamSupport(page: PublicPage, { t, preview, links }: Shared) {
  const joinable =
    page.tiers.length > 0 &&
    !page.creator.membership_tier_id &&
    (page.website
      ? page.website.targets.some((d) => d.key === 'hub:club')
      : page.page.sections.some(({ kind }) => kind === 'offers'));
  if (!page.tips_enabled && !joinable) return null;
  return (
    <div className="live-support" inert={preview}>
      <strong>{t.liveNow.support}</strong>
      {page.tips_enabled && (
        <BuyButton preview={preview} item={{ kind: 'tip', currency: page.creator.default_currency }}>
          {t.page.tip}
        </BuyButton>
      )}
      {joinable && (
        <a className="bbtn" href={page.website ? links.home + '/mitgliedschaft' : '#' + sectionId('offers')}>
          {t.page.join}
        </a>
      )}
    </div>
  );
}

/** Seite eines Creators, wie Fans sie sehen. */
export function Site({
  page,
  posts,
  saved,
  collections,
  football,
  archive,
  social,
  websiteSlug = '',
  extrasOnly = false,
  episodes,
  ...shared
}: ListShared & {
  page: PublicPage;
  collections: Collection[];
  archive?: ArchiveData;
  social?: { active?: string; cursor: string | null; owner: boolean };
  websiteSlug?: string;
  extrasOnly?: boolean;
  episodes?: import('@aera/core/episodes').Summary[];
  football?: import('@aera/core/fm').Book[];
}) {
  const { t, locale, links, preview } = shared;
  const { creator, tiers, products, bundles } = page;
  const { post_display: display } = page.theme;
  const sections = siteSections(page, posts.length > 0, t);
  const banner = page.theme.layout === 'banner';
  const tabs = menuTabs(savedMenu(page.page.sections), sections, t.area.tabStart, banner);
  const navigation = tabs.length > 0 && <SectionTabs items={tabs} />;
  const goal = page.funding_goal;
  const body = {
    header: () => null,
    about: ({ text }: { text?: string }) => <p className="cp-text">{text}</p>,
    offers: () => (
      <WebsiteOffersList
        offers={offerCards(page, shared, websiteSlug === 'mitgliedschaft')}
        label={t.page.memberships}
        layout={design?.site.hubs?.club}
        preview={preview}
        classic={!design}
      />
    ),
    courses: () => (
      <Courses
        courses={page.courses}
        layout={design?.site.hubs?.courses}
        currency={creator.default_currency}
        t={t}
        locale={locale}
        links={links}
      />
    ),
    posts: () => (
      <>
        {display.show_search && (posts.length >= SEARCH_FROM || links.older) && (
          <SiteSearch t={t} links={links} />
        )}
        {display.show_collections && collections.length > 0 && (
          <nav className="choices" aria-label={t.site.collections}>
            {collections.map((item) => (
              <a key={item.id} href={links.list({ sammlung: item.slug })}>
                {item.title}
              </a>
            ))}
          </nav>
        )}
        <PostGrid posts={posts} page={page} saved={saved} {...shared} />
      </>
    ),
    events: ({ items = [] }: { items?: unknown[] }) => (
      <ul className="rows">
        {(items as PageEvent[]).map((item, i) => (
          <li key={i}>
            <strong>{item.title}</strong>
            <small>{eventDate(item.date, locale)}</small>
          </li>
        ))}
      </ul>
    ),
    faq: ({ items = [] }: { items?: unknown[] }) => (
      <div className="faq">
        {(items as Question[]).map((item, i) => (
          <details key={i}>
            <summary>{item.question}</summary>
            <p>{item.answer}</p>
          </details>
        ))}
      </div>
    ),
    shop: () => (
      <Shelf
        handle={creator.handle}
        layout={design?.site.hubs?.shop}
        bundles={bundles}
        products={products}
        currency={creator.default_currency}
        t={t}
        locale={locale}
        links={links}
      />
    ),
    wishlist: () =>
      page.wishlist && (
        <PublicWishlist
          list={page.wishlist}
          creatorId={creator.id}
          url={page.url}
          preview={preview}
          layout={design?.site.hubs?.wishlist}
        />
      ),
    goal: () =>
      goal && (
        <SiteGoal
          goal={goal}
          name={creator.name}
          currency={creator.default_currency}
          tips={page.tips_enabled}
          offers={
            goal.counts === 'all'
              ? (sections.flatMap(({ kind }) => {
                  if (kind !== 'offers' && kind !== 'shop') return [];
                  if (!design) return ['#' + sectionId(kind)];
                  const hub = design.targets.find(
                    (d) => d.key === (kind === 'shop' ? 'hub:shop' : 'hub:club'),
                  );
                  return hub ? [links.website?.(hub) ?? links.home + hub.path] : [];
                })[0] ?? null)
              : null
          }
          preview={preview}
          t={t.goals}
          locale={locale}
        />
      ),
    recommendations: () => (
      <ContentList
        as="ul"
        className="recommended"
        layout={design?.site.hubs?.recommendations}
        label={t.siteGrowth.recommendations}
      >
        {page.recommendations.map((other) => (
          <li key={other.handle}>
            <a href={preview ? undefined : `${other.url}/?utm_source=empfehlung`}>
              <span className="cp-ava" aria-hidden="true">
                {other.avatar ? <img src={imagePath(other.avatar)} alt="" /> : initials(other.name)}
              </span>
              <span>
                <strong>{other.name}</strong>
                {(other.note ?? other.bio) && <small>{other.note ?? other.bio}</small>}
              </span>
            </a>
          </li>
        ))}
      </ContentList>
    ),
  };
  const design = shared.signedIn === undefined && !links.website ? undefined : page.website;
  const hero = design && homeHero(design.site);
  const contact = contactButtons(page, shared, !!hero);
  const invite = !extrasOnly && page.fan_referrals_enabled && creator.following && links.platform;
  const managed = design ? managedAreas(design.site) : [];
  const appearance = (key: (typeof extraSections)[number]) => {
    const custom = design?.site.extraStyles?.[key];
    if (!custom) return;
    return {
      'data-custom-title': custom.titleSize ? true : undefined,
      style: {
        ...frameVars(custom),
        '--ow-extra-title': custom.titleSize && custom.titleSize + 'px',
        '--ow-card-bg': custom.cardBackground === false ? 'transparent' : undefined,
      } as React.CSSProperties,
    };
  };
  const books = football?.map((b) => (
    <a key={b.id} className="bbtn line" href={links.home.replace(/\/$/, '') + '/vereinsheft/' + b.slug}>
      {b.featured ? '★ ' : ''}
      {b.title}
    </a>
  ));
  const extras = (
    <>
      {page.sponsoring && (
        <a
          className="bbtn line"
          href={
            links.platform
              ? sponsoringUrl(links.platform, page.creator.handle)
              : '/sponsoring?creator=' + page.creator.handle
          }
        >
          {shared.locale === 'de' ? 'Media-Kit & Kooperationen' : 'Media kit & partnerships'} ↗
        </a>
      )}
      {!!episodes?.length && (
        <div data-area="episodes" {...appearance('episodes')}>
          <EpisodeList
            items={episodes}
            handle={page.creator.handle}
            home={links.home}
            layout={design?.site.hubs?.episodes}
          />
        </div>
      )}
      {!!books?.length && !managed.includes('football') && (
        <section className="fm-links" data-area="football">
          <SliderSection
            enabled={design?.site.hubs?.football?.sliderNav === 'title'}
            heading={<h2>{t.fm.directory}</h2>}
          >
            {design?.site.hubs?.football ? (
              <ContentList layout={design.site.hubs.football} label={t.fm.directory}>
                {books}
              </ContentList>
            ) : (
              books
            )}
          </SliderSection>
        </section>
      )}
      {page.live.length > 0 && !managed.includes('live') && (
        <section data-area="live" className="live-now" aria-labelledby="jetzt-live" {...appearance('live')}>
          <SliderSection
            enabled={design?.site.hubs?.live?.sliderNav === 'title'}
            heading={
              <h2 id="jetzt-live">
                <i className="live-dot" />
                {t.liveNow.title}
              </h2>
            }
          >
            <ContentList className="live-list" layout={design?.site.hubs?.live} label={t.liveNow.title}>
              {page.live.map((live) => (
                <LivePlayer key={live.url} live={live} preview={preview} />
              ))}
            </ContentList>
          </SliderSection>
          {streamSupport(page, shared)}
        </section>
      )}
    </>
  );
  const additional = design && !websiteSlug && (
    <div className="cp ow-areas">
      <div className="cp-main">
        {extras}
        {sections
          .filter((s) =>
            s.kind === 'wishlist'
              ? !managed.includes('wishlist')
              : (social ? ['goal'] : ['goal', 'recommendations']).includes(s.kind),
          )
          .map(({ kind, title, content }) => (
            <section
              key={kind}
              data-area={kind}
              id={sectionId(kind)}
              {...(kind === 'goal' || kind === 'recommendations' ? appearance(kind) : undefined)}
            >
              <SliderSection heading={<h2>{title}</h2>}>{body[kind](content)}</SliderSection>
            </section>
          ))}
        {(!hero || invite) && (
          <div className="cp-act">
            {!hero && contact.follow}
            {!hero && contact.message}
            {invite && (
              <a className="bbtn line" href={links.platform + '/empfehlen'}>
                {t.siteGrowth.invite}
              </a>
            )}
          </div>
        )}
        {!hero && <ChannelLinks channels={page.channels} profiles={page.theme.social_links} />}
      </div>
    </div>
  );
  if (extrasOnly) return additional;
  if (design) {
    const custom = design.site.pages.find((p) => p.slug === websiteSlug);
    if (archive && websiteSlug === 'beitraege') {
      const { selection, results } = archive;
      const base = links.keep ? links.home + '&seite=beitraege' : links.home + '/beitraege';
      const { sort, ...filters } = selection;
      const clear = Object.keys(filters).length ? archiveHref(base, { sort }) : undefined;
      return (
        <SiteFrame page={page} {...shared} path="/beitraege" active="posts">
          <PostArchive
            key={archiveHref(base, selection)}
            title={locale === 'de' ? 'Beiträge' : t.site.posts}
            base={base}
            selection={selection}
            facets={results.facets}
            tiers={tiers.map(({ id, name }) => ({ id, name }))}
            discussion={design.site.article?.forum !== false}
            gift={<GiftSpotlight page={page} preview={preview} />}
            clear={clear}
            more={links.older}
            popular={results.popular.map((post) => ({
              key: 'post:' + post.id,
              title: post.title || t.area.untitled,
              path: links.post(post.slug),
              locked: !post.has_access,
              img: post.has_access ? (firstImage(post.media) ?? undefined) : undefined,
              blurredImg: post.has_access
                ? undefined
                : (behindGlass(post)?.media_id ?? firstImage(post.media)),
              sponsor_name: post.sponsor_name,
              desc: postDate(post.published_at, results.time_zone, locale),
            }))}
          >
            {display.show_collections && collections.length > 0 && !clear && (
              <nav className="choices" aria-label={t.site.collections}>
                {collections.map((item) => (
                  <a key={item.id} href={links.list({ sammlung: item.slug })}>
                    {item.title}
                  </a>
                ))}
              </nav>
            )}
            {posts.length ? (
              <PostGrid
                posts={posts}
                page={page}
                saved={saved}
                {...shared}
                links={{ ...links, older: null }}
                list
              />
            ) : (
              <p className="cp-text">{t.site.nothing}</p>
            )}
          </PostArchive>
        </SiteFrame>
      );
    }
    const hubs = { beitraege: body.posts, kurse: body.courses, shop: body.shop, mitgliedschaft: body.offers };
    const hub = design.targets.find((d) => d.key.startsWith('hub:') && d.path === '/' + websiteSlug);
    const render = Object.hasOwn(hubs, websiteSlug) ? hubs[websiteSlug as keyof typeof hubs] : null;
    return (
      <SiteFrame page={page} {...shared} path={'/' + websiteSlug}>
        {custom && (
          <div className="ow-blocks">
            <Blocks
              {...design}
              page={custom}
              home={links.home}
              message={links.message}
              resolve={links.website}
              offers={offerCards(page, shared)}
              support={streamSupport(page, shared)}
              contact={contact}
              socialData={
                social && {
                  ...social,
                  discussion: design.site.article?.forum !== false,
                  signedIn: !!shared.signedIn,
                  posts,
                  saved: saved ?? [],
                  platform: links.platform ?? '',
                }
              }
              socialShop={social && page.products.length + page.bundles.length > 0 ? body.shop() : undefined}
              socialCourses={social && page.courses.length ? body.courses() : undefined}
              source={page}
              football={football}
              preview={preview}
            />
            {additional}
          </div>
        )}
        {hub && render && (
          <div className="cp ow-areas">
            <div className="cp-main">
              <section>
                <SliderSection heading={<h1>{hub.title}</h1>}>{render()}</SliderSection>
              </section>
            </div>
          </div>
        )}
      </SiteFrame>
    );
  }
  return (
    <SiteFrame page={page} {...shared}>
      <div className="cp">
        <SiteProfile page={page} {...shared} />
        {banner && navigation}
        <div className="cp-main">
          {!banner && navigation}
          {extras}
          {sections.map(({ kind, title, content }) => (
            <section key={kind} id={sectionId(kind)}>
              <h2>{title}</h2>
              {body[kind](content)}
            </section>
          ))}
          {!sections.length && (
            <section>
              <h2>{t.site.empty}</h2>
              <p className="cp-text">{t.site.emptyText(creator.name)}</p>
            </section>
          )}
          {preview && <Foot page={page} t={t} links={links} />}
        </div>
      </div>
    </SiteFrame>
  );
}

/** Beiträge einer Sammlung, mit einem Schlagwort oder zu einer Suche. */
export function SiteList({
  page,
  posts,
  filter,
  collection,
  saved,
  ...shared
}: ListShared & {
  filter: { suche: string } | { schlagwort: string } | { sammlung: string };
  collection?: Collection;
}) {
  const { t, links, signedIn } = shared;
  const query = 'suche' in filter ? filter.suche : undefined;
  const { post_display: display } = page.theme;
  // Unter Treffern ist keiner wichtiger als die anderen.
  const theme = {
    ...page.theme,
    post_display: display.view === 'magazine' ? { ...display, view: 'grid' as const } : display,
  };
  return (
    <SiteFrame page={page} active="posts" path={`/?${new URLSearchParams(filter)}`} {...shared}>
      <div className="article">
        {signedIn === undefined && <PreviewBack page={page} links={links} />}
        <SliderSection
          enabled={page.website?.site.article?.sliderNav === 'title'}
          heading={
            <h1>
              {collection?.title ??
                ('schlagwort' in filter ? `#${filter.schlagwort}` : t.site.results(query!))}
            </h1>
          }
        >
          {collection && <p className="sub">{t.site.parts[collection.kind](collection.post_ids.length)}</p>}
          {collection?.description && <p className="cp-text">{collection.description}</p>}
          {query !== undefined && <SiteSearch t={t} links={links} value={query} />}
          {posts.length ? (
            <PostGrid list posts={posts} page={{ ...page, theme }} saved={saved} {...shared} />
          ) : (
            <p className="cp-text">{t.site.nothing}</p>
          )}
        </SliderSection>
        {shared.preview && <Foot page={page} t={t} links={links} />}
      </div>
    </SiteFrame>
  );
}

/** Miete, Restanzeige und Ende des Angebots (V-10 bis V-12). */
function OfferFacts({ offer, t, locale }: Shared & { offer: NonNullable<PostView['offer']> }) {
  const last = offer.ends_at && postDate(new Date(Date.parse(offer.ends_at) - 1), 'Europe/Zurich', locale);
  const facts = [
    offer.access_hours && t.rules.rentFor(t.rules.hours[offer.access_hours]),
    offer.left !== null && t.rules.left(offer.left),
    last && t.rules.sellsUntil(last),
  ].filter(Boolean);
  return facts.length > 0 && <p className="sub">{facts.join(' · ')}</p>;
}
/** Verschenken geht auch, wenn man den Beitrag selbst schon hat (V-14). */
function GivePost({ post, t, preview }: Shared & { post: PostView }) {
  const { offer } = post;
  return (
    offer?.giftable &&
    offer.state === 'open' && (
      <BuyButton
        preview={preview}
        className="btn"
        item={{ kind: 'gift', id: post.id, currency: offer.currency, currencies: [offer.currency] }}
      >
        <Icon name="gift" size={18} />
        {t.rules.give}
      </BuyButton>
    )
  );
}

/** Statt des einzelnen Beitrags: alles lesen mit einem Zeitpass (E-8). */
const PassLinks = ({ page, t, preview }: Shared & { page: PostHead }) =>
  page.passes?.map((pass) => {
    const price = priceIn(pass.prices, page.creator.default_currency);
    return (
      price && (
        <BuyButton
          key={pass.id}
          preview={preview}
          className="gift-link"
          item={{ kind: 'pass', id: pass.id, currency: price.currency }}
        >
          {t.packs.passOr(
            t.packs.times[pass.hours],
            formatPrice(price.sale?.amount_minor ?? price.amount_minor, price.currency),
          )}
        </BuyButton>
      )
    );
  });

/** Ein Beitrag auf eigener Adresse. Gesperrtes zeigt nur, was die API als Vorschau liefert. */
export function SitePost({
  page,
  post,
  collections = [],
  comments,
  previewDiscussion,
  recommendations,
  previewQuery,
  navigate,
  saved = false,
  ...shared
}: Shared & {
  page: PostHead;
  post: PostView;
  collections?: Collection[];
  /** Fehlt in Ansichten, die nur zeigen, und wo Kommentare aus sind. */
  comments?: CommentPage | null;
  /** Die Website-Vorschau lädt nach den Rechten der gerade gewählten Rolle. */
  previewDiscussion?: React.ReactNode;
  recommendations?: Recommendations;
  /** Rollenabfrage für schon serverseitig geladene Kommentare in „Als Fan ansehen“. */
  previewQuery?: string;
  navigate?: (key: string, tag?: string) => void;
  /** Steht auf der eigenen Leseliste. */
  saved?: boolean;
}) {
  const { t, locale, links, signedIn, preview } = shared;
  const offer = post.locked?.cheapest_offer;
  const presentation = page.website?.site.article;
  const blurred = behindGlass(post);
  const of = (kind: string) => post.media.filter((media) => media.kind === kind);
  const why = {
    follow: t.site.lockedFollow(page.creator.name),
    purchase: t.site.lockedSingle,
    tier: t.site.lockedTier,
  };
  return (
    <SiteFrame page={page} active="posts" path={`/beitrag/${post.slug}`} {...shared}>
      <article className={presentation?.width ? 'article reading-' + presentation.width : 'article'}>
        {signedIn === undefined && links.home && <PreviewBack page={page} links={links} />}
        <Sponsorship name={post.sponsor_name} locale={locale} />
        <h1>{post.title}</h1>
        {presentation?.byline !== false && (
          <p className="sub">
            <time dateTime={post.published_at}>{eventDate(post.published_at, locale)}</time>
            {post.guest && (
              <>
                {' · '}
                <GuestName guest={post.guest} t={t} />
              </>
            )}
          </p>
        )}
        {collections
          .filter((item) => item.post_ids.includes(post.id))
          .map((item) => (
            <p className="sub" key={item.id}>
              {item.kind === 'series'
                ? t.site.part(item.post_ids.indexOf(post.id) + 1, item.post_ids.length)
                : t.site.fromCollection}{' '}
              <a
                href={links.list({ sammlung: item.slug })}
                {...previewLink('collection:' + item.id, navigate)}
              >
                {item.title}
              </a>
            </p>
          ))}
        {of('image').map((media) => (
          <img
            key={media.id}
            src={mediaPath(media.id)}
            alt={media.alt_text ?? ''}
            width={media.width ?? undefined}
            height={media.height ?? undefined}
          />
        ))}
        <RichText blocks={post.blocks} />
        {of('video').map((media) => (
          <VideoPlayer key={media.id} media={media} artist={page.creator.name} remember={signedIn} />
        ))}
        {of('audio').map((media) => (
          <AudioPlayer key={media.id} media={media} artist={page.creator.name} remember={signedIn} />
        ))}
        {of('audio').length > 0 && signedIn && !preview && page.podcast_enabled && (
          <p>
            <a className="btn small" href={`${links.platform ?? ''}/bibliothek/podcasts`}>
              <Icon name="music" size={16} />
              {t.podcasts.listen}
            </a>
          </p>
        )}
        {post.link_url && (
          <a className="attached link" href={post.link_url} rel="noopener nofollow">
            <Icon name="link" />
            <span>
              <strong>{new URL(post.link_url).hostname.replace(/^www\./, '')}</strong>
              <small>{post.link_url}</small>
            </span>
            <Icon name="external" size={16} />
          </a>
        )}
        {post.poll && (
          <PollBox postId={post.id} poll={post.poll} signIn={links.signIn(post.slug)} preview={preview} />
        )}
        {of('file').map((media) => (
          <FileDownload key={media.id} media={media} />
        ))}
        {post.locked?.preview_clip_url && (
          <figure className="clip">
            {/* Über die eigene Adresse, auch auf der Domain eines Creators. */}
            <video
              controls
              playsInline
              preload="metadata"
              src={new URL(post.locked.preview_clip_url).pathname}
              aria-label={t.site.clip}
            />
            <figcaption className="sub">{t.site.clip}</figcaption>
          </figure>
        )}
        {post.locked && (
          <div className="locked">
            {blurred && <img src={glassPath(blurred)} alt="" />}
            <div className="ghost" aria-hidden="true">
              {post.locked.placeholder_line_lengths.map((length, i) => (
                <i key={i} style={{ width: `${Math.round((length / 64) * 100)}%` }} />
              ))}
            </div>
            <div className="offer">
              <Icon name="lock" />
              <h2>{t.site.locked}</h2>
              <p>{post.locked.message ?? why[offer?.kind ?? 'tier']}</p>
              {post.locked.opens && (
                <p className="sub">
                  {t.site.opens[post.locked.opens.kind](
                    postDate(post.locked.opens.at, 'Europe/Zurich', locale),
                    post.locked.opens.tier_name,
                  )}
                </p>
              )}
              {post.locked.hidden_media_count > 0 && post.locked.blurred_images.length > 0 && (
                <p className="sub">{t.site.hiddenImages(post.locked.blurred_images.length)}</p>
              )}
              {presentation?.forum !== false && post.comment_count !== null && post.comment_count > 0 && (
                <p className="sub">{t.comments.title(post.comment_count)}</p>
              )}
              {post.locked.duration_ms && (
                <p className="sub">
                  {t.site[post.type === 'video' ? 'hiddenVideo' : 'hiddenAudio'](
                    duration(post.locked.duration_ms),
                  )}
                </p>
              )}
              {post.locked.files.map((file, i) => (
                <p className="sub" key={i}>
                  {file.name ? `${file.name} · ${fileSize(file.size_bytes ?? 0, locale)}` : t.site.hiddenFile}
                </p>
              ))}
              {post.offer && post.offer.state !== 'open' && (
                <p className="sub">{t.rules[post.offer.state === 'ended' ? 'ended' : 'soldOut']}</p>
              )}
              {offer?.price && <Amount price={offer.price} t={t} locale={locale} />}
              {offer?.kind === 'purchase' && post.offer && <OfferFacts offer={post.offer} {...shared} />}
              {offer?.kind === 'purchase' && offer.price && (
                <BuyButton
                  preview={preview}
                  item={{ kind: 'post', id: post.id, currency: offer.price.currency }}
                >
                  {post.offer?.access_hours ? t.rules.rent : t.site.unlock}
                </BuyButton>
              )}
              <GivePost post={post} {...shared} />
              {offer?.kind === 'tier' && offer.price && (
                <BuyButton
                  preview={preview}
                  item={{
                    kind: 'tier',
                    id: offer.tier_id ?? '',
                    price_id: offer.price.id ?? '',
                    currency: offer.price.currency,
                  }}
                >
                  {t.page.join}
                </BuyButton>
              )}
              {offer?.kind === 'follow' && <Follow page={page} {...shared} />}
              {post.locked.in_pass && page.passes && <PassLinks page={page} {...shared} />}
            </div>
          </div>
        )}
        {post.tags.length > 0 && (
          <nav className="choices" aria-label={t.site.tags}>
            {post.tags.map((tag) => (
              <a
                key={tag}
                href={links.list({ schlagwort: tag })}
                {...previewLink('hub:posts', navigate && ((key) => navigate(key, tag)))}
              >
                #{tag}
              </a>
            ))}
          </nav>
        )}
        {post.has_access && (
          <>
            {post.access_ends_at && (
              <p className="sub">
                {t.rules.accessUntil(postTime(post.access_ends_at, 'Europe/Zurich', locale))}
              </p>
            )}
            <GivePost post={post} {...shared} />
          </>
        )}
        {presentation?.related !== false && post.related?.length ? (
          <Shelf
            products={post.related}
            layout={page.website?.site.hubs?.shop}
            handle={page.creator.handle}
            currency={page.creator.default_currency}
            t={t}
            locale={locale}
            links={links}
          />
        ) : null}
        {post.has_access &&
          (preview && !previewQuery ? (
            previewDiscussion
          ) : (
            <PostDiscussion
              key={post.id + (previewQuery ?? '')}
              previewQuery={previewQuery}
              post={{
                id: post.id,
                title: post.title,
                reactions: post.reactions,
                total: post.comment_count ?? 0,
              }}
              handle={page.creator.handle}
              first={presentation?.forum === false ? null : comments}
              saved={saved}
              href={links.post(post.slug)}
              signIn={signedIn ? null : links.signIn(post.slug)}
              report={links.report?.(`/beitrag/${post.slug}`)}
              platform={links.platform}
            />
          ))}
        {preview && <Foot page={page} t={t} links={links} path={`/beitrag/${post.slug}`} />}
      </article>
      {page.website && (
        <PostRecommendations
          home={links.home}
          current={post.id}
          recommendations={recommendations}
          targets={page.website.targets}
          archiveHref={links.keep ? links.home + '&seite=beitraege' : undefined}
          postHref={navigate ? undefined : links.post}
          navigate={navigate}
          locale={locale}
          discussion={presentation?.forum !== false}
          sliderSize={presentation?.sliderSize}
          sliderRadius={presentation?.sliderRadius}
        />
      )}
    </SiteFrame>
  );
}

export function SiteProduct({
  page,
  product,
  navigate,
  ...shared
}: Shared & { page: PublicPage; product: ProductView; navigate?: (key: string) => void }) {
  const { t, locale, links, preview } = shared;
  const currency = page.creator.default_currency;
  const price = priceIn(product.prices, currency);
  const { goods } = t.site;
  const path = `/produkt/${product.slug}`;
  const shopSection = page.page.sections.find(({ kind }) => kind === 'shop');
  const hasShop = shopSection && (page.products.length > 0 || page.bundles.length > 0);
  const shopHub = navigate || page.website?.targets.some((d) => d.key === 'hub:shop');
  const shop = shopHub
    ? links.home + '/shop'
    : !page.website && hasShop
      ? `${links.home}#${sectionId('shop')}`
      : links.home;
  // Einen kurzen ersten Absatz direkt beim Preis zeigen. Lange Texte folgen unter dem Kaufbereich.
  const paragraphs = product.description?.trim().split(/\r?\n\s*\r?\n/) ?? [];
  const intro = paragraphs[0] && paragraphs[0].length <= 160 ? paragraphs.shift() : undefined;
  const material = product.goods?.materials;
  const shortMaterial = material && material.length <= 70 ? material : undefined;
  const details = [
    [t.area.editor.description, paragraphs.join('\n\n')],
    [t.shop.material, shortMaterial ? undefined : material],
    [t.shop.dimensions, product.goods?.dimensions],
    [t.shop.care, product.goods?.care],
  ].filter(([, text]) => text);

  const footer = (
    <footer className="product-footer">
      <div className="product-links">
        <a className="cp-home-link" href={links.home} {...previewLink('page:home', navigate)}>
          <PageLogo theme={page.theme} />
          <span>{page.creator.name}</span>
        </a>
        {(navigate || hasShop) && (
          <a href={shop} {...previewLink('hub:shop', navigate)}>
            {t.shop.keepShopping}
            <Icon name="forth" size={17} />
          </a>
        )}
      </div>
      <Foot page={page} t={t} links={links} path={path} />
    </footer>
  );
  return (
    <SiteFrame page={page} path={path} active="shop" footer={footer} {...shared}>
      <div className={navigate ? 'cp-product' : 'cp cp-product'}>
        {!navigate && <SiteProfile page={page} path={path} {...shared} />}
        <div className="cp-main">
          <article className="product">
            {(!navigate || product.goods?.collection) && (
              <div className="product-bar">
                <a href={shop} {...previewLink('hub:shop', navigate)}>
                  <Icon name="back" size={18} />
                  {shopHub
                    ? t.area.sections.shop
                    : !page.website && hasShop
                      ? shopSection.content.title || t.area.sections.shop
                      : page.creator.name}
                </a>
                {product.goods?.collection && (
                  <>
                    <Icon name="right" size={15} />
                    <span>{product.goods.collection}</span>
                  </>
                )}
                {!preview && <ShareButton name={product.name} />}
              </div>
            )}
            <div className="product-overview">
              {product.goods ? (
                <GoodsBuy
                  product={product}
                  showBrand={page.show_platform_badge}
                  currency={currency}
                  preview={preview}
                  intro={intro}
                  material={shortMaterial}
                />
              ) : (
                <>
                  <ProductGallery product={product} showBrand={page.show_platform_badge} />
                  <div className="product-info">
                    <div className="product-heading">
                      <h1>{product.name}</h1>
                      <PriceLine prices={product.prices} currency={currency} t={t} locale={locale} />
                      {price?.model === 'pay_what_you_want' && (
                        <p className="sub">
                          {t.site.minimum}
                          {price.suggested_minor
                            ? `. ${t.site.suggestion(formatPrice(price.suggested_minor, price.currency))}`
                            : ''}
                        </p>
                      )}
                    </div>
                    {intro && <p className="cp-text">{intro}</p>}
                    <ul className="benefits">
                      {product.kind === 'license_key' && (
                        <li>
                          <Icon name="key" size={16} />
                          {goods.key}
                        </li>
                      )}
                      {product.file_count > 0 && (
                        <li>
                          <Icon name="file" size={16} />
                          {goods.files(product.file_count, product.file_types.join(', '))},{' '}
                          {fileSize(product.total_bytes, locale)}
                        </li>
                      )}
                      <li>
                        <Icon name="download" size={16} />
                        {goods.after}
                      </li>
                    </ul>
                    {product.owned ? (
                      <a className="bbtn" href={links.delivery(product.id)}>
                        {t.site.toDelivery}
                      </a>
                    ) : product.sold_out ? (
                      <p className="tag warn">{t.site.soldOut}</p>
                    ) : (
                      price && (
                        <BuyButton
                          preview={preview}
                          item={{ kind: 'product', id: product.id, currency: price.currency }}
                        >
                          {t.site.buy}
                        </BuyButton>
                      )
                    )}
                    {!preview &&
                      !product.owned &&
                      price?.model === 'fixed' &&
                      !price.sale &&
                      price.currency === currency &&
                      product.kind !== 'license_key' && <AddDownload product={product} price={price} />}
                  </div>
                </>
              )}
            </div>
            {details.length > 0 && (
              <div className="product-details">
                {details.map(([title, text]) => (
                  <details key={title} open={title === t.area.editor.description}>
                    <summary>
                      {title}
                      <Icon name="down" size={18} />
                    </summary>
                    <p className="cp-text">{text}</p>
                  </details>
                ))}
              </div>
            )}
          </article>
          {preview && footer}
        </div>
      </div>
    </SiteFrame>
  );
}

/** Kurs auf eigener Adresse: Inhalt, Zeitplan und der Weg hinein (K-1, K-4). */
export function SiteCourse({
  page,
  course,
  t,
  locale,
  links,
  signedIn,
  preview,
  navigate,
}: Shared & { page: PageHead; course: PublicCourse; navigate?: (key: string) => void }) {
  const currency = page.creator.default_currency;
  const price = priceIn(course.prices, currency);
  const c = t.courses;
  const path = `/kurs/${course.slug}`;
  const lessons = c.lessons(course.lesson_count);
  return (
    <SiteFrame page={page} links={links} t={t} signedIn={signedIn} path={path} active="courses">
      <article className="article product">
        {signedIn === undefined && !navigate && <PreviewBack page={page} links={links} />}
        <div className="art">
          {course.cover ? (
            <img src={imagePath(course.cover)} alt={course.cover.alt ?? ''} />
          ) : (
            <Icon name="education" size={40} />
          )}
        </div>
        <div className="product-text">
          <h1>{course.name}</h1>
          <PriceLine prices={course.prices} currency={currency} t={t} locale={locale} />
          {price?.model === 'pay_what_you_want' && (
            <p className="sub">
              {t.site.minimum}
              {price.suggested_minor
                ? `. ${t.site.suggestion(formatPrice(price.suggested_minor, price.currency))}`
                : ''}
            </p>
          )}
          <ul className="benefits">
            <li>
              <Icon name="education" size={16} />
              {course.video_ms ? c.site.lessonsAndVideo(lessons, duration(course.video_ms)) : lessons}
            </li>
            {course.certificate && (
              <li>
                <Icon name="ok" size={16} />
                {c.site.certificate}
              </li>
            )}
            {price && (
              <li>
                <Icon name="library" size={16} />
                {c.site.forever}
              </li>
            )}
            {course.tiers.map((tier) => (
              <li key={tier.id}>
                <Icon name="memberships" size={16} />
                {c.site.inTier(tier.name)}
              </li>
            ))}
          </ul>
          {course.owned ? (
            <a className="bbtn" href={links.learn(course.id)}>
              {c.site.open}
            </a>
          ) : (
            <>
              {price && (
                <BuyButton
                  preview={preview}
                  item={{ kind: 'course', id: course.id, currency: price.currency }}
                >
                  {t.site.buy}
                </BuyButton>
              )}
              {course.tiers.length > 0 &&
                (!page.website || page.website.targets.some((d) => d.key === 'hub:club')) && (
                  <a
                    className={price ? 'bbtn line' : 'bbtn'}
                    href={
                      navigate || page.website
                        ? links.home + '/mitgliedschaft'
                        : `${links.home}#${sectionId('offers')}`
                    }
                    {...previewLink('hub:club', navigate)}
                  >
                    {c.site.toTiers}
                  </a>
                )}
            </>
          )}
        </div>
        <div className="course-about">
          {course.description && <p className="cp-text">{course.description}</p>}
          <h2>{c.site.content}</h2>
          {course.modules.map((module, i) => (
            <details key={i} open={i === 0}>
              <summary>
                <span>
                  <strong>{module.title}</strong>
                  <small>
                    {[
                      c.lessons(module.lessons.length),
                      module.release_days && c.site.after(module.release_days),
                      module.release_at &&
                        new Date(module.release_at) > new Date() &&
                        c.site.at(postDate(module.release_at, 'Europe/Zurich', locale)),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
              </summary>
              <ol>
                {module.lessons.map((lesson, k) => (
                  <li key={k}>
                    <Icon name={LESSON_ICONS[lesson.kind]} size={16} />
                    <span>{lesson.title}</span>
                    <small>{lesson.duration_ms ? duration(lesson.duration_ms) : c.kinds[lesson.kind]}</small>
                  </li>
                ))}
              </ol>
            </details>
          ))}
        </div>
        {preview && <Foot page={page} t={t} links={links} path={path} />}
      </article>
    </SiteFrame>
  );
}

/** Bundle auf eigener Adresse, mit Links zu dem, was darin steckt (E-9). */
export function SiteBundle({
  page,
  bundle,
  t,
  locale,
  links,
  signedIn,
  preview,
}: Shared & { page: PageHead; bundle: BundleView }) {
  const currency = page.creator.default_currency;
  const price = priceIn(bundle.prices, currency);
  const singles = [...bundle.products, ...bundle.courses].map((item) => {
    const own = item.prices.find((p) => p.currency === price?.currency);
    return own?.model === 'fixed' ? own.amount_minor : null;
  });
  // Nur wenn alles darin einen festen Preis hat, lässt sich ehrlich vergleichen.
  const sum = singles.reduce<number>((all, one) => all + (one ?? 0), 0);
  const saves = price && singles.every((one) => one !== null) && sum > price.amount_minor;
  const path = `/bundle/${bundle.slug}`;
  return (
    <SiteFrame page={page} links={links} t={t} signedIn={signedIn} path={path} active="shop">
      <article className="article product">
        {signedIn === undefined && <PreviewBack page={page} links={links} />}
        <div className="art">
          <BundleArt bundle={bundle} size={40} />
        </div>
        <div className="product-text">
          <h1>{bundle.name}</h1>
          <PriceLine prices={bundle.prices} currency={currency} t={t} locale={locale} />
          {saves && <p className="sub">{t.packs.single(formatPrice(sum, price.currency))}</p>}
          {bundle.partners.length > 0 && (
            <p className="sub">{withOthers(bundle, page.creator.handle, t, locale)}</p>
          )}
          {bundle.description && <p className="cp-text">{bundle.description}</p>}
          <h2>{t.packs.inBundle}</h2>
          <ul className="bundle-list">
            {bundle.products.map((product) => {
              const from = bundle.partners.find((partner) => partner.product_ids.includes(product.id));
              return (
                <li key={product.id}>
                  <Icon name={product.kind === 'license_key' ? 'key' : 'file'} size={16} />
                  <span>
                    <a href={from?.url ? `${from.url}/produkt/${product.slug}` : links.product(product.slug)}>
                      {product.name}
                    </a>
                    {from && <small className="sub">{t.packs.from(from.name)}</small>}
                  </span>
                  {product.owned && (
                    <a className="btn small" href={links.delivery(product.id)}>
                      {t.site.toDelivery}
                      <span className="vh">: {product.name}</span>
                    </a>
                  )}
                </li>
              );
            })}
            {bundle.courses.map((course) => (
              <li key={course.id}>
                <Icon name="education" size={16} />
                <a href={links.course(course.slug)}>{course.name}</a>
                {course.owned && (
                  <a className="btn small" href={links.learn(course.id)}>
                    {t.courses.site.open}
                    <span className="vh">: {course.name}</span>
                  </a>
                )}
              </li>
            ))}
          </ul>
          {bundle.owned ? (
            <p className="tag">
              <Icon name="ok" size={14} /> {t.packs.owned}
            </p>
          ) : bundle.sold_out ? (
            <p className="tag warn">{t.site.soldOut}</p>
          ) : (
            price && (
              <BuyButton preview={preview} item={{ kind: 'bundle', id: bundle.id, currency: price.currency }}>
                {t.site.buy}
              </BuyButton>
            )
          )}
          {bundle.partners.length > 0 && !bundle.owned && (
            <p className="sub">{t.packs.jointNote(bundle.seller.name)}</p>
          )}
        </div>
        {preview && <Foot page={page} t={t} links={links} path={path} />}
      </article>
    </SiteFrame>
  );
}
