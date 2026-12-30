'use client';
import { COMMENT_SORTS, type CommentSort } from '@aera/core/forum';
import type { TextBlock } from '@aera/core/rich-text';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import {
  COMMENT_PARAMS,
  QUESTION_PARAMS,
  moderates,
  withQuery,
  type CommunityViewer,
  type Forum,
  type ForumComment,
  type ForumThread,
  type QuestionFilter,
} from '@/lib/community';
import { formatPrice } from '@/lib/money';
import { postTime } from '@/lib/post-time';
import type { Page } from '@/lib/types';
import { Menu } from '../area/menu';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { RichText } from '../rich-text';
import { useAction } from '../use-action';
import { AskForm } from './ask';
import { ForumComposer } from './composer';
import { Time } from './parts';
import { MemberName } from './member';
import { FlairDialog, hasMemberFlairs } from './flair';
import { BanDialog, ReasonDialog, ReportEntry } from './report';
import { useSaid } from './said';
import { Votes } from './votes';

type Ask = { kind: 'report' | 'remove' | 'ban' | 'flair'; comment: ForumComment };

/** Verschachtelte Antworten (FO-5). Äste lassen sich einklappen, tiefere öffnen über einen Link. */
export function ForumComments({
  thread,
  forum,
  viewer,
  handle,
  creator,
  zone,
  first,
  sort,
  filter,
  branch,
  base,
  signIn,
  report,
  wall,
  onCountChange,
}: {
  thread: ForumThread;
  forum: Forum;
  viewer: CommunityViewer;
  handle: string;
  /** Für den Kauf einer Frage auf der Seite der Fragerunde. */
  creator?: { name: string; currency: string };
  zone: string;
  first: Page<ForumComment>;
  sort: CommentSort;
  /** Welche Fragen einer Fragerunde da stehen. */
  filter: QuestionFilter;
  /** Nur dieser Ast ist offen. */
  branch?: string;
  /** Adresse des Themas. */
  base: string;
  signIn: string | null;
  /** Meldeformular der Plattform zum Thema. */
  report: string;
  /** Die Pinnwand zeigt nur veröffentlichte Antworten. */
  wall?: boolean;
  onCountChange?: (count: number) => void;
}) {
  const t = useMessages();
  const f = t.forum;
  const locale = useLocale();
  const [all, setItems] = useState(first.items);
  const items = wall ? all.filter((comment) => comment.status === 'visible') : all;
  const [cursor, setCursor] = useState(first.next_cursor);
  const { round } = thread;
  // In einer Fragerunde zählen die Fragen, sonst alle Antworten.
  const [count, setCount] = useState(round ? round.question_count : thread.comment_count);
  useEffect(() => {
    onCountChange?.(count);
  }, [count, onCountChange]);
  const counts = (comment: ForumComment) => comment.status === 'visible' && (!round || !comment.parent_id);
  const [answer, setAnswer] = useState(thread.answer_comment_id);
  const [needsName, setNeedsName] = useState(viewer.needs_name);
  const [replying, setReplying] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [shut, setShut] = useState<string[]>([]);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [toast, setSaid] = useSaid();
  const { run, pending, error } = useAction();
  const heading = useRef<HTMLHeadingElement>(null);
  const moderator = moderates(viewer);
  const open = !thread.closed && thread.status === 'visible';
  const canWrite = forum.can_comment && (open || moderator);

  // Nach dem Kauf einer Frage kommt die Seite neu vom Server. Weitere geladene Antworten bleiben stehen.
  useEffect(() => {
    setItems((list) => [
      ...first.items,
      ...list.filter((c) => !first.items.some((fresh) => fresh.id === c.id)),
    ]);
    if (round) setCount(round.question_count);
  }, [first]);

  const put = (next: ForumComment) => {
    const before = all.find((comment) => comment.id === next.id);
    if (before && counts(before) !== counts(next)) setCount((n) => n + (counts(next) ? 1 : -1));
    setItems((list) => list.map((c) => (c.id === next.id ? { ...next, reply_count: c.reply_count } : c)));
  };

  async function send(blocks: TextBlock[], parent_id?: string, author_name?: string) {
    const made = await api<ForumComment>('POST', `/threads/${thread.id}/comments`, {
      blocks,
      parent_id,
      author_name,
    });
    setItems((list) => [
      made,
      ...list.map((c) =>
        c.id === made.parent_id
          ? {
              ...c,
              reply_count: c.reply_count + 1,
              question: viewer.role === 'creator' ? answeredNow(c.question) : c.question,
            }
          : c,
      ),
    ]);
    if (counts(made)) setCount((n) => n + 1);
    setNeedsName(false);
    setReplying(null);
    setSaid(made.status !== 'visible' ? f.waits : round && !parent_id ? f.round.sent : f.sent);
  }
  const remove = (comment: ForumComment) =>
    run('delete', async () => {
      await api('DELETE', `/forum-comments/${comment.id}`);
      // Mit Antworten darunter bleibt ein Platzhalter.
      setItems((list) =>
        list.some((c) => c.parent_id === comment.id)
          ? list.map((c) =>
              c.id === comment.id ? { ...c, status: 'deleted', author: null, blocks: [], score: null } : c,
            )
          : list.filter((c) => c.id !== comment.id),
      );
      if (counts(comment)) setCount((n) => n - 1);
      setSaid(f.deleted);
      heading.current?.focus();
    });
  const decide = async (comment: ForumComment, action: 'approve' | 'remove', reason?: string) => {
    await api('POST', `/creators/${handle}/moderation/decisions`, {
      action,
      comment_ids: [comment.id],
      reason,
    });
    put({
      ...comment,
      status: action === 'approve' ? 'visible' : 'removed',
      status_reason: reason ?? null,
    });
    setSaid(f.done);
  };
  const mark = (id: string | null) =>
    run('answer', async () => {
      const next = await api<ForumThread>('PATCH', `/threads/${thread.id}`, { answer_comment_id: id });
      setAnswer(next.answer_comment_id);
      setSaid(id ? f.answered : f.done);
    });

  const more = (comment: ForumComment, name: string) => {
    const button = (icon: React.ComponentProps<typeof Icon>['name'], label: string, act: () => void) => (
      <button type="button" key={label} onClick={act}>
        <Icon name={icon} size={18} />
        {label}
      </button>
    );
    const visible = comment.status === 'visible';
    const list = [
      comment.mine && canWrite && button('edit', t.comments.edit, () => setEditing(comment.id)),
      visible &&
        !round &&
        (thread.mine || moderator) &&
        (answer === comment.id
          ? button('close', f.notAnswer, () => mark(null))
          : button('ok', f.markAnswer, () => mark(comment.id))),
      moderator &&
        !visible &&
        button('ok', f.approve, () => void run('approve', () => decide(comment, 'approve'))),
      moderator &&
        !comment.mine &&
        comment.status !== 'removed' &&
        button('trash', f.remove, () => setAsk({ kind: 'remove', comment })),
      moderator &&
        !comment.mine &&
        comment.author?.role === 'member' &&
        button('shield', f.moderation.restrict, () => setAsk({ kind: 'ban', comment })),
      moderator &&
        comment.author &&
        hasMemberFlairs(forum) &&
        button('community', f.memberFlair, () => setAsk({ kind: 'flair', comment })),
      viewer.user_id &&
        !comment.mine &&
        visible &&
        button('info', t.report.link, () => setAsk({ kind: 'report', comment })),
      comment.mine && button('trash', t.comments.remove, () => void remove(comment)),
    ].filter(Boolean);
    return (
      list.length > 0 && (
        <Menu className="icon-btn" label={t.comments.more(name)} button={<Icon name="dots" size={18} />}>
          {list}
        </Menu>
      )
    );
  };

  const entry = (comment: ForumComment): React.ReactNode => {
    const { author } = comment;
    const name = author?.name || t.comments.unnamed;
    const children = items.filter((c) => c.parent_id === comment.id);
    const closed = shut.includes(comment.id);
    const rest = comment.reply_count - all.filter((child) => child.parent_id === comment.id).length;
    const by = comment.question ? f.round.by(name) : f.by(name);
    const classes = [
      'fcomment',
      author?.role === 'creator' && 'by-creator',
      answer === comment.id && 'is-answer',
      comment.status !== 'visible' && 'concealed',
    ];
    return (
      <li key={comment.id} id={`antwort-${comment.id}`}>
        <article className={classes.filter(Boolean).join(' ')} aria-label={author ? by : undefined}>
          <header>
            {author ? (
              <MemberName author={author} handle={handle} signedIn={viewer.user_id !== null} />
            ) : (
              <span className="sub">{f.gone[comment.status]}</span>
            )}
            <small>
              <Time at={comment.created_at} locale={locale} />
              {comment.edited && ` · ${t.comments.edited}`}
            </small>
          </header>
          {answer === comment.id && (
            <span className="fmark good">
              <Icon name="ok" size={14} /> {f.theAnswer}
            </span>
          )}
          {comment.question && author && <QuestionMarks question={comment.question} zone={zone} />}
          {(comment.status === 'pending' || comment.status === 'removed') && author && (
            <p className="sub">
              {f.gone[comment.status]}
              {comment.status_reason && `: ${comment.status_reason}`}
            </p>
          )}
          {editing === comment.id ? (
            <ForumComposer
              label={t.comments.edit}
              action={t.comments.save}
              forumId={forum.id}
              initial={comment.blocks}
              autoFocus
              onSend={async (blocks) => {
                const next = await api<ForumComment>('PATCH', `/forum-comments/${comment.id}`, { blocks });
                put(next);
                setEditing(null);
                setSaid(next.status === 'pending' ? f.waits : t.account.saved);
              }}
              onCancel={() => setEditing(null)}
            />
          ) : (
            <RichText blocks={comment.blocks} />
          )}
          {(author || children.length > 0) && (
            <div className="comment-tools">
              {author && comment.status === 'visible' && (
                <Votes
                  target={{ comment_id: comment.id }}
                  name={by}
                  score={comment.score ?? 0}
                  vote={comment.vote}
                  can={forum.can_comment && !comment.mine}
                  signIn={viewer.user_id ? null : signIn}
                />
              )}
              {author && canWrite && comment.status === 'visible' && (
                <button
                  type="button"
                  className="btn small quiet"
                  aria-label={t.comments.replyTo(name)}
                  onClick={() => setReplying(comment.id)}
                >
                  {t.comments.reply}
                </button>
              )}
              {children.length > 0 && (
                <button
                  type="button"
                  className="btn small quiet"
                  aria-expanded={!closed}
                  aria-label={`${closed ? f.answers(comment.reply_count) : f.fold}: ${name}`}
                  onClick={() =>
                    setShut((list) =>
                      closed ? list.filter((id) => id !== comment.id) : [...list, comment.id],
                    )
                  }
                >
                  {closed ? f.answers(comment.reply_count) : f.fold}
                </button>
              )}
              {author && more(comment, name)}
            </div>
          )}
          {replying === comment.id && (
            <ForumComposer
              label={t.comments.replyTo(name)}
              action={t.comments.reply}
              forumId={forum.id}
              needsName={needsName}
              autoFocus
              onSend={(blocks, author) => send(blocks, comment.id, author)}
              onCancel={() => setReplying(null)}
            />
          )}
        </article>
        {!closed && children.length > 0 && <ul>{children.map((child) => entry(child))}</ul>}
        {!closed && rest > 0 && (
          <a className="btn small quiet deeper" href={`${base}?ast=${comment.id}`}>
            {f.deeper(rest)}
            <span className="vh">: {name}</span>
          </a>
        )}
      </li>
    );
  };

  const known = new Set(items.map((c) => c.id));
  const roots = items.filter((c) => !c.parent_id || !known.has(c.parent_id));
  /** Dieselbe Ansicht mit einer anderen Auswahl. */
  const address = (next: { fragen?: string | null; antworten?: string | null }) =>
    withQuery(base, {
      ast: branch,
      fragen: filter === 'all' ? null : QUESTION_PARAMS[filter],
      antworten: sort === 'best' ? null : COMMENT_PARAMS[sort],
      ...next,
    });
  const illegal = (comment: ForumComment) => `${report}&kommentar=${comment.id}`;
  return (
    <section className="comments fcomments" aria-labelledby="antworten">
      <h2 id="antworten" ref={heading} tabIndex={-1}>
        {round ? f.round.questions(count) : f.answers(count)}
      </h2>
      {branch && (
        <p className="notice good">
          {f.branch} <a href={`${base}#antworten`}>{f.wholeThread}</a>
        </p>
      )}
      {!viewer.user_id ? (
        <p className="sub">
          {signIn && <a href={signIn}>{t.comments.signIn}</a>} {f.signInText}
        </p>
      ) : round && !branch ? (
        viewer.role === 'creator' ? (
          <p className="sub">{f.round.below}</p>
        ) : round.state === 'open' && forum.can_comment && creator ? (
          <AskForm
            threadId={thread.id}
            forumId={forum.id}
            round={round}
            creator={creator}
            zone={zone}
            questions={items}
            needsName={needsName && !replying}
            onSend={(blocks, author) => send(blocks, undefined, author)}
          />
        ) : (
          <p className="sub">
            {round.state === 'open'
              ? !viewer.ban && f.gate.comment
              : round.state === 'closed'
                ? f.round.closedText
                : f.round.from(postTime(round.starts_at, zone, locale))}
          </p>
        )
      ) : round ? null : canWrite ? (
        <ForumComposer
          label={f.reply}
          action={t.comments.reply}
          forumId={forum.id}
          needsName={needsName && !replying}
          onSend={(blocks, author) => send(blocks, undefined, author)}
        />
      ) : (
        <p className="sub">{open ? !viewer.ban && f.gate.comment : f.closedText}</p>
      )}
      <p className="err" role="alert">
        {error}
      </p>
      {round && !branch && round.question_count > 0 && (
        <nav className="choices" aria-label={f.round.filter}>
          {(Object.keys(QUESTION_PARAMS) as QuestionFilter[]).map((key) => (
            <a
              key={key}
              href={address({ fragen: key === 'all' ? null : QUESTION_PARAMS[key] })}
              aria-current={key === filter ? 'true' : undefined}
            >
              {f.round.filters[key]}
            </a>
          ))}
        </nav>
      )}
      {items.length > 1 && (
        <nav className="choices" aria-label={f.sortAnswers}>
          {COMMENT_SORTS.map((key) => (
            <a
              key={key}
              href={address({ antworten: key === 'best' ? null : COMMENT_PARAMS[key] })}
              aria-current={key === sort ? 'true' : undefined}
            >
              {f.commentSorts[key]}
            </a>
          ))}
        </nav>
      )}
      {round && !roots.length && filter !== 'all' && <p className="sub">{f.round.none[filter]}</p>}
      <ul>{roots.map((comment) => entry(comment))}</ul>
      {cursor && (
        <button
          type="button"
          className="btn small self-start"
          aria-disabled={pending !== null}
          onClick={() =>
            run('more', async () => {
              const page = await api<Page<ForumComment>>(
                'GET',
                withQuery(`/threads/${thread.id}/comments`, {
                  sort,
                  cursor,
                  parent_id: branch,
                  questions: filter === 'all' ? null : filter,
                }),
              );
              setItems((list) => [...list, ...page.items.filter((c) => !list.some((x) => x.id === c.id))]);
              setCursor(page.next_cursor);
            })
          }
        >
          {f.moreAnswers}
        </button>
      )}
      {ask?.kind === 'report' && (
        <ReportEntry
          target={{ comment_id: ask.comment.id }}
          illegal={illegal(ask.comment)}
          onDone={() => setSaid(f.report.done)}
          onClose={() => setAsk(null)}
        />
      )}
      {ask?.kind === 'remove' && (
        <ReasonDialog
          title={f.removeTitle}
          text={
            ask.comment.question?.paid && !ask.comment.question.answered
              ? `${f.removeText} ${f.round.refundNote}`
              : f.removeText
          }
          action={f.remove}
          danger
          required
          onSend={(reason) => decide(ask.comment, 'remove', reason)}
          onClose={() => setAsk(null)}
        />
      )}
      {ask?.kind === 'ban' && ask.comment.author && (
        <BanDialog
          handle={handle}
          person={ask.comment.author}
          onDone={() => setSaid(f.done)}
          onClose={() => setAsk(null)}
        />
      )}
      {ask?.kind === 'flair' && ask.comment.author && (
        <FlairDialog
          forum={forum}
          person={ask.comment.author}
          onDone={(flair) => {
            const { user_id } = ask.comment.author!;
            setItems((list) =>
              list.map((c) => (c.author?.user_id === user_id ? { ...c, author: { ...c.author, flair } } : c)),
            );
            setSaid(f.done);
          }}
          onClose={() => setAsk(null)}
        />
      )}
      {toast}
    </section>
  );
}

