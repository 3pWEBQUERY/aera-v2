# Ovateo für iPhone und iPad

Die Mitglieder-App läuft ab iOS 17 auf Deutsch. Sie stellt Daten der Ovateo-API in SwiftUI und UIKit dar. Die App-ID lautet `com.ovateo.members`. Das Projekt richtet sich an `https://ovateo.com`. Auch die Entwicklungsversion arbeitet mit diesem System.

## Ovateo Social

Creator öffnen **Profil → Ovateo Social**. Dort wählen sie Galerie, Feed oder Club, passen die Startseite oder eine Unterseite an und prüfen die Vorschau für Gäste, Follower und Mitgliedsstufen. Erst die Veröffentlichung übernimmt den Entwurf auf der Website und in der App. Frühere Versionen und die Rückkehr zum klassischen Profil sind im Editor erreichbar.

Mit **Profil → Beitrag erstellen** lassen sich Texte, Bilder mit Alternativtext, Audio, Videos und Umfragen speichern, planen oder veröffentlichen. Die Zielgruppe wird am Beitrag festgelegt. Die Pinnwand verwendet die Lese-, Schreib- und Moderationsrechte des gewählten Forums. Die Einrichtung von Foren, Angeboten und Sponsoring erfolgt im Webstudio.

Geteilte Adressen wie `https://ovateo.com/c/handle/atelier?ansicht=feed` öffnen den freigegebenen Bereich. Bei einem Aufruf als Gast sind öffentliche Inhalte lesbar. Persönliche Aktionen erfordern eine Anmeldung. Nach dem Anmelden öffnet die App das Ziel erneut. Die App lädt die für das jeweilige Konto freigegebenen Daten vom Server.

Die Testklassen `SocialProfileTests`, `SocialEditorTests`, `SocialClubTests` und `SocialComposerTests` prüfen Darstellung, Navigation, Zugangsregeln, Entwürfe und Veröffentlichung mit lokalen Testdaten. Die Aufnahmen der Galerie für Gäste und Mitglieder liegen als Anhänge im Xcode-Testbericht.

## Start und Tests

Öffne `Ovateo.xcodeproj` in Xcode, wähle das Schema **Ovateo** und starte die App mit ⌘R. Swift Package Manager lädt Stripe PaymentSheet und WebRTC in den festgelegten Versionen. Die Projektdefinition liegt in `project.yml`. Erzeuge das Projekt nach Änderungen an Dateien oder Einstellungen mit `xcodegen generate` im Ordner `apps/ios` neu.

Mit ⌘U laufen die Tests. Sie verwenden isolierte Testdaten und erzeugen keine Buchungen, Zahlungen oder Nachrichten auf Ovateo. Die Bildschirmaufnahmen der Ansichten sind im Testbericht unter `RenderingTests` verfügbar. Die Tests für die Sitzungsverwaltung und das Postfach verwenden temporäre Sitzungen und neu erzeugte Schlüssel.

## Vereinsheft

Über **Profil → Mein Heft → Vereinshefte entdecken** findest du ein Heft per Titel oder Creator. Tippe auf die Ausgabennummer, um eine frühere Folge zu lesen. Mit den Pfeilen blätterst du weiter. Das Ergebnis unter dem Titelbild öffnet den Spielbericht. Je nach Freigabe findest du auch Spielplan, Tabelle, Kader, die Vereinszeitung und das PDF.

- Unter **… → Lesestand und Hinweise** speicherst du den Lesestand, Favoriten und Mitteilungen für dein Konto. Spätere Folgen bleiben ausgeblendet, bis du den Lesestand erhöhst. Zurückblättern allein ändert ihn nicht.
- Unter **Meine Elf** wählst du die Formation und den Kapitän. Tippe auf ein Trikot, um einen Spieler einzuwechseln oder zwei Positionen zu tauschen. **Elf privat speichern** legt die Aufstellung im Konto ab. Du findest sie unter **Meine Beiträge** und im Verlauf der Ausgabe.
- Quizfragen und Abstimmungen erscheinen im Magazin, sobald der Verein sie freigibt. Prüfe vor der Bestätigung deine Auswahl. Pro Runde zählt eine Antwort. Bei geheimen Abstimmungen siehst du die Stimmen erst nach Veröffentlichung des Ergebnisses.

### Sammelalben

