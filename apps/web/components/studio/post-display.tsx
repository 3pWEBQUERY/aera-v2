'use client';
import {
  POST_COLUMNS,
  POST_CORNERS,
  POST_DETAILS,
  POST_DISPLAY,
  POST_FRAMES,
  POST_OPTIONS,
  POST_RATIOS,
  POST_SORTS,
  POST_SPACINGS,
  POST_TITLES,
  POST_VIEWS,
  POSTS_PER_PAGE,
  titlePlace,
  type PostDetail,
  type PostDisplay,
} from '@aera/core/post-display';
import { useEffect, useId, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { autosaveApi } from '@/lib/autosave';
import { pageLook } from '@/lib/color';
import type { Page, PostView, Theme } from '@/lib/types';
import type { Messages } from '@/messages';
import { useArea } from '../area/area';
import { useLocale, useMessages } from '../i18n';
import { FeedPost } from '../feed-post';
import { Icon } from '../icons';
import { Looks } from '../looks';
import { sectionId } from '../page-parts';
import { PostCard, PostTiles } from '../post-tiles';
import { useAreaAutosave } from '../use-autosave';
import { FeatureOff } from './feature-off';
import { Saving } from './saving';
import { Shell } from './shell';
import { Toggle } from './toggle';

/** Wie die Beiträge auf der Seite stehen (S-4): links die Einstellungen, rechts dieselben Kacheln wie auf der Seite. */
export function PostDisplaySettings() {
  const messages = useMessages();
  const t = messages.postDisplay;
  const { data, say } = useArea();
  const [display, setDisplay] = useState(data.theme.post_display);
  const { status, later, recovery } = useAreaAutosave<PostDisplay>(data, 'post-display', {
    version: JSON.stringify(data.theme.post_display),
    check: async () => JSON.stringify((await autosaveApi<Theme>('GET', '/creators/me/theme')).post_display),
    send: async (post_display) =>
      JSON.stringify(
        (
          await autosaveApi<Theme>(
            'PATCH',
            '/creators/me/theme',
            { post_display },
            { 'x-workspace': data.creator.id },
          )
        ).post_display,
      ),
  });
  const id = useId();

  const save = (next: PostDisplay) => {
    setDisplay(next);
    later(next);
  };
  const change = (part: Partial<PostDisplay>) => save({ ...display, ...part });
  const fits = (option: keyof PostDisplay) => POST_OPTIONS[display.view].includes(option);
  const place = titlePlace(display);
  const feed = display.view === 'feed';
  const titles = display.view === 'gallery' ? POST_TITLES.filter((value) => value !== 'below') : POST_TITLES;

  if (!data.features.some((f) => f.key === 'posts' && f.enabled))
    return (
      <Shell view="postDisplay">
        <FeatureOff feature="posts" />
      </Shell>
    );
  return (
    <Shell
      view="postDisplay"
      actions={
        <>
          <Saving status={status} />
          {recovery}
        </>
      }
    >
      <p className="sub">{t.lead}</p>
      <div className="design post-design">
        <div className="design-form">
          <section className="panel" aria-label={t.arrange}>
            <div className="inner">
              <Looks
                title={t.arrange}
                hint={t.arrangeText}
                options={POST_VIEWS.map((view) => [view, t.views[view][0]!, t.views[view][1]] as const)}
                value={display.view}
                onChange={(view) => change({ view })}
              />
            </div>
          </section>

          <section className="panel" aria-labelledby={`${id}-size`}>
            <header>
              <h2 id={`${id}-size`}>{t.size}</h2>
            </header>
            <div className="inner">
              {fits('columns') && (
                <Choice
                  title={t.columns}
                  hint={t.columnsHint}
                  options={[[null, t.columnsAuto], ...POST_COLUMNS.map((n) => [n, String(n)] as const)]}
                  value={display.columns}
                  onChange={(columns) => change({ columns })}
                />
              )}
              {fits('phone_columns') && (
                <Choice
                  title={t.phoneColumns}
                  hint={t.phoneHint}
                  options={[
                    [1, '1'],
                    [2, '2'],
                  ]}
                  value={display.phone_columns}
                  onChange={(phone_columns) => change({ phone_columns })}
                />
              )}
              <Choice
                title={t.spacing}
                options={POST_SPACINGS.map((value) => [value, t.spacings[value]])}
                value={display.spacing}
                onChange={(spacing) => change({ spacing })}
              />
            </div>
          </section>

          <section className="panel" aria-labelledby={`${id}-look`}>
            <header>
              <h2 id={`${id}-look`}>{t.look}</h2>
            </header>
            <div className="inner">
              {fits('ratio') && (
                <Choice
                  title={t.ratio}
                  options={POST_RATIOS.map((value) => [value, t.ratios[value]])}
                  value={display.ratio}
                  onChange={(ratio) => change({ ratio })}
                />
              )}
              {fits('title') && (
                <Choice
                  title={t.titleAt}
                  options={titles.map((value) => [value, t.titles[value]])}
                  value={place}
                  onChange={(title) => change({ title })}
                />
              )}
              {fits('frame') && (
                <Choice
                  title={t.frame}
                  options={POST_FRAMES.map((value) => [value, t.frames[value]])}
                  value={display.frame}
                  onChange={(frame) => change({ frame })}
                />
              )}
              <Choice
                title={t.corners}
                options={POST_CORNERS.map((value) => [value, t.cornerNames[value]])}
                value={display.corners}
                onChange={(corners) => change({ corners })}
              />
            </div>
          </section>

          <section className="panel" aria-labelledby={`${id}-details`}>
            <header>
              <h2 id={`${id}-details`}>{t.details}</h2>
              {feed && <p className="sub">{t.feed.note}</p>}
              {place !== 'below' && (
                <p className="sub">{place === 'hidden' ? t.detailsHidden : t.excerptOver}</p>
              )}
            </header>
            <div className="inner">
              {POST_DETAILS.filter((detail) => !feed || !FEED_ALWAYS.includes(detail)).map((detail) => (
                <Toggle
                  key={detail}
                  title={t.detailNames[detail][0]!}
                  text={t.detailNames[detail][1]!}
                  checked={display.details.includes(detail)}
                  onChange={(on) =>
                    change({
                      details: POST_DETAILS.filter((x) => (x === detail ? on : display.details.includes(x))),
                    })
                  }
                />
              ))}
            </div>
          </section>

          <section className="panel" aria-labelledby={`${id}-order`}>
            <header>
              <h2 id={`${id}-order`}>{t.order}</h2>
            </header>
            <div className="inner">
              <Choice
                title={t.sort}
                hint={t.sortHint}
                options={POST_SORTS.map((value) => [value, t.sorts[value]])}
                value={display.sort}
                onChange={(sort) => change({ sort })}
              />
              <Choice
                title={t.perPage}
                options={POSTS_PER_PAGE.map((n) => [n, String(n)])}
                value={display.per_page}
                onChange={(per_page) => change({ per_page })}
              />
              <Toggle
                title={t.search}
                text={t.searchText}
                checked={display.show_search}
                onChange={(show_search) => change({ show_search })}
              />
              <Toggle
                title={t.collections}
                text={t.collectionsText}
                checked={display.show_collections}
                onChange={(show_collections) => change({ show_collections })}
              />
            </div>
          </section>
          <div className="post-actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                const before = display;
                save(POST_DISPLAY);
                say(t.resetDone, () => save(before));
              }}
            >
              {t.reset}
            </button>
            {data.creator.status === 'published' && (
              <a className="btn" href={`${data.creator.url}#${sectionId('posts')}`}>
                <Icon name="external" size={16} />
                {t.openPage}
              </a>
            )}
          </div>
        </div>
        <PostPreview display={display} />
      </div>
    </Shell>
  );
}

