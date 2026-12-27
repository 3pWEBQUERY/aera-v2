# Vereinsheft · laufende Checkliste

Stand 27. Dezember 2026 · [Bericht, Messwerte und Buildmatrix](ABNAHME.md) · [Anleitung](README.md)

**Geprüft** bezieht sich auf den in der Zeile genannten Test. **Teilweise** beschreibt eine fehlende Funktion, eingeschränkte Abdeckung oder einen noch fehlenden Nachweis. **Offen** bedeutet, dass der angeforderte Nachweis oder die Funktion fehlt. Die Prüfungen verwenden ausschliesslich lokale oder synthetische Daten.

Die Spalte Code verwendet die Modulnamen aus [Web](../../apps/web/components/fm/), [API](../../apps/api/src/lib/fm/), [Core](../../packages/core/src/fm.ts) und [Datenbank](../../packages/db/src/football.ts). Für jeden Bereich stehen die Nachweise separat bereit.

| Kürzel | Wiederholbarer Test |
|---|---|
| K | [Datenvertrag und Rechenregeln](../../packages/core/src/fm.test.ts) |
| P | [Python-Adapter mit kontrolliertem Datenmodell](../../apps/web/scripts/test-fm-reader.ts) |
| A1–A13 | [API-Integration](../../apps/api/test/football.test.ts) in Dateireihenfolge. A1 Lesestand, A2 Platz und Wahl, A3 Gastkauf, A4 Spätzahlung, A5 Korrektur, A6 Widerruf und Admin, A7 Transfer, A8 Quiz und Challenge, A9 Pass und Wahlberechtigung, A10 Live-Abstimmung, A11 Zeitplanung und Benachrichtigungen, A12 bezahlte Fragerunde, A13 Mitgliedschaft mit reserviertem Platz |
| A14–A27 | A14 geplante Korrektur, A15 Teamrollen, A16 Aufrufe, A17 Zitate und PDF, A18 Bündelung und Transferakte, A19 Käuferrechte nach Löschung, A20 Blättern, A21 Jahresmitgliedschaft und Gründer, A22 Portalname, A23 Zeitungsquellen, A24 Rückzug, A25 Manager- und Quizkorrektur, A26 Einblendungen, A27 Kaufzuordnung und Rückbuchungen |
| A28 | [Blättern, Lesestand, Liga, Entwicklung, Feldfreigaben und Sperren](../../apps/api/test/football.test.ts) |
| A29 | [Bildrechte, Spielorte, Spieler und Vereinsdaten](../../apps/api/test/football.test.ts) |
| B | [Browserablauf](../../apps/web/e2e/football.spec.ts) auf Desktop und Handy mit [Konfiguration](../../apps/web/playwright.football.config.ts) |
| L | [Grosse Karriere](../../apps/api/test/football-large.test.ts) mit FM_MEASURE=1 |
| I | [Rollenisolation](../../apps/api/test/isolation.test.ts) und [Plattformschalter](../../apps/api/test/platform.test.ts) |
| D | [Persönlicher Export und Kontolöschung](../../apps/worker/test/personal-data.test.ts) mit zwei Konten |
| S | [Sprachen](../../apps/web/lib/football.test.ts) und [Meldungen](../../apps/web/messages/fm.ts) |
| Sichtung | Gegen den Code geprüft. Kein automatisierter Ende-zu-Ende-Nachweis für diese Funktion |

## Profilhintergründe und FM27-Saisonwerte

