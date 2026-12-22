'use client';
import { Icon } from './icons';
import { useMessages } from './i18n';

export function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  const t = useMessages().onboarding;
  const presets = Object.entries(t.colors);
  const own = !presets.some(([color]) => color === value);
  return (
    <div className="colors">
      {presets.map(([color, label]) => (
        <button
          key={color}
          type="button"
          style={{ background: color }}
          aria-pressed={value === color}
          aria-label={label}
          title={label}
          onClick={() => onChange(color)}
        />
      ))}
      <label className={own ? 'own on' : 'own'} title={t.ownColor} style={own ? { background: value } : {}}>
        {!own && <Icon name="plus" size={18} />}
        <input
          type="color"
          aria-label={t.ownColor}
          value={value}
          onChange={({ target }) => onChange(target.value)}
        />
      </label>
    </div>
  );
}
