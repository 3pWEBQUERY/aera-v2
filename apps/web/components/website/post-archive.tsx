'use client';
import { Sponsorship } from '@/components/sponsorship';
import { useRef, useState, type ReactNode } from 'react';
import { archiveHref, type ArchiveSelection, type ArchiveFacets, type ArchiveItem } from '@/lib/post-archive';
import { cardImagePath } from '@/lib/images';
import { Icon } from '../icons';
import { useLocale, useMessages } from '../i18n';
import { useHydrated } from '../use-hydrated';
import { SliderHeading, SliderSection } from './slider';
import { previewLink } from './preview-link';
import { archiveLabels } from './archive-labels';
import { ArchiveTools } from './archive-tools';
import s from './post-archive.module.css';

function PopularImage({ post }: { post: ArchiveItem }) {
  const src = cardImagePath(post, 'thumbnail');
  return (
    <span className={s.tile}>
      {src && <img alt="" src={src} loading="lazy" />}
      {(post.locked || !src) && <Icon name={post.locked ? 'lock' : 'posts'} size={22} />}
    </span>
  );
}

export function PostArchive({
  title,
  base,
  selection,
  facets,
  tiers,
  discussion,
  children,
  gift,
  popular,
  change,
  navigate,
  searchValue,
  onSearch,
  clear,
  more,
}: {
  title: string;
  base: string;
  selection: ArchiveSelection;
  facets?: ArchiveFacets;
  tiers: { id: string; name: string }[];
  discussion: boolean;
  children: ReactNode;
  gift: ReactNode;
  popular: ArchiveItem[];
  more?: string | null;
  change?: (next: ArchiveSelection) => void;
  navigate?: (key: string) => void;
  searchValue?: string;
  onSearch?: (query: string) => void;
  clear?: string;
}) {
  const t = useMessages();
  const ready = useHydrated();
  const l = archiveLabels[useLocale()];
  const [term, setTerm] = useState(selection.suche ?? '');
  const field = useRef<HTMLInputElement>(null);
  const search = searchValue ?? term;
  const Heading = navigate ? 'h2' : 'h1';
  const label = useLocale() === 'de' ? 'Beiträge durchsuchen' : t.site.search;
  const [action, query] = archiveHref(base, { ...selection, suche: undefined }).split('?');
  return (
    <div className={s.archive + (navigate ? ' we-hub' : ' cp-main')}>
      <section className={s.main}>
        <SliderSection>
          <div className={s.head}>
            <SliderHeading>
              <Heading>{title}</Heading>
            </SliderHeading>
            {facets && <ArchiveTools {...{ base, selection, facets, tiers, discussion, search, change }} />}
          </div>
          {clear && (
            <div className={s.result}>
              <span>{selection.suche ? t.site.results(selection.suche) : l.filter}</span>
              <a href={clear}>
                {l.clear}
                <Icon name="close" size={14} />
              </a>
            </div>
          )}
          {children}
          {more && (
            <a className={s.more} href={more}>
              {l.more}
              <Icon name="right" size={16} />
            </a>
          )}
        </SliderSection>
      </section>
      <form
        className={s.search}
        role="search"
        action={action || undefined}
        method="get"
        onSubmit={(e) => {
          if (!onSearch) return;
          e.preventDefault();
          onSearch(search);
        }}
      >
        {[...new URLSearchParams(query)].map(([key, value]) => (
          <input key={key} type="hidden" name={key} value={value} />
        ))}
        <button type="submit" aria-label={t.studio.searchAction}>
          <Icon name="search" size={19} />
        </button>
        <input
          ref={field}
          type="search"
          name="suche"
          maxLength={100}
          {...(onSearch ? { value: search } : { defaultValue: selection.suche ?? '' })}
          placeholder={label}
          aria-label={t.site.search}
          onChange={(e) => (onSearch ?? setTerm)(e.target.value)}
        />
        {search && (
          <button
            type="button"
            disabled={!ready}
            aria-label={l.clear}
            onClick={() => {
              if (field.current) field.current.value = '';
              setTerm('');
              if (onSearch) onSearch('');
              else if (selection.suche)
                window.location.assign(archiveHref(base, { ...selection, suche: undefined }));
              field.current?.focus();
            }}
          >
            <Icon name="close" size={16} />
          </button>
        )}
      </form>
      <aside className={s.side}>
        {gift}
        {popular.length > 0 && (
          <div className={s.popular}>
            <h3>{l.popular}</h3>
            <ol>
              {popular.map((p) => (
                <li key={p.key}>
                  <a href={p.path} {...previewLink(p.key, navigate)}>
                    <PopularImage post={p} />
                    <span>
                      <Sponsorship name={p.sponsor_name} />
                      <strong>{p.title}</strong>
                      {p.desc && <small>{p.desc}</small>}
                    </span>
                  </a>
                </li>
              ))}
            </ol>
          </div>
        )}
      </aside>
    </div>
  );
}
