import { textBlocks, textLines, type Run } from '@aera/core/rich-text';
import { Fragment } from 'react';
import { Spoiler } from './forum/spoiler';
import type { PostBlock } from '@/lib/types';

function Piece({ text, bold, italic, strike, code, mention, href }: Run) {
  let piece: React.ReactNode = text;
  if (code) piece = <code>{piece}</code>;
  if (mention) piece = <span className="mention">{piece}</span>;
  if (bold) piece = <strong>{piece}</strong>;
  if (italic) piece = <em>{piece}</em>;
  if (strike) piece = <s>{piece}</s>;
  return href ? (
    <a href={href} rel="noopener nofollow ugc">
      {piece}
    </a>
  ) : (
    piece
  );
}
/** Verdecktes am Stück liegt hinter einer Schaltfläche, auch wenn es darin Fettes gibt. */
function Line({ runs }: { runs: Run[] }) {
  const groups: Run[][] = [];
  for (const run of runs) {
    const last = groups.at(-1);
    if (last && Boolean(last[0]!.spoiler) === Boolean(run.spoiler)) last.push(run);
    else groups.push([run]);
  }
  return groups.map((group, i) => {
    const pieces = group.map((run, k) => <Piece key={k} {...run} />);
    return group[0]!.spoiler ? <Spoiler key={i}>{pieces}</Spoiler> : <Fragment key={i}>{pieces}</Fragment>;
  });
}

export const sectionId = (index: number) => `abschnitt-${index + 1}`;

/** Text eines Beitrags. Er kommt als Daten mit Auszeichnungen, nie als HTML. */
export function RichText({
  blocks,
  anchors = false,
}: {
  blocks: PostBlock[];
  /** Überschriften bekommen eine Kennung, auf die ein Inhaltsverzeichnis zeigen kann. */
  anchors?: boolean;
}) {
  return textBlocks(blocks).map(({ kind, content }, i) => {
    if (kind === 'code')
      return (
        <pre key={i} className="cp-code" tabIndex={0}>
          <code>{content.text}</code>
        </pre>
      );
    const lines = textLines(content);
    if (kind === 'list') {
      const List = content.ordered ? 'ol' : 'ul';
      return (
        <List key={i} className="cp-text">
          {lines.map((runs, k) => (
            <li key={k}>
              <Line runs={runs} />
            </li>
          ))}
        </List>
      );
    }
    const Tag =
      kind === 'quote' ? 'blockquote' : kind === 'paragraph' ? 'p' : content.level === 3 ? 'h3' : 'h2';
    return (
      <Tag key={i} id={anchors && kind === 'heading' ? sectionId(i) : undefined} className="cp-text">
        {lines.map((runs, k) => (
          <Fragment key={k}>
            {k > 0 && <br />}
            <Line runs={runs} />
          </Fragment>
        ))}
      </Tag>
    );
  });
}
