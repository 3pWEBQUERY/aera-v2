# Zahlungen prüfen und wieder aufnehmen

## Auslieferung

1. Datenbank sichern. Die Änderungen sind additiv. Die Migration `20261229213000_payment_recovery` kommt nach `20261229153000_sponsoring`. In der vorgesehenen Umgebung mit `pnpm db:migrate` einspielen und den generierten Client mit `pnpm db:generate` aktualisieren. Das Schema lässt sich mit `pnpm --filter @aera/db test schema.test.ts` an einer isolierten Testdatenbank prüfen.
2. Worker der alten Version anhalten, bevor sie weitere Ereignisse annehmen. Die API speichert signierte Ereignisse auch während der Pause. API, Worker, Cron und Web gemeinsam auf die neue Fassung aktualisieren. Erst danach die neuen App-Versionen verteilen. Bei einem Rückwechsel Ereignisse bis zur Korrektur aufbewahren. Ein alter Worker kennt die neuen Vormerkungen nicht.
3. Im Stripe-Testbetrieb je einen Einzelkauf und eine Mitgliedschaft mit neuer sowie gespeicherter Zahlungsart prüfen. Abbruch, Rückkehr aus der Bank-App, verzögerte Bestätigung, doppelte Webhooks, Voll- und Teilerstattung einschliessen. Die Bestätigung kommt ausschliesslich vom Server. Die [nativen Prüfungen](native-ci.md) decken Builds und Testdaten ab. Sie ersetzen keine Geräteabnahme mit Testkonten.
4. Eine Auszahlung während eines Stapels sperren. In der Detailansicht des Creators sehen Admins gesendete Beträge abzüglich Rückholungen je Währung getrennt von offenen Anteilen. Bereits übergebene Überweisungen werden durch eine Sperre nicht zurückgeholt. Nach der Freigabe darf nur der offene Anteil folgen.

## Offene Vorgänge

Unter `/admin/server` stehen nach 15 Minuten bis zu zehn offene Stripe-Ereignisse und zehn ausstehende Versandaufträge mit Kennung und Zeit. Die Ansicht enthält keine Zahlungsdaten. Die Referenz eines Stripe-Ereignisses lässt sich im passenden Stripe-Testkonto nachschlagen.

- Bei einer frühen Erstattung oder einem frühen Streitfall bleibt die Belastungskennung am Ereignis. Der Worker ordnet es bei der Buchung innerhalb derselben Transaktion zu. Eine unbekannte Belastung löst keine dauernde Reihe von Stripe-Abfragen aus. Nach drei Tagen endet die wiederholte Warnung für unzugeordnete Fälle. Die Zuordnung bleibt möglich.
- Bei einem Ausfall von Redis bleibt der Auftrag in `payment_notifications`. Der Abrechnungslauf versucht die Übergabe mit wachsendem Abstand von einer bis 30 Minuten erneut. Bereits erfolgreich übergebene Jobs werden sieben Tage über ihre Kennung in Redis erkannt. Der Eintrag in der Datenbank endet bei erfolgreicher Übergabe. Für Fehler beim anschliessenden Versand die gescheiterten Jobs prüfen. Eine externe Zustellung ist damit nicht garantiert.
- Bei einer Mahnung die konkrete Rechnung und das dazugehörige Abo prüfen. Der automatische Lauf beendet ausschliesslich ein überfälliges Abo, dessen letzte Rechnung genau diesem Fall entspricht, offen ist und einen Restbetrag hat. Bei Fehlern den Worker-Eintrag mit der Fallkennung prüfen.

## Vorhandene Altfälle

[zahlungsabgleich.sql](../deploy/vps/zahlungsabgleich.sql) findet verarbeitete Gegenbuchungen mit lokaler Zahlung, aber ohne passende Erstattung oder Rückbuchung. Auf einer aktuellen Kopie mit Leserechten ausführen. Die Abfrage setzt erhaltene Stripe-Ereignisse mit einer Belastungskennung im Payload voraus.

```sh
psql "$PRUEF_DATENBANK" -v ON_ERROR_STOP=1 -f deploy/vps/zahlungsabgleich.sql
```

Treffer sind Prüffälle. Je Kennung die aktuelle Stripe-Belastung, das Kontobuch, den Zugang und bereits gesendete Anteile abgleichen. Eine erneute Erstattung kann eine Doppelzahlung auslösen. Die Migration ändert frühere Buchungen nicht. Eine erneute Webhook-Zustellung allein korrigiert bereits als verarbeitet markierte Ereignisse nicht.

## Wiederherstellungsprobe

Eine isolierte PostgreSQL-Instanz ohne ausgehende Verbindungen zu Stripe, E-Mail oder Produktions-Redis verwenden. Das Ziel muss leer sein. Die Kopie darf keine produktiven Worker starten.

```sh
pg_dump --format=custom --no-owner --no-acl -f "$BACKUP" "$QUELLE"
pg_restore --exit-on-error --no-owner --no-acl --dbname="$LEERES_TESTZIEL" "$BACKUP"
```

Vorher und nachher die Zahl abgeschlossener Migrationen, Ereignisse mit `waiting_charge_id` sowie Aufträge in `payment_notifications` vergleichen. An synthetischen Daten Auftrag, Teilbeträge des Kontobuchs und Zugriffsrechte prüfen. Bei einer vollständigen Betriebsprobe auch den zeitlich passenden Medienbestand in einen isolierten Bucket zurückspielen und Stichproben gegen die gespeicherten Objektschlüssel und Prüfsummen prüfen. Zeitpunkt, Dauer, Abweichungen und Wiederanlauf protokollieren.
