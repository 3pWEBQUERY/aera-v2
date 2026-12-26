# Ovateo Vereinsheft · Abnahmebericht

Entwicklungsstand vom 26. Dezember 2026. [Bedienung, Rechte und Rückweg](README.md) · [Funktionscheckliste](CHECKLISTE.md)

**Die Gesamtabnahme ist offen.** Für FM27 mit Build 27.2.1+2536568 wurden zwei echte Spielstände lokal mit dem Mac-Programm und dem Browser-Reader eingelesen. Die Kennungen von Kader, Vereinen und Spielorten stimmten zwischen beiden Lesern überein. Spielerbilder und Vereinswappen wurden mit lokalen Grafikpaketen geprüft. Für Stadionfotos kamen Testdaten zum Einsatz. Beide Leser nutzen dieselbe Bibliothek. Der Abgleich sämtlicher Werte mit den Spielansichten und die Prüfung weiterer Builds bleiben offen. Die echten Spielstände und Bilder sind keine Bestandteile des Projekts.

## Vor Ort ausprobieren

Die lokale Demo läuft auf der Hauptadresse `http://127.0.0.1:3000` mit dem bestehenden Anmeldeverfahren. Öffne dort `/studio/vereinsheft`. Lege ein separates Testheft an. Importiere nacheinander [Folge 8](beispiele/demo-folge-8.json), [Folge 21](beispiele/demo-folge-21.json) und [Folge 22](beispiele/demo-folge-22.json) mit der jeweiligen Folgennummer. Die Auswahl erzeugt zunächst nur eine lokale Vorschau. Ein privater Entwurf wird erst nach Bestätigung gespeichert. Die Dateien werden weder beim Start geladen noch in fremde Karrieren geschrieben.

Für eine Scouts-Runde eignen sich die ersten drei Spieler von Folge 8. Die Mannschaft hat die Kennung `10`, die Liga heisst Liga Nord, der Spielstichtag ist der 24.12.2027. Folge 21 enthält den Beleg. Folge 22 wechselt Saison, Trainer und Verein. Für einen alternativen Karriereverlauf ein anderes Heft verwenden. Die fiktiven Hefte gehören ausschliesslich in die lokale Testumgebung. Den Verzeichnisaufruf unter `http://fm.localhost:3000/` und die Hauptadresse `/fm` getrennt prüfen. Der Gast braucht kein Spiel und keine Installation.

## Parser und Beleglage