/** Steht im Feed immer dabei. */
const FEED_ALWAYS: PostDetail[] = ['author', 'excerpt', 'date', 'reactions', 'comments'];

function Choice<T extends string | number | null>({
  title,
  hint,
  options,
  value,
  onChange,
}: {
  title: string;
  hint?: string;
  options: readonly (readonly [value: T, name: string])[];
  value: T;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <fieldset aria-describedby={hint && `${id}-hint`}>
      <legend>{title}</legend>
      <div className="scheme-choice">
        {options.map(([key, name]) => (
          <label key={key}>
            <input type="radio" name={id} checked={value === key} onChange={() => onChange(key)} />
            {name}
          </label>
        ))}
      </div>
      {hint && (
        <p className="sub" id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </fieldset>
  );
}

/** So viele Kacheln zeigt die Vorschau mindestens und höchstens. */
const PREVIEW_MIN = 6;
const PREVIEW_MAX = 12;
const EXAMPLES = [
  { file: 'weg-beitrag', width: 1200, height: 1500, type: 'image' },
  { file: 'atelier-kobalt', width: 1200, height: 900, type: 'video', fact: '12:48' },
  { file: 'fan-tram', width: 1800, height: 1200, type: 'image' },
  { file: 'zimmerlautstaerke', width: 1200, height: 900, type: 'audio', fact: '34:10' },
  { file: 'weg-produkt', width: 1200, height: 1500, type: 'file', fact: 'PDF' },
  { file: 'yuna-park', width: 1200, height: 900, type: 'text' },
] satisfies { file: string; width: number; height: number; type: PostView['type']; fact?: string }[];
/** Dieses Beispiel ist gesperrt, damit man auch das vor sich hat. */
const LOCKED = 2;
const example = (index: number, t: Messages['postDisplay']): PostView => ({
  id: `beispiel-${index}`,
  type: EXAMPLES[index]!.type,
  title: t.exampleTitles[index]!,
  slug: '',
  published_at: new Date(Date.now() - (1 + 3 * index) * 86_400_000).toISOString(),
  pinned: false,
  has_access: index !== LOCKED,
  tags: [t.exampleTag],
  blocks: [{ kind: 'paragraph', content: { text: t.exampleText } }],
  media: [],
  link_url: null,
  poll: null,
  reactions: [{ emoji: '❤️', count: 12 - index, mine: false }],
  comment_count: 1 + index,
  comments_enabled: true,
  offer: null,
  locked:
    index === LOCKED
      ? {
          blurred_images: [],
          cover_media_id: null,
          in_pass: false,
          placeholder_line_lengths: [],
          hidden_media_count: 1,
          duration_ms: null,
          files: [],
          message: null,
          opens: null,
          cheapest_offer: { kind: 'follow', price: null },
        }
      : null,
});
/** Breite der Beiträge auf der echten Seite, je nach Ansicht und Gerät. */
const WIDTHS = { split: 720, banner: 1012, phone: 350 };

function PostPreview({ display }: { display: PostDisplay }) {
  const messages = useMessages();
  const t = messages.postDisplay;
  const locale = useLocale();
  const { data } = useArea();
  const { theme, creator } = data;
  const [phone, setPhone] = useState(false);
  // Auf dem Handy zuerst so, wie es dort aussieht; die breite Fassung wäre winzig.
  useEffect(() => setPhone(window.innerWidth < 700), []);
  const [posts, setPosts] = useState<PostView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const { sort, per_page } = display;
  const limit = Math.min(per_page, PREVIEW_MAX);
  useEffect(() => {
    let current = true;
    api<Page<PostView>>(
      'GET',
      `/creators/${creator.handle}/posts?preview_as=visitor&sort=${sort}&limit=${limit}`,
    ).then(
      ({ items }) => {
        if (!current) return;
        setPosts(items);
        setFailed(false);
      },
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [creator.handle, sort, limit]);

  const frame = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const width = phone ? WIDTHS.phone : WIDTHS[theme.layout];
  const [fit, setFit] = useState({ scale: 1, height: 0 });
  useEffect(() => {
    // Die Kacheln stehen in ihrer echten Breite und werden als Ganzes verkleinert; so stimmen Spalten und Umbrüche.
    const measure = () => {
      const scale = Math.min(1, (frame.current!.clientWidth - 40) / width);
      setFit({ scale, height: sheet.current!.offsetHeight * scale });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(frame.current!);
    observer.observe(sheet.current!);
    return () => observer.disconnect();
  }, [width]);

  const examples = posts ? Math.max(0, PREVIEW_MIN - posts.length) : 0;
  const look = pageLook(theme);
  const Post = display.view === 'feed' ? FeedPost : PostCard;
  const joinable =
    data.state.paid_offers_visible &&
    data.tiers.some(({ status }) => status === 'published') &&
    data.page.sections.some(({ kind }) => kind === 'offers');
  const shared = {
    display,
    t: messages,
    locale,
    by: creator,
    action: <span className="pill">{messages.page[joinable ? 'join' : 'follow']}</span>,
    preview: true,
  };
  const id = useId();
  return (
    <section className="design-view" aria-labelledby={id}>
      <div className="between">
        <h2 id={id}>{messages.studio.looks.preview}</h2>
        <div className="segments" role="group" aria-label={t.device}>
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={phone === value}
              onClick={() => setPhone(value)}
            >
              {value ? t.phone : t.computer}
            </button>
          ))}
        </div>
      </div>
      <div className="design-page post-preview" tabIndex={0} role="region" aria-labelledby={id} ref={frame}>
        <div inert className={look.className} style={look.style} aria-busy={!posts && !failed}>
          <div className="post-sheet" style={{ width: width * fit.scale, height: fit.height }}>
            <div className="cp-main" ref={sheet} style={{ width, transform: `scale(${fit.scale})` }}>
              {posts && (
                <PostTiles display={display}>
                  {posts.map((post) => (
                    <Post key={post.id} post={post} {...shared} />
                  ))}
                  {EXAMPLES.slice(0, examples).map(({ file, width, height, fact }, i) => (
                    <Post
                      key={file}
                      post={example(i, t)}
                      picture={{ src: `/beispiele/${file}.jpg`, width, height, fact }}
                      {...shared}
                    />
                  ))}
                </PostTiles>
              )}
            </div>
          </div>
        </div>
      </div>
      {examples > 0 && <p className="sub">{t.examples}</p>}
      {failed && (
        <p className="err" role="alert">
          {t.failed}
        </p>
      )}
    </section>
  );
}
