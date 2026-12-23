/** Schalter mit Titel und Erklärung. */
export const Toggle = ({
  title,
  text,
  checked,
  onChange,
}: {
  title: string;
  text: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) => (
  <label className="switch-row">
    <span>
      <strong>{title}</strong>
      <small>{text}</small>
    </span>
    <input
      className="switch"
      type="checkbox"
      role="switch"
      checked={checked}
      onChange={({ target }) => onChange(target.checked)}
    />
  </label>
);
