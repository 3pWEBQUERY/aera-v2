import type { Book } from '@aera/core/fm';
import { textOn } from '@aera/core/theme';
import type { Block } from '@aera/core/website';
import { mediaPath } from '@/lib/images';
import { Icon } from '../icons';
import { ContentList } from './content';
import styles from './football.module.css';

function Cover({ book }: { book: Pick<Book, 'cover' | 'color'> }) {
  return (
    <div className={styles.cover} style={{ backgroundColor: book.color, color: textOn(book.color) }}>
      {book.cover ? (
        <img alt="" src={mediaPath(book.cover)} loading="lazy" />
      ) : (
        <svg aria-hidden="true" viewBox="0 0 180 112" fill="none" stroke="currentColor">
          <rect x="8" y="6" width="164" height="100" />
          <path d="M90 6v100M8 26h25v60H8m0-44h9v28H8m164-44h-25v60h25m0-44h-9v28h9" />
          <circle cx="90" cy="56" r="14" />
          <circle cx="90" cy="56" r="1.5" fill="currentColor" />
        </svg>
      )}
    </div>
  );
}

export function FootballBooks({
  books,
  home,
  block,
  preview,
  sampleColor,
}: {
  books: Book[];
  home: string;
  block: Block;
  preview?: boolean;
  sampleColor?: string;
}) {
  const shown: Pick<
    Book,
    'id' | 'cover' | 'color' | 'title' | 'description' | 'featured' | 'archived' | 'slug'
  >[] = books.slice(0, block.limit);
  if (!shown.length && sampleColor) {
    shown.push({
      id: 'sample',
      title: 'Beispielheft',
      slug: '',
      color: sampleColor,
      cover: null,
      description: 'Hier steht die Beschreibung deines Vereinshefts.',
      featured: false,
      archived: false,
    });
  }
  if (!shown.length) return null;
  const base = home.replace(/\/$/, '') + '/vereinsheft/';
  const button = block.bookButton?.trim() || 'Heft lesen';
  return (
    <ContentList
      layout={{ ...block, view: block.view ?? 'grid', cols: shown.length === 1 ? 1 : block.cols }}
      label={block.title.trim() || 'Vereinsheft'}
      className={styles.books}
    >
      {shown.map((book) => (
        <article key={book.id} className={styles.book} data-book-style={block.bookStyle ?? 'cover'}>
          <Cover book={book} />
          <div className={styles.copy}>
            {block.meta !== false && (book.featured || book.archived) && (
              <small className={styles.badge}>
                {book.featured && <Icon name="star" size={15} />}
                {book.archived ? 'Archiv' : 'Empfohlen'}
              </small>
            )}
            <strong className={styles.title}>{book.title}</strong>
            {block.meta !== false && book.description && (
              <span className={styles.description}>{book.description}</span>
            )}
            {book.slug ? (
              <a
                className={`action ${styles.link}`}
                href={base + book.slug + (preview ? '?preview=guest' : '')}
                target={preview ? '_blank' : undefined}
                rel={preview ? 'noopener noreferrer' : undefined}
                aria-label={`${button} – ${book.title}${preview ? ' (neuer Tab)' : ''}`}
              >
                {button}
                <Icon name={preview ? 'external' : 'right'} size={17} />
              </a>
            ) : (
              <span className={`action ${styles.link}`}>{button}</span>
            )}
          </div>
        </article>
      ))}
    </ContentList>
  );
}
