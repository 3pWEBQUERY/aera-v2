import { textBlocks } from '@aera/core/rich-text';
import { moderates, type Wiki, type WikiPage, type WikiRevision } from '@/lib/community';
import { postTime } from '@/lib/post-time';
import { Icon } from '../icons';
import { RichText, sectionId } from '../rich-text';
import { ForumGate } from './gate';
import { ForumFrame, Time, ZONE, type ForumShared } from './parts';

/** Ab so vielen Überschriften lohnt sich ein Inhaltsverzeichnis. */
const CONTENTS_FROM = 3;

/** Rahmen aller Seiten zum Wiki eines Forums. */
export function WikiFrame({
  forum,
  part = '',
  children,
  ...shared
}: ForumShared & Pick<WikiPage, 'forum'> & { part?: string; children: React.ReactNode }) {
  const { links, t } = shared;
  const base = `${links.forum}/${forum.slug}`;
  return (
    <ForumFrame
      {...shared}
      path={`/forum/${forum.slug}/wiki${part}`}
      trail={[
        { label: t.forum.title, href: links.forum! },
        { label: forum.name, href: base },
        ...(part ? [{ label: t.forum.wiki.title, href: `${base}/wiki` }] : []),
      ]}
    >
      {children}
    </ForumFrame>
  );
}

/** Wiki-Seite eines Forums (FO-19). */
export function WikiView({ data: { forum, viewer, wiki }, ...shared }: ForumShared & { data: WikiPage }) {
  const { links, t, locale } = shared;
  const w = t.forum.wiki;
  const base = `${links.forum}/${forum.slug}/wiki`;
  const headings = textBlocks(wiki?.blocks ?? []).flatMap((block, i) =>
    block.kind === 'heading'
      ? [{ id: sectionId(i), text: block.content.text, deep: block.content.level === 3 }]
      : [],
  );
  return (
    <WikiFrame forum={forum} {...shared}>
      <div className="forum-head">
        <h1>{w.of(forum.name)}</h1>
        {moderates(viewer) && (
          <div className="actions start">
            {wiki && (
              <a className="btn small" href={`${base}/verlauf`}>
                <Icon name="undo" size={16} />
                {w.history}
              </a>
            )}
            <a className="btn small" href={`${base}/bearbeiten`}>
              <Icon name="edit" size={16} />
              {wiki?.blocks.length ? w.edit : w.write}
            </a>
          </div>
        )}
      </div>
      {!forum.can_read ? (
        <ForumGate {...shared} title={t.forum.gate.read} offer={forum.offers.read} />
      ) : wiki?.blocks.length ? (
        <>
          {headings.length >= CONTENTS_FROM && (
            <nav className="wiki-contents" aria-labelledby="inhaltsverzeichnis">
              <h2 id="inhaltsverzeichnis">{w.contents}</h2>
              <ol>
                {headings.map(({ id, text, deep }) => (
                  <li key={id} className={deep ? 'deep' : undefined}>
                    <a href={`#${id}`}>{text}</a>
                  </li>
                ))}
              </ol>
            </nav>
          )}
          <div className="wiki-text">
            <RichText blocks={wiki.blocks} anchors />
          </div>
          <p className="sub">{w.updated(postTime(wiki.updated_at, ZONE, locale), wiki.updated_by)}</p>
        </>
      ) : (
        <p className="sub">{w.none}</p>
      )}
    </WikiFrame>
  );
}

/** Frühere Fassungen und, wenn eine gewählt ist, ihr Text. */
export function WikiHistory({
  forum,
  revisions,
  shown,
  ...shared
}: ForumShared & Pick<WikiPage, 'forum'> & { revisions: WikiRevision[]; shown: Wiki | null }) {
  const { links, t, locale } = shared;
  const w = t.forum.wiki;
  const base = `${links.forum}/${forum.slug}/wiki`;
  return (
    <WikiFrame forum={forum} part="/verlauf" {...shared}>
      <h1>{shown ? w.version(shown.revision) : w.history}</h1>
      {shown && (
        <>
          <p className="sub">
            <Time at={shown.updated_at} locale={locale} /> {w.by(shown.updated_by)}
          </p>
          <div className="actions start">
            {shown.revision !== revisions[0]?.revision && (
              <a className="bbtn" href={`${base}/bearbeiten?fassung=${shown.revision}`}>
                {w.restore}
              </a>
            )}
            <a className="btn small" href={`${base}/verlauf`}>
              {w.history}
            </a>
          </div>
          {shown.blocks.length ? (
            <div className="wiki-text">
              <RichText blocks={shown.blocks} />
            </div>
          ) : (
            <p className="sub">{w.empty}</p>
          )}
        </>
      )}
      {!shown && (
        <>
          <p className="sub">{w.keeps}</p>
          <ul className="people-rows">
            {revisions.map(({ revision, created_at, author }, i) => (
              <li key={revision}>
                <span>
                  <a href={`${base}/verlauf?fassung=${revision}`}>{w.version(revision)}</a>
                  {i === 0 && <span className="tag">{w.current}</span>}
                  <small>
                    <Time at={created_at} locale={locale} /> {w.by(author)}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </WikiFrame>
  );
}