Tippe im Kader oder im Spielbericht auf einen Spieler, um seine Sammelkarte zu öffnen. Im vollständigen Album kannst du Spieler suchen, Karten umdrehen und zwischen **Alle**, **Im Album** und **Noch offen** wechseln.

Die Auswahl liegt bei deinem Ovateo-Konto. Sie gilt für dasselbe Heft, denselben Verein und dieselbe Saison in der App und im Web. Der Abgleich erfolgt beim Öffnen, bei der Rückkehr zur App und während der Nutzung. Ziehe das Album nach unten, wenn du es sofort aktualisieren möchtest. Lokale Karten aus früheren Webversionen kannst du im jeweiligen Browser über **Ins Konto übernehmen** ergänzen.

## Marken-Marktplatz

Öffne in „Entdecken“ die Aktentasche oder im Profil den „Marken-Marktplatz“. Ein Punkt am Tab weist auf neue Bewerbungen, Antworten oder Entscheidungen hin. Unter „Meine Kooperationen“ zeigt die App den Arbeitsbereich der Marke und für Creator zusätzlich die eigenen Bewerbungen. Berechtigte Konten können Meldungen im Bereich „Prüfung“ bearbeiten.

- **Marken** speichern Kampagnen zunächst als privaten Entwurf. Nach der Freigabe sind die Konditionen fest. Die Auswahl eines Pakets reserviert Budget. Der separate Checkout prüft das Angebot erneut. Kehre nach der Zahlung zur Bewerbung zurück, aktualisiere die Liste und ordne den passenden bezahlten Auftrag zu. Für die Zuordnung müssen Paket, Konditionen, Währung und Betrag übereinstimmen.
- **Creator** verwalten unter „Mein Media-Kit“ die Sichtbarkeit, Pakete, Buchungsfragen und Preise. Zum Bewerben muss ein passendes Paket öffentlich buchbar sein. Nach der Vorauswahl sind private Rückfragen möglich. Bezahlte Aufträge können angenommen, mit einer Nachricht oder einem Link geliefert oder mit Erstattung abgelehnt werden. „Werbung kennzeichnen“ ordnet einem veröffentlichten Beitrag eine Marke zu.
- **Budgetplan** vergleicht bis zu acht Pakete. Preise werden je Währung summiert. Die Auswahl bleibt im Arbeitsspeicher bis zum Kontowechsel, zur Abmeldung oder zum Prozessende. Geteilte Links enthalten nur öffentliche Paket-IDs und Währungen. Beim Öffnen werden Preise und Verfügbarkeit neu geladen. Über „Ovateo-Link öffnen“ im Profil lassen sich auch Links zu Kampagnen und Media-Kits aus dem Sponsoring-Portal einfügen.

Die Tests in `MarketTests` verwenden isolierte Antworten des Testtransports. `MarketRenderingTests` legt Ansichten im hellen und dunklen Modus sowie mit grosser Schrift als Anhänge im Testbericht ab. Prüfe vor der Verteilung mit zwei dafür vorgesehenen Konten die Zahlung, Zuordnung, Lieferung und Erstattung im Testmodus.

Nach der Annahme eines bezahlten, zugeordneten Auftrags schlägt der Creator in der Bewerbung eine veröffentlichte Folge vor. Die Marke kann sie öffnen, prüfen und freigeben. Beide sehen die Gesamtzahlen zur Folge und können die Nennung jederzeit beenden. Über **Ovateo-Folgenbericht.pdf** kannst du den Bericht direkt in der App öffnen und teilen.

## Anmeldung und Daten

