# Phase 4 · Wachstum im Studio

Der Einstieg führt über **Studio → Wachstum → Creator-Assistent**. Die Seite verbindet den nächsten Schritt mit dem passenden Textentwurf. Auf der Fan-Seite bleibt **Übersicht** der persönliche Einstieg.

## Creator-Assistent und Umsatzprognose

Unter `/studio/assistent` sieht die Inhaberin oder der Inhaber der Seite offene Aufgaben aus dem Studio. Dazu gehören fehlende Angaben für die Auszahlung, ausstehende Antworten, die ersten Schritte bis zum Verkauf und Mitglieder mit rückläufiger Aktivität. Entwürfe und die Vorschau des Verkaufsablaufs lassen sich von dort öffnen. Ein kopierter Link belegt nur eine Bedienhandlung auf dem Gerät.

Die Empfehlung bezieht sich auf 28 abgeschlossene Kalendertage in Zürich. Ohne Besuche schlägt der Assistent einen Kurzlink vor. Bei mindestens 50 Besuchen und weniger als zwei kaufenden Konten je 100 Besuche empfiehlt er einen Angebotstest. Sonst empfiehlt er je nach Kaufaktivität eine Begrüssung oder eine Rückfrage nach dem Kauf. Die Schwelle ist eine Orientierungshilfe. Besuche werden als Aufrufe gezählt, ein Konto mit mehreren Käufen zählt einmal. Wiederkehrende Abozahlungen zählen für diesen Hinweis nicht erneut. Die beiden Zähler stellen keine Zuordnung eines Besuchs zu einer Bestellung dar.

Unter `/studio/assistent#prognose` und über **Auswertungen → Umsatzprognose** stehen acht vollständige Wochenblöcke. Die letzten 28 Tage zählen doppelt, die vorherigen 28 Tage einfach. Die Summe wird durch drei geteilt und auf die kleinste Währungseinheit gerundet. Auch Wochen ohne Umsatz zählen. Bei weniger als sechs Zahlungen, weniger als drei Umsatzwochen oder keinem Umsatz im jüngeren Block bleibt die Schätzung offen.

Jede Währung bleibt separat. Die Berechnung verwendet erfolgreiche und teilweise erstattete Zahlungen inklusive Steuer vor Gebühren, abzüglich erfolgreicher Erstattungen zum ursprünglichen Zahlungsdatum. Die Anzeige ist eine Schätzung für 28 Tage und keine Vorschau auf den Bankeingang. Im Testbetrieb erscheinen nur Übungswerte. Die bestehende Sperre für Live-Schlüssel bleibt erhalten.

## Texte und Workflow-Vorlagen

Die lokale Vorlage benötigt keine externe Anfrage. Für eine KI-Anfrage wählt der Creator Format und Ton, gibt Stichworte ein und bestätigt die Übermittlung an OpenAI. Der Server ergänzt Sprache und Schreibauftrag. Er übergibt keine Konto-, Umsatz-, Mitglieder- oder Postfachdaten aus dem Studio. Persönliche Daten gehören auch nicht in die Stichworte.

Beiträge und automatische Nachrichten lassen sich im jeweiligen Editor weiterbearbeiten. Weitere Formate sind Angebotsbeschreibung, Kampagne und Sponsoring-Anfrage. Den Text vor der Nutzung prüfen. Der Generator versendet und veröffentlicht nichts.

Unter `/studio/automationen#vorlagen` stehen die bisherigen drei Einzelvorlagen sowie vier weitere Abläufe bereit. Die Auswahl unterstützt alle sechs Anlässe. Eine Vorschau zeigt Text und Zeitpunkt mit eingesetztem Beispielnamen. Alle Zeitpunkte zählen ab dem auslösenden Ereignis. Neue Vorlagen, übernommene Texte und Vorschläge bei bereits aktivem gleichem Auslöser starten ausgeschaltet. Die drei bisherigen Einzelvorlagen behalten ohne Überschneidung ihre Voreinstellung. Begrüssungen aus **Mitglieder halten** können parallel laufen. Vor dem Einschalten auch die gewählten Stufen oder Produkte und das Postfach prüfen.

## A/B-Tests für Angebote

