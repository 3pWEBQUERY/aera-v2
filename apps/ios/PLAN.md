# Ovateo für Mitglieder

## Ziel und Grenzen

Die App öffnet den persönlichen Mitgliederbereich eines Ovateo-Kontos. Ein kostenpflichtiges Abo ist dafür wie im Web keine Voraussetzung. Bei Konten mit eigener Creator-Seite bleibt ausschliesslich die Mitgliederansicht erreichbar. Es gibt keinen Wechsel ins Studio, ins Team, in die Moderation oder in die Administration. Die API entscheidet über jeden geschützten Inhalt.

## Umsetzung in Reihenfolge

1. Ein eigenständiges SwiftUI-Projekt für iOS ab 17 mit dem Ovateo-Logo und den vorhandenen Bildmotiven anlegen.
2. Anmeldung und Registrierung als native Ansichten mit Apple-Systemdialog, Google-Anmeldung, E-Mail und Passkeys umsetzen. Universal Links, zweiten Faktor, Sitzungsverlust und Abmeldung berücksichtigen. Erst nach erfolgreichem Abruf des eigenen Kontos wird der Mitgliederbereich sichtbar. Keine Zugangsdaten in Einstellungen, Protokollen oder im Build.
3. Die fünf Tabs mit eigenen Navigationsverläufen an die bestehende v1-API anbinden. Suchen, Filter, Ladezustände, leere Listen, erneute Versuche, Aktualisieren und weitere Ergebnisse berücksichtigen. Bei Änderungen den Zustand zwischen Tabs und Webansichten abgleichen.
4. Vertiefende Abläufe innerhalb der App mit dem bestehenden Webclient umsetzen, einschliesslich Medien, verschlüsselter Gruppen und Live-Terminen. Ziele auf Mitgliederfunktionen einschränken. Externe Seiten getrennt öffnen.
5. Routen, Anmeldung, API-Verträge und Änderungen mit isolierten Tests prüfen. Einen Debug- und Release-Build erstellen. Die App im iPhone-Simulator starten, die Darstellung kontrollieren und die Grenzen der geprüften Abläufe dokumentieren.

## Funktionszuordnung

| Tab | Nativ | Integrierte Ovateo-Seiten |
| --- | --- | --- |
| Übersicht | Eigene Creator, Feed, Vorschläge, Reaktionen, Umfragen, Leseliste, Mitteilungen | Beitragsdetails, Medien, Kommentare, Melden |
| Entdecken | Suche, Themen, Creator-Profil, Folgen und Entfolgen, E-Mail-Einwilligung | Creator-Seite, Angebote, Forum, Chat, Mitgliedschaft und Kontakt |
| Bibliothek | Inhalte, Suche, Filter, Fortschritt und Leseliste | Kurse, Produkte, Podcasts, Downloads und Bestellungen |
| Postfach | Übersicht über Gespräche und Gruppen | Einzelgespräche, Gruppen, Anhänge und neue Nachrichten |
| Profil | Kontoübersicht, Push, Einstellungen pro Creator, Zugänge und Abmeldung | Mitgliedschaften, Käufe, Anfragen, Calls, Empfehlungen, optional Mein Heft, Profil, Darstellung, Sicherheit, Geräte, Zahlungsarten, Datenschutz inklusive Export und Kontolöschung, Hilfe und Rechtliches |

## Abnahme

- Start ohne gültige Sitzung zeigt ausschliesslich die Anmeldung mit Registrierung und Rechtstexten.
- Nur vertrauenswürdige Ovateo-Ziele erhalten Sitzung und CSRF-Schutz. Ein abgelaufener Zugang sperrt die Mitgliederansicht.
- Folgeaktionen und Leseliste übernehmen den vom Server bestätigten Zustand. Gesperrte Inhalte bleiben geschützt.
- Tests lösen weder Zahlungen noch Nachrichten oder Anmeldungen an fremde Adressen aus.
- Die Auslieferung über den App Store ist ein eigener Schritt. Vor der Einreichung sind der echte Kontotest, die Push-Zustellung auf dem Gerät und der Vertriebsweg für digitale Käufe zu prüfen.
