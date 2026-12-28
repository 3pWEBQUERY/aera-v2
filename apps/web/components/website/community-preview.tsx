import { useEffect, useState } from 'react';
import type { ContentLayout, Destination } from '@aera/core/website';
import { api, ApiError } from '@/lib/api';
import type { ChatMessage, ForumComment, ForumThread } from '@/lib/community';
import { mediaPath } from '@/lib/images';
import type { PublicPage } from '@/lib/types';
import { Author, Time } from '../forum/parts';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { RichText } from '../rich-text';
import { VideoPlayer } from '../video-player';
import { ContentList } from './content';
import { SliderSection } from './slider';
import { hrefFor, previewLink } from './view';
import './community-preview.css';

type Conversation = { thread: ForumThread; comments: ForumComment[] } | { messages: ChatMessage[] };
type Props = {
  target: Destination;
  original: PublicPage;
  role?: string;
  layout?: ContentLayout;
  targets: Destination[];
  navigate: (key: string) => void;
};

/** Die Liste im Editor ist bereits pro Rolle gefiltert. Nur das gewählte Gespräch nachladen. */
export function CommunityPreview({ target, original, role, targets, navigate, layout }: Props) {
  const board = target.key.startsWith('board:');
  const threads = board
    ? targets.filter((d) => d.key.startsWith('thread:') && d.parents?.includes(target.key))
    : [];
  return (
    <section className="we-community we-hub">
      <SliderSection heading={<h2>{target.title}</h2>}>
        {target.locked ? (
          <p className="we-locked">
            <Icon name="lock" size={18} /> In dieser Ansicht ist der Inhalt geschützt.
          </p>
        ) : board ? (
          threads.length ? (
            <ContentList as="ul" className="we-threads" label={target.title} layout={layout}>
              {threads.map((item) => (
                <li key={item.key}>
                  <a
                    className={layout && layout.view !== 'list' ? 'ow-card' : 'ow-row'}
                    href={hrefFor(item, original.url)}
                    {...previewLink(item.key, navigate)}
                  >
                    <strong>{item.title}</strong>
                    {item.locked && <small>Geschützt</small>}
                    <Icon name="forth" size={16} />
                  </a>
                </li>
              ))}
            </ContentList>
          ) : (
            <p>Noch keine sichtbaren Themen.</p>
          )
        ) : (
          <ConversationPreview target={target} role={role} />
        )}
      </SliderSection>
    </section>
  );
}

function ConversationPreview({ target, role }: Pick<Props, 'target' | 'role'>) {
  const [data, setData] = useState<Conversation>();
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  const t = useMessages();
  const locale = useLocale();
  const room = target.key.startsWith('room:');
  const forumId = (room ? target.key : target.parents?.find((k) => k.startsWith('board:')))?.split(':')[1];
  useEffect(() => {
    if (!forumId) return;
    let active = true;
    const query = new URLSearchParams();
    if (!room) query.set('thread_id', target.key.slice('thread:'.length));
    if (role === 'visitor' || role === 'follower') query.set('preview_as', role);
    else if (role) {
      query.set('preview_as', 'tier');
      query.set('tier_id', role);
    }
    api<Conversation>('GET', '/creators/me/website/community/' + forumId + '?' + query).then(
      (next) => {
        if (active) setData(next);
      },
      (err) => {
        if (active)
          setError(
            err instanceof ApiError && err.status === 404
              ? 'Dieser Inhalt ist in dieser Ansicht nicht verfügbar.'
              : 'Das Gespräch konnte nicht geladen werden.',
          );
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, forumId, role, room, target.key]);
  if (!forumId) return <p role="alert">Der Forumsbereich ist nicht mehr verfügbar.</p>;
  if (error)
    return (
      <>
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
      </>
    );
  if (!data) return <p role="status">Gespräch wird geladen …</p>;
  const thread = 'thread' in data ? data.thread : null;
  const messages = 'messages' in data ? data.messages : data.comments;
  const byline = ({ author, created_at }: Pick<ForumThread, 'author' | 'created_at'>) => (
    <header>
      {author && <Author author={author} t={t} />}
      <Time at={created_at} locale={locale} />
    </header>
  );
  const media = (items: ForumThread['media'], name: string) =>
    items.map((m) =>
      m.kind === 'video' ? (
        <VideoPlayer key={m.id} media={m} artist={name} />
      ) : (
        <img
          className="we-attachment"
          key={m.id}
          src={mediaPath(m.id)}
          alt={m.alt_text ?? ''}
          loading="lazy"
        />
      ),
    );
  return (
    <>
      {thread && (
        <article className="we-topic">
          {byline(thread)}
          {thread.blocks && <RichText blocks={thread.blocks} />}
          {media(thread.media, thread.author?.name ?? '')}
          {thread.link && (
            <a href={thread.link.url} target="_blank" rel="noopener noreferrer ugc">
              {thread.link.title || thread.link.url} ↗
            </a>
          )}
          {thread.poll && (
            <ul aria-label="Umfrage">
              {thread.poll.options.map((option) => (
                <li key={option.id}>
                  {option.label}
                  {option.votes !== null && ' · ' + option.votes}
                </li>
              ))}
            </ul>
          )}
        </article>
      )}
      <small>
        {room ? 'Nachrichten' : 'Antworten'} · {messages.length === 50 && 'Neueste 50 · '}Nur zum Lesen
      </small>
      {!messages.length && <p>{room ? 'Noch keine Nachrichten.' : 'Noch keine Antworten.'}</p>}
      {messages.map((m) => {
        const parent = m.parent_id && messages.find((p) => p.id === m.parent_id);
        return (
          <article className="we-message" key={m.id}>
            {byline(m)}
            {m.parent_id && (
              <small>↳ {parent && parent.author ? 'Antwort an ' + parent.author.name : 'Antwort'}</small>
            )}
            <RichText blocks={m.blocks} />
            {'media' in m && media(m.media, m.author?.name ?? '')}
            {'reactions' in m && m.reactions.length > 0 && (
              <small>{m.reactions.map((r) => r.emoji + ' ' + r.count).join(' · ')}</small>
            )}
          </article>
        );
      })}
    </>
  );
}
