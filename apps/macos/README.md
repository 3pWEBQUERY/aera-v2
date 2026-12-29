# Ovateo für macOS

Die App läuft ab macOS 14 auf Apple Silicon und Intel. SwiftUI stellt die Oberfläche dar. Für Fenster, Drag-and-drop im Finder, Bildverarbeitung, Dateidialoge und Videoflächen nutzt die App macOS-Frameworks. Sie kommuniziert direkt mit der Ovateo-API über HTTPS. Die App braucht für aktuelle Inhalte eine Verbindung zu ovateo.com.

## Installation

Öffne [Ovateo.dmg](dist/Ovateo.dmg), ziehe Ovateo in den Ordner **Programme**, wirf das Volume aus und starte die App aus **Programme**. Bei einer Aktualisierung zuerst die laufende App beenden. Die App läuft in der App Sandbox. Für die öffentliche Ausgabe werden Developer ID, Hardened Runtime und ein Notarisierungsticket geprüft. Die lokale Entwicklungsausgabe aus dem Paketierungsskript verwendet standardmässig eine Ad-hoc-Signatur.

Wähle **Anmelden**. Apple und Google öffnen den Authentifizierungsdialog von macOS. Du kannst auch einen Passkey verwenden oder deine E-Mail-Adresse eingeben. Das Menü neben **Anmelden** bietet zusätzlich die Registrierung an. Die App hat ihre eigene Sitzung. Das Sitzungstoken und die lokale Postfachidentität liegen im Schlüsselbund. Bei einer bisherigen Anmeldung im Browser oder auf dem iPhone kann eine Bestätigung auf dem bisherigen Gerät erforderlich sein.

## Web-Funktionen in Build 17

- Auf der **Link-Seite** kannst du Einträge suchen, nach Angeboten oder Beiträgen filtern und Links für später merken. Link-Seiten und Studio-Vorschau verwenden dieselbe native Ansicht. Die Vorschau für Mobilgeräte und Desktop zeigt auch die Sicht von Followern und Mitgliedern. Sie versendet keine Anfragen und startet keine Käufe.
- Im Editor bleiben unvollständige Eingaben beim Neustart in derselben Sitzung erhalten. Nach der Wiederherstellung prüfst du die Eingaben und wählst **Speichern** oder **Verwerfen**. Bei zwischenzeitlichen Änderungen online fragt die App vor dem Ersetzen nach. Die lokale Kopie wird bei der Abmeldung entfernt.
- Über das Kalenderfeld wählst du einen Tag und eine Uhrzeit in deiner Zeitzone. Wenn die Zeit inzwischen vergeben wurde, lädt die App die freien Termine neu und behält deine Eingaben.
- **Sponsoring** unterstützt Briefings und Kampagnen im Format `.ovateobrief`. Öffne die Datei im Finder oder ziehe sie in den Importbereich. Kontrolliere die Vorschau, bevor du sie übernimmst. Kampagnen werden als neue Kopien übernommen. Dateien enthalten unverschlüsselten Text und sollten vertraulich behandelt werden. Die Weboberfläche benötigt für den Dateiaustausch die [aktualisierte Komponente](../web/components/ecosystem/desktop-transfer.tsx).
- Einladungen behalten beim Wechsel zum Creator-Profil das Angebot. Bei laufender Auszahlungsprüfung lässt sich der Stripe-Dialog erneut aufrufen. Die Live-Anzeige aktualisiert Ranglisten nach kurzen Netzwerkunterbrechungen.
- Der [Bericht über die 160 Seitenmuster](Unterseiten.md) nennt die zugehörigen SwiftUI-Einstiege, vorhandenen Tests und Unterschiede zum Browser.

## Web-Funktionen in Build 16

- Die [Übersicht der Unterseiten](Unterseiten.md) verknüpft alle 160 Web-Seitenmuster mit den SwiftUI-Ansichten, den geprüften Funktionen und den bekannten Unterschieden. Der [Webvergleich](Webvergleich.md) zeigt die zugehörigen Swift-Typen.
- Im **Studio** öffnen Aktivitäten und Aufgaben die passenden Details. Bei den Einnahmen kannst du nach Zeitraum und Zahlungsart filtern. Kommentare lassen sich filtern, beantworten und moderieren. Der Sprachwechsel im Übersetzungseditor wartet, bis Änderungen gespeichert sind.
- Im Editor für **Link-Seiten** wechselst du zwischen **Inhalt**, **Aussehen**, **Teilen**, **Anfragen** und **Auswertung**. Der Verlauf umfasst bis zu 50 Schritte pro Seite. QR-Codes kannst du als PNG oder SVG exportieren. Unvollständige Eingaben bleiben nur im laufenden Editor erhalten. Sichere Änderungen vor dem Schliessen.
- Im **Profil** öffnet **Creator-Seite** die Einrichtung oder die Teamauswahl. Das Vereinsheft enthält eine Karte mit Spielorten und verknüpften Spielberichten. Im Forum führen Links auch zu einzelnen Antwortzweigen.
- Ein privater Entwurf aus dem Sponsoring-Portal lässt sich in der App über eine Textdatei oder die Zwischenablage prüfen und nach Bestätigung übernehmen. Die App liest keine Browser-Cookies.

## Web-Funktionen in Build 15

- In der Website-Vorschau lassen sich Stufen, Reihenfolge, Zusatzangebote und Slider wie auf der veröffentlichten Seite prüfen. Kaufaktionen bleiben in der Vorschau gesperrt. Ohne eigene Platzierung erscheinen soziale Profile im ersten sichtbaren Titelbereich der Startseite.
- An der Kasse kannst du die verfügbaren Währungen und Intervalle auswählen. Bei einem Wechsel werden aktuelle Preise erneut abgefragt. Der Zahlungsstatus kommt vom Server.
- Studio und Administration berücksichtigen die in der aktuellen Sitzung bestätigte Anmeldung, den Arbeitsbereich und die kombinierten Teamrollen. Wechselt ein Zugang, werden offene Bearbeitungsformulare neu bewertet.
- In der Anrufvorschau kannst du Kamera und Mikrofon auswählen. Die erste Umstellung vom Standardmikrofon auf ein bestimmtes Gerät während eines Gesprächs erfordert einen bestätigten Wiedereintritt. Eine laufende Bildschirmfreigabe endet dabei. Der Mac behält sein Standardgerät.

## Web-Funktionen in Build 14

