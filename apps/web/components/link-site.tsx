import { formatLocale } from '@aera/core/translation';
import { PageName } from './page-logo';
import { CoverImage } from './cover-image';
import { embedOf, linkPageUrl, networkOf } from '@aera/core/link-page';
import { linkLook } from '@/lib/link-look';
import { hostOf, imagePath, mediaPath } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import type { LinkBlock, PostView, PublicLinkPage } from '@/lib/types';
import type { Locale, Messages } from '@/messages';
import { trialLabel } from './tier-card';
import { initials } from './creator-page';
import { Icon, type IconName } from './icons';
import { JoinButton } from './join';
import {
  ContactCard,
  Countdown,
  DiscountCode,
  EmbedBox,
  LinkClicks,
  LockedLink,
  ShareButton,
} from './link-parts';
import { BookingButton } from './link-booking';
import { ContactForm } from './link-form';
import { eventDate, sectionId } from './page-parts';
import {
  Comparison,
  LinkDirectory,
  Testimonials,
  type DirectoryEntry,
  type DirectoryGroup,
} from './link-directory';
import { firstImage, POST_ICONS } from './post-tiles';
import { Follow, Foot, SiteFrame, type SiteLinks } from './site';
import { SocialIcon } from './social-icons';

const POSTS = 3;

interface Props {
  page: PublicLinkPage;
  /** Bei einer weiteren Link-Seite der letzte Teil ihrer Adresse. */
  slug?: string;
  posts: PostView[];
  t: Messages;
  locale: Locale;
  links: SiteLinks;
  signedIn?: boolean;
  preview?: boolean;
}
type Of<K extends LinkBlock['kind']> = Extract<LinkBlock, { kind: K }>['content'];

