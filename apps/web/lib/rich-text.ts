import { textLines, type Run, type TextBlock, type TextStyle } from '@aera/core/rich-text';
import type { JSONContent } from '@tiptap/core';
import { linkAddress } from './files';

/** Übersetzt zwischen den Bausteinen eines Beitrags und dem Dokument des Editors. */

const MARKS = ['bold', 'italic', 'strike'] as const;
const HREF_MAX = 2000;

const toNode = ({ text, href, ...run }: Run): JSONContent => ({
  type: 'text',
  text,
  marks: [
    ...MARKS.filter((type) => run[type]).map((type) => ({ type })),
    ...(href ? [{ type: 'link', attrs: { href } }] : []),
  ],
});
const paragraph = (runs: Run[]): JSONContent => ({ type: 'paragraph', content: runs.map(toNode) });

export function toDoc(blocks: TextBlock[]): JSONContent {
  const content = blocks.map(({ kind, content }): JSONContent => {
    const lines = textLines(content);
    if (kind === 'list')
      return {
        type: content.ordered ? 'orderedList' : 'bulletList',
        content: lines.map((line) => ({ type: 'listItem', content: [paragraph(line)] })),
      };
    if (kind === 'quote') return { type: 'blockquote', content: lines.map(paragraph) };
    const inline = lines.flatMap((line, i) => [...(i ? [{ type: 'hardBreak' }] : []), ...line.map(toNode)]);
    return kind === 'heading'
      ? { type: 'heading', attrs: { level: content.level }, content: inline }
      : { type: 'paragraph', content: inline };
  });
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

/** Alle Absätze innerhalb eines Knotens, auch aus eingefügten, verschachtelten Listen. */
const leaves = (node: JSONContent): JSONContent[] =>
  node.type === 'paragraph' || node.type === 'heading' ? [node] : (node.content ?? []).flatMap(leaves);

/** Fügt die Zeilen zu einem Text zusammen und hält die Auszeichnungen mit ihren Stellen fest. */
function collect(lines: JSONContent[]) {
  let text = '';
  const styles: TextStyle[] = [];
  const add = (style: TextStyle) => {
    const last = styles.findLast((old) => old.type === style.type);
    const same = last?.type !== 'link' || (style.type === 'link' && last.href === style.href);
    if (last && last.to === style.from && same) last.to = style.to;
    else styles.push(style);
  };
  lines.forEach((line, i) => {
    if (i) text += '\n';
    for (const node of line.content ?? []) {
      const from = text.length;
      text += node.type === 'hardBreak' ? '\n' : (node.text ?? '');
      for (const mark of node.marks ?? []) {
        const type = MARKS.find((known) => known === mark.type);
        const href = mark.type === 'link' && linkAddress(String(mark.attrs?.href));
        if (type) add({ type, from, to: text.length });
        else if (href && href.length <= HREF_MAX) add({ type: 'link', from, to: text.length, href });
      }
    }
  });
  return { text, ...(styles.length && { styles }) };
}

/** Leere Absätze, Punkte und Zitate fallen weg. */
export function fromDoc(doc: JSONContent): TextBlock[] {
  return (doc.content ?? []).flatMap((node): TextBlock[] => {
    const list = node.type === 'bulletList' || node.type === 'orderedList';
    const lines = leaves(node);
    const content = collect(list ? lines.filter((line) => collect([line]).text.trim()) : lines);
    if (!content.text.trim()) return [];
    if (list) return [{ kind: 'list', content: { ...content, ordered: node.type === 'orderedList' } }];
    if (node.type === 'blockquote') return [{ kind: 'quote', content }];
    if (node.type === 'heading')
      return [{ kind: 'heading', content: { ...content, level: node.attrs?.level === 3 ? 3 : 2 } }];
    return [{ kind: 'paragraph', content }];
  });
}