Der [Webvergleich](Webvergleich.md) verknüpft alle 160 Seitenmuster mit den zugehörigen Swift-Ansichten. Der Befehl `node Scripts/Webvergleich.mts --check` prüft auch, ob die im Mac-Test verwendeten Seiten noch zum Webprojekt passen.

- **Studio → Website-Editor** öffnet den gespeicherten Entwurf, die veröffentlichte Website oder eine bearbeitbare Kopie des klassischen Profils. Wähle eine Vorlage, lege Seiten an und verschiebe Abschnitte per Drag-and-drop. **Design**, **Links** und **Inhalte** steuern Schriften, Farben, Navigation, Fusszeile und Beitragsdarstellung. Die Vorschau bietet verschiedene Zugriffsrollen.
- Mit **⌘S** speicherst du den Entwurf. Beim Wechsel zwischen Werkzeugen bleibt er in diesem Fenster geöffnet. Speichere ihn vor dem Abmelden oder Beenden der App. **Veröffentlichen** ändert die öffentliche Seite nach Bestätigung. Frühere Versionen lassen sich zuerst als Entwurf laden.
- **Studio → Angebote** bündelt Mitgliedschaften, Produkte, Kurse, Pakete, Zeitpässe, Trinkgeld und Kündigungsrabatte. **Mitglieder importieren** führt durch Auswahl der CSV-Datei, Stufenzuordnung und Einladungen. **Folgen** unterstützt die Regie und den Live-Shop.
- **Über Ovateo** im Menü unten links öffnet die Startseite mit Beispielen und Tarifrechner. Unter **Inhalt melden** kannst du eine öffentliche Adresse prüfen und den Grund der Meldung angeben.
- Warenkörbe werden je Creator getrennt. Im Beitragsarchiv kannst du unter anderem nach Zugriff, Jahr und Wiedergabefortschritt filtern. Die Account-Einstellungen enthalten auch den Umzug des Authenticators und Benachrichtigungseinstellungen je Creator.
- **Team wechseln** zeigt deine Einladungen und Rollen je Creator. Du kannst Einladungen ablehnen und Teams verlassen. Beim Austritt aus dem aktiven Team gelangst du zurück zu deiner eigenen Übersicht.
- Auf einer bevorstehenden Aktionsseite kannst du dich mit deinem Konto oder als Gast mit E-Mail-Bestätigung auf die Warteliste setzen lassen. Wenn du bereits mit deinem Konto eingetragen bist, kannst du dich dort wieder austragen.

Der [Website-Katalog](Config/Website.json) stammt aus den gemeinsam genutzten TypeScript-Definitionen. Aus dem Verzeichnis `apps/macos` aktualisiert `../../node_modules/.bin/tsx Scripts/Website.mts` den Katalog. Mit `--check` prüft der Release-Prozess den Stand. Nach dem XCTest-Lauf validiert `../../node_modules/.bin/tsx Scripts/Website.mts "$HOME/Library/Containers/com.ovateo.mac/Data/tmp/ovateo-websites.json"` die von Swift erzeugten Beispieldokumente mit dem Web-Schema. Die Debug-App verwendet einen separaten Schlüsselbunddienst. Die Tests erstellen für jeden Lauf einen eigenen Dienst.

## Persönliches Profil und Creator-Studio in Build 13

- Klicke unten in der Seitenleiste auf deinen Namen. **Profil bearbeiten** öffnet Foto, persönliche Angaben und Region. Die Kacheln unter **Konto** zeigen unter anderem die aktiven Sitzungen und die Anmeldesicherheit. Über **Bereiche** wechselst du direkt zwischen den Unterseiten. Die Freigabe für Creator-Statistiken findest du unter **Datenschutz & Kontolöschung**.
- Im **Creator-Studio** öffnest du die Werkzeuggruppen neben der Hauptnavigation oder suchst direkt nach einem Werkzeug. Die Leiste lässt sich über das Symbol in der Titelleiste ausblenden. In schmalen Fenstern öffnet dieses Symbol die Werkzeuge als Einblendmenü. Teammitglieder sehen die für ihre Rolle verfügbaren Bereiche.
- Unter **Seite bearbeiten** kannst du den Namen, die Biografie und die Überschriften direkt anklicken. Ziehe einen Abschnitt am Griff auf eine andere Überschrift oder verschiebe ihn mit den Pfeilen. Der Kopfbereich bleibt oben. **Rückgängig** holt den zuletzt entfernten Abschnitt zurück. Bearbeite Bilder, Design, Menü und Inhalte über die jeweiligen Schaltflächen.
- Änderungen am Seitentext und an den Abschnitten werden nach einer kurzen Schreibpause gespeichert. Bei veröffentlichten Seiten sind gespeicherte Änderungen öffentlich. Mit **Als Fan ansehen** prüfst du die Seite. Die erstmalige Veröffentlichung und das Offline-Nehmen werden separat bestätigt. Bei einer zwischenzeitlichen Änderung auf einem anderen Gerät musst du vor dem Neuladen entscheiden, ob du lokale Änderungen verwerfen möchtest.

## Creator-Profile in Build 12

- Das Profil nutzt die gesamte Breite neben der Seitenleiste. Die Höhe des Titelbilds passt sich dem Fenster an.
- In **Angebote**, **Shop**, **Pakete** und **Kurse** kannst du mit zwei Fingern auf dem Trackpad seitlich blättern. Wenn weitere Karten vorhanden sind, erscheinen oben rechts Pfeile und die Position der sichtbaren Karten. Bei Tastaturfokus auf der Reihe funktionieren auch **←** und **→**. Ein einzelner Kurs oder ein einzelnes Paket zeigt auf breiten Fenstern Bild und Details nebeneinander.
- Unter **Beiträge** wechselst du zwischen **Seitenlayout** und **Lesemodus**. Suchbegriff, Sammlung und Sortierung bleiben beim Wechsel erhalten. Im Lesemodus öffnest du den vollständigen Beitrag über das Bild oder den Titel.

## Creator-Profile in Build 11

- Unter **Angebote** richtet sich die Höhe aller Mitgliedschaftskarten nach der höchsten Karte im Profil. Die Schaltflächen sitzen am unteren Rand. Fehlt ein Titelbild oder schlägt der Abruf fehl, erscheint eine in der App enthaltene Illustration.
- Auf der **Produktseite** stehen Bild und Kaufoptionen bei genügend Platz nebeneinander. Du kannst das Produktfoto vergrössern und den Link teilen. Bei Dateipaketen siehst du die Anzahl der Dateien, die Formate und die Gesamtgrösse, sofern der Creator diese Angaben bereitstellt.
- Das **Forum** zeigt gleich die Themen des ersten zugänglichen Bereichs. Du kannst die Sortierung wechseln, in Themen und Antworten suchen und deine Lesezeichen aufrufen. Bei mehreren Bereichen kannst du die Suche auf einen Bereich eingrenzen.

