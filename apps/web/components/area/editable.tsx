'use client';

/** Text direkt auf der Seite. Sieht aus wie der Text selbst und wächst mit seinem Inhalt (MB-2). */
export function Editable({
  value,
  label,
  placeholder = label,
  max,
  lines = false,
  className = '',
  id,
  onChange,
  onDone,
}: {
  value: string;
  label: string;
  placeholder?: string;
  max: number;
  /** Erlaubt Zeilenumbrüche. Sonst beendet Enter die Eingabe. */
  lines?: boolean;
  className?: string;
  id?: string;
  onChange: (value: string) => void;
  onDone: () => void;
}) {
  return (
    // Die unsichtbare Kopie des Textes gibt dem Feld seine Höhe.
    <span className={`editable ${className}`} data-value={(value || placeholder) + '\u200b'}>
      <textarea
        id={id}
        rows={1}
        aria-label={label}
        placeholder={placeholder}
        maxLength={max}
        value={value}
        onChange={({ target }) => onChange(lines ? target.value : target.value.replace(/\n+/g, ' '))}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !lines && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        onBlur={onDone}
      />
    </span>
  );
}