- Apple und Passkeys verwenden `ASAuthorizationController`. Google öffnet den von iOS verwalteten Anmeldedialog über `ASWebAuthenticationSession`. Die Rückgabe ist an den jeweiligen Anmeldeversuch gebunden. Die App übernimmt daraus keine fremden Weiterleitungsziele.
- Die E-Mail-Anmeldung unterstützt Universal Links und das Einfügen eines selbst angeforderten Links. Den Spam-Schutz implementiert `Core/SignIn.swift` mit CryptoKit nach dem Protokoll aus `packages/core/src/proof.ts`.
- Die App lädt das eigene Konto über `/v1/me`. Bei aktiviertem zweiten Faktor folgt die Bestätigung vor der Freigabe. Sitzung und CSRF-Wert liegen gerätegebunden im Schlüsselbund. Anfragen mit Sitzungsdaten bleiben auf der Hauptdomain und folgen keinen Weiterleitungen.
- Nach dem Wechsel von einer älteren Version ist eine erneute Anmeldung nötig. Bereits gemerkte Beiträge bleiben im Konto. Für den Offlinezugriff müssen sie erneut gespeichert werden. Der Offline-Speicher verwendet strukturierte Beitragsdaten und Bilder mit iOS-Dateischutz.
- Nach der Anmeldung bereitet die App das Postfach im Hintergrund vor. Sie verwendet zuerst den vorhandenen lokalen oder synchronisierten Nachrichtenschlüssel im iCloud-Schlüsselbund. Die Sitzung und die bestätigten Empfänger bleiben gerätegebunden.
- Für ein neues Konto registriert die App den ersten Schlüssel automatisch. Hat der Browser bereits einen Schlüssel angelegt, den das iPhone nicht kennt, prüft die App über `GET /v1/inbox/setup`, ob das Postfach noch unbenutzt ist. Nur dann darf sie den Schlüssel einmalig automatisch ersetzen. `PUT /v1/inbox/setup` prüft den bisherigen Schlüssel und die Voraussetzungen erneut unter einer Datenbanksperre. Ein inzwischen angelegtes Gespräch verhindert den Wechsel.
- Bei bestehenden Chats ohne passenden Schlüssel kann ein verbundenes Gerät den Zugriff freigeben. Öffne dafür im bisherigen Browser oder auf dem bisherigen Gerät das Postfach und bestätige nur übereinstimmende Prüfcodes. Die signierte, verschlüsselte Übertragung verfällt nach drei Minuten. Eine vorhandene passwortgeschützte `.ovkey`-Sicherung bleibt als Wiederherstellungsoption verfügbar.

## Integration und Betrieb

- Die Freigaben für Universal Links und Passkeys liegen unter `https://ovateo.com/.well-known/apple-app-site-association`. Für die Signierung ist das Entwicklungsteam CY2659G6Q3 eingestellt.
- Debug nutzt die APNs-Sandbox. Der Release-Build benötigt ein Produktionsprofil. Der Server verwendet `APNS_ENABLED=1`, der Worker `APNS_TEAM_ID`, `APNS_SANDBOX_KEY_ID`, `APNS_PRODUCTION_KEY_ID` und `APNS_KEY_DIR`. Die beiden privaten Schlüssel liegen ausschliesslich auf dem Server.
- Audio und Video verwenden AVKit. Anrufe nutzen WebRTC. Kamera und Mikrofon werden beim Beitritt angefragt. Verweise auf externe Angebote können auf Wunsch des Mitglieds die zuständige iOS-App öffnen.
- Neue Zahlungsarten für einen Kauf werden im Standardbrowser über Stripe Checkout erfasst. Der Rücksprung und die Rückkehr zur App lösen eine Statusabfrage aus. Erst die API bestätigt Zahlung und Zugang nach dem Stripe-Webhook. Zum separaten Hinterlegen einer Zahlungsart verwendet die App Stripe PaymentSheet mit einem SetupIntent. Die aktuelle Konfiguration verwendet den Stripe-Testmodus. Vor einer Verteilung müssen der Vertriebsweg für digitale Inhalte, der Zahlungsmodus und echte Geräteabläufe geprüft werden.
- Die vier Rechtstexte werden für die Anzeige mit SwiftUI aus den veröffentlichten deutschen Texten erzeugt. Bei Änderungen der Texte, Betreiberdaten oder des öffentlichen Stripe-Schlüssels im Repository-Stamm `pnpm exec tsx apps/ios/Scripts/member-resources.ts /pfad/zur/konfiguration.json` ausführen. Die Eingabe enthält nur die öffentlichen Felder `operator` für die rechtlichen Angaben und `key` für den veröffentlichbaren Stripe-Schlüssel. Anschliessend die App neu bauen.

## Prüfung mit einem Mitgliedskonto

Vor der Verteilung die tatsächliche Anmeldung, zweiten Faktor, Push-Zustellung und Navigation nach dem Antippen einer Mitteilung prüfen. Mit dafür vorgesehenen Konten zusätzlich Mitgliedschaften, Zugriff auf gesperrte Inhalte, Downloads, Schlüsselimport, Gruppenchat, Anrufe und den vollständigen Bezahlvorgang im Testmodus durchspielen. Die automatisierten Tests decken diese externen Dienste nur über ihre Schnittstellen ab.