## Anmeldung in Build 10

**Link senden** fordert eine E-Mail an. Öffne den Link innerhalb von 15 Minuten auf dem Mac. Falls er sich im Browser öffnet, kopiere die vollständige Linkadresse aus der Mail und wähle **Anmeldelink einfügen**. Jeder Link gilt nur einmal. Nach 60 Sekunden kannst du einen neuen anfordern.

Die App prüft den Versand bei geöffnetem Dialog bis zu 90 Sekunden lang. Bei einem Rückläufer kannst du direkt die Adresse ändern oder einen anderen Anmeldeweg wählen. Die Annahme durch den Mailserver sagt nichts über den Ordner aus, in dem die Mail landet.

Die API gibt mit `X-Ovateo-Delivery: 1` eine zufällige Quittung zurück. Der Worker verknüpft sie für drei Minuten in Redis mit dem Versand. `POST /v1/auth/email-link/status` liefert nur `pending`, `delivered` oder `failed`. Eine Quittung berechtigt zu keiner Anmeldung. Ohne diesen Header bleibt die bisherige leere 202-Antwort erhalten. Für Resend benötigt der Worker Versandzugriff über HTTPS und die API die signierten Zustellereignisse. Andere SMTP-Server und der lokale Dateiversand bleiben verfügbar.

### Finder-Fenster des Installers

[InstallerLayout.json](Scripts/InstallerLayout.json) bestimmt die Grösse des Fensters und die Positionen von App, Pfeil und Programme-Ordner. Der Hintergrund wird für normale und Retina-Bildschirme gezeichnet. Beim Erstellen des Images erzeugt macOS den Bildverweis direkt auf dem eingebundenen Volume. Die [Layoutprüfung](Scripts/verify-layout.py) testet den Verweis nach erneutem Einbinden unter einem anderen Pfad und kontrolliert den Platz für Finder-Leisten und Symbolnamen.

Um nur den Installer um eine bereits notarisierte App neu zu bauen, genügt im Ordner `apps/macos` folgender Aufruf.

```sh
work=$(cat dist/distribution.path)
OVATEO_DISTRIBUTION=xcode Scripts/make-image.sh "$(cat "$work/approved.path")"
OVATEO_DISTRIBUTION=xcode Scripts/verify-image.sh --launch
```

## Bedienung

- Mit **⌘F** suchst du Creator. Filter, Raster und Liste stehen in „Entdecken“ bereit.
- **⌘1** bis **⌘6** öffnen Übersicht, Entdecken, Bibliothek, Postfach, Mitteilungen und Marken-Marktplatz. **⌘R** aktualisiert die Hauptansicht. **⌘,** öffnet dein Konto.
- Mit **⌘L** fügst du unter „Gehe zu“ einen Ovateo-Link ein. Das funktioniert auch bei der lokalen Ausgabe. Einwilligungen, Auszahlungslinks für gesetzliche Vertretungen, E-Mail-Abmeldungen und die Stream-Freigabe nutzen eine eigene Verbindung ohne Kontositzung. Bei einer E-Mail-Abmeldung wird erst nach der Bestätigung eine Anfrage gesendet.
- Kamera und Mikrofon werden für Calls erst bei Bedarf angefragt. Die Kameraansicht verwendet WebRTC mit einer nativen Metal-Fläche.
- In der Leseliste gesicherte Beiträge stehen offline für die aktuelle Sitzung zur Verfügung. Beim Abmelden wird der lokale Bestand gelöscht. In der Dateivorschau kannst du Dateien über den macOS-Dialog sichern oder teilen.
- **⌘0** öffnet das Creator-Studio. Die Suche durchsucht verfügbare Werkzeuge und ihre Kategorien. Der gewählte Teamzugang bestimmt, welche Funktionen angezeigt werden. Zugriffsrechte prüft zusätzlich der Server.
- Beiträge lassen sich als Entwurf speichern, planen, veröffentlichen und archivieren. Über „Beiträge und Medien“ erreichst du die Medienverwaltung mit Alternativtexten, Vorschau, Kapiteln und Untertiteln. Geschützte Blöcke und vorhandene Zugangsregeln bleiben beim Bearbeiten im Beitragseditor erhalten.
- Unter **Aktivitäten** findest du Warenkorb, Lieferungen mit Rückgabe sowie Beteiligungen. Der Warenkorb gehört jeweils zu einer Creator-Seite und wird beim Abmelden geleert. Eingehende Einladungen zu Gastbeiträgen, Umsatzanteilen und gemeinsamen Paketen bearbeitest du im persönlichen Konto.
- Im **Postfach** öffnest du als Creator auch deine Seite mit Gruppen und Direktnachrichten. In den Foren kannst du Umfragen erstellen, abstimmen und die Benachrichtigungen festlegen. Die Community-Moderation und die Plattform erhalten getrennte Meldungen. Die Suche findet auch Antworten und gespeicherte Themen. Beim Bearbeiten formatierter Forenbeiträge fragt die App vor dem Entfernen von Formatierungen in geänderten Absätzen nach.
- Im Studio kannst du unter anderem Produkte, Kurse, Preise, Shop-Bestellungen, Community, Team, Vereinshefte, Kampagnen und Abrechnungen verwalten. Die Administration wird für berechtigte Konten eingeblendet.

## Neu in Build 9

- **Link-Seiten** Unter **Studio → Link-Seite → Bearbeiten** kannst du eine kopierte Seite oder eine Liste mit Adressen und Titeln importieren. Der Import liest die Zwischenablage nach einem Klick lokal aus. Die Vorschau erkennt vorhandene Adressen und soziale Profile. Neue Einträge bleiben bis zur Bestätigung im Entwurf. **Import zurücknehmen** entfernt nur die zuletzt übernommenen Einträge.
- **Bausteine** Ordne die Elemente am Griff oder über die Pfeile. Der Seitenkopf bleibt oben. Die Reihenfolge, die Sichtbarkeit und die Kennung bestehender Elemente bleiben beim Import erhalten. Du kannst dieselben Werkzeuge auf weiteren Link-Seiten verwenden.
- **Folgen und Partnerschaften** Die Live-Regie und der Partnerschaftsdialog öffnen bei fehlenden Folgen direkt den Editor im Studio. PDF-Berichte und öffentliche Media-Kits verwenden bei deutscher Oberfläche Deutsch und sonst wie die Website Englisch.