1. Unter `/studio/angebote/tests` zwei Texte oder vorhandene Festpreise derselben Angebotsart und Währung auswählen. Kaufbare Mitgliedschaften und digitale Produkte werden unterstützt.
2. Den gemeinsamen Link verwenden. Der öffentliche Aufruf allein nimmt niemanden in den Test auf. Ohne Teilnahme ist A ohne Messung verfügbar. Bei Zustimmung entscheidet der Zufall einmal pro Browser und Test. Das Cookie gilt 30 Tage. Ein Widerruf löscht die Zuordnung einschliesslich der Verknüpfung zum Kauf. Die Bestellung bleibt erhalten.
3. Teilnahmen, Käufe, Kaufquote und Umsatz pro Variante vergleichen. Es zählt die erste bestätigte Zahlung pro Teilnahme abzüglich Steuer und erfolgreicher Erstattungen. Verlängerungen zählen nicht als weitere Käufe. Die Werte der Tests und die Bruttoumsatzprognose haben daher unterschiedliche Bezugsgrössen.
4. Den Test bewusst beenden und eine Variante für den Link behalten oder den Link deaktivieren. Bei kleinen Stichproben ist die Quote stark zufallsabhängig. Das Studio bestimmt keinen Gewinner automatisch.

## Sponsoring Center 2.0

Der öffentliche Planer unter `/sponsoring` übergibt eine Auswahl nach Bestätigung zur Prüfung im Konto. Die Übergabe ist 15 Minuten gültig. Erst **Im Konto speichern** legt den privaten Budgetplan unter `/kooperationen?planung=1` dauerhaft ab. Bei gleichzeitigen Änderungen schützt die Revision vor Überschreiben. Privates Budget und Text des Briefings sind separate Eingaben.

Unter `/kooperationen` sehen die Beteiligten im ausgewählten Projekt Termine, Monatsbuchungen und den jeweiligen Zahlungsstatus. Jeden Monat einzeln aus der Kampagne buchen. Die automatische Zuordnung setzt eine erfolgreiche Zahlung und eine passende Buchungsabsicht für dieselbe Partnerschaft, Person, Leistung und Periode voraus. Für separat gekaufte Leistungen bleibt das manuelle Verknüpfen verfügbar.

Bei einer Folge kann der Creator die aggregierte Zahl der Verkäufe und den Umsatz für die Marke freigeben. Die Voreinstellung ist aus. Nur Verkäufe über die freigegebenen Ovateo-Folgenlinks ab Freigabe zählen. Die Zuordnung basiert auf den Angaben des Links. Sie belegt keine Werbewirkung. Externe Shops und spätere Aboverlängerungen fehlen bewusst. Die Marke bekommt keine Käuferliste.

## Persönliche Fan-Zentrale

`/uebersicht` bündelt die nächste freigegebene Lektion, exklusive Beiträge mit aktuellem Zugriff, Calls, Gruppen, Live-Folgen, Live-Kanäle, Bestellungen und Mitgliedsvorteile. Ankündigungen stammen aus sichtbaren Terminen der Creator-Link-Seiten. Die Fan-Zentrale gibt keinen zusätzlichen Zugang. Bei einem Problem stehen der Fan-Pass und die Hilfe zur Verfügung.

## Betrieb und Prüfung

- Die beiden Migrationen `20261229230000_offer_tests` und `20261229231000_sponsor_center` vor der neuen API- und Worker-Version anwenden. Im Projekt erledigt dies `pnpm db:migrate` für die konfigurierte Datenbank. Nach der Installation den Prisma-Client mit `pnpm --filter @aera/db generate` aktualisieren.
- Für externe Entwürfe in der **API** sowohl `CREATOR_AI_MODEL` als auch `OPENAI_API_KEY` setzen. Das gewählte Modell muss Klartext über die Responses API unterstützen. Ohne beide Angaben bleibt die lokale Vorlage verfügbar. Der Schlüssel des Highlight-Workers allein schaltet diese Funktion nicht ein.
- Pro Creator gelten vier KI-Anfragen pro Minute und 30 pro 24 Stunden. Die Eingabe ist auf 1’200 Zeichen begrenzt. Der Anbieteraufruf verwendet `store: false`, keine automatischen Wiederholungen und maximal 20 Sekunden Wartezeit. Bei einem Fehler bleibt ein bestehender Entwurf im Browser erhalten.
- Die Tests unter `apps/web/e2e/growth-assistant.spec.ts` verwenden lokale Nachbildungen von OpenAI, Stripe und Mail. Sie prüfen Desktop und Handy. Weitere Tests decken Eigentumsgrenzen, Endpunkte, Erstattungen, Widerruf, Rollen und die sieben Oberflächensprachen ab.
- Die persönliche Pilotbegleitung bleibt getrennt. Die Funktionen erzeugen weder eine Pilotgruppe noch eine Kontaktfreigabe.