/** Seite für das Profil in sozialen Netzwerken, aus Bausteinen zusammengestellt (S-5). */
export function LinkSite({ page, slug, posts, t, locale, links, signedIn, preview }: Props) {
  const { creator, theme, tiers, products } = page;
  const { settings, sections } = page.page;
  const look = linkLook(theme, settings);
  const header = settings.header ?? 'avatar';
  const w = t.linkSite;
  const offersAt = `${links.home}#${sectionId('offers')}`;

  const row = (
    key: string,
    icon: React.ReactNode,
    title: string,
    href: string,
    note?: string,
    external = false,
  ): DirectoryEntry => ({
    id: key,
    label: title,
    keywords: note,
    save: true,
    content: (
      <a className="link-row" href={href} rel={external ? 'noopener nofollow' : undefined}>
        <span className="link-pic">{icon}</span>
        <span>
          <strong>{title}</strong>
          {note && <small>{note}</small>}
        </span>
        <Icon name="right" size={16} />
      </a>
    ),
  });
  const icon = (name: IconName) => <Icon name={name} />;
  const titled = (title: string, rows: React.ReactNode[]) =>
    rows.length > 0 && (
      <>
        <h2>{title}</h2>
        {rows}
      </>
    );

  function link(id: string, content: Of<'link'>) {
    const { title, url, note, image, layout = 'row', attention, lock } = content;
    const network = url ? networkOf(url) : null;
    const picture = image ? (
      <img src={imagePath(image)} alt="" />
    ) : lock ? (
      <Icon name="lock" />
    ) : network ? (
      <SocialIcon network={network} />
    ) : (
      <Icon name="link" />
    );
    const className = ['link-row', `as-${layout}`, image && 'pictured', attention && `attention-${attention}`]
      .filter(Boolean)
      .join(' ');
    const hint =
      note ||
      (lock ? w.locks[lock] : layout === 'row' && url ? hostOf(new URL(url).host).replace(/^www\./, '') : '');
    const inner = (
      <>
        <span className="link-pic">{picture}</span>
        <span>
          <strong>{title}</strong>
          {hint && <small>{hint}</small>}
        </span>
        {layout === 'row' && <Icon name={lock ? 'right' : 'external'} size={16} />}
      </>
    );
    if (!lock || (url && lock === 'follow'))
      return (
        <a className={className} href={url} rel="noopener nofollow">
          {inner}
        </a>
      );
    if (lock === 'follow')
      return preview || !links.follow ? (
        <button type="button" className={className}>
          {inner}
        </button>
      ) : signedIn ? (
        <a className={className} href={links.follow}>
          {inner}
        </a>
      ) : (
        <JoinButton className={className} creator={creator} href={links.follow}>
          {inner}
        </JoinButton>
      );
    return (
      <LockedLink id={id} lock={lock} title={title} className={className}>
        {inner}
      </LockedLink>
    );
  }

  function offers() {
    return [
      ...tiers.map((tier) => {
        const price = tier.prices.find((p) => p.billing_interval === 'month');
        return row(
          tier.id,
          tier.image ? <img src={imagePath(tier.image)} alt="" loading="lazy" /> : icon('memberships'),
          tier.name,
          offersAt,
          [
            price && `${formatPrice(price.amount_minor, price.currency)} ${t.page.month}`,
            !creator.membership_tier_id && trialLabel(tier, t.trial),
          ]
            .filter(Boolean)
            .join(' · '),
        );
      }),
      ...products.map(({ id, name, slug, cover, prices: [price] }) =>
        row(
          id,
          cover ? <img src={imagePath(cover)} alt="" /> : icon('shop'),
          name,
          links.product(slug),
          price && formatPrice(price.amount_minor, price.currency),
        ),
      ),
      ...(page.tips_enabled ? [row('tip', icon('tips'), t.page.tip, offersAt)] : []),
    ];
  }

  function body(block: LinkBlock) {
    switch (block.kind) {
      case 'header':
        return null;
      case 'link':
        return link(block.id, block.content);
      case 'heading':
        return <h2>{block.content.title}</h2>;
      case 'text':
        return <p className="link-text">{block.content.text}</p>;
      case 'socials':
        return (
          (block.content.items ?? []).length > 0 && (
            <ul className="link-socials">
              {block.content.items!.map(({ network, url }, i) => (
                <li key={i}>
                  <a
                    href={url}
                    rel="noopener nofollow me"
                    aria-label={w.networks[network]}
                    data-network={network}
                  >
                    <SocialIcon network={network} size={24} />
                  </a>
                </li>
              ))}
            </ul>
          )
        );
      case 'embed': {
        const { url, title } = block.content;
        const embed = embedOf(url);
        return embed && <EmbedBox embed={embed} title={title || w.playOn(embed.name)} />;
      }
      case 'pictures': {
        const { items = [], layout = 'full' } = block.content;
        const shown = items.filter((item) => item.image);
        return (
          shown.length > 0 && (
            <div
              className={`link-pictures as-${layout}`}
              {...(layout === 'scroll' && { tabIndex: 0, role: 'region', 'aria-label': w.pictures })}
            >
              {shown.map(({ image, alt, url }, i) => {
                const picture = <img src={imagePath(image!)} alt={alt ?? ''} loading="lazy" />;
                return url ? (
                  <a key={i} href={url} rel="noopener nofollow" aria-label={alt || hostOf(url)}>
                    {picture}
                  </a>
                ) : (
                  <span key={i}>{picture}</span>
                );
              })}
            </div>
          )
        );
      }
      case 'follow': {
        const { title, note } = block.content;
        const inner = (
          <>
            <span className="link-pic">{icon(creator.following ? 'ok' : 'bell')}</span>
            <span>
              <strong>{creator.following ? t.site.following : title || w.follow(creator.name)}</strong>
              <small>{note || w.followText}</small>
            </span>
          </>
        );
        const className = 'link-row main';
        if (creator.following) return <div className="link-row">{inner}</div>;
        return preview || !links.follow ? (
          <button type="button" className={className}>
            {inner}
          </button>
        ) : signedIn ? (
          <a className={className} href={links.follow}>
            {inner}
          </a>
        ) : (
          <JoinButton className={className} creator={creator} href={links.follow}>
            {inner}
          </JoinButton>
        );
      }
      case 'spotlight': {
        const { title, note, label, url, image } = block.content;
        return (
          <a className="link-highlight" href={url} rel="noopener nofollow">
            {image && <img alt="" src={imagePath(image)} />}
            <span>
              <strong>{title}</strong>
              {note && <small>{note}</small>}
              <b>
                {label || t.linkStudio.hub.visit}
                <Icon name="external" size={16} />
              </b>
            </span>
          </a>
        );
      }
      case 'quotes':
        return (
          <>
            {block.content.title && <h2>{block.content.title}</h2>}
            <Testimonials items={block.content.items ?? []} />
          </>
        );
      case 'compare': {
        const [before, after] = block.content.items ?? [];
        if (!before?.image || !after?.image) return null;
        return (
          <>
            {block.content.title && <h2>{block.content.title}</h2>}
            <Comparison
              before={
                <img
                  src={imagePath(before.image)}
                  alt={before.alt || t.linkStudio.hub.before}
                  loading="lazy"
                />
              }
              after={
                <img src={imagePath(after.image)} alt={after.alt || t.linkStudio.hub.after} loading="lazy" />
              }
            />
          </>
        );
      }
      case 'dates': {
        const next = (block.content.items ?? [])
          .filter((item) => item.date >= today)
          .sort((a, b) => a.date.localeCompare(b.date));
        return titled(
          block.content.title || w.dates,
          next.map(({ title, date, place, url }, i) => {
            const inner = (
              <>
                <span className="link-date" aria-hidden="true">
                  <b>{Number(date.slice(8))}</b>
                  {new Intl.DateTimeFormat(formatLocale(locale), {
                    month: 'short',
                    timeZone: 'UTC',
                  }).format(new Date(date))}
                </span>
                <span>
                  <strong>{title}</strong>
                  <small>{[place, eventDate(date, locale)].filter(Boolean).join(' · ')}</small>
                </span>
                {url && <Icon name="external" size={16} />}
              </>
            );
            return url ? (
              <a key={i} className="link-row" href={url} rel="noopener nofollow">
                {inner}
              </a>
            ) : (
              <div key={i} className="link-row">
                {inner}
              </div>
            );
          }),
        );
      }
      case 'faq':
        return titled(
          block.content.title || t.area.sections.faq,
          (block.content.items ?? [])
            .filter((item) => item.question && item.answer)
            .map((item, i) => (
              <details key={i} className="link-tile">
                <summary>
                  {item.question}
                  <Icon name="down" size={18} />
                </summary>
                <p>{item.answer}</p>
              </details>
            )),
        );
      case 'countdown':
        return <Countdown {...block.content} locale={locale} />;
      case 'code':
        return <DiscountCode {...block.content} />;
      case 'contact':
        return <ContactCard {...block.content} />;
      case 'booking':
        return <BookingButton {...block.content} id={block.id} creator={creator.name} preview={preview} />;
      case 'form':
        return <ContactForm {...block.content} id={block.id} creator={creator.name} preview={preview} />;
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  function searchTerms(block: LinkBlock) {
    const { kind, content } = block;
    switch (kind) {
      case 'socials':
        return content.items?.map((item) => w.networks[item.network]);
      case 'quotes':
        return content.items?.map((item) => item.quote + ' ' + item.author);
      case 'faq':
        return content.items?.map((item) => item.question + ' ' + item.answer);
      case 'dates':
        return content.items
          ?.filter((item) => item.date >= today)
          .map((item) => item.title + ' ' + (item.place ?? ''));
      case 'pictures':
      case 'compare':
        return content.items?.filter((item) => item.image).map((item) => item.alt);
      case 'text':
        return [content.text];
      case 'contact':
        return [content.name];
      case 'spotlight':
        return [content.label, new URL(content.url).hostname];
      case 'link':
        return content.url ? [new URL(content.url).hostname] : [];
      case 'embed':
        return [embedOf(content.url)?.name];
      default:
        return [];
    }
  }

  // Der Suchindex enthält nur lesbaren Text. Auch bei gesperrten Links werden keine Zieladressen übertragen.
  const groups: DirectoryGroup[] = [];
  for (const block of sections) {
    const { id, kind, content } = block;
    let title: string | undefined;
    let entries: DirectoryEntry[];
    if (kind === 'offers') {
      title = content.title || t.area.sections.offers;
      entries = offers();
    } else if (kind === 'posts') {
      title = content.title || t.area.sections.posts;
      entries = posts.slice(0, POSTS).map((post) => {
        const photo = firstImage(post.media);
        return row(
          post.id,
          photo ? <img src={mediaPath(photo)} loading="lazy" alt="" /> : icon(POST_ICONS[post.type]),
          post.title,
          links.post(post.slug),
        );
      });
    } else if (kind === 'folder') {
      title = content.title;
      entries = (content.items ?? []).map((item) =>
        row(item.id, icon('link'), item.title, item.url, item.note || new URL(item.url).hostname, true),
      );
    } else {
      const rendered = body(block);
      if (!rendered) continue;
      const label = ('title' in content && content.title) || t.linkStudio.kinds[kind][0]!;
      const keywords = [
        t.linkStudio.kinds[kind][0],
        'note' in content ? content.note : '',
        ...(searchTerms(block) ?? []),
      ].join(' ');
      entries = [
        {
          id: 'block',
          label,
          keywords,
          content: rendered,
          save: (kind === 'link' && !content.lock) || kind === 'spotlight',
        },
      ];
    }
    if (entries.length)
      groups.push({ id, kind, title, entries, half: kind === 'link' && content.layout === 'half' });
  }
  const intro = settings.intro?.trim() || creator.bio;
  const path = linkPageUrl(undefined, '', '', slug);
  const photo = header === 'portrait' ? (creator.avatar ?? creator.cover) : null;
  const banner = header === 'banner' ? creator.cover : null;
  return (
    <SiteFrame
      page={page}
      t={t}
      links={links}
      signedIn={signedIn}
      path={path}
      hideHome={settings.hide_home}
      look={{ className: look.className, style: look.style }}
    >
      {look.image && (
        <div className="link-ground" aria-hidden="true">
          {look.image.src && <img src={look.image.src} alt="" />}
          <i style={{ opacity: look.image.dim }} />
        </div>
      )}
      <div className={`link-in head-${photo ? 'portrait' : banner ? 'banner' : 'avatar'}`}>
        {(photo ?? banner) && (
          <span className="link-photo">
            <CoverImage image={(photo ?? banner)!} />
          </span>
        )}
        <ShareButton name={creator.name} preview={preview} />
        {!photo && (
          <div className="cp-ava">
            {creator.avatar ? <img src={imagePath(creator.avatar)} alt="" /> : initials(creator.name)}
          </div>
        )}
        <PageName theme={theme}>
          <h1 className="cp-name">{creator.name}</h1>
        </PageName>
        {intro && <p className="cp-bio">{intro}</p>}
        <div className="cp-act" inert={preview}>
          <Follow page={page} t={t} links={links} signedIn={signedIn} preview={preview} />
          {!settings.hide_home && (
            <a className="btn" href={links.home}>
              {t.site.wholePage}
            </a>
          )}
        </div>
        <LinkDirectory
          key={page.page.id}
          pageId={page.page.id}
          groups={groups}
          tools={!settings.hide_tools}
          grid={settings.directory !== 'list'}
          preview={preview}
        />
        {preview && (
          <div className="link-static" inert>
            <Foot page={page} t={t} links={links} path={path} />
          </div>
        )}
      </div>
      {!preview && <LinkClicks />}
    </SiteFrame>
  );
}