## Navigation und Beiträge

Die Tab-Leiste enthält Übersicht, Entdecken, Bibliothek, Postfach und Mitteilungen. Der Avatar oben rechts öffnet das Profil aus allen fünf Bereichen. Ohne Foto zeigt die App Initialen. Beitragstitel und Bedienelemente behalten einen seitlichen Abstand. Inhaltsbilder nutzen die volle verfügbare Breite im ursprünglichen Seitenverhältnis. Avatar und Titelbild eines Creators verwenden weiterhin den festgelegten Bildausschnitt.

Creator-Profile und Link-Seiten verwenden lokale Vektorlogos ohne zusätzliche Hintergrundfläche. Die Dateien entstehen aus den Pfaden der Webversion in `apps/web/components/social-icons.tsx` (Simple Icons, CC0). Nach Änderungen an den Marken im Repository-Stamm `node apps/ios/Scripts/channel-logos.mjs` ausführen. Bei neuen Netzwerken auch den VoiceOver-Namen in `CreatorChannels.swift` ergänzen.

Gesperrte Beiträge zeigen nur die von der API freigegebene Vorschau. Die App liest das erste Bild aus `locked.blurred_images` oder das freigegebene Cover und lädt dafür ausschliesslich die Variante `/blur`. Fehlt beides, bleibt die Bildfläche ausgeblendet. Die Freischaltung verwendet den Preis aus `locked.cheapest_offer`. Ein Angebot öffnet zunächst die Details oder die Bestellprüfung.

Der Kommentarbereich öffnet sich direkt über das Sprechblasensymbol. Das Eingabefeld richtet sich nach den Schreibrechten des Mitglieds. Bis zu vier ausgewählte Fotos werden erst beim Senden hochgeladen. Für Antworten übermittelt die App die ID des ausgewählten Kommentars. Der Server ordnet die Antwort dem Gespräch zu und gibt den Namen der angesprochenen Person zurück.

Ein Push mit dem Ziel `/mitteilungen` öffnet den gleichnamigen Tab. Links auf Beiträge und gebuchte Calls führen direkt zum jeweiligen Inhalt. Der Abschluss der iOS-Mitteilungsaktion erfolgt auf dem Hauptthread. Beim Gerätetest die Zustellung im Vordergrund sowie das Öffnen über ein Banner aus dem Hintergrund getrennt prüfen. Ein erfolgreicher Versand bei APNs allein bestätigt die Zustellung am iPhone noch nicht.

Bei Calls verwendet die App dieselben TURN-Server wie die Webanwendung, sofern der Raum sie bereitstellt. Bei einer Unterbrechung lässt sich der Raum erneut betreten. Der Zugriff auf Kamera und Mikrofon beginnt frühestens beim Beitritt. Für einen vollständigen Test des Live-Dienstes ist ein offener Termin mit einer zweiten Testperson erforderlich.

## Live-Regie auf dem iPhone

Creator finden die Regie unter **Profil → Live-Regie**. Die Folgen werden im Web-Studio vorbereitet und veröffentlicht. Unter «OBS und Streamlabs» lassen sich Sprache und Design für eine eigene Browserquelle mit 960 × 420 Pixeln wählen. Die geteilte Adresse enthält keine Sitzung und keinen API-Schlüssel.

