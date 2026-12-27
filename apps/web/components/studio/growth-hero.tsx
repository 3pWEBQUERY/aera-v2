import Image from 'next/image';
import styles from './growth-hero.module.css';

export function GrowthHero({
  image,
  title,
  description,
  compact,
  children,
}: {
  image: 'aktionsseiten' | 'kurzlinks';
  title: string;
  description: string;
  compact: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby="growth-title"
      className={'scheme-light ' + styles.hero}
      data-image={image}
      data-compact={compact || undefined}
    >
      <Image
        src={'/' + image + '.webp'}
        className={styles.photo}
        width={1672}
        height={941}
        sizes="(max-width: 720px) 100vw, (max-width: 1600px) 56vw, 820px"
        alt=""
        loading="eager"
      />
      <div className={styles.copy}>
        <h2 id="growth-title">{title}</h2>
        {!compact && <p>{description}</p>}
        {children}
      </div>
    </section>
  );
}
