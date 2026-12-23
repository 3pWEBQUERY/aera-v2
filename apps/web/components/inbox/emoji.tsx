'use client';
import { MESSAGE_REACTIONS } from '@aera/core/inbox';
import { EMOJI } from '@/lib/emoji';
import type { Message } from '@/lib/types';
import { Menu } from '../area/menu';
import { useMessages } from '../i18n';
import { Icon } from '../icons';

/** Smileys fürs Textfeld. Die Auswahl bleibt offen, bis jemand daneben klickt. */
export function EmojiPicker({ onPick }: { onPick: (emoji: string) => void }) {
  const t = useMessages().inbox;
  return (
    <Menu className="icon-btn" label={t.emoji} button={<Icon name="smile" />}>
      <div className="emojis" onClick={(event) => event.stopPropagation()}>
        {Object.entries(EMOJI).map(([group, list]) => (
          <div key={group} role="group" aria-label={t.emojiGroups[group as keyof typeof EMOJI]}>
            {list.map((emoji) => (
              <button key={emoji} type="button" onClick={() => onPick(emoji)}>
                {emoji}
              </button>
            ))}
          </div>
        ))}
      </div>
    </Menu>
  );
}

/** Reaktionen unter einer Nachricht und die Auswahl daneben. Je Person gilt eine. */
export function MessageReactions({
  message,
  side,
  other,
  onReact,
  report,
}: {
  message: Message;
  side: 'fan' | 'creator';
  /** Name des Gegenübers. */
  other: string;
  /** Fehlt, wenn hier gerade niemand reagieren kann. */
  onReact?: (emoji: string | null) => void;
  /** Wo sich die Nachricht melden lässt (A-3). Fehlt bei eigenen. */
  report?: string;
}) {
  const { inbox: t, report: r } = useMessages();
  const isMine = (reaction: Message['reactions'][number]) => reaction.from_creator === (side === 'creator');
  const mine = message.reactions.find(isMine)?.emoji;
  const given = [...new Set(message.reactions.map((reaction) => reaction.emoji))];
  const toggle = (emoji: string) => onReact?.(emoji === mine ? null : emoji);
  return (
    <>
      {(onReact || report) && (
        <Menu
          className="icon-btn react"
          label={!report ? t.react : onReact ? t.reactOrReport : r.link}
          button={<Icon name={onReact ? 'smile' : 'more'} size={18} />}
        >
          {onReact &&
            MESSAGE_REACTIONS.map((emoji) => (
              <button key={emoji} type="button" aria-pressed={emoji === mine} onClick={() => toggle(emoji)}>
                {emoji}
              </button>
            ))}
          {report && <a href={report}>{r.link}</a>}
        </Menu>
      )}
      {given.length > 0 && (
        <div className="reacted">
          {given.map((emoji) => {
            const from = message.reactions
              .filter((reaction) => reaction.emoji === emoji)
              .map((reaction) => (isMine(reaction) ? t.reactedYou : other));
            return (
              <button
                key={emoji}
                type="button"
                aria-pressed={emoji === mine}
                aria-disabled={!onReact}
                onClick={() => toggle(emoji)}
              >
                {emoji}
                {from.length > 1 && <b aria-hidden="true">{from.length}</b>}
                <span className="vh"> {t.reactedBy(from)}</span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
