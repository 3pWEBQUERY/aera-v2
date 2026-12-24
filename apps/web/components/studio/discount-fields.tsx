'use client';
import { useId } from 'react';

const PERCENTS = [10, 20, 30, 40, 50];
const MONTHS = [1, 2, 3, 6, 12];

/** Auswahl von Höhe und Dauer; `readDiscount` liest sie aus dem Formular. */
export function DiscountFields({
  percent,
  months,
  prefix = '',
  texts: t,
}: {
  percent: number;
  months: number;
  /** Unterscheidet mehrere Rabatte im selben Formular. */
  prefix?: string;
  /** Ohne `none` lässt sich der Rabatt nicht weglassen. */
  texts: { percent: string; none?: string; months: string; month: (n: number) => string };
}) {
  const id = useId();
  return (
    <div className="discount-row">
      <div className="field">
        <label htmlFor={`${id}-percent`}>{t.percent}</label>
        <select id={`${id}-percent`} name={`${prefix}percent`} defaultValue={percent}>
          {t.none && <option value={0}>{t.none}</option>}
          {PERCENTS.map((n) => (
            <option key={n} value={n}>
              {n} %
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${id}-months`}>{t.months}</label>
        <select id={`${id}-months`} name={`${prefix}months`} defaultValue={months}>
          {MONTHS.map((n) => (
            <option key={n} value={n}>
              {t.month(n)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export function readDiscount(form: FormData, prefix = '') {
  const percent = Number(form.get(`${prefix}percent`));
  return percent ? { percent, months: Number(form.get(`${prefix}months`)) } : null;
}
