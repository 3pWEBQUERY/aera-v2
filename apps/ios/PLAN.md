# Ovateo für Mitglieder

## Ziel

Eine eigenständige App für den Mitgliederbereich ab iOS 17. Ein kostenloses Konto reicht für den Einstieg. Die API entscheidet über Zugriffsrechte, Freischaltungen und geschützte Medien. Der Marken-Marktplatz umfasst die für Kooperationen benötigten Creator-Funktionen und die Prüfung gemeldeter Kampagnen für berechtigte Konten. Die übrige Studio-, Team- und Plattformverwaltung bleibt im Web.

## Umsetzung

1. Alle Einstiege über Tabs, Apple-Anmeldung, E-Mail, Universal Links und Push erfassen. Die Anmeldung vor dem ersten Zugriff auf persönliche Daten prüfen.
2. Sitzung, Datenabruf, Schlüsselbund und Offline-Speicher vom Browser entkoppeln. Erlaubte Links auf native Ziele abbilden.
3. Die fünf Tabs und Detailansichten in SwiftUI umsetzen. Für Medien, Anrufe, Anmeldungen und Zahlungen die vorgesehenen iOS-Schnittstellen und SDKs verwenden.
4. Interoperabilität der Nachrichten und Schlüsselsicherungen prüfen, die Ansichten im Simulator aufrufen und das signierte Entwicklungsprofil auf dem iPhone testen.

## Mitgliederfunktionen

| Tab | Funktionen |
| --- | --- |
| Übersicht | Persönlicher Feed, Vorschläge, Beiträge, Medien, Reaktionen, Umfragen, Kommentare, Leseliste und Mitteilungen |
| Entdecken | Marken-Marktplatz, Media-Kits, Paketkatalog, Budgetplan, Suche, Themen, Creator-Profile, Folgen, E-Mail-Updates, Angebote, Link-Seiten, Forum, Wiki und Chat |
| Bibliothek | Filter, Fortschritt, Leseliste, Offline-Beiträge, Kurse, Quiz, Produkte, Downloads und Podcasts |
| Postfach | Gespräche, Gruppen, Schlüsselübertragung, verschlüsselte Nachrichten, Reaktionen und Anhänge |
| Profil | Mitgliedschaften, Käufe, Belege, Bestellungen, Anfragen, Calls, Einladungen, Geschenke, Mein Heft, Einstellungen, Push, Sicherheit, Zahlungsarten, Export, Kontolöschung, Hilfe und Rechtliches |

## Abnahme

- Die Ovateo-Oberfläche verwendet keine eingebetteten Webseiten. Der Apple-Button ruft die iOS-Autorisierung auf. Nach abgeschlossener Anmeldung öffnet sich die Tab-Ansicht.
- Bei einer abgelaufenen Sitzung sperrt die App den Mitgliederbereich. Beim Abmelden entfernt sie die Sitzung und lokale Lesekopien.
- Tests verwenden eigene Daten. Ein persönlicher Apple- oder Google-Zugang, die Push-Erlaubnis und ein Zahlungsauftrag werden dabei nicht vorausgesetzt.
- Geräteprüfungen mit echten Mitgliedsdaten, Push-Zustellung, Audio und Video sowie Testzahlungen ergänzen die automatisierten Tests vor der Verteilung.
