/** Schaltflächen, von denen eine gewählt ist. */
export function Segments<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: [T, string][];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="field">
      <strong aria-hidden="true">{label}</strong>
      <div className="segments" role="group" aria-label={label}>
        {options.map(([key, name]) => (
          <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}
