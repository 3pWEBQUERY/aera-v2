# Fan-Pass, Sponsoring und Erweiterungen

## Im Studio einrichten

Die Inhaberin oder der Inhaber öffnet `/studio/erweiterungen`. Teammitglieder können dort keine Schlüssel erstellen und keine Kennzahlen veröffentlichen.

- **Community-Ziele** gelten für jede veröffentlichte Folge mit Schritten. Der Wert 0 blendet das Ziel aus. Ein gespeicherter Abschluss zählt einmal pro Person und Folge. Wer einen Schritt zurücknimmt und erneut speichert oder den Eintrag entfernt, verlässt die Zählung. Bei Änderungen an Format, Grundportionen oder Schritten müssen Fans die Liste erneut prüfen. Eine Live-Schaltung oder ein neuer Aufzeichnungslink lässt die Häkchen bestehen.
- **Sponsoring** ist zunächst privat. Erst nach Freigabe erscheinen das Media-Kit im Verzeichnis unter `/sponsoring`, der Link auf der Creator-Seite und die PDF-Version. Das Profil umfasst Anzeigename, Handle, Kategorien und Kurzprofil. Statistiken, verknüpfte Kanäle und Pakete lassen sich einzeln auswählen. Bereits heruntergeladene PDF-Dateien bleiben bei den Empfängern.
- **Pakete** sind reguläre Angebote für bezahlte Anfragen. Sie benötigen Postfach, freigeschaltete Auszahlungen und ein veröffentlichtes Angebot. Marken nutzen den bestehenden Checkout und verfolgen Anfragen in ihrem Konto. Entfernen aus dem Kit entfernt keine Angebote aus dem Shop und storniert keine Bestellungen. Im Studio bleiben frühere Aufträge über `/studio/anfragen` erreichbar. Die Kennzeichnung eines veröffentlichten Beitrags wird separat gespeichert.
- **Fan-Pass** liegt unter `/fan-pass` und in der iOS-Bibliothek. Die Synchronisation erfolgt beim Speichern. Private Notizen und Kalendertage bleiben im eigenen Konto. Die Einkaufsliste kombiniert offene Mengen mit gleichem Zutatennamen und gleicher Einheit. Im Web kannst du die Liste drucken. [Auf iOS](../apps/ios/README.md#fan-pass-und-einkaufsliste) kannst du Zutaten im Korb abhaken und die übrigen teilen. Der Pass verleiht selbst keine Zugriffsrechte.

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

HTTP 401 bedeutet, dass die Seite nicht veröffentlicht ist oder der Schlüssel fehlt, ungültig ist oder widerrufen wurde. Bei HTTP 429 die Abrufrate reduzieren. Den letzten Zugriff zeigt das Studio mit einer Aktualisierung höchstens einmal pro Minute. Für einen Wechsel zuerst einen neuen Schlüssel mit den benötigten Rechten erstellen, die Anwendung umstellen und den alten Zugang widerrufen. Bei einem offengelegten Schlüssel den Zugang sofort widerrufen.

## Live-Titel für OBS

Die [Beispielerweiterung](../apps/web/public/erweiterungen/ovateo-live.mjs) benötigt Node.js 22 oder neuer und das Recht `episodes`. Sie fragt die Produktionsadresse alle zehn Sekunden ab. In einem Terminal mit gesetztem `OVATEO_KEY` im Download-Ordner starten.

```sh
node ovateo-live.mjs
```

In OBS eine Textquelle anlegen und die ausgegebene Datei zum Lesen auswählen. Der Prozess schreibt den aktuellen Titel nach `~/.ovateo/live.txt`. Bei Sendepause oder Verbindungsfehlern wird die Datei geleert. Den Prozess mit Strg+C beenden. Bei einem Netzwerkfehler probiert das Programm es nach 30 Sekunden erneut.

## Bereitstellung und Tests

Vor dem Start der neuen API und des Workers die Migration `20261228150000_fan_ecosystem` über den regulären Migrationslauf anwenden. Die Migration ergänzt drei Tabellen sowie das optionale Feld `posts.sponsor_name`. Die App kann neue Felder mit älteren Antworten kombinieren. Zum Speichern benötigt sie die aktualisierte API.

Die Referenztests stehen in [ecosystem.test.ts](../apps/api/test/ecosystem.test.ts), [ecosystem.spec.ts](../apps/web/e2e/ecosystem.spec.ts) und [EpisodeTests.swift](../apps/ios/Tests/EpisodeTests.swift). Für den OBS-Test werden alle Antworten lokal simuliert.

```sh
node --test apps/web/scripts/ovateo-live.test.mjs
```