type Question = ForumComment['question'];
/** Die Antwort des Creators ist da: Eine bezahlte Frage ist damit erledigt. */
const answeredNow = (question: Question): Question =>
  question && {
    ...question,
    answered: true,
    sale: question.sale?.status === 'open' ? { ...question.sale, status: 'answered' } : question.sale,
  };

/** Ob eine Frage bezahlt und beantwortet ist; Betrag und Frist nur für die beiden, die es angeht. */
function QuestionMarks({ question, zone }: { question: NonNullable<Question>; zone: string }) {
  const t = useMessages().forum;
  const locale = useLocale();
  const { answered, paid, sale } = question;
  if (!answered && !paid && !sale) return null;
  const amount = sale ? formatPrice(sale.amount.amount_minor, sale.amount.currency) : '';
  return (
    <p className="thread-meta">
      {paid && <span className="tag">{t.round.paid}</span>}
      {answered && (
        <span className="fmark good">
          <Icon name="ok" size={14} />
          {t.answered}
        </span>
      )}
      {sale && (
        <span>
          {sale.status === 'open' && sale.answer_due_at
            ? t.round.saleOpen(amount, postTime(sale.answer_due_at, zone, locale))
            : sale.status === 'refunded'
              ? t.round.saleBack(amount)
              : t.round.saleDone(amount)}
        </span>
      )}
    </p>
  );
}
