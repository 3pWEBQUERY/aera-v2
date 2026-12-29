# Studio-Ladezeiten in Phase 2

Der Vergleich vom 29. Dezember 2026 verwendet den lokalen Produktionsbuild von Phase 1 (`25f63ba6`) und den Stand von Phase 2. Beide laufen mit Node.js 24.14.1, Next.js 16.5.3, PostgreSQL 16, Redis und der lokalen Stripe-Nachbildung. Zwischen den Läufen gibt es keine gemeinsame Nutzersitzung.

## Was wurde gemessen?

Der Test legt pro Lauf ein eigenes Konto mit veröffentlichter Seite, Mitgliedsstufe und einem Beitrag an. Nach der Einrichtung öffnet er eine leere Browserseite, damit das Vorladen von Links die Messung nicht beeinflusst. Playwright ruft die fünf HTML-Dokumente mit den Anmeldedaten der Sitzung nacheinander ab. Eine Aufwärmrunde pro Lauf geht nicht in das Ergebnis ein.

Pro Datensatz laufen die Versionen in der Reihenfolge Phase 1, Phase 2, Phase 2, Phase 1. Die Tabellen zeigen je Ansicht den Median aus insgesamt 14 Aufrufen pro Version. Ein einzelner Testlauf liefert sieben Werte. Bei der Zeitmessung zählt der Zeitraum vom Start der Dokumentanfrage bis zum Einlesen des vollständigen HTML-Texts. Die Grösse bezieht sich auf das entpackte HTML in UTF-8. Ein Zähler im Testprozess des Webservers erfasst interne GET-Anfragen an die API ohne URLs, Header oder Inhalte.

Die Werte beschreiben das lokale Testsystem. Die Ladezeit von Bildern, die Ausführung des JavaScripts, die Darstellung auf dem Gerät und die Netzwerklatenz zur Produktionsumgebung sind darin nicht enthalten. Unterschiede von wenigen Millisekunden können auch durch die Auslastung des Rechners entstehen.

## Frisch veröffentlichte Seite

| Ansicht | GET Phase 1 | GET Phase 2 | Zeit Phase 1 | Zeit Phase 2 | HTML Phase 1 | HTML Phase 2 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Studio-Start | 26 | 18 | 42 ms | 31,5 ms | 50,9 KiB | 52,3 KiB |
| Auswertungen | 25 | 13 | 42,5 ms | 29 ms | 51,7 KiB | 50,4 KiB |
| Angebote | 22 | 16 | 31 ms | 25 ms | 46,4 KiB | 45,2 KiB |
| Beiträge | 23 | 11 | 35,5 ms | 20,5 ms | 49,3 KiB | 46,3 KiB |
| Design | 25 | 13 | 42 ms | 28,5 ms | 61,9 KiB | 60,6 KiB |

## Seite mit 100 Produkten und 101 Beiträgen

Hier ist zusätzlich der Shop aktiviert. Der Test ergänzt 100 veröffentlichte Dateiprodukte und 100 weitere öffentliche Textbeiträge ohne Mediendateien.

| Ansicht | GET Phase 1 | GET Phase 2 | Zeit Phase 1 | Zeit Phase 2 | HTML Phase 1 | HTML Phase 2 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Studio-Start | 27 | 19 | 48,5 ms | 37,5 ms | 234,4 KiB | 209,5 KiB |
| Auswertungen | 25 | 13 | 39 ms | 23 ms | 125,9 KiB | 50,4 KiB |
| Angebote | 22 | 16 | 29 ms | 22 ms | 199,8 KiB | 150,8 KiB |
| Beiträge | 23 | 11 | 37,5 ms | 21 ms | 232,4 KiB | 155,1 KiB |
| Design | 25 | 13 | 42 ms | 27,5 ms | 196,6 KiB | 121,1 KiB |

## Messung wiederholen

Die Anwendung und die Testdienste wie für die Playwright-Suite einrichten. Dafür eine eigene Testdatenbank, einen Test-Bucket und eine eigene Redis-Instanz verwenden. Die Tests erzeugen Konten und Inhalte. Die Datenbankmigrationen müssen eingespielt sein. Im Stammverzeichnis mit `pnpm build` bauen. Für den Vergleich mit Phase 1 in der separaten Prüfkopie nur die Testkonfiguration und die drei Dateien für die Messung aus Phase 2 übernehmen.

```sh
cd apps/web
messung="$(mktemp -d)"
STUDIO_BENCHMARK="$messung" pnpm exec playwright test e2e/studio-performance.spec.ts --workers=1 --project=desktop
gross="$(mktemp -d)"
STUDIO_BENCHMARK="$gross" STUDIO_LARGE=1 pnpm exec playwright test e2e/studio-performance.spec.ts --workers=1 --project=desktop
```

Die Messwerte stehen als `studio.json` im jeweiligen temporären Ordner. Der Zähler läuft nur mit gesetztem `STUDIO_BENCHMARK`. Zum Wiederholen den [Test](../apps/web/e2e/studio-performance.spec.ts), die [Testdaten](../apps/web/e2e/studio-fixture.ts), den [Zähler](../apps/web/e2e/count-studio.mjs) und die [Playwright-Konfiguration](../apps/web/playwright.config.ts) gemeinsam verwenden. Während einer Messung keine weiteren Zugriffe auf die Testdienste ausführen.