## Neu in Build 8

### Kurse und Medien

- Unter **Studio → Kurse** erstellst du einen Entwurf. **Kurs bearbeiten** öffnet Titelbild, Beschreibung, Zertifikat, Mitgliedsstufen und Einzelpreise. Für die Veröffentlichung brauchst du mindestens eine Lektion und einen Preis in der Standardwährung oder eine Mitgliedsstufe.
- Jedes Modul kann sofort, an einem Termin oder mehrere Tage nach dem persönlichen Kursbeginn freigeschaltet werden. Mit **Reihenfolge** verschiebst du Lektionen auch zwischen Modulen. Beim Speichern prüft die App die Reihenfolge nochmals gegen den Server.
- Text-, Datei-, Video- und Quizlektionen unterstützen formatierte Abschnitte. Das Quiz erlaubt 1 bis 50 Fragen mit je 2 bis 8 Antworten. Markiere jede richtige Antwort und lege die Bestehensgrenze fest.
- Die Bibliothek öffnet auch Links zu einzelnen Lektionen. Sie zeigt den Freigabezeitpunkt gesperrter Module und bietet die nächste offene Lektion an. Nach einem Quiz erscheinen die Ergebnisse je Frage, die Zahl der Versuche und der Bestwert. Nach dem Abschluss kannst du ein angebotenes Zertifikat auf deinen Namen ausstellen lassen und als PDF sichern.
- Der Player bietet Kapitel, 15 Sekunden Rücksprung, 30 Sekunden Vorsprung, Wiedergabetempo und Sprachauswahl für verfügbare WebVTT-Untertitel. Die App fragt bei einem Wiedergabefehler einen neuen Medienlink an. Untertitel werden als Text dargestellt, ohne das Layout einer WebVTT-Datei zu übernehmen.

### Shop und Stufen

- Unter **Produkte** verwaltest du einzelne Downloads, Dateipakete, Lizenzschlüssel, Versandartikel und Einzelanfertigungen. Für ein Lizenzprodukt speicherst du zuerst den Entwurf. Danach öffnet **Schlüssel** den Import. Füge pro Zeile einen Schlüssel ein. Die App zeigt die Zahl neu hinzugefügter, doppelter und noch verfügbarer Schlüssel.
- Für Waren stehen Varianten, Stückzahlen, Bilder, Artikelnummern, Lager, Personalisierungen und Aufpreise bereit. **Verkauf** enthält Verfügbarkeit, Vorabzugang, Mitgliederpreise, Monatspakete und verknüpfte Beiträge. Der Server prüft Tarif und Lagerbestand.
- Unter **Versand und Rückgabe** richtest du Versandprofile, Abholung, Freigrenzen und die Absenderadresse ein. **Bestellungen** zeigt Status, Positionen, Personalisierungen und Versanddaten. Für Pakete mit hinterlegter Absenderadresse gibt es zusätzlich zum Lieferschein ein Adressetikett. Beides lässt sich drucken oder als PDF sichern. Eine Statusänderung kann eine E-Mail an den Käufer auslösen. Die separate Erstattung verlangt eine Bestätigung und den vom Server geforderten zweiten Faktor.
- Unter **Stufen** pflegst du Vorteile, Platzlimit, Probezeit, Geschenkoptionen und Monats- und Jahrespreise in CHF, EUR und USD. **Kartenbild** enthält Bildposition, Zoom und Ausschnitt. **Vorschau** zeigt die Stufe vor dem Speichern.

### Gestaltung und Auswertungen

- Unter **Erscheinungsbild** bearbeitest du Farben, Schrift, Seitenaufbau, Logo und öffentliche Profile. Die App prüft den Kontrast von Vorder- und Hintergrundfarbe. Statische SVG-Logos werden auf dem Mac in ein transparentes PNG umgewandelt. Die fünf zusätzlichen Schriften aus dem Webprojekt und die jeweiligen Lizenztexte liegen in [CreatorFonts](Config/CreatorFonts). Sie werden für den App-Prozess registriert.
- In **Umsatz und Wachstum** wählst du Kennzahlen, Reihenfolge, Währung, Linien oder Balken und den Vergleich mit der Vorperiode. Es gibt Zeiträume von 7, 30, 90 und 365 Tagen. Die Jahresansicht fasst die Tage zu Wochen zusammen. Bei Beständen gilt der jeweils letzte Stand. Die Datumsgrenzen richten sich nach der Zeitzone des Kontos.
- **Kohorten** zeigt verbleibende Mitglieder je Eintrittsmonat als Anzahl oder Anteil. Die Foren- und Link-Statistiken lassen sich nach Forum bzw. Link-Seite eingrenzen. **Beitragsstatistik** zeigt Aufrufe, Vorschauen, Käufe, Umsatz, Kaufquote und Herkunft.

## Neu in Build 7

- Öffne im Studio **Beiträge und Medien → Neuer Beitrag**. Im Texteditor kannst du Absätze, Überschriften, Listen und Zitate anlegen. Markiere Text für Fett- oder Kursivschrift, durchgestrichenen Text und Links. Über das Schloss bestimmst du bei eingeschränktem Zugang, welche Abschnitte oder Dateien frei sichtbar bleiben.
- Unter **Medien** fügst du Dateien und Cover hinzu. **Zugang & Preis** bietet zeitversetzte Freigaben, Mitgliedsstufen, Einzelkauf, freie Beträge, mehrere Währungen und Preisvorlagen. **Details** enthält Kommentare, E-Mail-Versand, Schlagwörter, Sammlungen und Vorschau-Einstellungen. Die lokale Vorschau veranschaulicht die Auswahl für Gäste, Follower und einzelne Stufen. Für veröffentlichte Inhalte entscheidet der Server über den Zugang.
- Der **Redaktionskalender** zeigt geplante und veröffentlichte Beiträge in der Zeitzone des Kontos. Ein Klick auf einen Tag öffnet dessen Termine. **Beitrag planen** übernimmt den Tag in den Editor. Unter **Weitere Aktionen → Mehrere auswählen** lassen sich die Zugänge, Preise und Vorschauen von bis zu 100 geladenen Beiträgen gemeinsam bearbeiten. Die App nennt Beiträge, bei denen die Änderung fehlgeschlagen ist.
- Unter **Seite bearbeiten → Startseite und Menü** ordnest du Abschnitte per Drag-and-drop, pflegst Fragen und Termine und wählst interne und externe Menüpunkte. **Speichern** aktualisiert die Seite. Über **Profil & Bilder** kannst du ein Bild wählen, zoomen und verschieben. Der öffentliche Reiter **Startseite** übernimmt die sichtbaren Abschnitte und Menüziele.
- Link-Seiten zeigen Bildvergleiche, Galerien, Zitate, aufklappbare Fragen, Termine, Countdowns und kopierbare Gutscheincodes. **Kontakt sichern** schreibt eine vCard an den gewählten Ort. Medien externer Plattformen lassen sich beim jeweiligen Anbieter öffnen.
- In Foren und Kanälen öffnet die Schaltfläche **Formatieren** den Texteditor mit Code, Spoilern und einer Personensuche für Erwähnungen. Themen lassen sich nach Kategorie, Zeitraum und Bewertung filtern. Unterhaltungen bieten nachladbare Antwortzweige und einen Filter für offene Fragen. Mit den passenden Rechten lassen sich Themen verschieben und Mitgliederkennzeichen ändern.