Der Start und das endgültige Ende benötigen eine Bestätigung. Eine laufende Folge lässt sich direkt einblenden, ebenso ihre Abstimmung und das Community-Ziel. Die Regie aktualisiert die Zahlen im Vordergrund alle fünf Sekunden. Nach einer Änderung an einem anderen Gerät wird ein veralteter Befehl verworfen. Durch Ziehen nach unten lässt sich der Stand erneut abrufen. [Anleitung für OBS](../../docs/erweiterungen.md#community-in-obs-und-streamlabs)

## Serien auf Creator-Profilen

Der Reiter **Serien** erscheint, wenn der Creator mindestens eine Folge veröffentlicht hat. Öffne eine Folge über das Profil oder einen Link wie `https://ovateo.com/c/lina/serie/<id>`. Die App prüft die ID und fragt die Folge für genau diesen Creator ab. Über das Teilen-Symbol erhältst du den Link zur Folge.

Während eine Folge live ist, aktualisiert die geöffnete Ansicht die Daten alle sechs Sekunden. Du kannst an Abstimmungen teilnehmen und deine Auswahl ändern, solange die Abstimmung offen ist. Ändert sich die Folge während der Stimmabgabe, lädt die App den neuen Stand und wartet auf deine Entscheidung. Nach einem Verbindungsfehler kannst du erst wieder abstimmen, wenn die Daten aktuell sind.

Du kannst Schritte abhaken, bei Rezepten die Portionszahl ändern und in unterstützten Aufzeichnungen zu einer Zeitmarke springen. Bei einem verknüpften Angebot lädt die App die aktuellen Angaben aus dem Creator-Profil.

## Fan-Pass und Einkaufsliste

1. Öffne eine Folge und hake erledigte Schritte ab. Bei einem Rezept wählst du zuerst die Portionszahl. Du kannst auch einen Termin und eine private Notiz ergänzen.
2. Tippe auf **Im Fan-Pass speichern**. Damit übernimmst du den Stand für dein Konto auf iOS und im Web. Speichere nach jeder Änderung erneut.
3. Öffne **Bibliothek → Fan-Pass → Einkaufsliste**. Die Liste erscheint, sobald es in einem gespeicherten Rezept offene Zutaten gibt. Steht bei einem Rezept **Anleitung geändert**, prüfe die Schritte und speichere die neue Fassung, bevor du damit einkaufst.
4. Wähle die Rezepte für deinen Einkauf. Aus 180 g Reis und 120 g Reis werden 300 g Reis. Angaben in anderen Einheiten bleiben getrennt. Wenn sich die Rezeptauswahl ändert, musst du die betroffenen Zutaten im Korb erneut prüfen.
5. Hake ab, was du schon im Korb hast. **Offene Zutaten teilen** übergibt nur die restlichen Zutaten und Mengen an die ausgewählte App. Notizen und Termine bleiben privat. Die Häkchen im Korb gelten bis zum Schliessen der Liste und ändern den gespeicherten Rezeptfortschritt nicht.

## Kontoeinstellungen und Geräteprüfung

Die Kontoseiten laden die gleichen Ressourcen wie die Webanwendung. Das Profil liest die aktuellen Angaben aus `/v1/me`. Beim Speichern werden ausschliesslich geänderte Felder gesendet. Die zurückgegebene Kontoversion aktualisiert Anzeige und Farbschema. Die Sprache betrifft das Konto und verfügbare Creator-Übersetzungen. Bildausschnitte verwenden die prozentuale Position und den Zoom der Webanwendung.

Die Detailansichten für Benachrichtigungen, Sicherheit, Geräte, Zahlungsarten und Datenschutz verwenden die jeweiligen Mitglieder-Endpunkte. Welche Benachrichtigungen für einen Creator verfügbar sind, liefert der Server. Die Push-Erlaubnis des Geräts bleibt unabhängig davon. Zahlungsarten hängen von der gewählten Währung ab. Für Rücksprünge aus dem Zahlungsdialog ist das eigene Schema in `Config/Info.plist` registriert.

Für einen ausdrücklich gewünschten Gerätetest ist das separate Xcode-Schema **OvateoDeviceChecks** vorgesehen. Es benötigt eine laufende Mitgliedssitzung auf dem gewählten iPhone. Es öffnet die Bereiche der App, ändert Vorschauen und verwirft sie. Es speichert keine Profileingaben und startet weder eine Zahlung noch einen Versand. Der Test darf bei fehlender Anmeldung übersprungen werden. Bei der Auswertung auf übersprungene Tests achten. Geräte-Testberichte können sichtbare Kontodaten enthalten und bleiben lokal.

Für `testFirstContactWithoutSetup` setzt du beim Aufruf von `xcodebuild` die Umgebungsvariable `TEST_RUNNER_OVATEO_CONTACT_CREATOR` auf den eindeutigen Anzeigenamen eines erreichbaren Creators. Das angemeldete Mitglied muss diesem Creator schreiben dürfen und darf noch keinen Chat mit ihm haben. Der Test öffnet die Nachrichtenansicht und prüft, ob die Sendetaste bei leerem Text deaktiviert ist. Das Postfach wird wie bei jedem App-Start automatisch vorbereitet.

Im normalen Schema **Ovateo** verwenden die Tests isolierte Konten im Speicher. Dazu gehören auch der Fehlerfall beim Speichern und der Fall, dass die Leseliste oder die Liste der Creator einzeln nicht geladen werden kann.
