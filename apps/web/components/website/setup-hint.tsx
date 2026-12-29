import { available, selectableEntries, type Block, type Destination } from '@aera/core/website';
import { Icon } from '../icons';
import styles from './setup-hint.module.css';

type Hint = { text: string; action: string; href?: string; panel?: string };

type Preview = {
  keys: Set<string>;
  targets: Destination[];
  hasEntries: boolean;
  hasWishes: boolean;
  hasBooks: boolean;
};

/** Bei einer leeren Auswahl zurück zum Filter führen, bei fehlenden Daten zur Einrichtung. */
export function setupHint(
  b: Block,
  { keys, targets, hasEntries, hasWishes, hasBooks }: Preview,
): Hint | null {
  const buttons = { panel: 'Buttons & Links', action: 'Button einrichten' };
  const entries = { panel: 'Einträge', action: 'Einträge bearbeiten' };
  switch (b.kind) {
    case 'football':
      return hasBooks
        ? null
        : {
            text: 'Nur im Editor sichtbar. Sobald dein Heft veröffentlicht ist, ersetzt es das Beispiel.',
            action: 'Hefte verwalten',
            href: '/studio/vereinsheft',
          };
    case 'wishlist':
      return hasWishes
        ? null
        : {
            text: 'Aktiviere die Wunschliste und füge Wünsche hinzu oder erlaube Vorschläge.',
            action: 'Wünsche verwalten',
            href: '/studio/wunschliste',
          };
    case 'rooms':
      if (hasEntries) return null;
      return targets.some((d) => d.key.startsWith('room:'))
        ? {
            text: 'Wähle unter «Inhalte auswählen» mindestens einen Chat-Kanal aus.',
            action: 'Kanäle auswählen',
            panel: 'Inhalte auswählen',
          }
        : {
            text: 'Richte einen Chat-Kanal ein und lege fest, wer lesen und schreiben darf.',
            href: '/studio/chat',
            action: 'Chat einrichten',
          };
    case 'post':
    case 'posts':
    case 'courses':
    case 'shop':
    case 'forum':
    case 'club': {
      if (hasEntries) return null;
      if (
        (b.order === 'manual' || b.filter) &&
        selectableEntries({ ...b, filter: undefined }, targets).length
      )
        return {
          text: 'Für diese Auswahl gibt es keine sichtbaren Einträge.',
          action: 'Auswahl ändern',
          panel: 'Inhalte auswählen',
        };
      switch (b.kind) {
        case 'forum':
          return {
            text: 'Hier erscheinen deine Foren und die neuesten Diskussionen.',
            href: '/studio/forum',
            action: 'Forum einrichten',
          };
        case 'shop':
          return {
            text: 'Veröffentliche ein Produkt, damit es hier im Shop erscheint.',
            href: '/studio/angebote',
            action: 'Produkte verwalten',
          };
        case 'courses':
          return {
            text: 'Hier erscheinen deine veröffentlichten Kurse.',
            href: '/studio/kurse',
            action: 'Kurse verwalten',
          };
        case 'club':
          return {
            text: 'Für diese Auswahl sind noch keine Angebote verfügbar.',
            href: '/studio/angebote',
            action: 'Angebote verwalten',
          };
        default:
          return {
            text: 'Für diese Auswahl ist noch kein Beitrag verfügbar.',
            href: '/studio/beitraege',
            action: 'Beiträge verwalten',
          };
      }
    }
    case 'series':
      return b.gallery?.length
        ? null
        : {
            text: 'Füge der Galerie das erste Foto hinzu.',
            action: 'Fotos auswählen',
            panel: 'Galeriebilder',
          };
    case 'events':
    case 'faq':
      return b.entries?.length && b.entries.every((e) => e.heading.trim() && e.body.trim())
        ? null
        : {
            ...entries,
            text:
              b.kind === 'faq'
                ? 'Trage eine Frage mit der passenden Antwort ein.'
                : 'Ergänze Titel und Datum für deinen Termin.',
          };
    case 'links':
      return b.items?.some((l) => !l.hidden && l.label.trim() && available(l.target, keys))
        ? null
        : {
            text: 'Füge einen Link hinzu oder blende einen vorhandenen Link ein.',
            action: 'Links verwalten',
            panel: 'Links verwalten',
          };
    case 'button':
    case 'contact':
      if (
        (b.button?.trim() && available(b.target, keys)) ||
        (b.second?.trim() && available(b.secondTarget, keys))
      )
        return null;
      if (b.kind === 'contact' && b.text?.trim()) return null;
      return {
        ...buttons,
        text:
          b.kind === 'contact'
            ? 'Wähle ein Kontaktziel oder ergänze deine Kontaktdaten im Abschnittstext.'
            : 'Wähle ein Linkziel und beschrifte den Button.',
      };
    case 'bio':
      return b.img || b.text?.trim()
        ? null
        : {
            text: 'Ergänze ein Bild oder beschreibe dich im Abschnittstext.',
            action: 'Bild auswählen',
            panel: 'Bilder',
          };
    case 'text':
    case 'quote':
      return b.text?.trim() || (b.kind === 'text' && b.title.trim())
        ? null
        : {
            text:
              b.kind === 'quote'
                ? 'Gib ein Zitat und bei Bedarf die Quelle ein.'
                : 'Ergänze deine Überschrift oder deinen Text.',
            action: 'Text eingeben',
            panel: 'Abschnittstext',
          };
    default:
      return null;
  }
}

/** Ausschliesslich auf der Arbeitsfläche, nie als veröffentlichter Inhalt. */
export function SetupHint({ text, href, action, onEdit }: Hint & { onEdit?: () => void }) {
  return (
    <div className={styles.hint} data-setup="">
      <span>{text}</span>
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer">
          {action} <span aria-hidden="true">↗</span>
        </a>
      ) : onEdit && action ? (
        <button type="button" onClick={onEdit}>
          <Icon name="edit" size={14} />
          {action}
        </button>
      ) : null}
    </div>
  );
}
