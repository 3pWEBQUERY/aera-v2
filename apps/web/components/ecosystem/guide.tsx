import { OpenSection } from './favourites';
import p from './sponsoring.module.css';
import s from './ecosystem.module.css';

export function Example({ de, create }: { de: boolean; create: string }) {
  return (
    <details className={p.brief} id="beispiel">
      <summary>{de ? 'Beispiel für ein Media-Kit' : 'Sample media kit'}</summary>
      <div className={s.stack}>
        <small>
          {de
            ? 'Fiktives Beispiel mit Musterzahlen. Dieses Paket ist nicht buchbar.'
            : 'Fictional example with illustrative data. This package cannot be booked.'}
        </small>
        <div className={s.grid}>
          <div className={s.box}>
            <h3>Studio Lago · {de ? 'Outdoor-Podcast' : 'Outdoor podcast'}</h3>
            <p>
              {de
                ? 'Wir zeigen Familien aus der Deutschschweiz kurze Wanderungen, die sie mit dem Zug erreichen.'
                : 'We help families in German-speaking Switzerland discover short hikes by train.'}
            </p>
            <b>{de ? '2’400 Follower · 36 Folgen' : '2,400 followers · 36 episodes'}</b>
          </div>
          <div className={s.box}>
            <h3>{de ? '60 Sekunden in einer Folge' : '60 seconds in one episode'}</h3>
            <p>
              {de
                ? 'Eine eingesprochene Empfehlung, ein Link in den Folgenotizen und eine Freigaberunde. Veröffentlichung im Podcast, keine Weiterverwendung in Anzeigen.'
                : 'A host-read recommendation, a show notes link and one review. Podcast use only. No paid ad reuse.'}
            </p>
            <b>CHF 480 · {de ? '7 Tage ab Zahlung' : '7 days from payment'}</b>
          </div>
          <div className={s.box}>
            <h3>{de ? 'Beispielbericht' : 'Sample report'}</h3>
            <p>
              {de
                ? 'Nach der Freigabe sehen beide Seiten die Ergebnisse der Folge. Die Marke kann sie als PDF herunterladen.'
                : 'Once approved, both parties can review episode results and download a PDF.'}
            </p>
            <b>
              {de
                ? '1’600 Einblendungen · 120 Klicks · CHF 4 je Klick'
                : '1,600 impressions · 120 clicks · CHF 4 per click'}
            </b>
          </div>
        </div>
        <div className={s.actions}>
          <OpenSection id="briefing">
            {de ? 'Eigenes Briefing vorbereiten' : 'Prepare your own brief'}
          </OpenSection>
          <a href={create}>{de ? 'Kampagne ausschreiben' : 'Post campaign'} ↗</a>
        </div>
      </div>
    </details>
  );
}

export function Guide({ de, help }: { de: boolean; help: string }) {
  const rows = de
    ? [
        [
          'Wie finde ich passende Creator?',
          'Vergleiche freigegebene Media-Kits oder schreibe eine Kampagne aus. Die Zähler für Follower, Beiträge und Folgen stammen direkt von Ovateo. Sie garantieren keine Reichweite.',
        ],
        [
          'Wann bezahle ich?',
          'Das Ausschreiben und Bewerben ist kostenlos. Eine Auswahl reserviert Budget. Buche aus der Bewerbung heraus. Nach der Zahlung ordnet Ovateo den Auftrag automatisch zu. Ein separat bezahltes Paket kannst du manuell verknüpfen. Den Zahlungsbeleg findest du unter «Käufe». Kläre besondere Rechnungsanforderungen vorab.',
        ],
        [
          'Was passiert bei ausbleibender Lieferung?',
          'Die Lieferfrist beginnt mit der Zahlung. Lehnt der Creator ab oder verstreicht die Frist ohne Annahme oder Lieferung, wird die Rückerstattung angestossen. Die Auszahlung an den Creator wird nach Zustellung eingeplant.',
        ],
        [
          'Was muss vorab feststehen?',
          'Lege Plattformen, Zeitraum, Korrekturen, Weiterverwendung und Exklusivität im Briefing fest. Veröffentlichte Bedingungen lassen sich nur mit einer neuen Ausschreibung ändern.',
        ],
        [
          'Wie messe ich das Ergebnis?',
          'Nach der beidseitigen Freigabe einer bezahlten Folgenpartnerschaft gibt es einen PDF-Bericht. Einblendungen und Linkklicks zählen ab Freigabe, auch mehrfach. Stimmen, Speicherungen und Abschlüsse beziehen sich auf die ganze Folge. Bei zusätzlicher Zustimmung des Creators siehst du im Sponsoring Center die über Folgenlinks erzielten Ovateo-Verkäufe ab Freigabe, abzüglich Erstattungen.',
        ],
      ]
    : [
        [
          'How do I find creators?',
          'Compare public media kits or post a campaign. Follower, post and episode counts come directly from Ovateo. Reach is not guaranteed.',
        ],
        [
          'When do I pay?',
          'Listing and applying are free. Selection reserves budget. Book from the pitch to link your order automatically after payment. You can also link a matching order paid separately. Receipts are under Purchases. Discuss specific invoicing needs in advance.',
        ],
        [
          'What if the creator cannot deliver?',
          'The delivery period starts at payment. If the creator declines or misses the acceptance or delivery deadline, a refund is initiated. Payout is scheduled after delivery.',
        ],
        [
          'What should we agree on?',
          'Specify channels, dates, revisions, reuse and exclusivity. Published terms can only be changed by posting a new campaign.',
        ],
        [
          'How do I measure results?',
          'After both partners approve a paid episode credit, a PDF report is available. Impressions and clicks count from approval and include repeat visits. Votes, saves and completions cover the whole episode. With the creator’s additional consent, the Sponsoring Center shows Ovateo sales through episode links since approval, minus refunds.',
        ],
      ];
  return (
    <section className={p.guide}>
      <h2>{de ? 'So funktioniert die Zusammenarbeit' : 'How partnerships work'}</h2>
      {rows.map(([title, body]) => (
        <details key={title}>
          <summary>{title}</summary>
          <p>{body}</p>
        </details>
      ))}
      <a href={help}>{de ? 'Anleitung zum Marktplatz' : 'Marketplace guide'} ↗</a>
    </section>
  );
}
