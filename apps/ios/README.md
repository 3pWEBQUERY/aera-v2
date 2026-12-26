# Ovateo für iPhone und iPad

Die App verwendet SwiftUI und WebKit ab iOS 17. Die native Oberfläche ist auf Deutsch. Die eingebundenen Ovateo-Seiten verwenden die Sprache und die Einstellungen der Website. Die Bundle-ID ist `com.ovateo.members`. Die App greift auf das laufende Ovateo-System unter `https://ovateo.com` zu.

## Starten

1. Öffne `Ovateo.xcodeproj` in Xcode und wähle das Schema **Ovateo**.
2. Wähle ein iPhone oder iPad als Simulator und drücke ⌘R. Es gibt keine zusätzlichen Paketabhängigkeiten.
3. **Mit Apple fortfahren** öffnet Apples Systemdialog für die App-ID `com.ovateo.members`. Der Server prüft die einmalige Anfrage, den von Apple bestätigten Empfänger und das zugehörige Konto. Bei Google übernimmt eine `ASWebAuthenticationSession` die Kontoauswahl. Die App löst einen kurzlebigen Einmalcode mit dem lokalen PKCE-Verifier ein.
4. Alternativ gibt es den Passkey-Dialog und die native E-Mail-Anmeldung. Öffne den E-Mail-Link auf dem Gerät oder kopiere ihn in der App unter **Link einfügen**. Falls nötig, bestätige die Anmeldung mit einem Authenticator-Code, einem Wiederherstellungscode oder einem Passkey.
5. Nach der Anmeldung lässt sich unter **Profil → Benachrichtigungen → Push-Mitteilungen** die Zustellung für das Gerät aktivieren. Bestätige die Berechtigung in iOS. Die einzelnen Kanäle pro Creator werden mit der Web-App synchronisiert.

Auch mit einem Konto mit eigener Creator-Seite öffnet die App die persönliche Mitgliederansicht. Das Studio, das Anlegen einer Creator-Seite, Team- und Verwaltungsbereiche sind ausgeschlossen. Welche Angebote und Inhalte ein Konto nutzen darf, bestimmt der Server.

## Funktionsumfang

- **Übersicht** zeigt neue Beiträge, eigene Creator, Vorschläge und Mitteilungen. Beiträge lassen sich aufklappen, mit einer Reaktion versehen und in der Leseliste speichern. Umfragen zeigen die vom Server gelieferten Antworten und Abstimmungsergebnisse.
- **Entdecken** bietet Suche, Themen, Profile und Beiträge. Folgen und E-Mail-Updates lassen sich getrennt ändern. Die Creator-Seite führt zu den verfügbaren Angeboten, Mitgliedschaften, Foren und Chats.
- **Bibliothek** enthält eine Suche, Filter nach Creator und Inhaltsart, Fortschritt, Leseliste, Podcasts und Bestellungen. Unter **Leseliste → Offline speichern** lassen sich Text und Bilder auf dem Gerät sichern. Entfernen aus der Leseliste, Abmelden und ein Sitzungswechsel entfernen die zugehörigen lokalen Kopien. Medienwiedergabe und Interaktionen benötigen eine Verbindung.
- **Postfach** zeigt Einzelgespräche, Gruppen und ungelesene Nachrichten. Der Stift öffnet die Creator-Auswahl für eine neue Nachricht. Die App kennzeichnet verschlüsselte Gespräche in der Vorschau.
- **Profil** bündelt Mitgliedschaften, Käufe und Belege, Bestellungen, Anfragen, Calls, Empfehlungen, Einladungen, Geschenke, Kontoeinstellungen, Datenexport und Kontolöschung. Wenn der Server **Mein Heft** freischaltet, erscheint es ebenfalls hier.

Über **Profil → Alle Mitgliederbereiche** sind auch die vollständigen Mitgliederansichten der Website erreichbar. Die App nutzt für erweiterte Beitragsdetails, Kommentare, Gesprächsverläufe, Käufe, Kurse, Medien, Calls und Kontoverwaltung die bestehenden Ovateo-Seiten in WebKit. Externe Links werden erst nach Bestätigung an iOS übergeben. Der gemeinsame WebKit-Cookiespeicher hält die Sitzung. Die native API sendet Änderungen mit dem CSRF-Merkmal an die Ovateo-Hauptdomain. Beim Abmelden bleibt der vom Webclient benutzte IndexedDB-Gerätespeicher für verschlüsselte Chats erhalten.

## Entwicklung und Tests

Das Projekt lässt sich direkt öffnen. Die Projektstruktur wird über `project.yml` gepflegt. Nach Änderungen an der Dateistruktur oder den Build-Einstellungen im Ordner `apps/ios` mit `xcodegen generate` neu erzeugen. Das Modul für den Spam-Schutz der E-Mail-Anmeldung stammt aus dem gemeinsamen Webclient. Bei Änderungen an `packages/core/src/proof.ts` nach der Installation der Workspace-Abhängigkeiten `bash Scripts/refresh-email-proof.sh` ausführen. Es läuft lokal ohne Zugriff auf E-Mail-Adresse oder Cookies.

Tests mit ⌘U ausführen. Die Testdaten und die dafür verwendete Netzwerkimplementierung liegen ausschliesslich im Testtarget. Die sechs gerenderten Ansichten hängen im Testbericht unter `RenderingTests`. Der Test erzeugt weder Live-Konten noch Buchungen, Käufe oder Nachrichten. Ohne eigene Zugangsdaten lassen sich Anmeldung und Registrierung bis zum E-Mail-Versand prüfen.

## Betrieb

- Automatische Signierung im Team CY2659G6Q3, Apple-Anmeldung mit der bestehenden Haupt-App gruppiert. Die Apple-Entwicklerdaten liegen nur auf dem Server. Die API verwendet die App-ID als Empfänger für native Codes und die Services-ID für die Web-Anmeldung.
- Für Universal Links und Passkeys liefert `https://ovateo.com/.well-known/apple-app-site-association` die Zuordnung. Die App akzeptiert für die Anmeldung nur gültige Links der Hauptdomain und ignoriert externe Rücksprungziele.
- Die API benötigt `APNS_ENABLED=1`. Der Worker verwendet `APNS_TEAM_ID`, `APNS_SANDBOX_KEY_ID`, `APNS_PRODUCTION_KEY_ID` und `APNS_KEY_DIR`. Darin müssen die beiden Schlüssel als `<Key-ID>.p8` schreibgeschützt verfügbar sein. Private Schlüssel gehören weder in die App noch ins Repository.
- Debug nutzt die APNs-Sandbox und ein Entwicklungsprofil. Für die Verteilung ist eine mit dem Produktionsprofil signierte Release-Version erforderlich. Die Registrierung gilt für die aktive Sitzung, private Nachrichten enthalten im Push keine Nachrichtenvorschau.

## Vor der Verteilung

- Auf dem Gerät mit einem autorisierten Konto die Anmeldung und den zweiten Faktor abschliessen, Push aktivieren und Zustellung sowie Öffnen einer echten Mitteilung prüfen. Geschützte Inhalte, verschlüsselte Gespräche, Downloads, Kamera und Mikrofon in einem Call mit Testkonten prüfen.
- Digitale Käufe führen zu den bestehenden Webabläufen. StoreKit ist nicht integriert. Vor einer Einreichung das Kaufmodell für die vorgesehenen Vertriebsregionen anhand der [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) prüfen. Zahlungs- und Rückkehrabläufe in der vorgesehenen Testumgebung testen.
