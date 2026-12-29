import { useEffect, useState } from 'react';
import type { Destination, PublishedWebsite } from '@aera/core/website';
import { api } from '@/lib/api';
import { websiteTheme } from '@/lib/color';
import type { Collection, CommentPage, Page, PostView, PublicPage } from '@/lib/types';
import { PostDiscussion } from '../comments';
import { useLocale, useMessages } from '../i18n';
import { SitePost } from '../site';
import { NOWHERE } from '../studio/preview';

/** Gleiche Leserechte wie in der Fanansicht. Ohne Rollenwahl sieht der Inhaber seine eigenen Beiträge. */
export function PostPreview({
  target,
  original,
  display,
  role,
  navigate,
  comments,
  onCommentCount,
}: {
  target: Destination;
  original: PublicPage;
  display: Pick<PublishedWebsite, 'site' | 'targets'>;
  role?: string;
  navigate: (key: string, tag?: string) => void;
  comments?: boolean;
  onCommentCount?: (count: number | undefined) => void;
}) {
  const t = useMessages();
  const locale = useLocale();
  const [post, setPost] = useState<PostView>();
  const [collections, setCollections] = useState<Collection[]>([]);
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  const { handle } = original.creator;
  const params = new URLSearchParams();
  if (role === 'visitor' || role === 'follower') params.set('preview_as', role);
  else if (role) {
    params.set('preview_as', 'tier');
    params.set('tier_id', role);
  }
  const query = params.toString();
  const inCollection = target.parents?.some((key) => key.startsWith('collection:'));
  useEffect(() => {
    let active = true;
    const postQuery = new URLSearchParams(query);
    postQuery.set('slug', target.path.slice('/beitrag/'.length));
    const creator = '/creators/' + handle;
    if (inCollection) {
      api<Page<Collection>>('GET', creator + '/collections?limit=100&' + query).then(
        ({ items }) => {
          if (active) setCollections(items);
        },
        () => {
          if (active) setCollections([]);
        },
      );
    }
    api<Page<PostView>>('GET', creator + '/posts?' + postQuery).then(
      ({ items }) => {
        if (!active) return;
        const item = items.find((p) => 'post:' + p.id === target.key);
        if (item) setPost(item);
        else setError('Dieser Beitrag ist in dieser Ansicht nicht verfügbar.');
      },
      () => {
        if (active) setError('Der Beitrag konnte nicht geladen werden.');
      },
    );
    return () => {
      active = false;
    };
  }, [handle, query, inCollection, target.path, target.key, attempt]);
  if (error)
    return (
      <div className="we-hub">
        <p role="alert">{error}</p>
        <button
          className="btn small"
          onClick={() => {
            setError('');
            retry(attempt + 1);
          }}
        >
          Erneut versuchen
        </button>
      </div>
    );
  if (!post)
    return (
      <p role="status" className="we-hub">
        Beitrag wird geladen …
      </p>
    );
  return (
    <SitePost
      page={websiteTheme({ ...original, website: { ...display, aliases: {} } })}
      post={post}
      collections={collections.filter((item) =>
        display.targets.some((d) => d.key === 'collection:' + item.id),
      )}
      navigate={navigate}
      previewDiscussion={
        <PreviewDiscussion
          post={post}
          original={original}
          query={query}
          showComments={display.site.article?.forum !== false}
          focusComments={comments}
          onCommentCount={onCommentCount}
        />
      }
      links={{
        ...NOWHERE,
        home: '',
        list: (chosen) => original.url + '/?' + new URLSearchParams(chosen),
        product: (slug) => original.url + '/produkt/' + slug,
        previewProduct: (id) => navigate('product:' + id),
      }}
      t={t}
      locale={locale}
      preview
    />
  );
}

/** Nur unter einem offenen Beitrag laden. Bei einem Fehler bleibt der Beitrag lesbar. */
function PreviewDiscussion({
  original,
  post,
  query,
  showComments,
  focusComments,
  onCommentCount,
}: {
  original: PublicPage;
  post: PostView;
  query: string;
  showComments: boolean;
  focusComments?: boolean;
  onCommentCount?: (count: number | undefined) => void;
}) {
  const [first, setFirst] = useState<CommentPage>();
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  const load = showComments && (post.comments_enabled || !query);
  useEffect(() => {
    if (!load) return;
    let active = true;
    api<CommentPage>('GET', '/posts/' + post.id + '/comments' + (query && '?' + query)).then(
      (result) => {
        if (active) setFirst(result);
      },
      () => {
        if (active) setError(true);
      },
    );
    return () => {
      active = false;
    };
  }, [load, post.id, query, attempt]);
  if (load && error)
    return (
      <div>
        <p role="alert">Die Kommentare konnten nicht geladen werden.</p>
        <button
          className="btn small"
          onClick={() => {
            setError(false);
            retry(attempt + 1);
          }}
        >
          Erneut versuchen
        </button>
      </div>
    );
  if (load && !first) return <p role="status">Kommentare werden geladen …</p>;
  return (
    <>
      <PostDiscussion
        post={{ id: post.id, title: post.title, reactions: post.reactions, total: post.comment_count ?? 0 }}
        handle={original.creator.handle}
        first={load ? first : null}
        focusComments={focusComments}
        onCommentCount={showComments ? onCommentCount : undefined}
        previewQuery={query}
        saved={false}
        href={original.url + '/beitrag/' + post.slug}
        signIn={null}
      />
      {!showComments && !query && (
        <p className="sub">Kommentare sind unter „Stil → Beitragsseiten“ für diese Website ausgeblendet.</p>
      )}
    </>
  );
}
