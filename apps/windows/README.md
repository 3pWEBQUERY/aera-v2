# Ovateo für Windows

Version 2.1.0 verwendet C# und WPF auf .NET Framework 4.8. Fenster, Navigation, Eingabefelder, Dateidialoge, Medienwiedergabe und die Studioansichten laufen direkt unter Windows. Der Client verwendet HTTPS und WebSockets für die Ovateo-API. Er enthält keine WebView. Die App lässt sich mit E-Mail oder Passkey vollständig im Windows-Fenster bedienen. Bei Apple und Google erfolgt die Freigabe beim Anbieter im Standardbrowser. Stripe bestätigt Zahlungen auf einer eigenen Seite.

## Installation

Unter Windows 10 oder 11 mit .NET Framework 4.8 oder neuer die [Installation](dist/Ovateo-Setup.exe) öffnen. Eine ältere Version vor dem Update schliessen. Das Setup ersetzt den bisherigen Programmstarter und legt die Anwendung im aktuellen Windows-Profil unter `%LOCALAPPDATA%\Programs\Ovateo` ab. Die Desktop-Verknüpfung und Strg + Alt + O für den Schnellzugriff sind wählbar. Ein direkter Start der [einzelnen EXE](dist/Ovateo.exe) ist ebenfalls möglich. Beide Dateien sind lokal gebaut und unsigniert. Windows kann vor einem unbekannten Herausgeber warnen.

Beim ersten Start erscheint die Begrüssung mit den drei Motiven aus der iOS-App. Mit den Pfeilen, den Punkten oder einer Wischbewegung wechselst du das Bild. **Ohne Konto entdecken** öffnet die öffentliche Creator-Suche. Angemeldet erreichst du Übersicht, Entdecken, Bibliothek, Postfach und Mitteilungen über die untere Leiste. Im Menü **…** findest du weitere Bereiche. Die gewählte helle oder dunkle Darstellung folgt den Kontoeinstellungen oder Windows.

Für die Anmeldung mit E-Mail **Mit E-Mail anmelden** wählen, die Adresse eingeben und den Link anfordern. In der E-Mail die vollständige Linkadresse kopieren und in das geschützte Eingabefeld der App einfügen. Ein bereits eingelöster Link ist ungültig. Bei aktivierter Zwei-Faktor-Anmeldung folgt die Codeabfrage. Eine bestehende Browsersitzung wird nicht übernommen.

Unter **Mein Konto → Passkeys** kannst du Passkeys erstellen, anzeigen und entfernen. Windows zeigt den Systemdialog für den jeweiligen Anmeldeschlüssel. Die optionale Anmeldung mit Apple oder Google setzt die Installation voraus. Das Setup registriert die Rückkehr zur laufenden App im Windows-Profil. Ein einmaliger Code wird nur gegen den passenden Anmeldeversuch eingelöst.

| Taste | Funktion |
| --- | --- |
| Strg + K, Strg + L | Schnellzugriff mit Funktionssuche und ausgewählten Ovateo-Links |
| Alt + Pfeil links | Zurück |
| Strg + R | Aktuelle Ansicht neu laden |
| Strg + F | Creator suchen |
| Strg + 1 bis 6 | Übersicht, Entdecken, Bibliothek, Postfach, Mitteilungen, Sponsoring |
| Strg + 0 | Creator-Studio |
| Strg + Komma | Mein Konto |

## Gespräche

Unter **Aktivitäten → Einzeltermine** oder **Gruppentermine** die Buchung öffnen und **Details → Gesprächsraum → Jetzt beitreten** wählen. Der Server begrenzt den Zutritt auf das Zeitfenster des Termins. Kamera und Mikrofon sind anfangs aus. Für eine Freigabe den Bildschirm wählen und die Freigabe bestätigen. Die Freigabe ersetzt das Kamerabild. Die Gruppenleitung kann Mikrofone stummschalten und Teilnehmer entfernen. Beim Verlassen des Raums oder der Ansicht beendet die App den Medienprozess.

