import type { CommentSort } from '@aera/core/forum';
import type { Forum, ForumComment, ForumThreadPage } from '@/lib/community';
import { glassPath, mediaPath } from '@/lib/images';
import type { Page } from '@/lib/types';
import { Icon } from '../icons';
import { firstImage, behindGlass } from '../post-tiles';
import { VideoPlayer } from '../video-player';
import { ForumComments } from './comments';
import { ForumGate } from './gate';
import { BanNote } from './overview';
import { MemberName } from './member';
import { ForumFrame, Marks, Time, type ForumShared } from './parts';
import { SeenNotices, ThreadBody, ThreadPoll } from './thread-tools';

/** Ein Thema mit seinen Antworten. Ohne Zugang stehen nur der Titel und Milchglas da (M-13). */
export function ForumThreadView({
  data: { thread, forum, viewer },
  forums,
  comments,
  sort,
  branch,
  ...shared
}: ForumShared & {
  data: ForumThreadPage;
  forums: Forum[];
  comments: Page<ForumComment> | null;
  sort: CommentSort;
  branch?: string;
}) {
  const { page, links, signedIn, t, locale } = shared;
  const f = t.forum;
  const path = `/forum/${forum.slug}/${thread.slug}`;
  const base = `${links.forum}/${forum.slug}/${thread.slug}`;
  const signIn = links.enter?.(path) ?? null;
  const report = links.report?.(path) ?? '';
  const [blurred] = thread.blurred_images;
  return (
    <ForumFrame
      {...shared}
      path={path}
      trail={[
        { label: f.title, href: links.forum! },
        { label: forum.name, href: `${links.forum}/${forum.slug}` },
      ]}
    >
      <h1>{thread.title}</h1>
      <div className="thread-meta">
        {thread.author && (
          <MemberName author={thread.author} handle={page.creator.handle} signedIn={signedIn} />
        )}
        <Time at={thread.created_at} locale={locale} />
        {thread.edited && <span>{t.comments.edited}</span>}
        <Marks thread={thread} t={t} />
      </div>
      <BanNote viewer={viewer} t={t} locale={locale} />
      {thread.status !== 'visible' && (
        <p className="notice">
          {f.statusText[thread.status]}
          {thread.status_reason && ` ${f.reason}: ${thread.status_reason}`}
        </p>
      )}
      {thread.locked ? (
        <div className="locked">
          {blurred && <img src={glassPath(blurred)} alt="" />}
          {!blurred && (
            <div className="ghost" aria-hidden="true">
              {thread.placeholder_line_lengths.map((length, i) => (
                <i key={i} style={{ width: `${Math.round((length / 64) * 100)}%` }} />
              ))}
            </div>
          )}
          <ForumGate {...shared} title={f.gate.read} offer={forum.offers.read} />
          {thread.comment_count > 0 && <p className="sub">{f.answers(thread.comment_count)}</p>}
        </div>
      ) : (
        <>
          {viewer.unread_notices > 0 && <SeenNotices threadId={thread.id} />}
          <ThreadBody
            thread={thread}
            forum={forum}
            forums={forums.map(({ id, name, slug }) => ({ id, name, slug }))}
            viewer={viewer}
            handle={page.creator.handle}
            signIn={signIn}
            report={report}
          >
            <Content thread={thread} artist={page.creator.name} signIn={signIn} {...shared} />
          </ThreadBody>
          {comments && (
            <ForumComments
              // Eine andere Reihenfolge oder ein anderer Ast beginnt mit der neuen Liste.
              key={`${sort}-${branch}`}
              thread={thread}
              forum={forum}
              viewer={viewer}
              handle={page.creator.handle}
              first={comments}
              sort={sort}
              branch={branch}
              base={base}
              signIn={signIn}
              report={report}
            />
          )}
          {viewer.user_id && !viewer.ban && !forum.can_comment && forum.offers.comment && (
            <ForumGate {...shared} title={f.gate.comment} offer={forum.offers.comment} />
          )}
        </>
      )}
    </ForumFrame>
  );
}

function Content({
  thread,
  artist,
  signIn,
  links,
  t,
}: ForumShared & { thread: ForumThreadPage['thread']; artist: string; signIn: string | null }) {
  const f = t.forum;
  const { post, link } = thread;
  const shown = post && firstImage(post.media);
  const glass = post && behindGlass(post);
  return (
    <>
      {thread.media.map((media) =>
        media.kind === 'video' ? (
          <VideoPlayer key={media.id} media={media} artist={artist} />
        ) : (
          <img
            key={media.id}
            className="forum-image"
            src={mediaPath(media.id)}
            alt={media.alt_text ?? ''}
            width={media.width ?? undefined}
            height={media.height ?? undefined}
          />
        ),
      )}
      {thread.media_pending && <p className="notice">{f.mediaPending}</p>}
      {link && (
        <a className="attached link" href={link.url} rel="noopener nofollow ugc">
          <Icon name="link" />
          <span>
            <strong>{link.title ?? new URL(link.url).hostname.replace(/^www\./, '')}</strong>
            {link.description && <small>{link.description}</small>}
            <small>{new URL(link.url).hostname.replace(/^www\./, '')}</small>
          </span>
          <Icon name="external" size={16} />
        </a>
      )}
      {thread.poll && <ThreadPoll thread={thread} signIn={signIn} />}
      {post && (
        <a className="attached thread-post" href={links.post(post.slug)}>
          {(shown || glass) && (
            <span className={post.locked ? 'art glass' : 'art'}>
              <img src={shown ? mediaPath(shown) : glassPath(glass!)} alt="" />
            </span>
          )}
          <strong>{post.title}</strong>
          {post.excerpt && <span className="clamp">{post.excerpt}</span>}
          <span className="bbtn">
            {post.locked && <Icon name="lock" size={16} />}
            {post.locked ? f.postLocked : f.postOpen}
          </span>
        </a>
      )}
    </>
  );
}
