'use client';
import { useState, type CSSProperties } from 'react';
import { afterFee, FEES } from '@aera/core/fees';
import { formatPrice } from '@/lib/money';
import { useLocale, useMessages } from '../i18n';
import styles from './Home.module.css';
import landing from './Landing.module.css';
import { useCountUp } from './motion';
import { Title } from './sections';
import { cx } from './shell';

const MEMBERS = { min: 10, max: 2000, step: 10 };
const PRICE = { min: 3, max: 25, step: 1 };

/** Rechnet mit den Gebühren aus dem PRD vor, was im Jahr mehr ankommt. Beträge sind ganze Rappen. */
export function Calculator() {
  const t = useMessages().home.calc;
  const locale = useLocale();
  const [members, setMembers] = useState(250);
  const [price, setPrice] = useState(6);

  const percent = (bps: number) => `${bps / 100}${locale === 'de' ? '\u00a0' : ''}%`;
  const gross = members * price * 100;
  const atOvateo = afterFee(gross, FEES.standardBps);
  const atOther = afterFee(gross, FEES.comparisonBps);
  const difference = (atOvateo - atOther) * 12;
  // Unterwegs zählt die Anzeige in ganzen Franken, am Ende steht der genaue Betrag.
  const counted = (exact: number, shown: number) =>
    formatPrice(shown === exact ? exact : Math.round(shown / 100) * 100);
  const shown = {
    difference: counted(difference, useCountUp(difference)),
    atOvateo: counted(atOvateo, useCountUp(atOvateo)),
    atOther: counted(atOther, useCountUp(atOther)),
  };
  const [currency, amount] = shown.difference.split('\u00a0');
  const caption = t.more(percent(FEES.comparisonBps));
  const ovateoLabel = t.atOvateo(percent(FEES.standardBps));
  const otherLabel = t.atOther(percent(FEES.comparisonBps));

  const slider = (
    id: string,
    label: string,
    range: typeof PRICE,
    value: number,
    text: string,
    set: (value: number) => void,
  ) => (
    <div className={styles.field}>
      <div className={styles.fieldHead}>
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>{text}</output>
      </div>
      <input
        id={id}
        className={styles.range}
        type="range"
        {...range}
        value={value}
        aria-valuetext={text}
        onChange={(event) => set(Number(event.currentTarget.value))}
        style={{ '--fill': `${((value - range.min) / (range.max - range.min)) * 100}%` } as CSSProperties}
      />
    </div>
  );

  return (
    <section id="preise" className={cx(landing.sheet, styles.calc)} aria-labelledby="calc-title">
      <div className={cx(styles.wrap, styles.calcInner)}>
        <div>
          <Title id="calc-title" first={t.title} second={t.titleSecond} />
          <p className={styles.lede}>
            {t.lede(percent(FEES.standardBps), percent(FEES.proBps), formatPrice(FEES.proMonthlyMinor))}
          </p>
          <p className={styles.lede}>{t.tips}</p>
        </div>
        <div className={styles.calcPanel}>
          {slider('calc-members', t.members, MEMBERS, members, members.toLocaleString('de-CH'), setMembers)}
          {slider('calc-price', t.price, PRICE, price, formatPrice(price * 100), setPrice)}
          {/* Die Zahlen zählen sichtbar hoch; vorgelesen wird nur das Ergebnis. */}
          <div className={styles.calcResult} aria-hidden="true">
            <p className={styles.calcBig}>
              <small>{currency}</small>
              <span>{amount}</span>
            </p>
            <p className={styles.calcCap}>{caption}</p>
            <div className={styles.calcRows}>
              <div>
                <span>{ovateoLabel}</span>
                <span>{t.perMonth(shown.atOvateo)}</span>
              </div>
              <div>
                <span>{otherLabel}</span>
                <span>{t.perMonth(shown.atOther)}</span>
              </div>
            </div>
          </div>
          <div className={styles.srOnly} aria-live="polite">
            <p>
              {formatPrice(difference)} {caption}
            </p>
            <p>
              {ovateoLabel}: {t.perMonth(formatPrice(atOvateo))}
            </p>
            <p>
              {otherLabel}: {t.perMonth(formatPrice(atOther))}
            </p>
          </div>
          <p className={styles.calcNote}>{t.note(percent(FEES.standardBps))}</p>
        </div>
      </div>
    </section>
  );
}