Die Entscheidung für die lokale Python-Laufzeit basiert auf der [fmsave-Quelle](https://github.com/rhiever/fmsave), dem [Browserbeispiel](https://rhiever.github.io/fmsave/app/), der [Beschreibung der Datensätze](https://rhiever.github.io/fmsave/guides/what-a-save-holds.html) und den [Einschränkungen für FM27](https://rhiever.github.io/fmsave/guides/trust.html#fm27-coverage). Der Abgleich der Feldnamen erfolgte am Quellpaket 0.25.0. Die Referenzhefte werden zur Laufzeit weder abgefragt noch eingebunden.

- Der [Buildschritt](../../apps/web/scripts/fm-runtime.mjs) kopiert Pyodide 314.0.7 mit Python 3.14 und prüft das festgelegte fmsave-Wheel 0.25.0 gegen einen SHA-256-Wert. Beim ersten Build ist der Abruf von files.pythonhosted.org nötig. Die erzeugten statischen Dateien umfassen lokal etwa 16 MiB. Bei der Dateiauswahl lädt der Worker ausschliesslich Ressourcen der eigenen Herkunft.
- Das [MIT-Lizenzdokument](../../apps/web/public/fm-reader/LICENSE-fmsave.txt) des verwendeten Pakets liegt neben dem Adapter. Es gestattet kommerzielle Verwendung bei Beibehaltung der Lizenz- und Copyright-Hinweise. Das Paket setzt Python ab 3.12 voraus. Python 3.14 bringt die Zstandard-Unterstützung mit. Die Abhängigkeit backports.zstd für ältere Python-Versionen und optionale Datenanalysepakete werden hier nicht gebraucht. Die Lizenz des Parsers deckt keine Rechte an externen Spielgrafiken ab. Bei einem Versionswechsel die [Quelle und Lizenz](https://github.com/rhiever/fmsave) erneut prüfen.
- Die [Worker-Schnittstelle](../../apps/web/public/fm-reader/import.js) und der [Python-Adapter](../../apps/web/public/fm-reader/read.py) verwenden einen schreibgeschützten Dateizugriff, den strikten Parsermodus und eine Auswahl erlaubter Felder. Der Browser kann den Worker beenden. Server und Browser verwenden [denselben Datenvertrag](../../packages/core/src/fm.ts). `ovateo.fm/1` bezeichnet das Paket, `fmsave/0.25.0` und `ovateo/1` den gemeldeten Erzeuger. Diese Angaben sind keine Echtheitsbestätigung.
- Die Spielwelt wird auf Heft-Ebene geprüft. Das Profil speichert Spielversion, Build, Datum und einen Fingerabdruck der gemeldeten Abschnittsschemata von game_info, game_db, humans, save_game_summary und transfer_man. Eine fehlende game_db oder ein unbekannter Build wird abgewiesen. Bei übernommenen Karrieren gilt das tatsächlich gelesene Schema. Eine fehlende Spielweltkennung muss vor der Übernahme bestätigt werden. Dubletten werden aus dem strukturierten Inhalt erkannt.
- Die lokale Auswahl lässt Aufstellungen und öffentlich wählbare Attribute zu. CA, PA, verborgene Scoutwerte, Dateinamen und Pfade haben keine Felder im Paket. Marktwerte, Gehälter, Attribute und Finanzen sind beim Import anfangs abgewählt. Ein fehlender Messwert bleibt leer. Der Adapter führt keine ausgefüllten Ersatzwerte für verlorene Spiele ein. Für redaktionelle Texte und bearbeitete Pakete bleibt die Quelle der Creator.
- Der [Adaptertest](../../apps/web/scripts/test-fm-reader.ts) lädt tatsächlich Python, das Wheel und die Zstandard-Bibliothek. Er ersetzt die Dateilesefunktion durch ein konstruiertes Modell mit realen Feldnamen und prüft alle neun Buildkennungen, Tabellen, Historie, Finanzfelder, Spieleridentität, Leistungen, Schüsse, xG, Deduplizierung, Unbekanntes und fehlende Schemata. Der Browser prüft zudem eine unlesbare Binärdatei und die Wiederaufnahme per JSON.

### Buildmatrix

**S** bedeutet nur synthetisch getestet. **N** bedeutet nicht unterstützt. **T** bezeichnet teilweise mit echten Daten bestätigt, **E** mit echtem Stand bestätigt. Keine Zeile erfüllt E. Eine Kennung in der Auswahlliste ist keine Zusage, dass alle Abschnitte einer realen Datei lesbar sind.

| Spiel und Build | Kader | Spieleridentität | Saisonstatistik | Einzelspiele | Wettbewerbe | Transfers | Finanzen | Verlauf |
|---|---|---|---|---|---|---|---|---|
| FM26 26.1.0+2245540 | S | S | S | S | S | N | S | S |
| FM26 26.3.0+2286575 | T | S | T | S | S | N | T | T |
| FM26 26.3.1+2314564 | S | S | S | S | S | N | S | S |
| FM26 26.3.2+2329565 | T | S | T | T | T | N | T | T |
| FM27 27.0.0+2486695 | S | S | S | S | S | N | S | S |
| FM27 27.1.0+2505117 | S | S | S | S | S | N | S | S |
| FM27 27.1.1+2511875 | S | S | S | S | S | N | S | S |
| FM27 27.2.0+2531741 | S | S | S | S | S | N | S | S |
| FM27 27.2.1+2536568 | T | T | T | T | T | N | T | T |
| Übrige oder unbekannte Builds | N | N | N | N | N | N | N | N |

Am 26. Dezember wurden lokal vier Originaldateien mit dem Python-Adapter im strikten Lesemodus geöffnet und die Pakete gegen das gemeinsame Schema geprüft. Die beiden FM26-Dateien verwenden 26.3.0 und 26.3.2, die beiden FM27-Dateien 27.2.1. T belegt hier extrahierte Daten und erfolgreiche Schema-Prüfung. Ein vollständiger Vergleich mit den Spielansichten steht aus. In FM26 fehlten die Positionen der Mitarbeitenden. In der älteren Datei fehlten auch Tabellen und detaillierte Mannschaftswerte für Partien. In FM27 lagen Statistiken nur zu einem Teil der Partien vor. Die Auswertung legt keine Kopie des Spielstands im Projekt ab.

In der verwendeten Paketversion sind 26.3.1, 26.3.2 und 27.0.0 mit vollständiger Layoutregistrierung hinterlegt. Die Erkennung anderer Kennungen ist feldabhängig. Insbesondere FM27 wird vorsichtig als teilweise erfasst ausgewiesen. Siehe [fmsave zur Abdeckung](https://rhiever.github.io/fmsave/guides/trust.html#fm27-coverage).

Die Spalte Transfers bezieht sich auf abgeschlossene Transfers mit Ablöse aus einer Rohdatei. Ein offenes Angebot ist kein Beweis einer Verpflichtung. Redaktionell erfasste Wechsel, Leihen und bestätigte Transferbelege sind im Heft und im API-Test vorhanden. Der Adapter verknüpft Spielerleistungen nur bei eindeutigem Spieltag, Wettbewerb und Gegner. Tore und Vorlagen ohne Zeitpunkt bekommen keine erfundene Minute. Karten, exakte Torzeiten, Rollen, Formationen, Auszeichnungen, Jugendstatus und verlorene historische Detaildaten erfordern je nach Datensatz Ergänzungen. Die Ligageschichte enthält teils unbestätigte Jahreszuordnungen und zählt nie für Scouts.

Für die ausstehende Prüfung je Build zwei datierte Originalstände derselben Karriere mit Vergleichsansichten für alle acht Spalten wählen. Übernommene Karrieren separat prüfen. Im Spiel denselben Verein, dieselbe erste Mannschaft, identische Saison, Wettbewerb und denselben Stichtag einstellen. Pro Feld Sollwert, Importwert, Abschnittsschema, Abweichung und Prüftag ohne Rohdatei oder lokale Pfade festhalten. Nur belegte Spalten hochstufen.

### Prüfblatt für Originalstände

Für die erste Stichprobe genügen zwei Spielstände derselben Karriere, idealerweise vor und nach drei bis fünf Ligaspielen. Eine zweite Karriere aus der jeweils anderen Spielversion erweitert die Stichprobe. Ein späterer Saisonwechsel, eine Leihe oder ein Vereinswechsel sind als zusätzliche Vergleichspunkte hilfreich. Die genau unterstützten Kennungen stehen in der [Buildmatrix](#buildmatrix).

Die Originale und privaten Vergleichsansichten bleiben ausserhalb von Git. Wer lokal am Projekt arbeitet, kann dafür das ignorierte Verzeichnis `.fm-pruefung/` verwenden. Keine Rohdateien in öffentliche Webverzeichnisse legen oder an einen Pull Request anhängen.

Pro Build und Karriere eine Kopie dieses Blatts verwenden. Neben einer neu gestarteten Karriere auch einen übernommenen Spielstand prüfen, sofern vorhanden. Die Kennungen A und B stehen für zwei verschiedene Spieldaten derselben Spielwelt. Zum Vergleich die lokale Vorschau öffnen. Das Übertragen oder Veröffentlichen ist dafür entbehrlich.

| Prüfkontext | A | B |
|---|---|---|
| Spiel, vollständiger Build und Parser-Version | | |
| Neu gestartet oder übernommen, Abschnittsschemata | | |
| Spieltag, Saison, Mannschaft und Wettbewerbsfilter | | |
| Gerätekategorie, Browser, Dateigrösse und gemessene Speicherspitze | | |

| Datenart | Stichprobe in den Spielansichten | Soll und Import A | Soll und Import B | Abweichung und Status |
|---|---|---|---|---|
| Kader | Erste Mannschaft, Reserve, Leihen und Gesamtzahl getrennt | | | |
| Spieleridentität | Gleichnamige Spieler und Kennung über einen Vereinswechsel hinweg | | | |
| Saisonstatistik | Liga und Pokal getrennt, Minuten, Tore, Vorlagen, Noten und Zählerwechsel | | | |
| Einzelspiele | Datum, Gegner, Ergebnis, Aufstellung, Ereignisse, Schüsse und xG | | | |
| Wettbewerbe | Tabellenplatz und Punkte am jeweiligen Stichtag, Phase und Gruppe | | | |
| Transfers | Status, Richtung, Datum und belegte Ablöse. Angebot und Abschluss getrennt erfassen | | | |
| Finanzen | Monat, Währung, Einheit, Einnahmen, Ausgaben und Saldo | | | |
| Verlauf | Stationsgrenze, Trainerwechsel, historische Saison und frühere Mannschaft | | | |

Für die gemeinsame Dokumentation ausschliesslich anonymisierte Abweichungen und den Prüftag übernehmen. Fehlende Felder gesondert markieren. Die Zahl null ist ein Messwert. Liegt nur ein Teil der geforderten Nachweise vor, bleibt das Feld in der [Buildmatrix](#buildmatrix) höchstens teilweise bestätigt. Eine redaktionell vervollständigte Ausgabe belegt keinen automatischen Import.

## Ergebnisse aus der Entwicklungsumgebung

- Die automatisierten Browserläufe verwenden die gebauten Anwendungen mit isolierter PostgreSQL-Datenbank und lokalem Redis. Desktop Chrome und emuliertes Pixel 7 durchlaufen Anmeldung, Creator-Profil, Studio, Abbruch, unbekannten Build, beschädigte Datei, erneuten Import, Vorschau, privates Speichern, Redaktion, Veröffentlichung, Matchcenter, Spielerakte und Zurücknavigation. Die Netzwerkprüfung kontrolliert ausgehende POST-Daten auf Dateinamen, sensible Felder und verfrühte Übertragung.
- Beide Browserläufe öffnen eine Scouts-Runde, speichern einen Tipp, übernehmen einen freien Patenplatz, prüfen die gesperrte Hall of Fame und das bewusste Vorspringen auf Folge 21. Sie öffnen Entwicklungen, Tabelle, Stationen, Traumelf, Archivsuche, Vereinswechsel, Subdomain und Fanbereich. Danach sperrt der Creator das Heft. Im ersten Durchlauf übernimmt ein Konto die Studio- und Fanaktionen. Die Kassenabläufe trennen Creator, Gast und Mitglied über eigene Browsersitzungen. Die API-Tests trennen mehrere Creator und Fans.
- Axe und die Prüfung auf horizontales Überlaufen laufen auf Titelseite, Spielerakte, Scouts, Transfermarkt, Spielwelt mit langem Titel sowie der Saisonseite mit Pokalbaum und mit Datenlücken. Die Tests decken ausgewählte Zustände in Chromium ab. Reale Mobilgeräte, vollständige Tastatur- und Screenreader-Bedienung, weitere Browser und ein echter OBS- oder Streamlabs-Client bleiben zu prüfen.
- Die API-Tests nutzen die echten Routen, Regeln, Transaktionen und Datenbanktabellen. Der Zahlungsanbieter ist ein Testadapter. Es wurden keine externen Zahlungen gesendet. Eine vorgemerkte Erstattung beweist keinen Geldeingang beim Endkunden. Mails gehen in den lokalen Testspeicher. Der Streamtest konsumiert die Browserquellen-API. Die Produktion und öffentliche DNS- und TLS-Einstellungen wurden nicht geändert.
- Scouts liefert bei 336, 812 und 570 zusätzlichen Ligaminuten und 7 von 100 richtigen Stimmen genau 7 Prozent und 242 Minuten Vorsprung. Ein geänderter Zähler wechselt den Gewinner. Die Tests behandeln ebenso Gleichstand, null Stimmen, Pokal- und Gesamtzeilen, einen anderen Verein, fehlende Werte, gesunkene Zähler und falsche Stichtage.

### Gemessene Grössen und Laufzeiten

Der [Lasttest](../../apps/api/test/football-large.test.ts) schreibt 36 synthetische Stände über zwölf Saisons. Der erste enthält 1 500 Spieler und 6 000 Statistikzeilen. Die übrigen enthalten 1 499 Spieler und 5 996 Zeilen. Jedes Paket umfasst 1 000 Spiele. Die gemessene Eingabe hatte 1 354 449 Byte. Import und Freigabe aller Versionen über die lokale API dauerten 9 428 ms. Das Speichermaximum des Node-Testprozesses stieg von 531 184 auf 922 032 KiB. Browserdarstellung, echte FM-Dekompression und PostgreSQL sind in dieser Speichermessung nicht enthalten.

| Anfrage | Umfang der Antwort | Antwort in Byte | Laufzeit im Einzellauf |
|---|---|---:|---:|
| Folge 1 | 1 | 1 317 541 | 51 ms |
| Saison 2039 | 3 | 3 955 081 | 94 ms |
| Aktuelles Heft | 4 | 5 278 270 | 124 ms |
| Archivsuche nach dem ersten Spieltag | 4 und ein älterer Suchtreffer | 5 270 648 | 998 ms |
| Saison mit früheren Tabellen | 4 und 32 historische Ausschnitte | 5 315 467 | 797 ms |
| Spielerakte p13 | 4 und 32 historische Ausschnitte | 5 333 281 | 770 ms |
| Dieselbe Akte mit Lesestand 14 | 4 und 10 historische Ausschnitte | 5 287 059 | 343 ms |
| Traumelf und Vergleich mit Folge 1 | 36 Vorlagen, 1 500 Spieler und der Vergleichsstand | 6 912 209 | 888 ms |
| Sechs gleichzeitige Aktenabrufe | Lesestände 2, 6, 8, 14, 21 und 36 zusammen | 34 228 052 | 1 887 ms |

Bei den sechs gleichzeitigen Anfragen wurden jeweils die letzte Folge, die Länge des Verzeichnisses und alle freigegebenen früheren Ausschnitte geprüft. Die letzte Zeile zeigt die Summe der Antwortgrössen und die gemeinsame verstrichene Zeit. Die Messungen beschreiben diesen lokalen Lauf.

Die Standardansicht lädt bis zu 48 zusammenhängende Stände mit zusammen etwa 6 MiB Eingabedaten. Die [Historie](../../apps/api/src/lib/fm/history.ts) liest weitere Stände in Gruppen. Die API prüft Lesestand und Berechtigungen für jede Version. Bei der ewigen Tabelle zählt pro Team, Saison, Wettbewerb und Phase jeweils die letzte belegte Zeile. Für einzelne Ansichten sind historische Ausschnitte auf 4 MiB begrenzt. Beim Erreichen dieser Grenze weist die Oberfläche auf die Auswahl einer früheren Folge hin. Das Archiv kann alle zulässigen Stände durchsuchen. Der Vergleich lädt den gewählten älteren Stand gezielt nach. Die Traumelf führt frühere Spieler, höchste belegte Noten und Vorlagen aus dem ganzen erlaubten Zeitraum zusammen. Im Test waren ein ausgeschiedener Spieler und die Note 9,9 ausschliesslich in Folge 1 enthalten.

Eine Rohdatei darf 512 MiB gross sein. Der Adapter weist mehr als 2,5 Milliarden gemeldete entpackte Bytes ab. Das ist keine Garantie gegen Speichermangel. Der Browser beschränkt das übertragene Paket auf 4 000 000 Byte, die API den gesamten Request auf 4 MiB. Je Paket sind höchstens 1 500 Spieler, 12 000 Statistikzeilen, 12 000 Historienzeilen, 1 000 Spiele, 1 200 Tabellenzeilen und 128 Vereine vorgesehen. Die Historie begrenzt der Adapter auf die neuesten 12 000 Zeilen. Grössere Bestände in kleinere Auswahlen aufteilen. Ein erster Versuch mit 60 unmittelbar aufeinanderfolgenden Importen samt Freigabe erreichte das reguläre Studio-Limit von 90 Schreibanfragen pro Minute. Es wurde für die Messung beibehalten.

## Ansichten aus dem Browserlauf

| Bereich | Desktop | Mobil |
|---|---|---|
| Redaktion | [Studio](ansichten/desktop-studio.png) | [Studio](ansichten/handy-studio.png) |
| Vereinsheft | [Cover](ansichten/desktop-heft.png) | [Cover](ansichten/handy-heft.png) |
| Spielerprofil | [Akte](ansichten/desktop-akte.png) | [Akte](ansichten/handy-akte.png) |
| Tippabgabe | [Scouts](ansichten/desktop-scouts.png) | [Scouts](ansichten/handy-scouts.png) |
| Aufstellung | [Traumelf](ansichten/desktop-traumelf.png) | [Traumelf](ansichten/handy-traumelf.png) |
| Turnier | [Pokalbaum](ansichten/desktop-pokal.png) | [Pokalbaum](ansichten/handy-pokal.png) |
| Beobachtungsliste | [Transfermarkt](ansichten/desktop-markt.png) | [Transfermarkt](ansichten/handy-markt.png) |
| Chronik | [Stationen](ansichten/desktop-stationen.png) | [Stationen](ansichten/handy-stationen.png) |
| Dunkles Design | [Nachtansicht](ansichten/desktop-nacht.png) | [Nachtansicht](ansichten/handy-nacht.png) |

## Testlauf und Reproduktion

Die lokale Umgebung verwendete Node 24.14.1 und pnpm 10.28.0. Die bestehende Demo lief bereits mit lokalem PostgreSQL, Redis und Objektspeicher. Vor dem Neustart wurden die lokale Datenbank, der Entwicklungsmodus und die deaktivierten externen Anbieter geprüft. Beim regulären Migrationslauf der lokalen Demo wurde auch die bereits im Projekt vorhandene, noch ausstehende Migration `20261227010000_transaction_locales` angewendet. Danach wurden die sechs FM-Migrationen für Grundmodell, Historie, Lesefortschritt, Mitgliedsplätze, Redaktion und Kaufzuordnung angewendet. Der laufende Web-Entwicklungsserver übernahm die Änderungen. API und Worker wurden über den vorhandenen lokalen Demo-Starter neu gestartet. Die Daten der Testhefte befinden sich in einer separaten Testumgebung.

Die Standardvoraussetzungen und die Konfiguration für eine neue Entwicklungsumgebung stehen in der [Projektanleitung](../../README.md). Der Arbeitsablauf für die lokale Installation und den Build war wie folgt.

```sh
pnpm db:migrate
pnpm --filter @aera/db exec prisma db pull
pnpm db:generate
pnpm --filter @aera/web exec node scripts/fm-runtime.mjs
pnpm lint
pnpm typecheck
pnpm build
git diff --check
```

Die Schema-Introspektion erfolgte nur gegen die eigens migrierte, getrennte Entwicklungsdatenbank. Beim normalen Start reichen Migration und Clientgenerierung. In dieser Installation wurde für den lokalen Start der vorhandene Starter mit `node "$HOME/.local/share/ovateo-demo/start.mjs"` aufgerufen. Der reguläre Start ohne diesen rechnergebundenen Starter ist `pnpm dev`. Für die Verifikation wurden `http://127.0.0.1:4000/v1/fm/index?status=1`, `http://127.0.0.1:3000/fm` und `http://fm.localhost:3000/` abgerufen. Sie lieferten HTTP 200. Studio, Mein Heft und Plattformverwaltung leiteten einen unangemeldeten Abruf mit HTTP 307 zur Anmeldung weiter.

### Tests

Vor den Tests müssen DATABASE_URL und REDIS_URL für die Browser-Tests auf **eigene lokale Testdienste** zeigen. TEST_DATABASE_URL bezeichnet den lokalen PostgreSQL-Zugang mit der Berechtigung, temporäre Testdatenbanken anzulegen. TEST_REDIS_URL ist der getrennte lokale Redis-Testdienst. Für die Browserläufe wurde ein lokal installierter Chromium-Browser über CHROMIUM_PATH gewählt. Die Prüfdienste liefen nicht an Produktionsadressen.

```sh
FM_DEMO=1 pnpm exec tsx packages/core/test/fm-demo.ts
pnpm --filter @aera/web exec tsx scripts/test-fm-reader.ts
pnpm --filter @aera/core test
pnpm --filter @aera/db test
pnpm --filter @aera/worker test --maxWorkers=2 --hookTimeout=145000 --testTimeout=90000
pnpm --filter @aera/worker test personal-data.test --hookTimeout=120000
pnpm --filter @aera/cron test
pnpm --filter @aera/web test
pnpm test:coverage
FM_MEASURE=1 pnpm --filter @aera/api test football-large.test
pnpm test:e2e football.spec.ts
pnpm --filter @aera/api test isolation.test --maxWorkers=1 --hookTimeout=170000 --testTimeout=390000
pnpm --filter @aera/api test --exclude '**/isolation.test.ts' --maxWorkers=4 --hookTimeout=160000 --testTimeout=110000
pnpm --filter @aera/api test football.test
pnpm --filter @aera/api test football.test forum-rounds.test
pnpm --filter @aera/api test football.test checkout.test --hookTimeout=145000 --testTimeout=90000 --maxWorkers=3
FM_MEASURE=1 pnpm --filter @aera/api test football-large.test --hookTimeout=120000 --silent=false
export FM_SCREENSHOTS="$PWD/docs/fm/ansichten"
pnpm --filter @aera/web exec playwright test -c playwright.football.config.ts
```

Der Paketgenerator ist in der Produktionsumgebung gesperrt. Für die FM-Browserprüfung startet Playwright Web auf 3178, API auf 4178, einen Worker, den nachgebildeten Zahlungsanbieter auf 4200 und die beiden Prüfattrappen auf 4310 und 4311. Der lokale S3-kompatible Objektspeicher für BUCKET_ENDPOINT muss den Test-Bucket aera-e2e mit den Zugangsdaten der Playwright-Konfiguration unterstützen. Der Test richtet dessen CORS-Regeln für die Testadresse ein. Playwright beendet die von ihm gestarteten Prozesse. Das Verzeichnis für die Screenshots ist optional. Der Browserlauf sendet weder Produktivpost noch Zahlungsaufträge. Ein lokaler Entwickler-Build und ein lokaler Test des produktionsoptimierten Web-Bundles stellen kein Deployment dar.

| Prüfbereich | Ergebnis |
|---|---|
| Core, Datenbank, Worker, Cron, Web | 159, 28, 211, 19 und 19 Tests bestanden |
| Worker nach Erweiterung des Datenschutztests | Alle drei Tests der Datei personal-data.test.ts bestanden, davon ein neuer FM-Test |
| API ohne Isolationsdatei | 653 bestanden, die separat aktivierbare Lastmessung ausgelassen |
| API-Isolation, eigener Prozess | Alle sechs Tests bestanden |
| FM-API nach Erweiterung des Testumfangs | Alle 27 Tests bestanden. Die FM-Tests sind auch in der API-Suite enthalten |
| Lastmessung und Adapter | Eigener Lasttest bestanden. Acht synthetische Adapterkonstellationen geprüft |
| Browser, aktueller Stand | Zwölf von zwölf Tests bestanden. Je sechs Szenarien auf Desktop Chrome und in der Pixel-7-Emulation. Die zusätzlichen Käufersitzungen verwenden die jeweilige Fenstergrösse |
| Codequalität | Lint, Typprüfung, Build und Prüfung der Änderungen auf Leerraumfehler bestanden |

Im sauberen Export des Branches bestand der lokale Lauf mit der GitHub-Konfiguration nach Installation mit festgeschriebener Paketliste. Die 1 095 Tests aus der gemeinsamen Abdeckungsprüfung enthalten die sechs Rollenprüfungen. Dazu kommen ein separat aktivierter Lasttest und zwölf Browserfälle mit der regulären Playwright-Konfiguration. Der isolierte FM-Browserlauf für die Bilder wiederholt dieselben zwölf Fälle.

Die Abdeckungsmessung umfasst die in [Vitest](../../vitest.coverage.config.ts) ausgewählte Zahlungs- und Zugriffslogik. Sie ergab 96,39 Prozent der Anweisungen, 99,03 Prozent der Funktionen und 98,83 Prozent der Zeilen. Für alle drei gelten mindestens 90 Prozent. Die Messwerte sind lokal erhoben.

Beim gleichzeitigen Ausführen der Browser- und Dienstprüfungen auf einem Rechner traten Zeitüberschreitungen auf. Ausserdem fehlten dem zuerst ausgewählten FFmpeg die Filter ass und zscale. Die Wiederholung mit vollständigem FFmpeg und getrennten Läufen bestand ohne Änderung der Grenzwerte. Der Rollentest ermittelt die Tabellen und Spalten des migrierten Schemas einmal je Prüfdurchlauf und liest alle betroffenen Datensätze nach jeder Operation erneut.

Beide Browserläufe prüfen zusätzlich den Erhalt der Kadersuche nach dem Zurückgehen, eine englische Heftansicht, die PNG-Downloads, den Zugriff eines anonymen zweiten Browsers auf eine schreibgeschützte Traumelf, Linkwiderruf und den privaten Kurzblick mit Suche, Speicherung, Export und Löschung. Die OBS-Seite empfing im zweiten Browser ein Testsignal. Nach Neuladen lieferte die Quelle kein zweites Ereignis. Nach Schlüsselwechsel wurde der alte Abruf abgewiesen. Der elfte API-Test prüft Rückdatierung, zwei Stände am selben Tag, Zeitplanung, Lesezeichen, Abwahl, neutralen Hinweis, wiederholten Worker und Rückzug.

Der [Datenschutztest](../../apps/worker/test/personal-data.test.ts) prüft einen echten JSON-Export im Test-Dateispeicher. Zwei Konten haben jeweils eine Vorschau, Lesestand und Abonnementthemen, Privatpaket, Meldung, Wahlberechtigung, Beitrag, Patenschaft und ein vorgemerktes Streamzitat. Im Export sind nur die eigenen Daten enthalten. Die Anonymisierung des einen Kontos entfernt seine sieben personenbezogenen Einträge und das zugehörige Zitat. Das zweite Konto und der Spielstand bleiben bestehen.

Der achte API-Test prüft im Managerspiel die verdeckte Abgabe, einen erlaubten Wechsel, die Ablehnung des nächsten Wechsels und den Kapitänsbonus. Das historische Team ist erst nach der Auswertung mit Zustimmung und Freigabe zu sehen. Der Test prüft auch den Widerruf.

Die erweiterten Browserläufe prüfen auch die Patenkarte als PNG, das Verzweigen von zwei Halbfinals in ein Finale, die Navigation durch 19 Pokalrunden, den persönlichen Budgetrahmen eines Transfervorschlags, den Wechsel zwischen zwei Übungsfragen und die Saisontabelle über zwei Spielzeiten. Auf beiden Bildschirmgrössen führen Tab und Enter aus dem Pokalbaum in den erwarteten Halbfinalbericht. Ein eigener Webtest überprüft die richtigen Lösungen für Torminute, Ligatore und das torreichste Spiel sowie die Auswahl nach Freigaben. Die 622 FM-Texte werden in allen sieben Sprachpaketen abgefragt.

Der zwölfte API-Test verbindet eine vorhandene Fragerunde mit einer Ausgabe, prüft die frühere und die spätere Ansicht, kauft eine Frage über die Testkasse und entfernt die Runde. Der dreizehnte belegt die Platzreservierung beim Beitritt, die Ablehnung eines fremden Kontos, eine wiederholte Abo-Bestätigung, Abbruch, Neubesetzung und genau einen Erstattungsauftrag nach verspäteter Aktivierung. Ein separater Test prüft die Bindung des Platzes beim Domainwechsel. Es gab keinen produktiven Anbieteraufruf.

### Zusätzliche Browserfälle

Eine reine Simulation ohne Trainer umfasst zwei Spielzeiten, die Vereine FC Flussstadt und SV Hafen sowie Eintracht Süd. Die Prüfung wechselt zwischen den Mannschaften, kontrolliert Torjäger, Titel und Platzierungen und springt aus der Spielwelt zur Tabelle der ersten Saison. Ein zweites Heft zeigt den Wechsel zwischen zwei Vereinen innerhalb einer Saison. Beide Stationslinks führen zum richtigen Datum, Spieler und Verein. In der Ligazeile von Nico stehen zunächst ein Tor und nach dem Wechsel neun Tore. Bei der anschliessenden leeren Saison wird keine frühere Tabelle als aktuell ausgegeben. Ein langer, ungetrennter Titel dient zur Kontrolle der Seitenbreite.

Für den Gastkauf legt ein Creator im vorhandenen Studio-Shop ein Dateiangebot mit Test-PDF an und verknüpft es mit der Zeitung von Folge 8. Ein Gast startet den Kauf aus dem Heft. Die erste Versuchszahlung wird abgewiesen. Der Artikel bleibt gesperrt. Nach dem zweiten Versuch zeigt die Kasse den Abschluss. Der Artikel und sein PDF-Link sind nach dem Schliessen und nach einem Neuladen am ursprünglichen Ort sichtbar.

Für die Mitgliedschaft ruft ein anderer Gast die geschützte Akte von Nico in Folge 8 auf, meldet sich über den Link aus dem lokalen Postfach an und kehrt zur Akte zurück. Vor der Zahlung bleibt das Profil gesperrt. Nach dem monatlichen Beitritt über die Testkasse wird es auf derselben Adresse sichtbar und bleibt es nach dem Neuladen. Für beide Fälle prüft der Test die Zielparameter des Kassenaufrufs. Die Tests verwenden die vorhandene [Stripe-Nachbildung](../../apps/web/e2e/fake-stripe.mjs). Ein Wechsel in eine reale Bank-App wurde nicht geprüft.

Der Ordnerlauf verwendet den privaten Browserspeicher mit nachgebildeter Ordnerauswahl und kontrollierter Zeit. Er prüft unvollständige Dateien, nachträgliches Wachstum, Doppelimporte und das Beenden der Überwachung. Eine echte Berechtigungsabfrage des Betriebssystems ist damit nicht abgedeckt. Die FM-Subdomain und eine in der Testumgebung eingetragene eigene Domain öffnen dieselbe Folge und respektieren deren Rückzug.

In der Redaktion wurden Ausgabe-Cover, Video-Vorschaubild, Zeitungsentwurf und genehmigtes Zitat geprüft. Für die Traumelf kontrolliert ein Pixeltest, dass ein lokales Bild im privaten Entwurf sichtbar ist und in den beiden neutralen PNG-Dateien mit 1 080 × 1 350 und 1 080 × 1 920 Pixeln fehlt. Die Browserläufe prüfen zusätzlich die dunkle Ansicht, reduzierte Bewegung und die Tastaturbedienung ausgewählter Elemente.

### Korrekturen, Verkauf und Abmeldung

- Die geplante Ersetzung prüft Freigaben erneut. Fehlende und doppelte Ortszeiten, zwischenzeitlicher Rechtewechsel, Korrektur der Managerpunkte, unveränderte Quizwertung und eine ausbleibende zweite Einblendung sind mit Tests belegt.
- Bei zwei Heften mit demselben Produkt und derselben Stufe zählt die Auswertung jede Zahlung nur im Ausgangsheft. Der Test umfasst einen Kauf, einen Beitritt, eine Verlängerung und eine doppelt gemeldete Teilrückzahlung. Der Bericht zeigt für dieselbe Person eine Konversion, zwei Verkäufe und drei Zahlungen. Aus 900 Rappen brutto, 90 Rappen Gebühren und 300 Rappen zurückgebuchtem Brutto verbleiben laut Testkontobuch 540 Rappen netto für den Einzelkauf.
- Die API-Tests prüfen den Abruf eines dauerhaft gekauften Artikels nach Löschung des Creators, die gesperrte alte Adresse und den Rechteentzug nach Erstattung. Zeitlich begrenzte Ansprüche fliessen in die Löschfrist ein.
- Die Browserquelle wurde über die Anwendung und die API geprüft. Die Tests decken ausgewählte Szenen, Pause, Überspringen, erneuten Abruf und nachträglich entzogene Zitatfreigaben ab. Der Push-Test verwendet die lokale Versandwarteschlange und prüft vor der Zustellung Berechtigungen und Einwilligung.

## Verbleibende Arbeiten

Die [Checkliste](CHECKLISTE.md) unterscheidet die nachgewiesenen Funktionen von offenen Prüfungen.

- Für die Buildmatrix fehlen Originaldateien und Spielansichten. Offen sind insbesondere übernommene Karrieren, stabile Spielerkennungen, tatsächlicher Speicherverbrauch des lokalen Lesers und Langzeitvergleiche. Der verwendete Adapter liefert Transferangebote. Abgeschlossene Wechsel und Ablösen werden redaktionell belegt.
- Für die Abnahme ausserhalb der lokalen Umgebung bleiben native OBS- oder Streamlabs-Clients, Betriebssystem-Ordnerdialoge, physische Mobilgeräte, Screenreader und reale Push-Zustellung zu prüfen. Die Browserläufe verwenden Chromium.
- Öffentliche DNS- und TLS-Konfiguration, reale Zahlungsflüsse und Auszahlungen sowie externe Mitgliedschaftsnachweise wurden nicht verändert oder live ausgelöst. Externe Ansprüche gelten im Modul nur, wenn Ovateo sie bereits bestätigt hat.