## Neu in Build 6

- Unter **Sponsoring** können Gäste und Mitglieder in Media-Kits suchen, nach Branche filtern, bis zu drei Creator vergleichen und ihre Auswahl teilen. Kampagnen und Pakete bieten eine eigene Suche mit Preis- und Währungsfiltern. Ein Briefing bleibt nach **Entwurf sichern** im Arbeitsspeicher der aktuellen Sitzung. Mit **Briefing kopieren** übernimmst du es in die Zwischenablage.
- **Hilfe** bietet 41 Artikel aus elf Themenbereichen in sieben Sprachen, eine Volltextsuche sowie sechs Videoanleitungen mit Sprungmarken und Untertiteln. Die Texte und Untertitel liegen in der App. Die Videos werden mit AVKit vom Ovateo-Server geladen. Abhängig von der Sprache steht die deutsche oder englische Videofassung bereit.
- Das Globusmenü in der Seitenleiste wechselt zwischen Deutsch, Englisch, Französisch, Italienisch, Spanisch, Portugiesisch und Niederländisch. **Kontosprache verwenden** folgt der Einstellung im Profil. Ohne Konto ist Deutsch voreingestellt. Die lokale Auswahl ändert die Kontoeinstellungen auf anderen Geräten nicht.
- Über **⌘L** kannst du auch Registrierungslinks, Creator-Kurzlinks, Empfehlungen, Media-Kits, Kampagnen, geteilte Budgetpläne und Artikel des Hilfezentrums öffnen. Der Mac zeigt öffentliche Creator-Angebote vor der Anmeldung an. Er bindet Rabatt-, Einladungs- und Empfehlungsdaten an die vom Server bestätigte Creator-ID. Die Warteliste lässt sich direkt über den Link aus der E-Mail bestätigen oder verlassen. Für die Einlösung eines Geschenks ist eine angemeldete Sitzung erforderlich.
- Die Administration führt Konten mit geeigneter Rolle und fehlendem zweitem Faktor direkt zur Sicherheitseinrichtung. Der Server entscheidet über den Zugriff.

## Studio und Community

Im Studio öffnet **Als Fan ansehen** die öffentliche Ansicht mit den Rechten eines Besuchers, Followers oder einer Mitgliedsstufe. Die API bestimmt für jede Rolle die sichtbaren Inhalte. Die Vorschau bietet sieben Sprachen und eine schmale Ansicht. **Beitragsansicht** steuert Raster, Liste, Magazin, Galerie oder Feed sowie Spalten, Titel, Bilder, Details und Filter. Auf der veröffentlichten Seite schaltest du mit **Lesemodus** auf ausführliche Beitragskarten um.

- **Kaufbuttons** erzeugt kopierbare Links und HTML für die eigene Website. Beim Öffnen eines Links lädt die App die verfügbaren Angebote neu. Unter **Suche und Teilen** bearbeitest du Titel, Beschreibung und Vorschaubild.
- **Mitglieder** filtert über die API. Eine Auswahl lässt sich als Segment speichern oder für eine Rundnachricht übernehmen. Die Zahl erreichbarer Postfächer und gegebenenfalls der E-Mail-Empfänger wird vor dem Versand neu ermittelt. Auch Treueprämien zeigen die Reichweite an.
- **Postfach** und Chatkanäle empfangen Aktualisierungen per WebSocket. Inhalte lädt die App mit der aktuellen Sitzung nach. Regelmässige Abfragen laufen als Rückfall weiter. Unter **Mitgliedschaften** findest du die zugehörigen Discord-Server.
- **Erweiterungen** kann den gerade ausgestellten Schlüssel ohne Kontositzung gegen die erteilten Rechte prüfen. Die Administration bietet serverseitige Filter und eine gemeinsame Freigabe einzeln ausgewählter Uploads.
- **⌘L** öffnet auch Links zu einzelnen Foren, Chats, Anfragen, Terminen, Gruppenterminen, Moderations- und Supportfällen sowie Stream-Quellen. Bei einem Support-Link muss der Zugriff ausdrücklich geöffnet werden. Eine eigene Creator-Domain wird erst auf ausdrücklichen Wunsch bei Ovateo nachgeschlagen. Nur der Domainname wird zur Prüfung gesendet. Beim Wechsel auf die Ovateo-Adresse entfallen Parameter und Fragmente.
- Unter **⌘,** ist die Erfassung von Creator-Statistiken pro Konto auf diesem Mac einstellbar und standardmässig ausgeschaltet. Nach dem Einschalten können aufgerufene Seiten und genutzte Linkbausteine in die Statistik einfliessen. Die Vorschau zählt keine Aufrufe.

### Gespräche und Community

Im Studio unter **Calls** öffnest du als Creator den Raum für ein Einzelgespräch oder eine Gruppensitzung. Kamera und Mikrofon lassen sich vor dem Beitritt abschalten. Für **Bildschirm teilen** wählst du im macOS-Systemdialog ein Fenster oder eine Bildschirmfläche aus. Das Bild ersetzt die ausgehende Kameraspur, bis du die Freigabe beendest. Systemton wird nicht geteilt. In Gruppengesprächen kann der Host über **Teilnehmende** ein Mikrofon stummschalten oder einen Gast nach Bestätigung für den Rest der Sitzung entfernen.

