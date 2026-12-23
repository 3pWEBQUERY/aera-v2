import { textBlocks, textLines, type Run } from '@aera/core/rich-text';
import { Fragment } from 'react';
import type { PostBlock } from '@/lib/types';

function Piece({ text, bold, italic, strike, href }: Run) {
  let piece: React.ReactNode = text;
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
const Line = ({ runs }: { runs: Run[] }) => runs.map((run, i) => <Piece key={i} {...run} />);

/** Text eines Beitrags. Er kommt als Daten mit Auszeichnungen, nie als HTML. */
export function RichText({ blocks }: { blocks: PostBlock[] }) {
  return textBlocks(blocks).map(({ kind, content }, i) => {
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
      <Tag key={i} className="cp-text">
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
