'use client';
import { LINK_BLOCKS_MAX } from '@aera/core/link-page';
import { useId, useState } from 'react';
import { hostOf } from '@/lib/images';
import type { DraftBlock } from '@/lib/link-blocks';
import { fromHtml, fromText, present, type Found } from '@/lib/link-import';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { SocialIcon } from '../social-icons';

/**
 * Umzug von Linktree und ähnlichen Seiten. Der Creator kopiert seine Seite selbst: Linktree erlaubt nicht, dass ein
 * Programm Profile liest, und so klappt es bei jedem Anbieter.
 */
export function ImportLinks({
  blocks,
  onImport,
  onClose,
}: {
  blocks: DraftBlock[];
  onImport: (found: Found[]) => void;
  onClose: () => void;
}) {
  const messages = useMessages();
  const t = messages.linkStudio.move;
  const id = useId();
  const [found, setFound] = useState<Found[] | null>(null);
  const [off, setOff] = useState<string[]>([]);
  const [text, setText] = useState('');
  const known = present(blocks);
  const read = (list: Found[]) => {
    setFound(list.length ? list : null);
    // Was schon da ist, kommt nur auf Wunsch ein zweites Mal dazu.
    setOff(list.filter((item) => known.has(item.url)).map((item) => item.url));
    return list.length > 0;
  };
  const chosen = (found ?? []).filter((item) => !off.includes(item.url));
  const room = LINK_BLOCKS_MAX - blocks.length - (blocks.some((b) => b.kind === 'socials') ? 0 : 1);
  const many = chosen.filter((item) => !item.network).length > room;
  return (
    <Dialog title={t.title} onClose={onClose}>
      {found ? (
        <>
          <p role="status">{t.found(found.length)}</p>
          <ul className="import-list">
            {found.map((item) => (
              <li key={item.url}>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!off.includes(item.url)}
                    onChange={({ target }) =>
                      setOff(target.checked ? off.filter((url) => url !== item.url) : [...off, item.url])
                    }
                  />
                  {item.network && <SocialIcon network={item.network} size={18} />}
                  <span>
                    <strong>{item.title}</strong>
                    <small>{known.has(item.url) ? t.known : hostOf(item.url).replace(/^mailto:/, '')}</small>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <p className="sub">{t.pictures}</p>
          <p className="err" role="alert">
            {many && t.many(Math.max(0, room))}
          </p>
          <div className="actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                setFound(null);
                setText('');
              }}
            >
              {t.again}
            </button>
            <button
              type="button"
              className="btn primary"
              aria-disabled={!chosen.length || many}
              onClick={() => chosen.length && !many && onImport(chosen)}
            >
              {t.take(chosen.length)}
            </button>
          </div>
        </>
      ) : (
        <form
          className="stack"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!read(fromText(text))) document.getElementById(id)?.focus();
          }}
        >
          <ol className="import-steps">
            {t.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <div className="field">
            <label htmlFor={id}>{t.field}</label>
            <textarea
              id={id}
              rows={4}
              autoFocus
              value={text}
              aria-describedby={`${id}-hint ${id}-error`}
              onChange={({ target }) => setText(target.value)}
              onPaste={(event) => {
                const html = event.clipboardData.getData('text/html');
                const plain = event.clipboardData.getData('text/plain');
                // Ohne Links in der Kopie bleibt der Text stehen, damit niemand vor einem leeren Feld steht.
                if (read(html ? fromHtml(html) : []) || read(fromText(plain))) event.preventDefault();
              }}
            />
            <p className="sub" id={`${id}-hint`}>
              {t.hint}
            </p>
            <p className="err" id={`${id}-error`} role="alert">
              {text.trim() && !fromText(text).length && t.none}
            </p>
          </div>
          <div className="actions">
            <button type="button" className="btn" onClick={onClose}>
              {messages.area.cancel}
            </button>
            <button className="btn primary" aria-disabled={!text.trim()}>
              {t.search}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