Für Gespräche ist Windows x64 oder Windows 11 mit x64-Emulation erforderlich. Die App übergibt dem eingebetteten Medienprozess nur die Verbindungsdaten des Raums. Kontositzung und Postfachschlüssel bleiben in der Haupt-App. Der Medienprozess verwendet WebRTC mit Opus und VP8. Ein Headset ist empfehlenswert. Unter **Hilfe → Über Ovateo für Windows → Medientest starten** prüfst du den Prozess mit lokal erzeugten Audio- und Videodaten. Dabei werden weder ein Anruf aufgebaut noch Kamera oder Mikrofon geöffnet.

## Funktionsumfang

- **Entdecken und Community** mit Creator-Suche, Profilen, Folgen, Beiträgen, Sammlungen, Abstimmungen, Kommentaren, Foren und Chat. Community-Chats unterstützen Live-Aktualisierungen, Antworten, Reaktionen und bis zu vier Bilder je Nachricht.
- **Mitglieder** mit Feed, Bibliothek, Leseliste, Kursen, Quiz, Zertifikaten, Podcasts, Aktivitäten, Terminen, Angeboten, Mitteilungen und Kontoeinstellungen.
- **Fan-Pass und Folgen** mit Einzelansicht, Abstimmungen, Fortschritt, Terminplanung, Notizen, Portionswahl und einer gemeinsamen Einkaufsliste aus den noch offenen Zutaten. Die offenen Positionen lassen sich in die Zwischenablage kopieren.
- **Live-Regie** unter **Creator-Studio → Folgen** mit Start und Ende einer Live-Folge, Abstimmungen, Einblendungen für Folge, Abstimmung und Community-Ziel sowie der Adresse für OBS.
- **Postfach** mit verschlüsselten Textnachrichten und Dateianhängen, Antworten, bezahlten Nachrichten und freischaltbaren Anhängen, Gruppen, Gerätekopplung und passwortgeschützten OVKEY-Sicherungen. Die App prüft Nachrichten und erkennt Änderungen am Schlüsselsatz. Unterhaltungen unterstützen Live-Aktualisierungen und verschlüsselte Reaktionen. In Gruppen kannst du eigene Nachrichten bearbeiten, die Gruppe stummschalten und je nach Rolle Mitglieder einladen oder entfernen.
- **Studio und Verwaltung** mit rollenabhängiger Werkzeugauswahl, Einrichtung, Kennzahlen, Beitragsentwürfen, Uploads, Veröffentlichungsstatus und Formularen für viele weitere Bereiche. Die Beschreibungen der Felder und die Hilfe stammen aus denselben Ressourcen wie in der Mac-App. Änderungen werden gegen die Berechtigungen und Geschäftsregeln der API geprüft. Manche Werkzeuge zeigen nur Datensätze und einzelne Aktionen.
- **Vereinshefte** mit Magazin, Ausgabenwahl, Spielberichten, Tabellen, Kader, eigener Aufstellung, Freigabelinks, Sammelalbum, Quiz, Abstimmungen, Manager- und Scoutrunden, Patenschaften, Fanbeiträgen, Favoriten, Lesestand, Benachrichtigungen und PDF-Export. Die verfügbaren Bereiche hängen von der jeweiligen Ausgabe und den Zugriffsrechten ab.
- **Shop und Mitgliedschaften** mit Einzelkäufen, Geschenken, Wunschlisten, Warenkorb pro Creator, Varianten und Personalisierung, Versand- und Rechnungsadresse, Mitgliederboxen, Rückgabeanfragen, Tarifwechsel, Preisprüfung und Bestellstatus. Der Warenkorb gilt für die laufende Sitzung. Die App löscht ihn beim Abmelden und beim Wechsel des Arbeitsbereichs. Die App kann einen von Stripe gehosteten Zahlungslink zum Kopieren bereitstellen. Für die Eingabe neuer Zahlungsdaten und die Bestätigung bei Stripe muss der Link ausserhalb der App aufgerufen werden. Nach Abschluss oder Abbruch zeigt der Browser einen Hinweis zur Rückkehr nach Ovateo. Mit **Status prüfen** die Zahlungsbestätigung vom Server abrufen.

### Grenzen dieser Ausgabe

