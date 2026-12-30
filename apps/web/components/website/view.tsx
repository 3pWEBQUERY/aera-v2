import { Sponsorship } from '@/components/sponsorship';
import { webAddress } from '@aera/core/page';
import { contrast, textOn } from '@aera/core/theme';
import {
  entriesFor,
  isSocialPostsShortcut,
  blockColors,
  feeds,
  localTargets,
  sectionKey,
  sectionName,
  type Website,
  type Block,
  type WebPage,
  type Destination,
  type SiteLink,
} from '@aera/core/website';
import type { CSSProperties, ReactNode } from 'react';
import { cardImagePath, mediaPath } from '@/lib/images';
import type { PublicPage } from '@/lib/types';
import type { Book } from '@aera/core/fm';
import { Icon } from '../icons';
import { ChannelLinks } from '../live-now';
import { PublicWishlist } from '../wishlist/public';
import { FootballBooks } from './football';
import { SocialProfileView } from './social-profile';
import type { SocialData } from './social-posts';
import { StreamBlock } from './stream';
import { WebsiteFooter } from './footer';
import { headerColors } from './header-style';
import { CompactMenu, NavigationLink, WebsiteHeader } from './header';
import { ContentList, offerItems, WebsiteOffersList, type WebsiteOffers } from './content';
import { SliderHeading, SliderSection } from './slider';
import { PostDiscussionLink } from './post-discussion-link';
import { PostCard } from './post-card';
import { setupHint, SetupHint } from './setup-hint';
import { RoomCardContent } from './room-card';
import { inEditor, previewLink } from './preview-link';
export { inEditor, previewLink } from './preview-link';

const fontCss = {
  news: '"Newsreader Variable",Georgia,serif',
  grotesk: '"Space Grotesk Variable",Arial,sans-serif',
  sans: 'var(--platform-font)',
  archivo: '"Archivo Variable",Arial,sans-serif',
};
export function frameVars({
  cardBorder,
  sectionDivider,
}: Pick<Website['style'], 'cardBorder' | 'sectionDivider'>) {
  return {
    '--ow-card-border': cardBorder === undefined ? undefined : cardBorder ? '1px' : '0px',
    '--ow-divider': sectionDivider === undefined ? undefined : sectionDivider ? '1px' : '0px',
  };
}

const styleVars = (t: Website['style']) =>
  ({
    ...frameVars(t),
    '--eyebrow': contrast(t.color, t.bg) >= 4.5 ? t.color : t.ink,
    '--brand-bg': t.color,
    '--brand-fg': textOn(t.color),
    '--body-ink': t.ink,
    '--body-bg': t.bg,
    '--bodytype': fontCss[t.bodyFont || 'sans'],
    '--body-scale': (t.size ?? 100) / 100,
    '--heading-scale': (t.scale ?? 100) / 100,
    '--inset': (t.inset ?? 5) + 'cqi',
    '--paper': t.bg,
    '--ink': t.ink,
    '--cta': t.color,
    '--on': textOn(t.color),
    '--display': fontCss[t.font],
    '--round': t.r + 'px',
    '--space': t.gap + 'px',
    '--weight': t.font === 'news' ? 440 : t.font === 'archivo' ? 800 : 600,
    '--pop': t.font === 'archivo' ? 1.04 : 1,
  }) as CSSProperties;

export function hrefFor(d: Destination, home: string, message?: string | null) {
  return d.key === 'hub:message' ? message || d.path : home.replace(/\/$/, '') + d.path;
}
type Settings = {
  site: Website;
  targets: Destination[];
  home: string;
  resolve?: (d: Destination) => string;
  message?: string | null;
  navigate?: (key: string, tag?: string, comments?: boolean) => void;
};
function linksFor({ site, home, targets, message, navigate, resolve }: Settings, navigation = false) {
  const destinations = [...localTargets(site), ...targets];
  const index = new Map(destinations.map((d) => [d.key, d]));
  return (key: string | undefined, label: ReactNode, className?: string, id?: string) => {
    if (!key || !label) return null;
    const external = key.startsWith('url:') ? webAddress(key.slice(4)) : null;
    // Auch eingefügte Adressen können auf Inhalte der eigenen Creator-Seite zeigen.
    const d = external?.startsWith(home.replace(/\/$/, '') + '/')
      ? destinations.find((item) => inEditor(item.key) && hrefFor(item, home) === external)
      : index.get(key);
    const href = d ? (resolve?.(d) ?? hrefFor(d, home, message)) : external;
    if (!href) return null;
    // Die Link-Seite braucht ihre eigene Einbettungsrichtlinie, Nachrichten liegen auf der Hauptdomain.
    if (navigation && d && d.key !== 'hub:links' && d.key !== 'hub:message')
      return (
        <NavigationLink key={id ?? key} href={href} className={className}>
          {label}
        </NavigationLink>
      );
    return (
      <a key={id ?? key} href={href} className={className} {...previewLink(d?.key ?? key, navigate)}>
        {label}
      </a>
    );
  };
}

