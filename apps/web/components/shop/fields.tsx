'use client';
import type { ShopConfig } from '@aera/core/shop';
import { useState, useEffect, useId, type ComponentProps } from 'react';
import { api } from '@/lib/api';
import { useLocale } from '../i18n';
export type Settings = {
  config: ShopConfig;
  plan: { labels: boolean; warehouses: boolean; external: boolean };
  providers: { shippo: boolean; shopify: boolean };
  sold: { product: string; variant: string; qty: number }[];
};
export function useSettings(active = true) {
  const [value, set] = useState<Settings>(),
    [error, fail] = useState(false);
  useEffect(() => {
    if (active) void api<Settings>('GET', '/shop/settings').then(set, () => fail(true));
  }, [active]);
  return { value, error };
}
export const useText = () => {
  const en = useLocale() === 'en';
  return (de: string, english: string) => (en ? english : de);
};
type InputLabel = { title: string; required?: boolean; error?: string };
function ShopInput({ title, error, ...input }: InputLabel & ComponentProps<'input'>) {
  const id = useId();
  const label = (
    <label>
      <span className={input.required ? 'product-required' : undefined}>{title}</span>
      <input {...input} aria-invalid={error ? true : undefined} aria-describedby={error ? id : undefined} />
    </label>
  );
  return (
    <div className="shop-field">
      {label}
      {error && (
        <p id={id} className="err">
          {error}
        </p>
      )}
    </div>
  );
}
export function Field({
  value,
  set,
  max = 80,
  type = 'text',
  ...label
}: InputLabel & {
  value: string;
  set: (v: string) => void;
  max?: number;
  type?: string;
}) {
  return (
    <ShopInput {...label} type={type} maxLength={max} value={value} onChange={(e) => set(e.target.value)} />
  );
}
export function Count({
  value,
  set,
  min = 0,
  max = 100000,
  ...label
}: InputLabel & {
  value: number;
  set: (n: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <ShopInput
      {...label}
      type="number"
      min={min}
      max={max}
      value={Number.isFinite(value) && (value || label.required) ? value : ''}
      placeholder="0"
      onChange={({ target }) => set(label.required ? target.valueAsNumber : Number(target.value))}
    />
  );
}
export function Amount({
  value,
  set,
  ...label
}: InputLabel & {
  value: number | null;
  set: (n: number | null) => void;
}) {
  return (
    <ShopInput
      {...label}
      type="number"
      min="0"
      step="0.01"
      placeholder="0.00"
      defaultValue={value === null ? '' : value / 100}
      onChange={(e) => set(e.target.value ? Math.round(Number(e.target.value) * 100) : null)}
    />
  );
}
export function Toggle({ title, value, set }: { title: string; value: boolean; set: (b: boolean) => void }) {
  return (
    <label className="shop-toggle">
      <input type="checkbox" checked={value} onChange={(e) => set(e.target.checked)} />
      {title}
    </label>
  );
}
export const blankAddress = () => ({ name: '', street: '', zip: '', city: '', country: 'CH' });
type Address = ReturnType<typeof blankAddress>;
export function AddressFields({
  value,
  set,
  countries,
}: {
  value: Address;
  set: (a: Address) => void;
  countries?: string[];
}) {
  const t = useText();
  return (
    <div className="shop-grid">
      {(['name', 'street', 'zip', 'city'] as const).map((k, i) => (
        <Field
          key={k}
          required
          title={
            [
              'Name',
              t('Strasse und Hausnummer', 'Street and number'),
              t('PLZ', 'Postal code'),
              t('Ort', 'City'),
            ][i]!
          }
          value={value[k]}
          max={k === 'street' ? 160 : k === 'zip' ? 16 : 80}
          set={(v) => set({ ...value, [k]: v })}
        />
      ))}
      {countries ? (
        <label>
          {t('Lieferland', 'Destination')}
          <select value={value.country} onChange={(e) => set({ ...value, country: e.target.value })}>
            {countries.map((c) => (
              <option key={c} value={c}>
                {new Intl.DisplayNames([t('de', 'en')], { type: 'region' }).of(c)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <Field
          title={t('Land (CH, DE …)', 'Country code')}
          required
          max={2}
          value={value.country}
          set={(v) => set({ ...value, country: v.toUpperCase() })}
        />
      )}
    </div>
  );
}