In den Chatkanälen kannst du auf Nachrichten reagieren, auf sie antworten, bis zu vier Bilder anhängen und ältere Nachrichten laden. Beim Öffnen der aktuellen Seite wird der Kanal als gelesen markiert. Ein Nachrichtenlink öffnet den passenden Kanal und hebt die Nachricht hervor oder lädt sie separat nach. Die API prüft die Berechtigung für jedes Forum und jeden Kanal auch beim Hochladen von Bildern.

### Live-Fenster

Das eigene Stream-Fenster zeigt Einblendungen, den Live-Shop, die Community mit QR-Code, Alerts und das Vereinsheft an. Die Regie öffnet ihre Community-Quelle direkt. Private Quelladressen öffnest du nach dem Erzeugen im Studio oder mit **⌘L**. Die Quelle wird beim Schliessen des Fensters verworfen. Für Alerts und das Vereinsheft ist **Live starten** erforderlich. Benutze pro Quelle nur einen aktiven Empfänger, da diese Funktionen echte Ereignisse verarbeiten. Der Live-Shop und die übrigen Einblendungen lesen nur den aktuellen Stand.

### Vereinshefte und Spielstände

Die App im DMG liest unterstützte FM26- und FM27-Spielstände sowie JSON-Pakete im Format `ovateo.fm/1`. Die Studioansicht bietet Zuordnungsprüfung, Korrekturen mit Begründung sowie eine Heftvorschau für Gast, Fan und Mitglied. In **Mein Heft** kannst du ein privates Paket speichern, exportieren oder löschen. Vor dem Speichern lassen sich einzelne Bereiche abwählen. Bei neuen Importen bleiben Finanzen, Marktwerte, Gehälter und Attribute zunächst ausgenommen.

Beim Öffnen einer `.fm`-Datei arbeitet der Hilfsprozess in der App Sandbox mit einer temporären Kopie. Nach dem Einlesen räumt die App diese Kopie auf. Erst nach Bestätigung übermittelt sie die gewählten strukturierten Daten an die API. Im Studio kannst du bis zu 24 Dateien in die Warteschlange stellen oder mit **Ordner beobachten** einen Ordner auswählen. Die App berücksichtigt vorhandene und neue `.fm`-Dateien, sobald Grösse und Änderungszeit bei zwei Prüfungen unverändert bleiben. Jeder Spielstand wird einzeln bestätigt oder übersprungen. Die Beobachtung endet beim Schliessen des Importfensters.

## Zahlungen im Direktvertrieb