Die Windows-Oberfläche orientiert sich an iOS und nutzt für breite Fenster eine eigene Aufteilung. Funktionsgleichheit mit sämtlichen Webansichten ist noch nicht erreicht. Beispielsweise fehlen Teile des visuellen Seiten- und Beitragseditors, der interaktiven Vereinsheftauswertungen, der Studio- und Administrationsabläufe und der direkten Verlinkung zu Spezialansichten. Die Oberfläche ist deutsch, die Hilfe enthält sieben Sprachen. Für aktuelle Inhalte ist Internetzugriff erforderlich. Die Medienwiedergabe hängt von den unter Windows verfügbaren Formaten ab.

## Lokale Daten

Die Sitzung, gespeicherte Beitragstexte und Postfachschlüssel liegen unter `%LOCALAPPDATA%\Ovateo\Windows`. Windows schützt diese Daten per DPAPI für das aktuelle Benutzerkonto. Die Offline-Ansicht berücksichtigt Texte der aktuellen Sitzung für bis zu 30 Tage. Sie speichert keine heruntergeladenen Medien. Abmelden entfernt Sitzung und lokale Leseliste. Bei der Deinstallation bleiben die geschützten Postfachschlüssel und bestätigten Fingerabdrücke erhalten. Vor einem Gerätewechsel unter **Postfach → Schlüssel sichern** eine Sicherung anlegen und das Passwort getrennt aufbewahren. Eine Sicherung der DAT-Dateien allein reicht für einen Wechsel des Windows-Kontos nicht aus.

## Aus dem Projekt bauen

Vorausgesetzt werden das .NET SDK ab Version 10, Node.js 24 mit den installierten Workspace-Abhängigkeiten, die gemeinsamen Ressourcen unter `apps/macos/Config` und `apps/ios/Ovateo/Assets.xcassets` und NSIS 3 mit `makensis` im Suchpfad oder in der Umgebungsvariablen MAKENSIS. Die Referenzassemblies für .NET Framework kommen über NuGet. [Calls/build.mjs](Calls/build.mjs) baut zuerst den Medienprozess. Auf einem Apple-Silicon-Mac ohne gesetztes CC lädt das Skript Go, LLVM-MinGW sowie die statischen Opus- und libvpx-Pakete in `~/Library/Caches/Ovateo/build-2.1` und prüft die SHA-256-Summen. Für einen direkten Windows-Build Go aus [go.mod](Calls/go.mod) sowie einen x64-UCRT-MinGW-Compiler, pkg-config, Opus und libvpx installieren und über PATH verfügbar machen. Bei einem eigenen Cross-Compiler CC, CXX und die zugehörigen pkg-config-Pfade für Windows x64 setzen. Für einen reinen WPF-Build muss `node Calls/build.mjs` einmal zuvor ausgeführt werden. Für den Windows-Build müssen weder die Web-App noch die Datenbank gestartet werden.

```sh
cd apps/windows
node package.mjs
dotnet run --project Tests -c Release -- --live
```

Der erste Befehl im Windows-Ordner prüft das API-Verhalten mit simulierten Antworten, Formulareingaben, Rollen, Warenkorb, Preisänderungen, Aufstellungen und den Austausch mit dem TypeScript-Client anhand synthetischer Schlüssel. Danach entstehen die beiden EXE-Dateien und [SHA256-Prüfsummen](dist/SHA256SUMS). Der optionale Live-Test liest ausschliesslich öffentliche Creator-Daten und die öffentliche Demo-Ausgabe des Vereinshefts, wenn sie im Verzeichnis steht. Die eingebetteten Lizenzen stehen unter **Hilfe → Über Ovateo für Windows** sowie in [Notices.txt](Notices.txt) und [Calls/Notices.txt](Calls/Notices.txt).

Die Medientests mit `go test ./...` im Ordner `Calls` benötigen einen lokalen Go-Compiler, pkg-config und die Entwicklungsbibliotheken für Opus und libvpx. Sie verbinden zwei lokale WebRTC-Teilnehmer, übertragen ein synthetisches Bild und prüfen die Codecs. Sie ersetzen keinen Anruf über reale Geräte und das produktive Vermittlungsnetz.
