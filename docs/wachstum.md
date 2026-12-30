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
- Für externe Entwürfe in der **API** `OPENAI_API_KEY` setzen und ein Modell über `CREATOR_AI_MODEL` oder die KI-Verwaltung wählen. Ohne Freigabe bleibt die lokale Vorlage verfügbar.
- Pro Creator gelten vier KI-Anfragen pro Minute und 30 pro 24 Stunden. Die Eingabe ist auf 1’200 Zeichen begrenzt. Der Anbieteraufruf verwendet `store: false`, keine automatischen Wiederholungen und maximal 20 Sekunden Wartezeit. Bei einem Fehler bleibt ein bestehender Entwurf im Browser erhalten.
- Die Tests unter `apps/web/e2e/growth-assistant.spec.ts` verwenden lokale Nachbildungen von OpenAI, Stripe und Mail. Sie prüfen Desktop und Handy. Weitere Tests decken Eigentumsgrenzen, Endpunkte, Erstattungen, Widerruf, Rollen und die sieben Oberflächensprachen ab.
- Die persönliche Pilotbegleitung bleibt getrennt. Die Funktionen erzeugen weder eine Pilotgruppe noch eine Kontaktfreigabe.

## KI-Verwaltung

Die Migration `20261230001000_ai_management` vor dem Wechsel von API und Worker anwenden. API und Worker verwenden denselben serverseitigen `OPENAI_API_KEY`. Für Entwürfe dient `CREATOR_AI_MODEL=gpt-6.3-astra` als Startwert, für Video-Highlights ist dieses Modell im Worker voreingestellt. Für die lokale Spracherkennung braucht der Worker weiterhin sein Sprachmodell.

Unter `/admin/ki` können Plattform-Admins mit zweitem Faktor jede Funktion einzeln abschalten, ihr Modell wechseln und ein tägliches Anfragelimit festlegen. Ein leeres Limit lässt die bisherigen Creator- und Tarifgrenzen bestehen. Die zuletzt gespeicherte Einstellung hat Vorrang vor dem Startwert. Sie gilt für neue Aufrufe ohne Neustart. Bereits laufende Modellanfragen können noch abgeschlossen werden.

Beim Wechsel prüft die API den Projektkatalog und sendet eine kurze, kostenpflichtige Probe ohne Kundendaten. Für Highlights prüft sie zusätzlich die strukturierte Ausgabe. Bei einem Fehler bleibt das bisherige Modell eingestellt. Die Probe zählt gegen das bisherige Limit. Ist es ausgeschöpft, zuerst nur das Limit erhöhen oder den nächsten UTC-Tag abwarten. Bei gleichzeitiger Bearbeitung schützt eine Revision vor Überschreiben. Änderungen stehen im Admin-Protokoll.

Die Übersicht zählt ab der Einführung alle von Ovateo gestarteten Modellanfragen einschliesslich Versuchen ohne Antwort. Der Beginn bestimmt den UTC-Tag. Tokenwerte stammen aus den Antworten. Cache-Tokens sind bereits in der Eingabe enthalten, Reasoning-Tokens in der Ausgabe. Fehlende Messungen sind ausgewiesen. Bei abgebrochenen Prozessen können Aufrufe ohne Abschluss verbleiben. Die Statistik speichert nur Summen je Funktion, Tag und Modell. Sie enthält weder Eingaben noch Ausgaben, Kontokennungen oder API-Schlüssel. Andere Anwendungen und die Abrechnung des OpenAI-Kontos sind darin nicht enthalten.

### KI-Kosten in USD und CHF

Die Migration `20261230071500_ai_costs` ergänzt die Tageswerte um den geschätzten USD-Betrag, die Zahl bewerteter Anfragen und Cache-Schreibvorgänge in Tokens. Die zwei vor der Einführung gemessenen kurzen Astra-Anfragen liegen unter der Mindestlänge für Caching und werden nachberechnet. Für ältere Werte ohne eindeutige Tarifgrundlage bleibt der Betrag offen.

Die Berechnung verwendet die [Standardpreise von OpenAI](https://developers.openai.com/api/docs/pricing/) für Text. Bei jedem Aufruf wird der Tarif des gewählten Modells auf reguläre Eingabe, Cache-Lesen, gemeldete Cache-Schreibvorgänge mit 30 Minuten Speicherzeit und Ausgabe angewandt. Reasoning gehört zur Ausgabe. Bei langen Kontexten gilt die Schwelle je Anfrage. Auch unvollständige Antworten mit messbarem Verbrauch zählen. Ohne Messwerte oder bekannten Tarif wird kein Betrag erfunden. Rabatte, Steuern, andere Dienste und die tatsächliche Kontorechnung sind nicht enthalten.

Die Beträge werden vor der Anzeige in Milliardsteln je Währung summiert. Das schützt die kleinen Beträge einzelner Entwürfe vor Rundungsverlusten. Neue Tarife und Modelle in `packages/core/src/ai-pricing.ts` ergänzen und testen. Frühere USD-Beträge bleiben beim Tarifwechsel erhalten.

Für CHF wird pro Nutzungstag der letzte verfügbare [EZB-Referenzkurs](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) bis zu diesem Tag verwendet. Dazu teilt die API den CHF- durch den USD-Kurs derselben Veröffentlichung in `fx_rates`. Der bestehende Worker lädt sie alle sechs Stunden. Bis zur Tagesveröffentlichung kann sich der angezeigte CHF-Betrag noch ändern. Fehlt ein vollständiges Paar oder liegt es mehr als zehn Tage zurück, bleibt der CHF-Wert für diesen Tag offen.
