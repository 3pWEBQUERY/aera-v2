'use client';
import type { TextBlock } from '@aera/core/rich-text';
import { Mark, type Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useId, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { CommunityAuthor } from '@/lib/community';
import { linkAddress } from '@/lib/files';
import { extensions, TextEditor, TextTools } from '../area/text-editor';
import { useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';

const Spoiler = Mark.create({
  name: 'spoiler',
  parseHTML: () => [{ tag: 'span[data-spoiler]' }],
  renderHTML: () => ['span', { 'data-spoiler': '', class: 'spoiler' }, 0],
});
const Mention = Mark.create({
  name: 'mention',
  inclusive: false,
  addAttributes: () => ({ user_id: { default: null, parseHTML: (el) => el.getAttribute('data-user') } }),
  parseHTML: () => [{ tag: 'span[data-user]' }],
  renderHTML: ({ mark }) => ['span', { 'data-user': mark.attrs.user_id, class: 'mention' }, 0],
});
const forumExtensions = [
  StarterKit.configure({
    horizontalRule: false,
    underline: false,
    trailingNode: false,
    heading: { levels: [2, 3] },
    link: { openOnClick: false, defaultProtocol: 'https', isAllowedUri: (url) => linkAddress(url) !== null },
  }),
  ...extensions.slice(1),
  Spoiler,
  Mention,
];

/** «@li» vor dem Cursor, höchstens zwei Wörter lang. */
const ASKING = /(?:^|\s)@([\p{L}\p{N}][\p{L}\p{N}._-]*(?: [\p{L}\p{N}._-]*)?)$/u;

/** Textfeld fürs Forum: wie im Beitrag, dazu Code, Spoiler und Erwähnungen (FO-11). */
export function ForumText({
  id,
  label,
  hint,
  value,
  forumId,
  invalid = false,
  describedBy,
  autoFocus = false,
  tools = true,
  onEnter,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: TextBlock[];
  forumId: string;
  invalid?: boolean;
  describedBy: string;
  autoFocus?: boolean;
  /** Zeigt die Schaltflächen zum Formatieren. */
  tools?: boolean;
  /** Am Computer schickt die Eingabetaste ab. Mit der Umschalttaste gibt es eine neue Zeile. */
  onEnter?: () => void;
  onChange: (value: TextBlock[]) => void;
}) {
  const t = useMessages().forum;
  const listId = useId();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [people, setPeople] = useState<CommunityAuthor[]>([]);
  const [chosen, setChosen] = useState(0);
  const asked = useRef('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const on = useEditorState({
    editor,
    selector: ({ editor }) =>
      editor && {
        code: editor.isActive('code'),
        block: editor.isActive('codeBlock'),
        spoiler: editor.isActive('spoiler'),
      },
  });

  const before = (current: Editor) => {
    const { $from, empty } = current.state.selection;
    if (!empty || current.isActive('codeBlock') || current.isActive('mention')) return null;
    return $from.parent.textBetween(0, $from.parentOffset, '\n', '\n').match(ASKING)?.[1] ?? null;
  };
  /** Sucht mit kurzer Pause nach Namen, sobald jemand «@» und einen Anfang schreibt. */
  function look(current: Editor) {
    const query = before(current)?.trim() ?? '';
    if (query === asked.current) return;
    asked.current = query;
    clearTimeout(timer.current);
    if (!query) return setPeople([]);
    timer.current = setTimeout(async () => {
      const found = await api<{ items: CommunityAuthor[] }>(
        'GET',
        `/forums/${forumId}/members?query=${encodeURIComponent(query)}`,
      ).catch(() => null);
      if (asked.current !== query) return;
      setPeople(found?.items ?? []);
      setChosen(0);
    }, 200);
  }
  function mention({ user_id, name }: CommunityAuthor) {
    if (!editor) return;
    const typed = before(editor);
    const { from } = editor.state.selection;
    editor
      .chain()
      .focus()
      .insertContentAt({ from: from - (typed === null ? 0 : typed.length + 1), to: from }, [
        { type: 'text', text: `@${name}`, marks: [{ type: 'mention', attrs: { user_id } }] },
        { type: 'text', text: ' ' },
      ])
      .run();
    asked.current = '';
    setPeople([]);
  }
  function onKey(event: KeyboardEvent) {
    if (!people.length) {
      if (!onEnter || event.key !== 'Enter' || event.shiftKey || event.isComposing) return false;
      // In Listen und Code macht sie weiter eine neue Zeile, auf dem Handy immer.
      if (editor?.isActive('codeBlock') || editor?.isActive('listItem')) return false;
      if (!matchMedia('(hover: hover)').matches) return false;
      event.preventDefault();
      onEnter();
      return true;
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) setChosen((at) => (at + step + people.length) % people.length);
    else if (event.key === 'Enter' || event.key === 'Tab') mention(people[chosen]!);
    else if (event.key === 'Escape') setPeople([]);
    else return false;
    event.preventDefault();
    return true;
  }
  const latestKey = useRef(onKey);
  latestKey.current = onKey;

  const tool = (icon: IconName, name: string, act: () => void, pressed?: boolean) => (
    <button
      type="button"
      className="icon-btn"
      aria-label={name}
      title={name}
      aria-pressed={pressed}
      aria-disabled={!editor}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => editor && act()}
    >
      <Icon name={icon} size={18} />
    </button>
  );
  const chain = () => editor!.chain().focus();
  return (
    <div className="forum-text">
      {tools && (
        <TextTools editor={editor}>
          {tool(
            'code',
            t.editor.code,
            () =>
              editor!.state.selection.empty && !on?.code
                ? chain().toggleCodeBlock().run()
                : chain().toggleCode().run(),
            Boolean(on?.code || on?.block),
          )}
          {tool('eye', t.editor.spoiler, () => chain().toggleMark('spoiler').run(), on?.spoiler ?? false)}
          {tool('at', t.editor.mention, () => {
            const { $from } = editor!.state.selection;
            const spaced = $from.parentOffset === 0 || /\s$/.test($from.nodeBefore?.text ?? '');
            chain()
              .insertContent(spaced ? '@' : ' @')
              .run();
          })}
        </TextTools>
      )}
      <TextEditor
        id={id}
        label={label}
        hint={hint}
        value={value}
        extended={forumExtensions}
        onKey={(event) => latestKey.current(event)}
        invalid={invalid}
        describedBy={describedBy}
        onReady={(ready) => {
          setEditor(ready);
          ready.on('transaction', () => look(ready));
          if (autoFocus) ready.commands.focus('end');
        }}
        onFocus={() => {}}
        onChange={onChange}
      />
      {people.length > 0 && (
        <ul className="mention-list" id={listId} aria-label={t.editor.people}>
          {people.map((person, i) => (
            <li key={person.user_id}>
              <button
                type="button"
                aria-current={i === chosen}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => mention(person)}
              >
                {person.name}
                {person.role !== 'member' && <span className="tag">{t.roles[person.role]}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="vh" role="status">
        {people.length > 0 && t.editor.found(people.length, people[chosen]!.name)}
      </p>
    </div>
  );
}