[Apple](https://developer.apple.com/macos/distribution/) überlässt bei der Verteilung ausserhalb des Mac App Store die Zahlungsabwicklung dem Anbieter. Ovateo verwendet die gemeinsame API für Preise, Währungen, Guthaben, Mitgliedschaften und Käufe. Neue Zahlungsdaten werden bei [Stripe Checkout](https://docs.stripe.com/payments/checkout) im Standardbrowser eingegeben. Einzelne Anbieterfreigaben, etwa für Auszahlungen, laufen ebenfalls extern.

Für Produkte, Warenkörbe, Kurse, Pakete, einzelne Beiträge, Trinkgelder, Mitgliedschaften, Pässe, Geschenke und Wünsche unterstützt der Mac den Gastkauf per E-Mail, sofern die API ihn im Angebot freigibt. Für Nachrichten, Fragen, Aufträge und Termine ist ein Konto erforderlich. Eine neue Gastsitzung bleibt bis zum ausdrücklichen Öffnen des bezahlten Inhalts von der Sitzung der App getrennt. Gehört die E-Mail-Adresse bereits zu einem Konto, muss sich der Käufer dort anmelden, um darauf zuzugreifen.

Die App prüft das Angebot vor der Bestellung erneut und übergibt den bestätigten Betrag in der kleinsten Währungseinheit. Die API prüft Betrag und Währung und erzeugt die Stripe-Sitzung. Als Ziel akzeptiert die App ausschliesslich HTTPS-Checkout-Links auf `checkout.stripe.com`. Der Rücksprung über `GET /v1/desktop/payment-return` zu `com.ovateo.mac://payment/return` veranlasst die App, den Status erneut abzufragen. Er enthält keine Zugangsdaten und erteilt keine Kaufberechtigung. Für bezahlte Inhalte ist die serverseitige Freigabe nach Verarbeitung der [Stripe-Ereignisse](https://docs.stripe.com/checkout/fulfillment) massgeblich.

**Stand der Integration** Die API, die Domainzuordnung und der Push-Worker für macOS sind auf ovateo.com eingerichtet. Der öffentliche Rücksprung liefert HTTP 302 an `com.ovateo.mac://payment/return`. Für einen erneuten Server-Rollout müssen die Änderungen an Abrechnung, Checkout, Zahlungsmethoden, Plänen, Mitteilungen, Push und der Domainzuordnung zusammen in den Quellstand übernommen werden. Die [Serverkonfiguration](../../packages/core/src/env.ts) akzeptiert bis zur Plattformfreigabe ausschliesslich Stripe-Testschlüssel. Vor einem Produktivstart müssen ein vollständiger Zahlungslauf, der Abbruch, verzögerte Bestätigungen, Rückerstattungen und die automatische Verlängerung mit einem freigegebenen Stripe-Testkonto geprüft werden.

## Funktionsumfang und Grenzen

Der Mac bindet die in [apps/ios/Ovateo](../ios/Ovateo) gepflegten SwiftUI-Ansichten, API-Modelle und Dienste direkt als macOS-Target ein. Die App verwendet weder Catalyst noch eine eingebettete Website. Die Mac-Oberfläche und die plattformspezifischen Komponenten liegen in [Sources](Sources). Die Themenbilder stammen aus den Projektressourcen. Der Installer übernimmt das App-Icon aus dem Markenentwurf.

- Die sieben Sprachdateien bündeln Texte aus dem Webkatalog, redaktionelle Ergänzungen und lokal erzeugte Übersetzungen. Automatische Übersetzungen sind sprachlich noch zu prüfen. Dynamisch zusammengesetzte Sätze und Servermeldungen können auf Deutsch erscheinen. Für sämtliche Web-Abläufe und Teamrollen steht eine vollständige manuelle Abnahme aus.
- Soziale Netzwerke, Discord und Streaming-Dienste verlangen zum erstmaligen Verknüpfen eine angemeldete Sitzung auf der Website im Standardbrowser. Profilvorschläge der sozialen Netzwerke bestätigst du im selben Browser. Manuell kannst du Instagram, X, Facebook und TikTok direkt in der App ergänzen oder entfernen. Die App lädt den Verbindungsstatus anschliessend erneut.
- Für APNs braucht die App ein signiertes Profil mit Push-Berechtigung. Erlaube in den Mitteilungseinstellungen den Empfang und aktiviere die Mitteilungen in Ovateo. Der Worker adressiert die Mac-App über `com.ovateo.mac`. Bei fehlender Berechtigung bleiben lokale Aktualisierungen bei geöffneter App verfügbar.
- Die Produktionsausgabe verwendet die Associated Domains für Passkeys und Universal Links. Der öffentliche Server und Apples Domain-Cache enthalten die Mac-Kennung. Ohne Profil können Anmeldelinks eingefügt und Authenticator-Codes verwendet werden.

## Prüfung der öffentlichen Dienste

Vor der Freigabe müssen die Webanwendung samt Domainzuordnung, die API und der Worker gemeinsam auf dem Zielsystem verfügbar sein. Der folgende Aufruf aus `apps/macos` prüft die öffentlichen Verzeichnisse für Sponsoring, Pakete und Kampagnen, die Videoquellen, die Domainzuordnung bei Ovateo und im Apple-Cache sowie das exakte Redirect-Ziel für die Rückkehr von Stripe. Er verwendet ausschliesslich GET und HEAD, ohne Cookies, Kontodaten, automatische Weiterleitungen oder Bestellungen.

```sh
../../node_modules/.bin/tsx Scripts/CheckServices.mts
```

Der [Prüflauf](Scripts/CheckServices.mts) meldet fehlende Voraussetzungen mit `OFFEN` und beendet sich dann mit Status 1. Er prüft weder die APNs-Zustellung noch eine Zahlung bei Stripe. Dafür sind eine passende signierte App und eingerichtete Testzugänge erforderlich.

## Projekt und Tests

Benötigt werden Xcode mit macOS-SDK, die Swift-Paketabhängigkeit WebRTC 159.0.0 und für den DMG-Bau Python 3 mit venv und uv. Bei Änderungen an der Quelldateiliste zuerst mit XcodeGen das eingecheckte Projekt aus [project.yml](project.yml) aktualisieren. Alle folgenden Befehle laufen in diesem Ordner.

Nach Änderungen an Webrouten, Übersetzungen oder Hilfeinhalten erzeugt `../../node_modules/.bin/tsx Scripts/Localize.mts` die Sprachdateien, [Hilfeinhalte](Config/Help.json) und die [Webseitenliste für die Tests](Tests/WebPages.json). Die Quelle für Mac-spezifische Übersetzungen ist [Labels.txt](Scripts/Labels.txt). Der Routentest prüft die Annahme von Beispieladressen für die im Katalog erfassten Seiten. Er prüft keine vollständigen Bedienabläufe oder Rollen.

Die nativen Studioformulare verwenden den mitgelieferten [Feldkatalog](Config/StudioForms.json). Bei geänderten API-Schemata zuerst die Workspace-Abhängigkeiten installieren und den Katalog mit `../../node_modules/.bin/tsx Scripts/StudioSchema.mts` aktualisieren. Der Generator liest die Routen während der Entwicklung aus. Swift definiert die verfügbaren Aktionen und erzeugt die Bedienelemente. Die App führt keinen JavaScript-Code aus.

```sh
xcodegen generate
xcodebuild -project Ovateo.xcodeproj -scheme Ovateo -destination 'platform=macOS' test
TEST_RUNNER_OVATEO_LIVE=1 xcodebuild -project Ovateo.xcodeproj -scheme Ovateo -destination 'platform=macOS' test
./Scripts/package.sh
./Scripts/verify-image.sh --launch
```

### Mac-App mit lokaler API testen

Der [lokale Testlauf](Scripts/isolated-tests.sh) verwendet eine temporäre PostgreSQL-Instanz und einen eigenen Redis-Server. Er benötigt Node, pnpm, installierte Workspace-Abhängigkeiten, einen aktuellen Prisma-Client, PostgreSQL mit `initdb` und `pg_ctl` sowie `redis-server` oder `valkey-server` im Suchpfad. Alternativ kann `REDIS_SERVER` auf die ausführbare Datei zeigen. Den Testlauf mit einem normalen Benutzerkonto starten. Der Mac-Test ist für Apple Silicon eingerichtet.

```sh
pnpm --filter @aera/db generate
Scripts/isolated-tests.sh --mac Scripts/MacContract.test.mts
OVATEO_CHECK_ALL=1 Scripts/isolated-tests.sh --mac Scripts/MacContract.test.mts
Scripts/isolated-tests.sh
```

Die erste Testvariante startet gezielt [vier native Abläufe](Tests/BackendContractTests.swift) über die [lokale API-Brücke](Scripts/MacContract.test.mts). Die zweite startet zusätzlich die übrigen Mac-Tests mit öffentlichen Lesezugriffen und lokalen Vorschaubildern. Der letzte Befehl führt die API-Suite aus. Zahlungsanbieter und E-Mail-Versand werden im Testsystem simuliert.

Die [Profiltests](Tests/ProfilePresentationTests.swift) prüfen die Höhe der Karten über den sichtbaren Ausschnitt hinaus, die Pfeile zum Blättern, die Preiswahl und den Zugriff auf Forumsbereiche. Mit `TEST_RUNNER_OVATEO_CREATOR_PREVIEWS=1` zusätzlich zu `TEST_RUNNER_OVATEO_LIVE=1` speichern die Tests die SwiftUI-Ansichten der öffentlichen Demoprofile **demo-kobalt** und **demo-zimmer** in unterschiedlichen Fensterbreiten. Die Ausgabe enthält die Bildpfade unter `PROFILE_PREVIEW`.

[Die Installationsprüfung](Scripts/verify-image.sh) bindet das DMG schreibgeschützt ein, kopiert die App in ein temporäres Verzeichnis und prüft Prüfsumme, Finder-Verknüpfung, Signatur, beide Architekturen, die verlinkten Frameworks, die Ersatzbilder sowie alle Sprach- und Hilfekataloge. Mit `--launch` startet sie diese Kopie und beendet nur den dazugehörigen Prozess.

Die Mac-Tests prüfen unter anderem private Links, Gruppen- und Direktnachrichten, Rollen, Bestellpositionen, Creator-Formulare und die erlaubten Rücksprungziele von Stripe. Der [Stripe-SDK-Test](../api/test/mac-billing.test.ts) verwendet einen lokalen HTTP-Testserver. Die [Checkout-Tests](../api/test/checkout.test.ts) prüfen die Trennung verschiedener Käufer, wiederholte Anfragen und den Zugriffsstatus. Die [Tariftests](../api/test/plans.test.ts) decken den gehosteten Creator-Checkout ab.

Der [Abgleich der Webrouten](Tests/WebPages.json) umfasst in Build 17 die 160 Seitenmuster der Webanwendung. Er prüft, ob die App einen passenden Einstieg erkennen kann. Die [Redaktionstests](Tests/PublishingTests.swift), [Seitentests](Tests/CreatorHomeTests.swift) und [Community-Tests](Tests/CommunityAndLinkTests.swift) prüfen ausgewählte Abläufe und Darstellungen mit lokalen Beispieldaten. Eine vollständige Funktionsprüfung mit allen Rollen und externen Anbietern steht noch aus.

Die Tests für [Kurse](Tests/CourseTests.swift), [Angebote](Tests/OfferTests.swift), [Auswertungen und Versand](Tests/StudioReportTests.swift), [Creator-Design](Tests/CreatorDesignTests.swift) und [Untertitel](Tests/PlaybackTests.swift) prüfen unter anderem Zugriffssperren, Formularwerte, Kalendergrenzen, PDF-Inhalte, Schriftdateien und Zeitmarken. Die Fenstertests öffnen native SwiftUI-Ansichten mit lokalen Beispieldaten. Sie lösen keine realen Verkäufe, Erstattungen, Nachrichten oder Druckaufträge aus.

Der optionale Live-Test liest die öffentliche Creator-Liste, ein Bild, ein Profil und die zugehörigen Beiträge. Tests für geschützte Bereiche arbeiten mit lokalen Testdaten. Der Schlüsselbundtest legt zufällig benannte Einträge an und entfernt sie nach dem Test. Vor einer Freigabe sind mit passenden Testkonten die Anbieteranmeldung, ein Gerätewechsel, private Medien, reale Anrufe samt Bildschirmfreigabe und Gruppenmoderation, Teamwechsel, Veröffentlichung und Zahlungen im Testmodus zu prüfen.

Der Paketbau stattet die App mit dem lokalen [FM-Dateileser](Scripts/reader.sh) aus. Er verbindet den nativen [Hilfsprozess](Scripts/FMReader.c) mit CPython 3.14.11 für beide Architekturen, dem vorhandenen [Datenadapter](../web/public/fm-reader/read.py) und fmsave 0.25.0. Nur der Hilfsprozess verwendet diese eingebettete Laufzeit. Die App benötigt keine lokale Python-Installation. Ein reiner Xcode-Build ohne Paketierung unterstützt den JSON-Import. [Der Adaptertest](Scripts/test-reader.py) vergleicht die extrahierten Werte mit dem Testdatensatz der Webversion.

## Sprachen

[ExtractKeys.sh](Scripts/ExtractKeys.sh) aktualisiert die SwiftUI-Schlüssel einschliesslich interpolierter Texte. [Localize.mts](Scripts/Localize.mts) sammelt auch Formularfelder und Bestätigungen. In Build 9 sind je Sprache 2 609 Schlüssel enthalten. Der Generator bevorzugt [manuelle Übersetzungen](Scripts/Labels.txt) und die gemeinsamen Webtexte vor den lokal erzeugten [Ergänzungen](Scripts/GeneratedLabels.json). Keine Übersetzungsmodelle werden mit der App ausgeliefert.

Neue Texte stehen nach dem Durchlauf in `dist/missing.json`. Mit lokal installierten Sprachpaketen kann `swift Scripts/Translate.swift` für diese Schlüssel Vorschläge erzeugen. Prüfe die Vorschläge und ergänze Korrekturen in der manuellen Tabelle. Führe dann `../../node_modules/.bin/tsx Scripts/Localize.mts --check` aus. Ein fehlender Eintrag oder abweichende Platzhalter brechen die Freigabe ab. Änderungen an den Netzwerken und den Grenzen für Link-Seiten übernimmt `../../node_modules/.bin/tsx Scripts/Networks.mts` aus dem gemeinsamen Schema.

## Signatur und Verteilung

Für das in Xcode angemeldete Team ist die automatische Developer-ID-Signatur verfügbar. Der erste Befehl baut die Universal-App und reicht sie bei Apple zur Notarisierung ein. Der zweite prüft den Status, bis Apple das Ticket ausstellt. Er ruft das akzeptierte Archiv ab und erzeugt das DMG. Mit `Scripts/release.sh collect` kannst du den Status auch einmalig prüfen. Bei einer noch laufenden Prüfung meldet dieser Befehl den Status 75. Zur Fortsetzung jederzeit `Scripts/release.sh wait` im Projektordner ausführen. Eine erneute Einreichung ist dafür unnötig.

```sh
Scripts/release.sh submit
Scripts/release.sh wait
Scripts/verify-image.sh --launch
```

[Die Signaturprüfung](Scripts/verify-distribution.sh) prüft beide Architekturen der App, des eingebetteten Lesers und der Bibliotheken. Vor der Paketierung kontrolliert das Skript das Ticket der App und die Gatekeeper-Bewertung. Bei diesem Ablauf liegt das Ticket an der App im Image. Für eine separate Notarisierung des Images mit lokalem Zertifikat steht der manuelle Ablauf bereit.

[Scripts/package.sh](Scripts/package.sh) baut die Universal-App ausserhalb von iCloud Drive, prüft die Architekturen und verlinkten UI-Frameworks, signiert die Bibliotheken, den Hilfsprozess und die App, erzeugt den Finder-Installer und verifiziert das Image. Lokale Ausgaben stehen unter `dist`. Die Paketumgebung und die Build-Produkte liegen im Benutzer-Cache.

Mit einer Developer ID aktiviert das Skript die Hardened Runtime für alle Programmteile und signiert diese mit derselben Identität. Für einen öffentlichen Build stehen folgende Optionen zur Verfügung.

- `SIGN_IDENTITY` enthält die Identität **Developer ID Application** aus dem Schlüsselbund.
- `OVATEO_PROFILE` ist der Pfad zum Developer-ID-Profil für `CY2659G6Q3.com.ovateo.mac` mit den benötigten Berechtigungen. Das Skript übernimmt Associated Domains und `com.apple.developer.aps-environment` nur, wenn sie im Profil enthalten sind. Die [Domainfreigabe](../web/app/.well-known/apple-app-site-association/route.ts) muss auch auf ovateo.com bereitgestellt sein.
- `NOTARY_PROFILE` bezeichnet das eingerichtete Schlüsselbundprofil für `notarytool`. Nur damit sendet das Skript das signierte Image zur Notarisierung und heftet das Ticket an.
