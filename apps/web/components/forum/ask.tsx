'use client';
import type { TextBlock } from '@aera/core/rich-text';
import { useEffect, useState } from 'react';
import type { ForumComment, QuestionRound } from '@/lib/community';
import { drafts } from '@/lib/drafts';
import { formatPrice } from '@/lib/money';
import { postTime } from '@/lib/post-time';
import { useCheckout } from '../checkout/context';
import { useLocale, useMessages } from '../i18n';
import { ForumComposer } from './composer';

const DAY = 24 * 3600_000;
const plain = (blocks: TextBlock[]) => blocks.map(({ content }) => content.text).join('\n');

/** Text, der vor der Zahlung aufbewahrt wurde. */
function restored(threadId: string): TextBlock[] {
  try {
    return JSON.parse(drafts.restore(threadId) || '[]') as TextBlock[];
  } catch {
    return [];
  }
}

/** Neue Frage in einer laufenden Fragerunde, kostenlos oder bezahlt (FO-18). */
export function AskForm({
  threadId,
  forumId,
  round,
  creator,
  zone,
  questions,
  needsName,
  onSend,
}: {
  threadId: string;
  forumId: string;
  round: QuestionRound;
  creator: { name: string; currency: string };
  zone: string;
  /** Geladene Fragen. Steht die bezahlte schon dabei, ist der Entwurf erledigt. */
  questions: ForumComment[];
  needsName: boolean;
  onSend: (blocks: TextBlock[], name?: string) => Promise<unknown>;
}) {
  const t = useMessages();
  const r = t.forum.round;
  const locale = useLocale();
  const checkout = useCheckout();
  const [paid, setPaid] = useState(false);
  const [start, setStart] = useState<{ blocks: TextBlock[]; key: number }>({ blocks: [], key: 0 });
  const price = round.prices.find((p) => p.currency === creator.currency) ?? round.prices[0];
  const total = price && formatPrice(price.amount_minor, price.currency);
  const until = postTime(new Date(Date.parse(round.ends_at) + round.answer_days * DAY), zone, locale);
  const asked = questions.filter((question) => question.mine).map((question) => plain(question.blocks));

  // TWINT und die Bank führen von der Seite weg. Ging die Zahlung schief, ist der Text noch da.
  useEffect(() => {
    const kept = restored(threadId);
    if (!kept.length) return;
    const done = asked.includes(plain(kept));
    if (done) drafts.forget(threadId);
    setStart(({ key }) => ({ blocks: done ? [] : kept, key: key + 1 }));
    setPaid(!done);
  }, [threadId, asked.length]);

  return (
    <ForumComposer
      key={start.key}
      label={r.ask}
      action={paid && total ? r.toCheckout(total) : r.send}
      forumId={forumId}
      initial={start.blocks}
      needsName={needsName}
      keep={paid}
      onSend={async (blocks, author_name) => {
        if (!paid || !price || !checkout) return onSend(blocks, author_name);
        drafts.keep(threadId, JSON.stringify(blocks));
        checkout({
          kind: 'question',
          id: threadId,
          blocks,
          author_name,
          until,
          currency: price.currency,
          currencies: round.prices.map((p) => p.currency),
        });
      }}
    >
      {checkout && total && (
        <label className="check">
          <input type="checkbox" checked={paid} onChange={({ target }) => setPaid(target.checked)} />
          <span>
            <strong>{r.pay(total)}</strong>
            <small>{r.payText(creator.name, until)}</small>
          </span>
        </label>
      )}
    </ForumComposer>
  );
}
