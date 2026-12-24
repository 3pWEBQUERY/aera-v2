'use client';
import type { TextBlock } from '@aera/core/rich-text';
import { Extension, type Editor, type Extensions } from '@tiptap/core';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useId, useRef, useState } from 'react';
import { linkAddress } from '@/lib/files';
import { fromDoc, toDoc } from '@/lib/rich-text';
import { useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';

/** In einer Liste ist jede Zeile ein Punkt, darum beginnt auch Umschalt+Enter dort einen neuen. */
const ListBreak = Extension.create({
  name: 'listBreak',
  priority: 1000,
  addKeyboardShortcuts: () => ({
    'Shift-Enter': ({ editor }) => editor.isActive('listItem') && editor.commands.splitListItem('listItem'),
  }),
});
export const extensions = [
  StarterKit.configure({
    code: false,
    codeBlock: false,
    horizontalRule: false,
    underline: false,
    trailingNode: false,
    heading: { levels: [2, 3] },
    link: { openOnClick: false, defaultProtocol: 'https', isAllowedUri: (url) => linkAddress(url) !== null },
  }),
  ListBreak,
];

/** Ein Textfeld, das zeigt, wie der Text auf der Seite aussieht. `value` gilt beim Erstellen. */
export function TextEditor({
  id,
  label,
  hint,
  value,
  extended = extensions,
  onKey,
  invalid,
  describedBy,
  onReady,
  onFocus,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: TextBlock[];
  extended?: Extensions;
  /** Fängt Tasten ab, bevor der Text sie bekommt. */
  onKey?: (event: KeyboardEvent) => boolean;
  invalid: boolean;
  describedBy: string;
  onReady: (editor: Editor) => void;
  onFocus: () => void;
  onChange: (value: TextBlock[]) => void;
}) {
  const [empty, setEmpty] = useState(!value.length);
  const editor = useEditor({
    extensions: extended,
    content: toDoc(value),
    immediatelyRender: false,
    editorProps: {
      handleKeyDown: (_view, event) => onKey?.(event) ?? false,
      attributes: {
        id,
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        'aria-invalid': String(invalid),
        'aria-describedby': describedBy,
      },
    },
    onCreate: ({ editor }) => onReady(editor),
    onFocus,
    onUpdate: ({ editor }) => {
      setEmpty(editor.isEmpty);
      onChange(fromDoc(editor.getJSON()));
    },
  });
  return (
    <div className="rich" data-hint={empty ? hint : undefined}>
      <EditorContent editor={editor} />
    </div>
  );
}

/** Schaltflächen zum Formatieren. Sie wirken auf den Teil, in dem zuletzt geschrieben wurde. */
export function TextTools({
  editor,
  children,
}: {
  editor: Editor | null;
  /** Weitere Schaltflächen. */
  children?: React.ReactNode;
}) {
  const t = useMessages().area.editor.format;
  const id = useId();
  const [link, setLink] = useState<string | null>(null);
  const [wrong, setWrong] = useState(false);
  const linkButton = useRef<HTMLButtonElement>(null);
  const on = useEditorState({
    editor,
    selector: ({ editor }) =>
      editor && {
        bold: editor.isActive('bold'),
        italic: editor.isActive('italic'),
        strike: editor.isActive('strike'),
        heading: editor.isActive('heading', { level: 2 }),
        subheading: editor.isActive('heading', { level: 3 }),
        bullets: editor.isActive('bulletList'),
        numbers: editor.isActive('orderedList'),
        quote: editor.isActive('blockquote'),
        link: editor.isActive('link'),
        undo: editor.can().undo(),
        redo: editor.can().redo(),
      },
  });
  const chain = () => editor!.chain().focus();
  const button = (name: IconName, label: string, act: () => void, pressed?: boolean, off = false) => (
    <button
      key={name}
      type="button"
      className="icon-btn"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      aria-disabled={off || !editor}
      // Sonst verlöre der Text seine Auswahl.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => editor && !off && act()}
    >
      <Icon name={name} size={18} />
    </button>
  );
  function closeLink() {
    setLink(null);
    setWrong(false);
  }
  function applyLink() {
    const href = linkAddress(link!);
    if (!href) return setWrong(true);
    if (editor!.state.selection.empty && !on?.link)
      chain()
        .insertContent({ type: 'text', text: link!.trim(), marks: [{ type: 'link', attrs: { href } }] })
        .run();
    else chain().extendMarkRange('link').setLink({ href }).run();
    closeLink();
  }
  return (
    <div className="format">
      <div role="toolbar" aria-label={t.tools}>
        {button('bold', t.bold, () => chain().toggleBold().run(), on?.bold ?? false)}
        {button('italic', t.italic, () => chain().toggleItalic().run(), on?.italic ?? false)}
        {button('strike', t.strike, () => chain().toggleStrike().run(), on?.strike ?? false)}
        <i />
        {button('heading', t.heading, () => chain().toggleHeading({ level: 2 }).run(), on?.heading ?? false)}
        {button(
          'subheading',
          t.subheading,
          () => chain().toggleHeading({ level: 3 }).run(),
          on?.subheading ?? false,
        )}
        <i />
        {button('bullets', t.bullets, () => chain().toggleBulletList().run(), on?.bullets ?? false)}
        {button('numbers', t.numbers, () => chain().toggleOrderedList().run(), on?.numbers ?? false)}
        {button('quote', t.quote, () => chain().toggleBlockquote().run(), on?.quote ?? false)}
        <button
          ref={linkButton}
          type="button"
          className="icon-btn"
          aria-label={t.link}
          title={t.link}
          aria-pressed={on?.link ?? false}
          aria-expanded={link !== null}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() =>
            link === null ? setLink(String(editor?.getAttributes('link').href ?? '')) : closeLink()
          }
        >
          <Icon name="link" size={18} />
        </button>
        {children}
        <i />
        {button('undo', t.undo, () => chain().undo().run(), undefined, !on?.undo)}
        {button('redo', t.redo, () => chain().redo().run(), undefined, !on?.redo)}
      </div>
      {link !== null && (
        <div className="format-link">
          <input
            type="url"
            inputMode="url"
            autoFocus
            autoComplete="off"
            aria-label={t.address}
            placeholder={t.addressHint}
            value={link}
            aria-invalid={wrong}
            aria-describedby={id}
            onChange={({ target }) => {
              setLink(target.value);
              setWrong(false);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== 'Escape') return;
              // Enter gälte sonst dem ganzen Beitrag, Escape dem Editor.
              event.preventDefault();
              if (event.key === 'Enter') return applyLink();
              closeLink();
              linkButton.current?.focus();
            }}
          />
          <button type="button" className="btn small" onClick={applyLink}>
            {t.apply}
          </button>
          {on?.link && (
            <button
              type="button"
              className="btn small quiet"
              onClick={() => {
                chain().extendMarkRange('link').unsetLink().run();
                closeLink();
              }}
            >
              {t.unlink}
            </button>
          )}
          <p className="err" id={id} role="alert">
            {wrong && t.addressWrong}
          </p>
        </div>
      )}
    </div>
  );
}
