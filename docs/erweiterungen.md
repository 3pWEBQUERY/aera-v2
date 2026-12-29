# Fan-Pass, Sponsoring und Erweiterungen

## Im Studio einrichten

Die Inhaberin oder der Inhaber öffnet `/studio/erweiterungen`. Teammitglieder können dort keine Schlüssel erstellen und keine Kennzahlen veröffentlichen.

- **Community-Ziele** gelten für jede veröffentlichte Folge mit Schritten. Der Wert 0 blendet das Ziel aus. Ein gespeicherter Abschluss zählt einmal pro Person und Folge. Wer einen Schritt zurücknimmt und erneut speichert oder den Eintrag entfernt, verlässt die Zählung. Bei Änderungen an Format, Grundportionen oder Schritten müssen Fans die Liste erneut prüfen. Eine Live-Schaltung oder ein neuer Aufzeichnungslink lässt die Häkchen bestehen.
- **Sponsoring** ist zunächst privat. Erst nach Freigabe erscheinen das Media-Kit im [Sponsoring-Portal](https://sponsoring.ovateo.com/), der Link auf der Creator-Seite und die PDF-Version. Das Profil umfasst Anzeigename, Handle, Kategorien und Kurzprofil. Statistiken, verknüpfte Kanäle und Pakete lassen sich einzeln auswählen. Bereits heruntergeladene PDF-Dateien bleiben bei den Empfängern.
- **Pakete** sind reguläre Angebote für bezahlte Anfragen. Sie benötigen Postfach, freigeschaltete Auszahlungen und ein veröffentlichtes Angebot. Marken nutzen den bestehenden Checkout und verfolgen Anfragen in ihrem Konto. Entfernen aus dem Kit entfernt keine Angebote aus dem Shop und storniert keine Bestellungen. Im Studio bleiben frühere Aufträge über `/studio/anfragen` erreichbar. Die Kennzeichnung eines veröffentlichten Beitrags wird separat gespeichert.
- **Fan-Pass** liegt unter `/fan-pass` und in der iOS-Bibliothek. Die Synchronisation erfolgt beim Speichern. Private Notizen und Kalendertage bleiben im eigenen Konto. Die Einkaufsliste kombiniert offene Mengen mit gleichem Zutatennamen und gleicher Einheit. Im Web kannst du die Liste drucken. [Auf iOS](../apps/ios/README.md#fan-pass-und-einkaufsliste) kannst du Zutaten im Korb abhaken und die übrigen teilen. Der Pass verleiht selbst keine Zugriffsrechte.

Über die zusätzliche Freigabe **Besuche und aktive Mitglieder** veröffentlichst du im Media-Kit und PDF die letzten 30 abgeschlossenen Kalendertage in der Zeitzone Zürich. Die Besuchssumme kann Mehrfachbesuche enthalten. Jedes Mitglied mit erfasster Aktivität zählt einmal. Die Freigabe ist standardmässig ausgeschaltet.

## Marken und Agenturen

Unter [sponsoring.ovateo.com](https://sponsoring.ovateo.com/) suchst du nach Name, @Handle oder Stichwort. Der Branchenfilter lässt sich mit der Suche kombinieren. Über **Vergleichen** wählst du bis zu drei Profile. Teile die Adresse, um die Auswahl weiterzugeben. Sie enthält die Handles und Suchfilter. Preise und Sichtbarkeit werden beim Öffnen neu abgefragt. **Merken** speichert den Handle in der Merkliste dieses Browsers. Über **Gemerkt** entfernst du ihn wieder. Ein fiktives Media-Kit mit Beispielbericht zeigt, wie ein Angebot aussehen kann.

Im [Paketkatalog](https://sponsoring.ovateo.com/pakete) wählst du die Währung und kannst nach Creator, Paket, Branche, Höchstpreis und Lieferfrist filtern. Die Lieferfrist beginnt bei Zahlungseingang. Über **+ Zum Plan** stellst du bis zu acht verschiedene Pakete zusammen. Eine Auswahl reserviert keine Leistungen. Öffne für jedes Paket einzeln das Briefing und prüfe vor der Buchung den Betrag an der Kasse.

Der [Kampagnenplan](https://sponsoring.ovateo.com/plan) addiert Preise je Währung. Mit einem Gesamtbudget und der Zahl weiterer Platzierungen berechnest du den verfügbaren Betrag pro Platzierung. Gültig sind beispielsweise 1500,50 und 1’500.50. **Budgets im Tab speichern** merkt sich deine Grenzen, Währung und Aufteilung, bis du sie löschst oder die Sitzung beendest. Wenn du über den berechneten Betrag in die Paketsuche wechselst, speichert der Tab diese Angaben ebenfalls. Die Suche übernimmt die Währung und den auf ganze Rappen oder Cent abgerundeten Höchstpreis. **Plan-Link kopieren** teilt nur Paket-IDs und Währungen. Beim Öffnen gelten die aktuellen Preise. Nicht mehr verfügbare Pakete bleiben als Hinweis sichtbar und zählen nicht zur Summe. Die Textdatei hält die verfügbaren Positionen zum Zeitpunkt des Downloads fest. Budgetgrenzen und Briefing fehlen in beiden Exporten.

Unter **Briefing vorbereiten** hältst du Ziele, Formate, Termine und Nutzungsrechte fest. **Passende Creator finden** lädt bis zu 18 buchbare Pakete nach Branche, Währung und Budget. Der Browser gleicht die Stichwörter ab und zeigt bis zu drei unterschiedliche Creator. Bei gleicher Trefferzahl entscheidet der Preis. Die Freitexte bleiben während der Suche lokal.

**Als Kampagnenentwurf übernehmen** überträgt das Briefing nach deiner Bestätigung an die Kontoseite. Ein kurzlebiges Cookie hält die Angaben dort für 15 Minuten vor. Öffne den Anmeldelink im gleichen Browser. Die Adresse enthält für die Übergabe nur eine zufällige Kennung. Ergänze Titel und Frist und prüfe die Angaben vor dem Speichern. Die Veröffentlichung ist ein eigener Schritt.

Mit **Im Tab speichern** liegt der Entwurf im Sitzungsspeicher dieses Browser-Tabs. **Löschen** entfernt ihn dort. Eine heruntergeladene Textdatei bleibt auf deinem Gerät. Kopiere das Briefing und öffne beim gewünschten Paket **Briefing erstellen**, um den Text in die Anfrage zu übernehmen.

Creator teilen ihr Media-Kit über `https://sponsoring.ovateo.com/kit/<handle>`. Die bisherige Adresse `https://ovateo.com/sponsoring?creator=<handle>` funktioniert weiterhin.

### Einbettung und öffentlicher Katalog

Öffne im Studio nach der Veröffentlichung **Erweiterungen → Sponsoring → Media-Kit auf deiner Website**. Prüfe die Vorschau und kopiere den Einbettungscode in einen HTML-Block deiner Website. Das eingebettete Dokument zeigt beim Aufruf das Kurzprofil und bis zu drei Pakete. Es verwendet weder Skripte noch einen API-Schlüssel. Wenn du das Kit zurückziehst, erscheint beim nächsten Laden nur ein Hinweis. Bei einer Änderung deines Handles musst du den Code neu kopieren.

Externe Verzeichnisse können den öffentlichen Katalog über [GET /v1/sponsoring/packages](https://ovateo.com/v1/sponsoring/packages?currency=CHF&max_minor=25000&days=7) abrufen. Das Beispiel sucht Angebote bis 250 CHF mit maximal sieben Tagen Lieferfrist. Es gibt zwei Abfragearten.

- **Suche** mit `currency` (CHF, EUR oder USD), `max_minor` in Rappen oder Cent, `days` (1–30), `field` für die Branche, `q` für den Suchtext und `order` (price oder time). `page` beginnt bei 1. Eine Seite enthält bis zu 18 Einträge in `items`. `more` zeigt an, ob es weitere Treffer gibt.
- **Plan** mit dem einzigen Parameter `plan`. Er enthält bis zu acht durch Komma getrennte Paare aus Paket-UUID und Währung, etwa `823876d6-d10e-44c2-82ae-228359c5dfcf:CHF`. Jede Paket-ID darf einmal vorkommen. Die Antwort enthält die weiterhin buchbaren Positionen in Auswahlreihenfolge.

## Marken-Marktplatz

Unter [Kampagnen](https://sponsoring.ovateo.com/kampagnen) können Besucher nach Marke oder Stichwort, Branche, Währung und freiem Budget suchen. Die Frist gilt bis zum Ende des gewählten Tages in UTC. Ein Kampagnenlink enthält die ID der Ausschreibung. Die Plattform prüft den Kontozugang. Die Berechtigung, für eine Marke zu handeln, bestätigt das ausschreibende Konto selbst.

### Ausschreiben

Öffne [Kooperationen](https://ovateo.com/kooperationen) im persönlichen Konto. Erstelle einen Entwurf mit Budget und Nutzungsrechten, prüfe ihn und veröffentliche die Ausschreibung. Die Inhalte bleiben danach unverändert. **Bewerbungsphase beenden** entfernt die Kampagne aus dem Verzeichnis. Das passiert bei Fristablauf auch automatisch. Bereits eingereichte Vorschläge bleiben für die Beteiligten zugänglich.

### Laufzeit und Branche

Im Web wählst du eine einmalige Buchung oder bis zu zwölf Monate ab Auswahl. Das Gesamtbudget umfasst den Paketpreis für alle Monate. Die Marke muss jeden Auftrag separat buchen, bezahlen und zuordnen. Die Übersicht zeigt den nächsten möglichen Termin. Der Stichtag bleibt der Tag der ursprünglichen Auswahl in UTC. In kürzeren Monaten gilt der letzte Tag des Monats.

Bei **Branchenexklusivität** kann derselbe Creator für die gewählte Laufzeit keine weitere überlappende Auswahl derselben Branche auf dem Ovateo-Marktplatz erhalten. Für eine einmalige Buchung gilt ein Monat. Ein Rückzug oder eine Ablehnung vor der Buchung hebt die Reservierung auf. Vereinbart zusätzliche Rechte auf anderen Plattformen ausdrücklich im Briefing. Creator bestätigen Laufzeit, Exklusivität und einen optionalen öffentlichen HTTPS-Markenlink vor ihrer Bewerbung.

### Bewerben und auswählen

Für eine Bewerbung brauchst du ein eigenes öffentliches Media-Kit mit einem buchbaren Paket. Die Währung muss stimmen und der Preis ins freie Budget passen. Mit deiner Idee erhält die Marke eine Momentaufnahme von Paketname, Preis und Lieferfrist. Pro Kampagne und Creator ist eine Bewerbung möglich. **Zurückziehen** beendet sie endgültig.

Über **In die engere Auswahl** können beide Seiten Rückfragen in der Bewerbung klären. Die Nachrichten bleiben im Bereich **Kooperationen**. Ein Punkt im Konto und die Kennzeichnung **Neu** zeigen neue Bewerbungen, Nachrichten und Entscheidungen an. Mit **Als gelesen markieren** entfernst du den Hinweis für deinen eigenen Zugang. **Auswählen** reserviert den Betrag im Plan. Mehrere Zusagen sind möglich. Die Auswahl zieht kein Geld ein. Eine Absage oder ein Rückzug vor der Zuordnung gibt den Planbetrag wieder frei.

### Bezahlung und Lieferung

Die Marke öffnet **Buchung und Rückfragen** und nutzt die bestehende Kasse. Kehre nach der Zahlung zur Bewerbung zurück und wähle **Zahlung erneut prüfen**. Prüfe den verlinkten Auftrag und ordne ihn einmalig zu. Nur eine bezahlte Anfrage desselben Kontos an denselben Creator kommt infrage. Sie muss nach der Auswahl erstellt worden sein und Paket, Titel, Lieferfrist, Währung und Preis müssen übereinstimmen. Bei Änderungen am Angebot klären die Beteiligten die Bedingungen vor der Buchung.

Der Auftrag in **Anfragen** ist für Lieferung, Frist und Rückerstattung massgebend. Ein Rückzug auf dem Marktplatz storniert keinen Kauf. Die Budgetübersicht bildet die ursprünglichen Zuordnungen ab. Um eine geschlossene Kampagne zu archivieren, müssen alle Zusagen und laufenden Aufträge geklärt sein. Verbleibende Bewerbungen werden beim Archivieren abgelehnt.

### Eine Folge mit der Marke verbinden

1. Sobald du als Creator den zugeordneten, bezahlten Auftrag angenommen hast, öffne die Bewerbung in **Kooperationen**. Wähle unter **Folgenpartnerschaft** eine deiner veröffentlichten Folgen aus. Prüfe die verlinkte Folge und wähle **Folge vorschlagen**. Jede Folge und jede Bewerbung kann jeweils nur eine solche Zuordnung haben.
2. Öffne als Marke dieselbe Bewerbung. Prüfe die verlinkte Folge und wähle **Partnernennung freigeben** oder lehne den Vorschlag ab. Erst nach der Freigabe wird die Marke bei der Folge, im Fan-Pass und im OBS-Overlay als Werbung ausgewiesen.
3. Beide Beteiligten können im Browser **Folgenbericht als PDF** oder in der App **Ovateo-Folgenbericht.pdf** öffnen. Einblendungen und Klicks auf den Markenlink zählen ab Freigabe auf der Web-Folgenseite. Eine Einblendung setzt voraus, dass mindestens die Hälfte der Kennzeichnung im sichtbaren Bereich liegt. Erneute Aufrufe können mehrfach zählen. Bei aktiviertem Do Not Track oder Global Privacy Control erfolgt keine Meldung. Der erste Paketpreis geteilt durch die Klicks ergibt die Kosten pro Klick. Stimmen, Speicherungen und Abschlüsse umfassen auch die Zeit vor der Freigabe. Speicherungen und Abschlüsse zählen für die aktuelle Anleitung. Bei den aktiven Konten zählt ein Konto mit Stimme oder Speicherung einmal pro Folge. Namen, individuelle Antworten und Notizen bleiben privat.

Beide Seiten können die Zuordnung entfernen. Der Auftrag bleibt bestehen. Änderungen am redaktionellen Inhalt und das Zurückziehen der Folge entfernen die Zuordnung ebenfalls. Das Ende der Abstimmung und eine nachgereichte Aufzeichnung lassen die Freigabe bestehen. Solange die Kampagne archiviert oder ausgeblendet, der Auftrag erstattet oder die Seite unveröffentlicht ist, entfallen öffentliche Nennung und Zugriff auf den Bericht. Bereits heruntergeladene Dateien bleiben auf dem Gerät.

Der geschützte Download unter `GET /v1/me/partnerships/report.pdf` erwartet `proposal`, `episode` und die gewünschte Sprache `lang` (`de` oder `en`).

### Moderation und Schnittstellen

Angemeldete Personen melden offene Ausschreibungen über das Briefing. Moderation und Administration können im persönlichen Konto mit zweitem Faktor unter **Kooperationen → Meldungen** die Meldung schliessen oder die Ausschreibung ausblenden. Die Moderationsansicht enthält das Briefing und die Gründe der Meldungen. Bewerbungen und Rückfragen sind den Beteiligten vorbehalten.

- `GET /v1/sponsoring/campaigns` liefert zwölf offene Angebote je Seite. Mit `id` allein rufst du das öffentliche Briefing ab. Der Filter `minimum` verwendet Rappen oder Cent und benötigt `currency`.
- `GET /v1/me/partnerships` liefert die persönliche Übersicht. Nutze `campaign` für die Details und `thread` für die Rückfragen einer Bewerbung.
- `POST /v1/episodes/credit` zählt Einblendungen und Klicks zur aktuell freigegebenen Folge. Die Partner sehen Summen. Nach einem Widerruf werden Meldungen zur alten Freigabe verworfen.
- `POST /v1/sponsoring/manage` benötigt Sitzung und CSRF-Token. Die möglichen Aktionen beschreibt [OpenAPI](spec/openapi.yaml). Gespeicherte Revisionen schützen vor doppelten Entscheidungen. Bei Konflikten den Stand neu laden.

## Leseschnittstelle für externe Anwendungen

Unter **Entwicklerzugänge** pro Anwendung einen eigenen Zugang anlegen, höchstens zwölf je Seite. Den einmalig angezeigten Schlüssel in der Laufzeitumgebung der Anwendung hinterlegen. Schlüssel gehören weder in die URL noch in öffentliche Webseiten, Repositorys, Bildschirmaufnahmen oder Protokolle.

```sh
curl --fail --silent --show-error \
  -H "Authorization: Bearer $OVATEO_KEY" \
  https://ovateo.com/v1/extensions/feed
```

Ein erfolgreicher Abruf liefert JSON mit `version: 1` und nur den freigegebenen Bereichen.

| Recht | Inhalt |
| --- | --- |
| `profile` | `name`, `handle` und `url` der Creator-Seite |
| `episodes` | Liste veröffentlichter Folgen mit `id`, `title`, `field`, `live` und `url` |
| `activity` | Summen für `followers`, `posts`, `episodes`, `saved` und `completed` |
| `sponsoring` | `url`, `pitch`, `fields` und buchbare `packages` aus dem öffentlichen Media-Kit. Ohne veröffentlichtes Kit ist der Wert `null`. |

Bestehende Schlüssel behalten ihre bisherigen Rechte. Beim Erstellen prüft **Zugang testen** den Schlüssel direkt am Feed, ohne die Sitzung im Studio mitzuschicken. Für einen bereits eingerichteten Zugang das [Prüfprogramm](../apps/web/public/erweiterungen/ovateo-check.mjs) auf dem Rechner der Anwendung mit Node.js ab Version 22 ausführen. Es verwendet `OVATEO_KEY` und zeigt nur die Rechte und den Verbindungsstatus an. Beide Tests zählen als Abruf.

```sh
node ovateo-check.mjs
```

Bei HTTP 401 den Schlüssel und den Veröffentlichungsstatus der Creator-Seite prüfen. Bei HTTP 429 eine Minute warten. Das Limit für den Feed gilt pro IP-Adresse und liegt bei 90 Anfragen pro Minute.

Beispiel für einen Zugang mit dem Recht `episodes`

```json
{
  "version": 1,
  "episodes": [
    {
      "id": "823876d6-d10e-44c2-82ae-228359c5dfcf",
      "title": "Zitronenrisotto mit Salbei",
      "field": "cooking",
      "live": true,
      "url": "https://lina.ovateo.com/serie/823876d6-d10e-44c2-82ae-228359c5dfcf"
    }
  ]
}
```

HTTP 401 bedeutet, dass die Seite nicht veröffentlicht ist oder der Schlüssel fehlt, ungültig ist oder widerrufen wurde. Bei HTTP 429 die Abrufrate reduzieren. Den letzten Zugriff zeigt das Studio mit einer Aktualisierung höchstens einmal pro Minute. Mit **Schlüssel wechseln** ersetzt das Studio den Zugang sofort. Der neue Schlüssel hat denselben Namen und dieselben Leserechte. Der bisherige Schlüssel funktioniert ab diesem Moment nicht mehr. Kopiere den einmal angezeigten Ersatz, prüfe ihn mit **Zugang testen**, aktualisiere `OVATEO_KEY` und starte die angebundene Anwendung neu. Die Studio-Route `POST /v1/extensions/rotate` erwartet die bisherige Zugangs-ID im JSON-Feld `id` und erfordert die Sitzung des Inhabers sowie den CSRF-Token.

Für einen Wechsel ohne Unterbrechung zuerst einen neuen Schlüssel mit den benötigten Rechten erstellen, die Anwendung umstellen und den alten Zugang widerrufen. Bei einem offengelegten Schlüssel den Zugang sofort widerrufen.

## Community in OBS und Streamlabs

1. Veröffentliche deine Seite und eine Folge mit einer Abstimmung oder einer Schrittfolge. Aktiviere die Stream-Werkzeuge. Für ein gemeinsames Ziel legst du in den Erweiterungen die gewünschte Zahl abgeschlossener Fan-Pass-Anleitungen fest.
2. Öffne [Community in OBS](https://ovateo.com/studio/serien#community-overlay) im Studio. Wähle Sprache und Design. Füge die kopierte Adresse als eigene Browserquelle mit 960 × 420 Pixeln hinzu. Die Quelle für Shop-Angebote behält ihre bisherigen 960 × 260 Pixel.
3. Starte die Übertragung auf deinem Kanal und die Live-Regie in Ovateo. Prüfe die Vorschau und scanne den QR-Code. Erst mit «Vorschau senden» sehen Zuschauer die Anzeige. Auf dem iPhone wechselt ein Tipp unter «Profil» → «Live-Regie» die Anzeige direkt.
4. Beim Schliessen der Abstimmung bleiben die Stimmen erhalten. Die Quelle zeigt das Ergebnis. Du kannst die Abstimmung wieder öffnen. «Community ausblenden» blendet nur diese Quelle aus. «Regie beenden» beendet auch eine laufende Verkaufsaktion.

Die Adresse gilt für alle Folgen eines Creators. Die Parameter `lang=de` oder `lang=en` und `theme=dark` oder `theme=light` bestimmen die Darstellung je Browserquelle. Titel, Fragen und Antworttexte bleiben in der Sprache des Creators.

### Eigene Anzeige anbinden

`GET /v1/episodes/panel?handle=lina` liefert ohne Anmeldung die aktuelle öffentliche Anzeige. Prüfe `panel` alle drei Sekunden. Bei `null`, Fehler oder Zeitüberschreitung die Anzeige samt QR-Code löschen. Verwende `panel.url` unverändert als QR-Ziel. Die Quelle braucht keinen Entwicklungsschlüssel.

| Modus | Inhalt zusätzlich zu Titel, Handle, ID und URL |
| --- | --- |
| `episode` | Keine weiteren Felder |
| `poll` | `question`, `closed` und `choices` mit `label` und `votes` |
| `goal` | `count` abgeschlossene Anleitungen und `goal` als Zielwert |

Der angemeldete Inhaber erhält über `GET /v1/episodes/studio?view=remote` die aktive Folge oder die startbereiten Folgen. Die Steuerschnittstelle `POST /v1/episodes/panel` verlangt eine Sitzung, CSRF-Schutz sowie die aktuelle Version der Folge und Revision der Anzeige. Bei HTTP 409 den aktuellen Stand laden und die nächste Aktion manuell wählen. Details stehen in der [OpenAPI-Beschreibung](spec/openapi.yaml).

## Live-Titel für OBS

Die [Beispielerweiterung](../apps/web/public/erweiterungen/ovateo-live.mjs) benötigt Node.js 22 oder neuer und das Recht `episodes`. Sie fragt die Produktionsadresse alle zehn Sekunden ab. In einem Terminal mit gesetztem `OVATEO_KEY` im Download-Ordner starten.

```sh
node ovateo-live.mjs
```

In OBS eine Textquelle anlegen und die ausgegebene Datei zum Lesen auswählen. Der Prozess schreibt den aktuellen Titel nach `~/.ovateo/live.txt`. Bei Sendepause oder Verbindungsfehlern wird die Datei geleert. Den Prozess mit Strg+C beenden. Bei einem Netzwerkfehler probiert das Programm es nach 30 Sekunden erneut.

## Bereitstellung und Tests

Für das Sponsoring Center die [Migration 20261229153000_sponsoring](../packages/db/prisma/migrations/20261229153000_sponsoring/migration.sql) vor der aktualisierten API anwenden und den Prisma-Client neu generieren. Bestehende Ausschreibungen bleiben einmalig und ohne Exklusivität. Die Abläufe prüfen [Sponsoring](../apps/web/e2e/sponsoring.spec.ts), [Marktplatz](../apps/web/e2e/market.spec.ts) und [Auftragszuordnung](../apps/api/test/requests.test.ts).

Vor dem Start der neuen API und des Workers die Migration `20261228150000_fan_ecosystem` über den regulären Migrationslauf anwenden. Die Migration ergänzt drei Tabellen sowie das optionale Feld `posts.sponsor_name`. Die App kann neue Felder mit älteren Antworten kombinieren. Zum Speichern benötigt sie die aktualisierte API.

Die Referenztests stehen in [ecosystem.test.ts](../apps/api/test/ecosystem.test.ts), [ecosystem.spec.ts](../apps/web/e2e/ecosystem.spec.ts) und [EpisodeTests.swift](../apps/ios/Tests/EpisodeTests.swift). Für den OBS-Test werden alle Antworten lokal simuliert.

```sh
node --test apps/web/scripts/ovateo-live.test.mjs apps/web/scripts/ovateo-check.test.mjs
```