- [x] Fünf mitgelieferte Motive und bis zu fünf eigene Bilder je Ausgabe. [Studio](../../apps/web/components/fm/portrait-desk.tsx) mit Spielersuche, Kaderstandard, festen Ausnahmen, Vorschau und zwei anpassbaren Vorlagen.
- [x] [Regeltests](../../packages/core/src/fm-portraits.test.ts) für Vorrang, Wettbewerbe, fehlende oder doppelte Daten, Vorjahre, Mannschaftswechsel, Mindestwerte und neu vergebene Kennungen.
- [x] [API-Tests](../../apps/api/test/football.test.ts) für Rechte an Bildern, Ausgabegrenzen, Übernahme und Sichtbarkeit. Leser erhalten keine Regeln oder ungenutzten Motive.
- [x] [Lokaler Import](../../apps/web/public/fm-reader/read.py) mit abwählbaren Zusatzwerten. Zwei Spielstände aus FM27 27.2.1+2536568 lokal eingelesen und gegen das Paketschema geprüft. Die Originale bleiben ausserhalb des Projekts.
- [x] [Kompatibilität mit offenen Studio-Tabs](../../apps/web/scripts/test-fm-reader.ts). Ein älterer Tab erhält die bisherigen Saisonwerte, ein frisch geladenes Studio auch die unterstützten Zusatzwerte. Beide Varianten mit demselben FM27-Spielstand lokal geprüft. Alle 135 Statistikzeilen stimmen bei den Basiswerten überein.
- [x] [Web](../../apps/web/components/fm/photography.tsx) und [iOS](../../apps/ios/Ovateo/Member/FootballAlbum.swift) verwenden pro Spieler und Ausgabe dasselbe zugewiesene Motiv. [Anleitung für Creator](README.md#profilhintergründe).
- [x] [Browserprüfung](../../apps/web/e2e/football.spec.ts) auf Desktop und Handy mit abgewählten und freigegebenen Daten, Regelwechsel, Foto und Trikot, eigenem Upload, Speichern, erneutem Öffnen, Spielerakte, Entwicklungscenter und Sammelkarte.
- [x] [iOS-Albumtests](../../apps/ios/Tests/FootballAlbumTests.swift) und [Lesertests](../../apps/ios/Tests/FootballReaderTests.swift) im iPhone-Simulator. Die Rückseite bietet die Saisonwerte pro Wettbewerb an. Eine gemeldete Null bleibt sichtbar, fremde Mannschaftszeilen bleiben draussen.

## Kader, Spielerakten und Matchcenter

- [x] Das Entwicklungscenter zeigt die aktuelle Rangfolge oder die Veränderung zwischen vergleichbaren Ständen, Spielerbilder, Minuten und Einsätze. Die [Rechentests](../../apps/web/lib/fm-analysis.test.ts) decken auch verliehene Spieler ab.
- [x] Kader, Spielerakte und Karten zeigen dieselben belegten Einsätze, Startelfplätze, Minuten, Tore, Vorlagen und Noten. [Tests der Spielstatistik](../../apps/web/lib/fm-scorebook.test.ts) prüfen Mannschaft, Testspiele, doppelte Daten und Lücken.
- [x] Öffentliche Attribute als sortierbare Übersicht und als Profil mit hervorgehobenen Stärken. Die Ansicht übernimmt die Freigaben des Hefts.
- [x] Sammelalbum mit Vorder- und Rückseiten, Sammlungsstand und Filtern je Heft, Verein und Saison. Angemeldete Fans sammeln im Konto. Lokale Browserkarten können sie bewusst übernehmen.
- [x] [Albumzugriff](../../apps/api/src/lib/fm/album.ts) mit Freigaben, Lesestand, Kontotrennung und gleichzeitigen Änderungen. [Persönlicher Export und Löschung](../../apps/worker/test/personal-data.test.ts) umfassen auch die Karten.
- [x] [Zwei getrennte Browser](../../apps/web/e2e/football.spec.ts) prüfen die Übernahme, das Sammeln und Entfernen sowie die Trennung nach der Abmeldung.
- [x] [iOS-Sammelalbum](../../apps/ios/Ovateo/Member/FootballAlbum.swift) mit Suche, Filtern und geräteübergreifendem Abgleich. [Tests](../../apps/ios/Tests/FootballAlbumTests.swift) für die Kontobindung, den Ausfall der Verbindung und die iPhone-Ansicht.
- [x] Das Matchcenter trennt die Mannschaften, zeigt das letzte und das nächste Spiel sowie Monatsbilanzen und verlinkt den Spielbericht.
- [x] [Private Fotovorschau](../../apps/api/test/football.test.ts) für das Redaktionsteam. Kein automatisches Speichern oder Veröffentlichen von Bildvorschlägen.
- [x] [Browserabläufe](../../apps/web/e2e/football.spec.ts) für die Mannschaftsauswahl, die Spielerakte, den Wechsel der Kartenansicht, das Wiederöffnen des Albums und den Fototest im Entwurf.

## Leserfunktionen nach der Sichtung in Safari

- [x] Karriere, Saisonheft, Datencenter und Entwicklungscenter mit dem vorhandenen Vereinsheft abgeglichen.
- [x] Ausgaben vor und zurück, Inhaltsverzeichnis, Spielersuche, persönliche Merkliste und Darstellung.
- [x] Stationen und Wege, Bilanz, Saisonlinks, Titel und ehemalige Spieler.
- [x] Saisonbeste, Spielauswahl, Tabelle, Transfers und direkter Einstieg ins Managerspiel und Quiz.
- [x] Datencenter mit Achsenwahl, Mannschaften, Zeiträumen, Vergleichsgruppe und xG.
- [x] Entwicklungscenter mit Attributen, Marktwert, Ligaleistungen, Jahrgängen und Einzelverläufen.
- [x] Schalter in der Redaktion für Datencenter, Entwicklungscenter und die lokale Proberunde. Die Freigaben von Kader, Spielerakten und Mitmachen bleiben erforderlich.
- [x] [Rechentests](../../apps/web/lib/fm-analysis.test.ts) prüfen Rückkehr, Dubletten, Gruppen, fehlende Werte, Freigaben und Zählerrücksetzungen.
- [x] Freigaben, Lücken, alle sieben Sprachen und Tastaturwege geprüft. Die Browserabläufe liefen auf Desktop und in der mobilen Pixel-7-Ansicht mit Testdaten.

### Ergänzungen nach Prüfung der Unterseiten

- [x] Eigene Heftgestaltung mit Vereinsfarben, Titelbild, Bildunterschriften, Sammelkarten und Blättern. Die [Bilder](BILDER.md) für die fiktive Demo zeigen 16 Spieler und drei Spielorte.
- [x] Karte mit Ländergrenzen, 111 belegten Standorten, Stationsfolge, Spielbilanzen, Filtern und Zoom. Bei fehlenden Koordinaten keine erfundene Position.
- [x] Trainerstab in Personenkarten, Abteilungsfilter, Namenssuche und mehrzeilige Redaktion. Altimporte und Personen ohne Rollenbezeichnung berücksichtigt.
- [x] FM26 und FM27 liefern zusätzliche Stadion- und Spielstatistiken. Vier reale Dateien lokal eingelesen. Feldvergleich gegen die Spielansicht bleibt offen.
- [x] Chronik, Stationswechsel, gruppierte Vereinsansicht, Karte mit Zoom und Stationswahl, Spielorte, Bilanz und Videofilter. Das Register filtert nach Station, Positionsbezeichnung, mehreren Stationen und persönlichen Sternen.
- [x] Jahrbuch mit Titelalbum, Saisonübersicht, Endspielen, verknüpften Titelpartien und Ausgaben, Publikumslieblingen, Trainerstationen und Schlusswort mit Karte und Spielerlinks.
- [x] Saison mit Punkteabständen, Platzverlauf, Heim- und Auswärtstabelle, Monatsbilanzen, Verfügbarkeit und Spielberichten mit Nachbarpartien, direktem Vergleich und Stadionbildern.
- [x] Kader mit Verträgen, öffentlichen Attributen, Kaderplan, vier Formationen und Spielerakten mit Positionsfilter. Die Traumelf unterstützt Präsentation, Platztausch, Trikots, Porträts und Rückgängig.
- [x] Vereinsstation mit Wappen, Stadion und Trainingsgelände mit vergrösserbaren Bildern, Stab, Zielen, Jugend, Ausbaustufen und Finanzentwicklung. Die Redaktion kann Bilder einzeln oder nach Spieler-ID hinzufügen und wiederverwenden. A29 und B prüfen Veröffentlichung und Sichtbarkeit.
- [x] Quiz für eine oder mehrere geladene Ausgaben mit persönlichem Sitzungsrekord. Zeitraumwahl in der Proberunde. Optionale Punkte je Positionsgruppe in neuen Managerrunden mit Test in K.
- [x] [Rechentests](../../apps/web/lib/fm-programme.test.ts) für Stationswechsel, kumulierte Werte, Heim- und Auswärtspunkte sowie Videofilter.
- [ ] Reale Spielstände je Build und Datenvollständigkeit bleiben offen. Bei der Referenz wurden die Seitenarten und ausgewählte historische Beispiele geprüft. Weitere Werte wie nicht gelieferte Passdaten, nicht erfasste Ereignisse oder GPS-Daten der Auswärtsplätze lassen sich daraus nicht belegen.

### FM27 · Bildvorschläge

- [x] 30 Spielerfotos, das Nürnberger Vereinszeichen und ein eigenständiges WRE-Abzeichen geprüft. [Quellen, Lizenzen und Nutzungsgrenzen](TEAMFOTOS.md)
- [x] Abgleich mit zwei FM27-Kadern. Abweichender Name, falsches oder fehlendes Geburtsdatum, doppelte Kennung, generierte Spieler und FM26 liefern keinen Treffer im [Zuordnungstest](../../apps/api/test/fm-team-art.test.ts).
- [x] Rechte für Gäste, getrennte Rubriken, eigene Bilder, korrigierte Ausgaben und Bereinigung des Lesestands im [Dienst](../../apps/api/src/lib/fm/team-art.ts) berücksichtigt.
- [x] Bildauswahl, Speicherung, Anzeige und Bildnachweise in der [Browserprüfung](../../apps/web/e2e/football.spec.ts) auf Desktop und Handy.
- [ ] Eine belastbare Freigabe des offiziellen Wrexham-Wappens liegt nicht vor. Das Heft bietet ein eigenes, gekennzeichnetes Abzeichen an.

### FM27 · Lokaler Bildimport auf dem Mac

- [x] Zwei echte FM27-Karrieren lokal gelesen und die Spieler-, Vereins- und Stadionkennungen mit dem Browser-Reader abgeglichen. Keine Übertragung der Originalstände oder der privaten Bilder.
- [x] Lokale Vorschau und Bildpakete für zwei Vereine, Zuordnung über FM-Datenbankkennungen und Konfigurationsdateien. Mehrdeutige Bilder, Wechsel des Spielorts, doppelte IDs und falsche Spielwelten geprüft.
- [x] Auswahl und ausdrückliche Freigabe der öffentlichen Bildadressen mit Testbildern auf Desktop und Handy geprüft. [Anleitung](README.md#fm27-auf-dem-mac--bilder-automatisch-zuordnen)
- [x] Stadionpaket mit 106 Fotos, lokalen Dateien, Bildnachweisen und Links zur jeweiligen Lizenz. Verzeichnis und Bilddateien geprüft.
- [x] Heim- und Auswärtsplätze aus zwei echten FM27-Karrieren zugeordnet. Fehlende oder zweifelhafte Treffer offen lassen.
- [x] Eigener Bilder-Reiter im Studio mit Galerie, Porträtsuche, Einzelfotos, Sammelupload und Vorrang eigener Fotos. Vereinsstation und Texte beim Speichern erhalten.
- [x] Ausblenden des Stadionpakets, Rechte für Verein und Spiele und eigene Wappen sowie Trainingsfotos auf Desktop und Mobilgeräten getestet.
- [ ] Gegenprüfung mit der Darstellung im laufenden Spiel und einem zusätzlichen, extern installierten Stadionpaket steht aus.

## Nacharbeit ohne Originalspielstände

- [x] A14 und K prüfen geplante Korrektur, Abbruch bei Rechtewechsel und doppelte oder fehlende Ortszeit.
- [x] A15 und A16 prüfen Teamrechte und die anonyme tägliche Reichweite publizierter Hefte.
- [x] A17 prüft Einwilligung, mehrseitiges PDF, Quellenverweis, nachträgliche Sperre und Widerruf. A18 prüft Zusammenführen und belegte Zuordnung eines Transferwunschs.
- [x] Der Worker prüft optionale Gerätehinweise samt erneuter Freigabekontrolle.
- [x] Lange Verläufe, frühere Spieler, Traineranteile und gleichzeitige Leser vermessen.
- [x] A19 bis A24 prüfen Käuferrechte, Seitennavigation, Mitgliedschaft, Namensfreigabe, Zeitungsquellen und Rückzug.
- [x] A25 und A26 prüfen Korrekturen, Zitate, Einblendungsarten, Pause und Überspringen.
- [x] A27 prüft zwei Hefte mit demselben Angebot, Teilrückzahlung, doppelte Zustellung, Erneuerung und eindeutige Konversion.
- [x] Importabbruch und Wiederaufnahme, Ordnerüberwachung, Nachtansicht, Tastatur, Domainwechsel und eigene Bilder in beiden Ansichten prüfen.
- [x] Handbuch, Bezugsquellen, Nachweise, Bilder und reproduzierbare Befehle aktualisieren.
- [ ] Vergleichsansichten und originale FM26- und FM27-Spielstände einschliesslich übernommener Karrieren pro Build prüfen.
- [ ] Abnahme in der Zielumgebung mit öffentlicher Domain, TLS, realen Geräten, Zahlungsanbieter, Push-Zustellung und OBS oder Streamlabs.

## 1 und 2 · Architektur und Einstieg

| Funktion | Code | Test | Stand |
|---|---|---|---|
| Repository, Vorgaben, Design, API, Worker, Medien, Zahlungen, Rollen, laufende Änderungen | README, Web-AGENTS, area, team, checkout, admin-platform | Sichtung, Build | Geprüft |
| Studio-Bereich, Opt-in, Hauptheft, Heftwechsel, Titel, Farben, Cover | studio, app/studio/vereinsheft | B | Heft angelegt, Feldgrafik über den bestehenden Upload gespeichert und in der Vorschau geladen. |
| Teambefugnisse für Redaktion, Finanzen und Moderation, Freigabe durch Inhaber | studio, lib/area, lib/team, API/studio | I, A15, [Teamtest](../../apps/web/e2e/team.spec.ts) | Inhaber, Redaktion, Moderation und Finanzen mit erlaubten und untersagten Aktionen geprüft. Teammenü und Direktzugriff vor, während und nach der Freigabe auf Desktop und Handy geprüft. |
| Öffentliche Seite, Profil, FM-Subdomain, Hauptdomain | proxy, components/site, app/fm, app/c | B und lokale HTTP-Aufrufe | Geprüft lokal. Öffentliche Domain nicht geändert |
| Bestehende eigene Domains und geteilte Adresse je Karriere | proxy, studio, reader | B, Sichtung | Eigener Testhost und FM-Subdomain mit derselben Ausgabe und Rückzug auf Desktop und Mobil geprüft. [Web-App-Routen](../../packages/core/src/page.test.ts) mit Folge und Sprungziel getestet. [nginx-Vorlage](../../deploy/vps/ovateo-fm.conf) vorbereitet. Öffentliches TLS offen. |
| Mein Heft, Lesestand, Favoriten, eigene Tipps, Karten, Hinweise, Käufe | personal, fan-shell, API/fan | A1, A5, A6, A7, A11, A20, B | Geprüft für Lesezeichen, persönliche Ergebnisse, Transferbeschlüsse und Widerruf. Frühere Einträge seitenweise abrufbar, mit 305 Beiträgen geprüft. |

## 3 · Import, Datenqualität und Privatsphäre

| Funktion | Code | Test | Stand |
|---|---|---|---|
| Lokaler Reader, versionsgebundener Build, Lizenzbeilage, Schema pro Datei, FM26 und FM27 | public/fm-reader, scripts/fm-runtime, Core/snapshot | P, B | Teilweise. Zwei Originalstände aus FM27 für die Bildzuordnung lokal geprüft. Weitere Builds und übernommene Karrieren offen |
| Dateiauswahl, Abbruch, Fortschritt, fehlerhafte Datei, unbekannter Build, Wiederaufnahme | importer, import.js | B, P | Geprüft für Abbruch und Fehler. Gültiges strukturiertes Paket geprüft |
| Mehrfachauswahl, Drag-and-drop, autorisierter Ordner, Stabilitätsprüfung, Stoppen | importer | B | Echte Dateien im lokalen Browserspeicher, zwei Messpunkte, Mindestalter, veränderter Inhalt, einmalige Verarbeitung und Stopp geprüft. Die Ordnerauswahl wird im Test ersetzt. |
| Speicher- und Paketgrenzen, fehlende Abschnitte, Zeiträume und Quellen | read.py, importer, Core/snapshot | P, K, L | Teilweise, reale Worker-Speicherspitzen offen |
| Manager, Vereinsauswahl, Liga, erste Mannschaft, Saison und Station | read.py, importer | P, B | Zwei Trainer, expliziter Hauptverein, Zusatzverein und Auswahl ohne Trainer synthetisch geprüft. Originaldateien fehlen. |
| Feldvorschau, Freigabe, Ausschluss von Pfaden, Rohdatei, CA, PA und lokalen Grafiken | importer, Core/snapshot, lineup | B, K, A1, P | Geprüft für erlaubte Felder und ausgewählte Netzwerkfälle. Kein externer Telemetrietest |
| Datierte Versionen, Folgen, Spielwelten, Dubletten, Alternativheft | API/studio, fm_snapshots | A1, A5 | Geprüft für Dubletten, Korrektur und Spielwelt. Abzweigung per eigenem Heft |
| Rückdatierung, gleicher Spieltag, Unterschiede, fehlende und neue Spieler | Core/changes, API/studio, importer | K, A5, A11, L | Zwischenstände, Rückdatierung und 36 Versionen über zwölf Spielzeiten geprüft. |
| Zuordnung von Spielern, Vereinen, Mannschaften, Wettbewerben und Partien samt Verweisen | Core/entityNames, changes, remap, importer | K | Geprüft für Umbenennung, Kollision und Verweise. Zuordnungen pro Paket |
| Gleiche Namen, Leihe, Vereins- und Trainerwechsel, fehlende Kaderplätze | Testfixture, reader, Core | K, B | Teilweise, keine empirische ID-Stabilität über echte Saisons |
| Quellen, Nullwerte, Gesamtzeilen, Zählerwechsel und doppelte Partien | read.py, Core/leagueDelta, reader | P, K | Geprüft für getestete Ligawerte und Spielschlüssel |
| Korrekturvorschau, Wertungsarchiv und keine zweite reguläre Einblendung | API/studio, fm_results | A5, A25 | Geprüft für Scouts, Neuberechnung im Managerspiel, unveränderte Quizwertung und ausbleibende zweite Einblendung. |
| Lokaler Kurzblick, privates Paket, Ersetzen, Download und Löschen | personal, importer, API/fan | A1, B, Sichtung | Geprüft für Trennung, lokale Filterung, Speichern, Export und Löschen |

## 4 · Vereinsheft

| Funktion | Code | Test | Stand |
|---|---|---|---|
| Archivierte und parallele Karrieren, Zwischenstände, Index, stabile Links | studio, reader, API/reader | A1, A5, B, L | Geprüft für veröffentlichte Stände und Direktlinks |
| Titelseite mit Cover, Schlagzeile, Verein, Form, Spielplan und Weiterlesen | reader, football.css | B, Ansichten | Geprüft |
| Chronik, Koordinaten, Stationsbilanz, wiederholte Stationen, Folge und Zielseiten | reader/Journey, Balance | B, Sichtung | Zwei Stationen innerhalb derselben Saison und über Saisonwechsel geprüft. Lokal geladene Weltkarte mit nummerierten, verlinkten Stationen. |
| Saison, Wettbewerbe, Zwischenstände, Gruppen, Runden, Rekorde, Serien und ewige Tabelle | reader/Season, CupTree, Balance | B, K, L, Sichtung | Verzweigter Pokalbaum, 511 Partien im Modelltest und verlinkte Abschnitte für tiefe Bäume. Nur belegte Verbindungen aus dem Stand oder dem Studio. |
| Kalender, Gegner, Ergebnis, Tore, Assists, Karten, Wechsel, Startelf, Noten, Schüsse, xG, Video | reader/Calendar, read.py, studio/Contributions | B, P | Teilweise, Zeitpunkte und Aufstellungen nur soweit belegt oder ergänzt |
| Kader, Gruppen, Leihen, Ehemalige, Vergleiche, Spielbereitschaft, Taktik | reader/Roster, lineup/Pitch | B, P, K | Belegte Formationen werden gezählt. Auf dem Feld stehen nur belegte Startspieler der eigenen Mannschaft. Die Rohdatei kann diese Angaben vermissen lassen. |
| Akte, Attribute, Altersberechnung, Zeitreihen, zwei Stichtage, Spiele, Verträge, Werte, Quellen und Clip | reader/Profile, Progress, API/history | B, P, L | Geprüft für Kernweg und Kurve. Profilhistorie mit 36 Ständen und Begrenzung auf Folge 14 im Lasttest. Quellen abhängig vom Stand |
| Ligastände nach Trainer, Karriere je Mannschaft und Saison, Historie | reader/Profile | K, B, L | Differenzen je lückenloser Trainerstation. Keine Zuschreibung früherer Werte, fehlender Zähler oder Zählerrückgänge. |
| Vereinsprofil, Stadion, Personal, Infrastruktur, Jugend und Ziele | reader, read.py, studio/Contributions | P, Sichtung | Teilweise, Ergänzungen nötig |
| Zu- und Abgänge, Leihen, Bilanz, Verträge, Gehälter und Monatsfinanzen mit getrennten Freigaben | reader, API/access | A1, A7, P | Teilweise, Ablösen und abgeschlossene Transfers redaktionell |
| Spielwelt, ausgewählte Clubs, Liga, Nationalteams, Torjäger und Ehrungen | importer, reader, studio | P, Sichtung | Teilweise, abhängig von ausgewählten Clubs und Ergänzungen |
| Hall of Fame, Titel, Finals, Rekorde, Legenden, frühere Tipps, Anträge und Videolinks | reader, community, studio | B, A5, A7 | Ehrung nach bewusstem Vorspringen, Bestplatzierte und Widerruf geprüft. Automatische Auszeichnung pro gewerteter Runde, kein zusätzlicher Saisonpreis |
| Archivsuche über berechtigte ältere Stände, Folgen, Vergleiche, Highlights, Monats- und Saisontexte | API/reader, reader/Compare, studio | A1, B, L | Archivsuche und direkter Vergleich mit der ersten Folge auch ausserhalb des aktuellen Lesefensters geprüft. |
| Videolinks zu YouTube und Twitch inklusive Zeitparameter | Core/film, reader/URLLink | K, B | Video- und Clipziele und Zeitangaben validiert. Eigenes Vorschaubild über den Ovateo-Upload. Keine Abfrage fremder Server beim Lesen. |
| Traumelf mit Formation, Bank und Kapitän, Gastvorlage, Bestform, Duell gespeicherter Teams | lineup, API/fan | A6, B, L | Gastvorlage, beste belegte Note über 36 Stände, frühere Spieler und gespeicherte Teams mit Bank geprüft. |
| Lokale Bilder, neutrale Feed- und Story-Grafiken, anonymer Link mit Widerruf | lineup, API/reader | A6, B | Lokales Bild in der Aufstellung sichtbar, im Netzwerk und auf den PNGs abwesend. Pixelprüfung für Feed und Story. Geteilter Gastlink nur lesbar und widerrufbar. |

## 5 und 6 · Redaktion und Patenschaften

| Funktion | Code | Test | Stand |
|---|---|---|---|
| Privater Entwurf, Freigabe je Rubrik, Zeitplanung und Rollenvorschau | studio/Editor, API/access, API/studio | K, B, A1, A3, A11, A14 | Geprüft für Planung, Sommerzeitlücke, doppelte Ortszeit mit Auswahl und Rechtewechsel vor Freigabe. |
| Version ersetzen, zurückziehen, archivieren, Anriss und Korrektur | API/studio, API/reader | A1, A3, A5, A14, A24 | Ersatz sofort und geplant geprüft. Rückzug prüft die Zahl der Betroffenen vor Bestätigung und erneut in der Transaktion. |
| Spoilergrenze auf API, Heft, Suche, PDF, Bestwerten, Wertung, Challenge, Direktlink | API/reader, API/access, routes/football | A1, A5, A7, A8, B, L | Geprüft für genannte Fälle. Globale Heftdaten bleiben redaktionell spoilerfrei zu halten |
| Lesezeichen, Fortschritt, Favoriten und bewusstes Vorspringen | reader, personal, API/fan | B, A1, A11 | Geprüft für Fortschritt und gespeicherte Lesezeichen |
| Vereinszeitung, Web, PDF, Anrissgrafik, Kauf und Einbezug in Stufen | studio/newspaper, reader, lineup, routes/football | A1, A3, A17, A23, B | Monat und Saison über alle berechtigten Quellen, mehrseitiges PDF mit Links, Fan-Zitate, Einwilligung, Rechteentzug und Widerruf geprüft. |
| Spieler oder Jahrgang wählen, Laufzeit und Beginn, Plätze und Limits | studio-community/Rounds, DB/reserveSeat | A2, A4 | Geprüft für Platzkonkurrenz. Jahrgangsfilter und Auswahl einzelner Spieler. |
| Bewerbung, Warteliste, Zuteilung, Festpreis, freie Plätze und Stufenvorteil | community/Sponsor, API/studio, DB/football | A2, A4, A13, B | Direkter Platz, garantierter Platz beim Beitritt und Warteliste mit später Zahlung geprüft. Bewerbungen werden moderiert. |
| Mein Spieler, Spielertimeline, erste beobachtete Meilensteine, Namensvorschlag und Widerruf | community/Sponsor, Core/milestones, API/fan | K, B, A22 | Freigabe, Eigentum des Platzes, separater Portalname, Wechsel und Widerruf geprüft. Ruhestand synthetisch aus dem belegten Feld. |
| Transfer, Leihe, Rückkehr, Laufzeitende, Karten, Neuwahl und Nachbesetzung | fm_seats, pendingFootball, personal, community/Sponsor | A2, A4, A13, B | Erinnerungskarte als PNG im Browser geprüft. Freiwillige Neuwahl nach Laufzeitende bei offener Runde. Folgerunde manuell, keine automatische Verlängerung |

## 7 und 8 · Mitwirkung und Spielformate

| Funktion | Code | Test | Stand |
|---|---|---|---|
| Anträge, Themen, Kommentare, Unterstützung, Zusammenführen und Tagesordnung | community/Discussion, studio-community, API/fan | A7, A18 | Themen und Anträge mit Freigabe, Zielen im selben Heft und Prüfung gegen Selbstbezug und Zyklen. |
| Offener Vorstand oder Stufenrecht, Stichtag, Frist, Geheimwahl, Quorum, Gleichstand, Bindung | API/studio, API/fan, Core/ballot | K, A2, A9, A10 | Geprüft für Doppelstimme, Ein- und Austritt, Gleichstand, Quorum und Live-Zahlen |
| Beschluss, Abweichung, tatsächliche Umsetzung, Verweis auf Stand und Video | fm_decisions, API/studio | A7, A9, A18 | Transferbeleg, Folgengrenze, Abweichung und Zuordnung einer freien Idee geprüft. |
| Transferideen aus Kader oder Freitext, Bewertung, Diskussion, Beobachtung und Bilanz | community, studio-community, API/studio | A7, B, Sichtung | Mehrfachvergleich, Filter, Schätzungen und Überschreitung des Budgets. Der persönliche Budgetrahmen bleibt im Browser |
| Scouts mit drei Spielern, Startwerten, Liga, Kennzahl, Frist und 80 Zeichen | studio-community, community/Game, Core/leagueDelta | B, A5, K | Geprüft |
| Rangfolge, Stimmenanteile, Gleichstände, Stichtag, Änderungen und Belege | Core/evaluate, API/studio | K, A5 | Geprüft. Ohne exakten Stand keine automatische Rekonstruktion |
| Saisonwertung, persönliche Tippkarte, Name, Zitat, Video und Freigabe | API/reader, community, fm_stream | K, A5, A10, B | Saisons getrennt, Gleichstand und gleichnamige Fans, Zuordnung zu den Runden und Widerruf geprüft. |
| Managerspiel mit fünf Spielern, Wechselbudget, Kapitänsbonus, verdeckten Teams und Wertung | Core/points, Core/evaluate, API/fan, community | K, A8 | Kapitänsbonus, ein erlaubter Wechsel, Zurückweisung eines zweiten Wechsels, Freigabe historischer Teams mit Zustimmung und Widerruf geprüft |
| Quiz mit Spielvorlage, Editor, lokalem Üben und einem gewerteten Versuch | studio-community, community, quiz, API/fan | A8, A10, B, S | Automatische Vorlagen für Ergebnis, Spielminute, Ligatore und torreichstes Spiel. Übung lokal und ohne Ranglisteneintrag |
| Challenge mit Einladung, Zustimmung, Spielversion, Saison, Datum, Vergleich und Austritt | API/reader/comparisons, API/studio | A8 | Geprüft für zwei Hefte, unterschiedliche Stände und Lesefortschritt. Vergleich paarweise |
| Simulationen, mehrere Vereine, Tabellen, Torjäger, Saisons und Titel | studio/Setup, importer, reader/WorldHistory | B, Sichtung | Simulation ohne Trainer über zwei Spielzeiten mit Vereinsfilter, Torjägern, Titeln und Stichtagslinks geprüft. Originaldatei offen |

## 9 · Angebote und Kauf

| Funktion | Code | Test | Stand |
|---|---|---|---|
| Vorlagen für Gast, Mitglied, Scout, Vorstand und Pate, Rechte pro Heft, Rubrik, Saison und Folge | studio/Sales, API/access, API/studio | A3, A9, A10, A21 | Vorschau, Einzelkauf, Pass und sich ändernde Mitgliedsrechte in zwei Saisons geprüft. |
| Kostenlose Vorschau und Folgen, Monats- und Jahrespreis, Kauf, Saison- und Zeitpass | community/Offers, checkout, API/access | A3, A9, A21, B | Monats- und Jahrespreis, Stufenwechsel, Pause, Karenz und Ende bei parallelem Einzelkauf geprüft. |
| Gastkauf, Kontoübernahme, parallele Ansprüche, Aboende, Wiederzugriff | routes/checkout, API/access, purchases | A3, A9, B | Geprüft für Kauf per Testadapter, Übernahme und Fortbestand des Einzelkaufs |
| Rückkehr zu Folge, Stand und Artikel aus der Kasse, Gebühren, Währung, Steuer und Auszahlung | components/checkout, API/checkout, bestehende Kasse | A3, A4, B | Testkasse im Browser mit Gastkauf und Mitgliedschaft, Ablehnung, Wiederholung, Rückkehr und Neuladen geprüft. Keine echte Auszahlung |
| Zeitliche Reservierung, Warteliste, Abbruch, erneute Zuteilung, Spätzahlung und Erstattung | DB/football, purchases, Worker | A2, A4, A13 | Geprüft mit Testzahlung und Erstattungsauftrag. Kein extern bestätigter Geldfluss |
| Mehrfachbestätigung, Pausen, Wechsel, Ablauf, Rücklastschrift und Refund | purchases, pendingFootball, entitlements | A3, A4, A9, A13, A19, A21, Worker | Doppelte Bestätigungen, verspätete Zahlung, Pause, Wechsel und Entzug geprüft. Zahlungsanbieter im Testbetrieb. |
| Mitgliederimporte und externe Rechte | API/access, bestehende entitlements | A3, Sichtung | Nur bestehende gültige Ansprüche. Kein eigener Nachweis eines Live-Twitch-Abos, keine Freischaltung durch CSV |
| Freiwillige Fragen und Trinkgelder ohne Stimmgewicht | community/Questions, forum/ask, API/football | A2, A10, A12, B | Bestellung und Abschluss einer bezahlten Frage aus dem Heft über die bestehende Testkasse geprüft. |
| Reichweite, Rückkehr, Mitgliedschaft, Teilnahme, Belegung, Käufe, Vorschaukonversion und Finanzsummen | API/studio/report, fm_previews, fm_sales, fm_joins | A3, A16, A27 | Anonyme Tagesaufrufe je Heft, eigene und Bot-Aufrufe ausgeschlossen. Rückkehr über gespeicherten Lesestand. Umsatz nach Kaufursprung, Rückbuchungen aus dem Kontobuch, keine Doppelzählung bei geteilten Angeboten. |
| Kostenlose Wertung und Verbot bezahlter Stimmen | API/studio/ensureFree, API/fan | A2, A10 | Geprüft für gesperrte Wertung und Doppelstimme |

## 10 und 11 · Livestream, Datenschutz und Betrieb

| Funktion | Code | Test | Stand |
|---|---|---|---|
| OBS-Quelle mit Schlüssel im Fragment, Neuausstellung, Test, Pause, Überspringen, Stil, Position, Dauer | app/fm-obs, studio-community/StudioStream, routes/football | A1, A6, A10, A26, B | Geprüft für anonymen Browserabruf, Deduplizierung, Neuausstellung und Sperrung. Nativer Client offen |
| Meilenstein, Patenschaft, Transfer, Rekord, Tabelle, Aufstellung, Rückblick | studio-community/StudioStream, API/studio/queue | A1, A10, A26, B | Vorlagen aus belegten Spielen, Tabellen, Ehrungen, Wechseln und Patenschaften mit privater Vorschau. Zahlungs-Alerts bleiben an den bestehenden Kanal gebunden. |
| Eigene Freigabe für Stream, Scout-Auflösung, Zitat, offene Live-Stimmen und Geheimwahl | API/studio, routes/football, community | A1, A5, A10, A25, A26 | Geprüft für Wiederholung, Einwilligung, Widerruf und Live-Zahlen |
| In-App-Hinweise, Themen, Abwahl, neutrale Ausgaben und Wochenzusammenfassung | DB/pendingFootball, API/fan/library, personal | A4, A5, A11 | Wochenrückblick mit freigegebenen Schlagzeilen und Folgengrenze geprüft. Optionaler Push über bestehende Geräte mit erneuter Prüfung im Worker |
| Moderation, Meldung, Sperre, Ausblenden, Widerruf und freiwillige Namen | API/fan, API/studio, studio-community | A5, A6, A21, A22 | Frühe Leser und Gründungsmitglieder konfigurierbar. Mitgliedsabzeichen nur mit zusätzlicher Zustimmung. Freigabe und Widerruf geprüft. |
| Designsystem, helle und dunkle Ansicht, Fokus, Bewegung, Tabellen und alternative Texte | football.css, reader, lineup | B | Axe, Breitenprüfung, dunkle Ansicht, reduzierte Bewegung und Tastaturpfade im Browser. Kein Nachweis mit physischem Screenreader. |
| Filter, Kalender, Vergleich, Saisonwahl, bisherige Position bei Rücknavigation | reader/useReadingFilter | B, Sichtung | Kaderfilter und Zurücknavigation geprüft. Scrollposition über Browserverlauf, keine allgemeine Wiederherstellung über Geräte |
| Sieben Sprachen für Navigation, Formulare, Hinweise, Fehler und Freigaben | messages/fm, fm-labels, Sprachpakete | S, B | 778 Schlüssel in sieben Sprachen geprüft. Lokale Uhrzeiten mit Zeitzone, sprachabhängige Zahlenformate und englische Ansicht geprüft. Stichtage im Spiel verwenden das ISO-Datum. |
| Kontodaten, getrennte Rechte, unzuverlässige Eingaben, minimale Aktionsprotokolle | Core, API/access, API/studio/audit, routes/football | A1, A5, A6, I | Geprüft für zentrale Rechte und ausgewählte Eingaben |
| Kontoexport, persönliche Pakete, Anonymisierung, Löschen und Kaufhistorie | worker/personal-data, db/deletion, fm_private | D, A3, A19, A20, A24 | Datenexport, Löschfrist, verbleibendes Kaufrecht, Erstattung und Blättern über 305 eigene Beiträge geprüft. |
| Begrenztes Lesen, Archivsuche, Deduplizierung und Auswertungen | API/access/windowIds, API/reader, API/studio | A1, A5, L | 36 Stände, zwölf Spielzeiten, sechs parallele Lesestände, Profil, Archivvergleich und frühere Kader geprüft. Messung im Bericht. |
| Sechs additive Migrationen, Client, Schalter je Creator und Admin, Rückweg | db/prisma, flags, admin-platform, proxy | I, A6, B, Schema-Test | Geprüft für lokale Migration, Deaktivierung und Wiederaktivierung. Keine Produktionsänderung |

## 12 und 13 · Abnahme und Übergabe

| Funktion | Code oder Dokument | Test | Stand |
|---|---|---|---|
| Getrennte Creator, Fans, Mitgliedschaften, gleichnamige Spieler, Leihe, Trainerwechsel und zwei Saisons | [Testfixture](../../packages/core/test/fm-fixture.ts), [Paketgenerator](../../packages/core/test/fm-demo.ts) | A1–A28, K, B | Geprüft. Keine automatischen Demoergebnisse in echten Heften |
| Alle zehn Abnahmegruppen aus Kapitel 12 | Tabellen oben und [Bericht](ABNAHME.md) | K, P, A, B, D, I, L, S | Teilweise. Ergebnisse und fehlende Einzelprüfungen sind pro Funktion vermerkt |
| Tatsächliche FM26- und FM27-Stände, Abschnitte je Build gegen Spielansicht | [Buildmatrix](ABNAHME.md#buildmatrix) und [Prüfblatt](ABNAHME.md#prüfblatt-für-originalstände) | P und lokaler Bildabgleich für FM27 | Vollständiger Ingame-Vergleich weiterhin offen |
| Bedienung für Creator und Fans, Datenfluss, Zahlungen, Lizenz, Fehler und Rückabwicklung | [Anleitung](README.md), [Abnahme](ABNAHME.md) | Sichtung | Dokumentiert |
| Lokale Befehle, Messung, Bilder und Restarbeiten | [Abnahme](ABNAHME.md), [Ansichten](ansichten/) | B, L | Dokumentiert |