/** Das Bild bestimmt auch beim Einfärben die Grösse. Seine Transparenz dient als Maske. */
export function WebsiteLogo({ id, color, thumbnail }: { id: string; color?: string; thumbnail?: boolean }) {
  const src = mediaPath(id, thumbnail ? 'thumbnail' : 'display');
  return (
    <span
      className="ow-logo"
      aria-hidden="true"
      style={color ? { backgroundColor: color, maskImage: `url("${src}")` } : undefined}
    >
      <img src={src} alt="" style={color ? { opacity: 0 } : undefined} />
    </span>
  );
}

export function WebsiteFrame({
  children,
  account,
  publicMain = false,
  ...settings
}: Settings & { children: ReactNode; account?: ReactNode; publicMain?: boolean }) {
  const { site } = settings;
  const Body = publicMain ? 'main' : 'div';
  const a = linksFor(settings, publicMain);
  const links = (list: SiteLink[]) =>
    list
      .filter((l) => !l.hidden)
      .map((l) => a(l.target, l.label, undefined, l.id))
      .filter(Boolean);
  const nav = links(site.nav);
  const foot = links(site.foot);
  return (
    <div className="ov-page" style={styleVars(site.style)}>
      <div
        data-template={site.type}
        className={[
          'website',
          site.sticky ? 'stickyhead' : '',
          'head-' + site.menuStyle,
          'btn-' + site.style.buttons,
        ].join(' ')}
      >
        <WebsiteHeader
          height={site.headerHeight}
          menuSize={site.headerMenuSize}
          colors={headerColors(site)}
          divider={site.headerDivider}
        >
          {a(
            'page:home',
            <>
              {site.logo && <WebsiteLogo id={site.logo} color={site.logoColor} />}
              {site.brand}
            </>,
            'word',
          )}
          {nav.length > 0 && (
            <>
              <nav className="ow-nav" aria-label="Website">
                {nav}
              </nav>
              <CompactMenu direction={site.menuStyle === 'compact' ? site.menuDirection : undefined}>
                {nav}
              </CompactMenu>
            </>
          )}
          {account}
        </WebsiteHeader>
        <Body className="ow-body" id={publicMain ? 'inhalt' : undefined} tabIndex={-1}>
          {children}
          <WebsiteFooter site={site} links={foot} />
        </Body>
      </div>
    </div>
  );
}

/** Automatische Kontaktbuttons und Kanäle gehören zum ersten sichtbaren Titelbereich der Startseite. */
export function homeHero(site: Website) {
  return site.pages[0]?.blocks.find((b) => b.visible && b.kind === 'hero');
}

export function channelPosition(site: Website, page: WebPage, block: Block) {
  return block.channels ?? (page.id === 'home' && homeHero(site)?.id === block.id ? 'actions' : 'hidden');
}

