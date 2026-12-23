/** Angaben für Suchmaschinen. «<» wird ersetzt, damit kein Text aus der Seite das Element beenden kann. */
export const StructuredData = ({ data }: { data: object }) => (
  <script
    type="application/ld+json"
    dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
  />
);
