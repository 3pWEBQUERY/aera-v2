'use client';
import type { ShopConfig } from '@aera/core/shop';
import { useState, useEffect, useId, type ComponentProps } from 'react';
import { api } from '@/lib/api';
import { useLocale } from '../i18n';
export type Settings = {
  config: ShopConfig;
  plan: { variantSales: boolean; warehouses: boolean };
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
type ProductShipping = { ready: boolean; warehouses: boolean };
export function useProductShipping(active: boolean) {
  const [value, setValue] = useState<ProductShipping>();
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  const refresh = () => {
    setError(false);
    setValue(undefined);
    retry((n) => n + 1);
  };

  useEffect(() => {
    if (!active) return;
    let current = 0;
    const load = () => {
      const request = ++current;
      void api<ProductShipping>('GET', '/shop/settings?view=product').then(
        (result) => {
          if (request !== current) return;
          setError(false);
          setValue(result);
        },
        () => {
          if (request !== current) return;
          setError(true);
          setValue(undefined);
        },
      );
    };
    load();
    // Nach dem Einrichten im zweiten Tab den offenen Produktentwurf beibehalten.
    window.addEventListener('focus', load);
    return () => {
      ++current;
      window.removeEventListener('focus', load);
    };
  }, [active, attempt]);
  return { value, error, refresh };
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