export function Blocks({
  page,
  edit,
  selected,
  offers,
  support,
  contact,
  source,
  socialData,
  socialShop,
  socialCourses,
  football = [],
  preview,
  ...settings
}: Settings & {
  page: WebPage;
  edit?: (id: string, panel?: string) => void;
  selected?: string;
  offers?: WebsiteOffers;
  support?: ReactNode;
  contact?: { follow: ReactNode; message: ReactNode };
  source?: PublicPage;
  socialData?: SocialData;
  socialShop?: ReactNode;
  socialCourses?: ReactNode;
  football?: Book[];
  preview?: boolean;
}) {
  const { targets } = settings;
  const a = linksFor(settings);
  const primary = page.id === 'home' ? homeHero(settings.site) : undefined;
  const wishlist = source?.wishlist;
  const hasWishes = !!(wishlist?.enabled && (wishlist.items.length || wishlist.suggestions));
  const keys = edit ? new Set([...localTargets(settings.site), ...targets].map((t) => t.key)) : undefined;
  const pageUrl = (slug: string) =>
    (source?.url || settings.home).replace(/\/$/, '') + (slug ? '/' + slug : '');
  const firstList = page.blocks.find((b) => b.visible && b.kind === 'wishlist');
  const legacy =
    page.id === 'home'
      ? [
          'header',
          'about',
          'posts',
          'offers',
          'shop',
          'courses',
          'events',
          'faq',
          'wishlist',
          'football',
        ].map((kind) => {
          if (page.blocks.some((b) => b.visible && sectionKey(b) === kind)) return null;
          const other = settings.site.pages
            .slice(1)
            .find((p) => p.blocks.some((b) => b.visible && sectionKey(b) === kind));
          const moved = other?.blocks.find((b) => b.visible && sectionKey(b) === kind);
          // Alte Sprungmarken nur für tatsächlich verschobene Abschnitte erhalten.
          // Eine verfügbare Bereichsseite allein ist kein vom Creator gesetzter Abschnitt.
          if (!moved || !other) return null;
          const jump = (
            <div className="ow-jump" id={'abschnitt-' + kind} key={kind}>
              {a('anchor:' + other.id + ':' + moved.id, (moved.title || other.name) + ' →')}
            </div>
          );
          // Auch ältere Freigaben aus der Wunschverwaltung verweisen auf die Startseite.
          if (kind === 'wishlist' && wishlist?.enabled && !preview) {
            return [
              jump,
              ...wishlist.items.slice(0, moved.limit).map((wish) => (
                <div className="ow-jump" id={'wunsch-' + wish.id} key={wish.id}>
                  <a href={pageUrl(other.slug) + '#wunsch-' + wish.id}>{wish.title} →</a>
                </div>
              )),
            ];
          }
          return jump;
        })
      : null;
  return (
    <>
      {legacy}
      {page.blocks
        .filter((b) => b.visible)
        .map((b) => {
          const books = b.bookId ? football.filter((book) => book.id === b.bookId) : football;
          const streams =
            b.kind === 'live'
              ? (source?.live ?? []).filter((c) => !b.streamPlatform || c.platform === b.streamPlatform)
              : undefined;
          if (streams && !streams.length && !edit) return null;
          const data = b.kind === 'club' ? [] : entriesFor(b, targets);
          const featurePost = b.kind === 'post';
          const magazine = featurePost || (b.kind === 'posts' && b.postStyle !== 'classic');
          if (
            !edit &&
            (((featurePost || b.kind === 'rooms') && !data.length) ||
              (b.kind === 'football' && !books.length) ||
              (b.kind === 'wishlist' && !hasWishes))
          )
            return null;
          const hero = b.kind === 'hero';
          const follow = b.showFollow !== false && contact?.follow;
          const message = b.showMessage !== false && contact?.message;
          const contactPosition = b.contactPosition ?? 'actions';
          const buttons = primary?.id === b.id && (follow || message) && (
            <div className="hero-contact" data-align={b.contactAlign === 'auto' ? undefined : b.contactAlign}>
              {follow}
              {message}
            </div>
          );
          const colors = blockColors(b, settings.site.style);
          const titleStyle: CSSProperties = {
            ...(colors.overImage && {
              backgroundColor: colors.background,
              boxDecorationBreak: 'clone',
              WebkitBoxDecorationBreak: 'clone',
            }),
            color: b.titleColor,
            ...(b.titleSize && {
              fontSize: `min(${b.titleSize}px, max(48px, 14cqi))`,
              zoom: 1,
            }),
          };
          const position = hero ? channelPosition(settings.site, page, b) : 'hidden';
          const channels = source && position !== 'hidden' && (
            <ChannelLinks
              channels={source.channels.filter((c) => !b.hiddenNetworks?.includes(c.platform))}
              profiles={source.theme.social_links.filter((p) => !b.hiddenNetworks?.includes(p.network))}
              size={b.channelSize}
              align={b.channelAlign}
              display={b.channelDisplay}
            />
          );
          const inlineList = b.kind === 'links' || b.kind === 'events' || b.kind === 'faq';
          const renderCards = (children: ReactNode[]) => {
            if (!children.length) return null;
            if (inlineList && (!b.view || b.view === 'list')) {
              return b.kind === 'links' ? <div className="ow-list">{children}</div> : children;
            }
            return (
              <ContentList
                layout={{
                  ...b,
                  view: featurePost ? 'card' : (b.view ?? 'grid'),
                  cols: b.cols ?? (magazine && b.view !== 'slider' ? 3 : undefined),
                }}
                label={b.title}
                className={inlineList ? 'ow-entries' : undefined}
              >
                {children}
              </ContentList>
            );
          };
          const hub =
            feeds[b.kind] && !featurePost ? 'hub:' + (b.kind === 'rooms' ? 'chat' : b.kind) : undefined;
          const area = hub && targets.find((t) => t.key === hub);
          const areaLink = area && a(area.key, area.title + ' ansehen →', 'ow-all');
          const linkAtTitle = b.linkPosition === 'title' && !!b.title.trim();
          const belowCards = areaLink && !linkAtTitle && (
            <div style={{ textAlign: b.linkPosition === 'title' ? 'right' : b.linkPosition }}>{areaLink}</div>
          );
          const clubOffers = b.kind === 'club' && offers;
          const hint =
            keys &&
            setupHint(b, {
              keys,
              targets,
              hasWishes,
              hasBooks: books.length > 0,
              hasEntries: clubOffers ? offerItems(clubOffers, b).length > 0 : data.length > 0,
            });
          const focus = `${b.focalX ?? 50}% ${b.focal ?? 50}%`;
          const zoom = (b.imageZoom ?? 100) / 100;
          const image = b.img && (
            <img
              className={hero && zoom === 1 ? 'hero-photo' : undefined}
              style={{
                objectPosition: focus,
                ...(zoom > 1 && { transform: `scale(${zoom})`, transformOrigin: focus }),
              }}
              src={mediaPath(b.img)}
              alt={b.alt ?? ''}
            />
          );
          // Der Rahmen behält die Form der Vorlage. Nur das Foto darin vergrössert sich.
          const photo =
            image && zoom > 1 ? (
              <picture className={hero ? 'hero-photo ow-crop' : 'ow-crop'}>{image}</picture>
            ) : (
              image
            );
          const buttonsAtTitle = b.buttonPosition === 'title' && !!b.title.trim();
          const primaryLabel = isSocialPostsShortcut(b) ? undefined : b.button;
          const actions = (primaryLabel || b.second) && (
            <div
              className="hero-actions"
              data-position={
                buttonsAtTitle ? 'title' : b.buttonPosition === 'title' ? 'right' : b.buttonPosition
              }
            >
              {a(b.target, primaryLabel, 'action')}
              {a(b.secondTarget, b.second, 'action subtle', 'second')}
            </div>
          );
          const titleActions = (linkAtTitle || buttonsAtTitle) && (
            <>
              {linkAtTitle && areaLink}
              {buttonsAtTitle && actions}
            </>
          );
          const belowOffers = clubOffers && b.buttonPosition && !buttonsAtTitle;
          const vars = {
            ...frameVars(b),
            '--space': b.pad && b.pad + 'px',
            '--ow-card-bg': b.cardBackground === false ? 'transparent' : undefined,
            ...(b.kind === 'football' &&
              b.img && {
                '--book-overlay': (b.overlay ?? 75) + '%',
                backgroundImage: `linear-gradient(var(--book-tint), var(--book-tint)), url("${mediaPath(b.img)}")`,
                backgroundSize: 'cover',
                backgroundPosition: '50% ' + (b.focal ?? 50) + '%',
              }),
            ...(b.tone === 'custom' && {
              '--paper': b.background,
              '--ink': b.foreground,
              '--eyebrow': b.foreground,
            }),
          } as CSSProperties;
          const section = (
            <section
              key={b.id}
              id={sectionName(page, b)}
              tabIndex={-1}
              data-block={b.id}
              aria-label={streams ? b.title || 'Stream' : undefined}
              style={vars}
              className={[
                'site-block',
                hero ? '' : 'ow-section',
                'tone-' + b.tone,
                'align-' + b.align,
                edit ? 'ow-editable' : '',
                b.id === selected ? 'selected' : '',
              ].join(' ')}
              {...(edit && {
                onClick: (e) => {
                  if (!(e.target as HTMLElement).closest('a,details,button')) edit(b.id);
                },
              })}
            >
              {edit && (
                <div className="edit-layer">
                  <button className="edit-chip" type="button" onClick={() => edit(b.id)}>
                    <Icon name="edit" size={15} />
                    <span>Bearbeiten</span>
                  </button>
                </div>
              )}
              {b.social && source ? (
                <SocialProfileView
                  key={JSON.stringify([
                    b.social.start,
                    source.creator.id,
                    socialData?.active,
                    socialData?.posts[0]?.id,
                    source.creator.following,
                    source.creator.membership_tier_id,
                  ])}
                  block={b}
                  profile={b.social}
                  source={{
                    creator: source.creator,
                    theme: source.theme,
                    tiers: source.tiers,
                    live: source.live,
                    group_offers: source.group_offers,
                    products: source.products,
                    bundles: source.bundles,
                    courses: source.courses,
                  }}
                  home={settings.home.replace(/\/$/, '')}
                  slug={page.slug}
                  data={socialData}
                  titleStyle={titleStyle}
                  targets={targets}
                  navigate={settings.navigate}
                  message={message}
                  channels={channels}
                  actions={actions}
                  links={b.items?.filter((l) => !l.hidden).map((l) => a(l.target, l.label, undefined, l.id))}
                  events={settings.site.pages.flatMap((p) =>
                    p.blocks
                      .filter((item) => item.visible && item.kind === 'events')
                      .flatMap((item) => item.entries ?? []),
                  )}
                  panels={{
                    membership:
                      offers && offerItems(offers).length ? (
                        <WebsiteOffersList offers={offers} label={b.title} preview={!socialData} />
                      ) : undefined,
                    shop: socialShop,
                    courses: socialCourses,
                    live: source.live.length ? (
                      <StreamBlock
                        block={b}
                        streams={source.live}
                        channels={source.channels}
                        support={support}
                        preview={!socialData}
                      />
                    ) : undefined,
                  }}
                />
              ) : hero ? (
                <div className={'hero ' + (b.arrange ?? 'right')}>
                  {b.arrange === 'wall' &&
                    b.gallery
                      ?.slice(0, 2)
                      .map((id, i) => (
                        <img
                          key={i}
                          className={i ? 'wall-two' : 'wall-one'}
                          src={mediaPath(id)}
                          alt={b.galleryAlts?.[i] ?? ''}
                        />
                      ))}
                  {photo}
                  {!photo && b.arrange !== 'plain' && (
                    <span className="hero-photo ow-pattern" aria-hidden="true" />
                  )}
                  <div className="hero-content">
                    {b.avatar && <img className="avatar" src={mediaPath(b.avatar)} alt="" />}
                    {b.kicker && <div className="eyebrow">{b.kicker}</div>}
                    <SliderHeading action={titleActions}>
                      <h1 style={titleStyle}>{b.title}</h1>
                    </SliderHeading>
                    {position === 'title' && channels}
                    {contactPosition === 'title' && buttons}
                    {b.text && <p>{b.text}</p>}
                    {position === 'text' && channels}
                    {contactPosition === 'text' && buttons}
                    {!buttonsAtTitle && actions}
                    {contactPosition === 'actions' && buttons}
                    {position === 'actions' && channels}
                  </div>
                </div>
              ) : (
                <div
                  className={
                    'feature ' +
                    (featurePost
                      ? 'featured-post'
                      : streams
                        ? 'ow-live'
                        : b.kind === 'bio' && !photo
                          ? 'text'
                          : b.kind) +
                    ' image-' +
                    b.side
                  }
                >
                  {b.kind === 'bio' && photo}
                  <div className="ow-copy">
                    {b.kind === 'quote' ? (
                      <blockquote>
                        {b.text}
                        {b.title && (
                          <SliderHeading action={titleActions}>
                            <cite style={titleStyle}>{b.title}</cite>
                          </SliderHeading>
                        )}
                      </blockquote>
                    ) : (
                      <>
                        {b.title && (
                          <SliderHeading action={titleActions}>
                            <h2 style={titleStyle}>{b.title}</h2>
                          </SliderHeading>
                        )}
                        {b.text && <p>{b.text}</p>}
                      </>
                    )}
                    {hint && <SetupHint {...hint} onEdit={() => edit?.(b.id, hint.panel)} />}
                    {streams && (
                      <StreamBlock
                        block={b}
                        streams={streams}
                        channels={source?.channels ?? []}
                        support={support}
                        preview={preview}
                      />
                    )}
                    {b.kind === 'football' && (
                      <FootballBooks
                        books={books}
                        home={settings.home}
                        block={b}
                        preview={preview}
                        sampleColor={edit ? settings.site.style.color : undefined}
                      />
                    )}
                    {b.kind === 'wishlist' && hasWishes && source && wishlist && (
                      <PublicWishlist
                        list={wishlist}
                        creatorId={source.creator.id}
                        url={pageUrl(page.slug)}
                        preview={preview}
                        layout={{ ...b, view: b.view ?? 'grid' }}
                        limit={b.limit}
                        label={b.title}
                        anchorPrefix={firstList === b ? '' : b.id + '-'}
                      />
                    )}
                    {b.gallery?.length && b.kind === 'series'
                      ? renderCards(
                          b.gallery.map((id, i) => (
                            <img
                              key={i}
                              src={mediaPath(id)}
                              loading="lazy"
                              alt={b.galleryAlts?.[i] ?? b.alt ?? ''}
                            />
                          )),
                        )
                      : null}
                    {b.kind === 'faq' &&
                      renderCards(
                        (b.entries ?? []).map((e, i) => (
                          <details key={i}>
                            <summary>{e.heading}</summary>
                            <p>{e.body}</p>
                          </details>
                        )),
                      )}
                    {b.kind === 'events' &&
                      renderCards(
                        (b.entries ?? []).map((e, i) => (
                          <div className="ow-row" key={i}>
                            <time dateTime={e.body}>{e.body.split('-').reverse().join('.')}</time>
                            <strong>{e.heading}</strong>
                          </div>
                        )),
                      )}
                    {b.kind === 'links' &&
                      renderCards(
                        (b.items ?? [])
                          .filter((l) => !l.hidden)
                          .map((l) =>
                            a(
                              l.target,
                              <>
                                {l.label}
                                <span aria-hidden="true">{inEditor(l.target) ? '→' : '↗'}</span>
                              </>,
                              'ow-row',
                              l.id,
                            ),
                          )
                          .filter(Boolean),
                      )}
                    {b.kind === 'forum' && !data.length && !edit && (
                      <p>Hier sind noch keine Foren oder Themen sichtbar.</p>
                    )}
                    {data.length > 0 &&
                      renderCards(
                        data.map((d) => {
                          if (b.kind === 'rooms')
                            return a(d.key, <RoomCardContent room={d} meta={b.meta} />, 'ow-card');
                          const discussion =
                            d.comments !== undefined && !d.locked && settings.site.article?.forum !== false;
                          if (magazine) {
                            return (
                              <PostCard
                                key={d.key}
                                b={b}
                                d={d}
                                href={settings.resolve?.(d) ?? hrefFor(d, settings.home)}
                                navigate={settings.navigate}
                                discussion={discussion}
                              />
                            );
                          }
                          const cardImage = cardImagePath(d);
                          const card = a(
                            d.key,
                            <>
                              {cardImage && <img src={cardImage} loading="lazy" alt="" />}
                              <span>
                                <Sponsorship name={d.sponsor_name} />
                                {b.meta !== false && d.desc && <small>{d.desc}</small>}
                                <strong>{d.title}</strong>
                                {d.locked && <small>Geschützt</small>}
                              </span>
                              <span aria-hidden="true">{inEditor(d.key) ? '→' : '↗'}</span>
                            </>,
                            'ow-card',
                          );
                          return discussion && d.comments !== undefined && card ? (
                            <PostDiscussionLink
                              key={d.key}
                              href={card.props.href}
                              targetKey={d.key}
                              count={d.comments}
                              title={d.title}
                              navigate={settings.navigate}
                            >
                              {card}
                            </PostDiscussionLink>
                          ) : (
                            card
                          );
                        }),
                      )}
                    {!clubOffers && belowCards}
                    {!buttonsAtTitle && !belowOffers && actions}
                  </div>
                </div>
              )}
              {clubOffers && (
                <div className="ow-offers">
                  {!hint && (
                    <WebsiteOffersList
                      offers={clubOffers}
                      layout={b}
                      label={b.title}
                      preview={!!settings.navigate}
                    />
                  )}
                  {belowCards}
                  {belowOffers && actions}
                </div>
              )}
            </section>
          );
          return b.view === 'slider' && b.sliderNav === 'title' ? (
            <SliderSection key={b.id}>{section}</SliderSection>
          ) : (
            section
          );
        })}
    </>
  );
}
