# Ovateo

Creator-Plattform (Arbeitstitel). Massgebend ist [docs/spec/PRD-v2.md](docs/spec/PRD-v2.md).

Die optionale [Football-Manager-Integration](docs/fm/README.md) enthält Studio, Vereinshefte, Fanbereich, OBS sowie die [Abnahme und Buildmatrix](docs/fm/ABNAHME.md).

Die [Anleitung für Fan-Pass, Sponsoring und Erweiterungen](docs/erweiterungen.md) beschreibt die Einrichtung, die Leserechte der API und den Live-Titel für OBS.

Der [Leitfaden zum Zahlungsbetrieb](docs/zahlungsbetrieb.md) beschreibt Auslieferung, offene Vorgänge, Altfälle und Wiederherstellung. Die [nativen Prüfungen](docs/native-ci.md) laufen auf macOS und Windows.

## Aufbau

| Ordner          | Inhalt                                                                                   |
| --------------- | ---------------------------------------------------------------------------------------- |
| `apps/web`      | Next.js: alle Seiten; leitet `/v1` an die API weiter                                     |
| [`apps/ios`](apps/ios/README.md) | Native Mitglieder-App für iPhone und iPad |
| [`apps/macos`](apps/macos/README.md) | Native SwiftUI-App für Intel und Apple Silicon mit direkter API-Anbindung und DMG-Installer |
| [`apps/windows`](apps/windows/README.md) | Native Windows-App mit WPF, direkter API-Anbindung, Creator-Studio und EXE-Installer |
| `apps/api`      | Fastify: REST-API, Sitzungen, Zugriffsprüfung                                            |
| `apps/worker`   | BullMQ: E-Mails, Bilder, Meldungen von Stripe und alles, was nicht sofort antworten muss |
| `apps/cron`     | Aufräumarbeiten nach Zeitplan                                                            |
| `packages/db`   | Prisma-Schema, Migrationen, Datenbank-Client                                             |
| `packages/core` | Gemeinsames: Warteschlangen, Tokens, Umgebungsvariablen                                  |
| `docs/spec`     | PRD, Datenbankschema, API-Beschreibung                                                   |

## Lokal starten

Voraussetzungen: Node 22, pnpm (`corepack enable`), Docker sowie ffmpeg und ffprobe für Videos. FFmpeg braucht die Filter `ass` (libass), `zscale` (libzimg) und `tonemap`. Auf dem Mac kann man dafür `brew install ffmpeg-full` verwenden und mit `export PATH="$(brew --prefix ffmpeg-full)/bin:$PATH"` diese Fassung auswählen. Der Worker meldet fehlende Filter beim Start.

```bash
docker compose up -d
pnpm install
cp .env.example .env          # APP_SECRET ausfüllen: openssl rand -base64 32
pnpm db:migrate
pnpm bucket:setup             # erlaubt dem Browser, Bilder direkt hochzuladen
pnpm dev                      # http://localhost:3000
```

E-Mails landen ohne `SMTP_URL` als Dateien in `.mail/`; dort steht der Link zur Anmeldung.

### Demo-Creator

Nach `pnpm db:migrate` und `pnpm bucket:setup` legt `pnpm db:demo` zehn fiktive Creator an. Unter `/entdecken?suche=demo-` findest du alle zehn Seiten mit je sechs Beiträgen, drei Mitgliedsstufen, fünf Shopartikeln, drei bebilderten Wünschen, einem Kurs und buchbaren Terminen. Die beiden Musikbeispiele bei Mira Vale und Zimmerlautstärke stammen aus dem Sound-Werkzeug. Die [Bildquellen und Prompts](apps/api/src/demo/photos/README.md) stehen bei den Fotos.

Zum Ausprobieren der Mitgliederansicht kannst du dich lokal mit `demo-yuna@example.test` anmelden und Mira Vale öffnen. Yuna hat dort die höchste Stufe als manuellen Zugang. Alle Demo-Adressen folgen dem Muster `<handle>@example.test`. Lass `SMTP_URL` leer, damit die Anmeldelinks in `.mail/` bleiben.

Die zehn festen Creator-IDs aus `@aera/core/demo` zeigen Preise ohne Auszahlungskonto. Web und API sperren die Kasse für diese IDs. Ein weiterer Aufruf ergänzt nur noch nie eingerichtete Wunschlisten. Vorhandene Listen, auch ausgeblendete oder geleerte, bleiben unverändert. Die Produktbilder sind [mit Imagegen erstellte Beispiele](apps/api/src/demo/photos/wishes/README.md). Bei einer belegten Adresse bricht der Import vor dem Anlegen der Konten ab.

`pnpm db:demo` ist auf lokale Dienste beschränkt. Auf dem Ovateo-VPS veröffentlicht `docker compose exec -T api pnpm db:demo --publish=https://ovateo.com` die Beispiele nach dem Deployment. Der Befehl prüft die Produktionsumgebung und die Zieladresse. Die Profile tragen den Zusatz «Demo», ihre Inhaber können sich nicht anmelden und private Nachrichten lassen sich nicht absenden.

## Prüfen

```bash
pnpm lint && pnpm typecheck && pnpm test      # braucht Postgres und Redis
pnpm build && pnpm test:e2e                   # ganze Abläufe im Browser, braucht auch den Bucket
```

Die API-Tests vergleichen jede Antwort mit `docs/spec/openapi.yaml`. Wer eine Route ändert, passt zuerst die Beschreibung an.

- `apps/api/test/isolation.test.ts` ruft jede Operation als fremder Creator auf. Eine neue Kennung im Pfad braucht dort ein Beispiel.
- `apps/web/e2e/accessibility.spec.ts` prüft jede Seite. Eine neue Seite trägt man dort ein.
- `pnpm test:coverage` misst, wie weit die Tests die Zahlungs- und Zugriffslogik abdecken. Die CI führt damit auch die Tests aus `apps/web/lib` und `packages/db` aus. Für Zeilen, Funktionen und Anweisungen müssen die ausgewählten Dateien zusammen jeweils mindestens 90 % erreichen.

## Datenbank

API, Worker und Cron setzen die Zeitzone jeder Prisma-Verbindung auf UTC und prüfen sie beim Start. Ein vorgeschalteter Datenbankpool muss die PostgreSQL-Startoption `-c timezone=UTC` weitergeben. Die lokale Zeitzone des Kontos gilt weiterhin für Anzeige und Terminplanung.

Die erste Migration ist der Inhalt von `docs/spec/schema.sql`. Danach gelten die Migrationen in `packages/db/prisma/migrations`.
Prisma kennt weder Prüfregeln, Trigger, `can_access` noch Indizes auf Ausdrücken. Neue Migrationen darum als SQL schreiben,
anwenden und das Prisma-Schema mit `pnpm --filter @aera/db exec prisma db pull` nachziehen. Ein Test vergleicht beides.

## Anmeldung

- Ohne Passwort: E-Mail-Link (15 Minuten, einmal gültig), Passkey, Apple, Google. Apple und Google erscheinen erst, wenn ihre Zugangsdaten gesetzt sind. Rückkehradresse: `<WEB_ORIGIN>/v1/auth/oauth/<google|apple>/callback`. Beide öffnen sich am Computer in einem Popup (`apps/web/lib/sign-in-popup.ts`), auf Handy und Tablet oder bei gesperrtem Popup im ganzen Fenster. Von Google behalten wir kein Token. Das Token von Apple liegt verschlüsselt in `oauth_accounts`, allein damit der Cron beim Löschen eines Kontos den Zugang widerrufen kann (`@aera/core/apple`); darum braucht auch er die Variablen `APPLE_…`. Trennt jemand die Verbindung bei Apple, meldet Apple das an `<WEB_ORIGIN>/v1/auth/oauth/apple/notifications`, und Verknüpfung und Sitzungen enden.
- Wer eine Authenticator-App eingerichtet hat, bestätigt jede Anmeldung damit oder mit einem Passkey. Für Creator und Admins gilt das auch, wenn sie nur einen Passkey haben.
- Routen legen ihren Schutz mit `config.access` fest: `user`, `partial` (auch vor dem zweiten Faktor) oder `second_factor` (`x-second-factor` in der API-Beschreibung).
- Schreibende Anfragen mit Sitzung brauchen das Kopffeld `X-CSRF-Token` mit dem Wert des Cookies `csrf`.
- Passkeys hängen an der Domain. Wechselt `WEB_ORIGIN` auf eine andere Domain, müssen alle ihre Passkeys neu anlegen.
- Bot-Schutz: Anmelde-Link und Kauf als Gast verlangen eine kleine Rechenaufgabe (`packages/core/src/proof.ts`), die der Browser unbemerkt löst; dazu kommt ein unsichtbares Feld. Kein fremder Dienst. Fehlt die Lösung, antwortet die API mit 403 `proof_missing`.

## Konto

- `/konto` zeigt links die Bereiche und rechts den gewählten; auf dem Handy zuerst nur die Liste. Jeder Bereich hat eine Adresse, etwa `/konto/sicherheit`. Liste und Reihenfolge stehen in `apps/web/lib/account.ts`.
- Der Fokusrahmen ist grau und erscheint nur nach der Tabulatortaste. `components/input-mode.tsx` setzt bei Maus und Finger `data-pointer` am `<html>`, `globals.css` blendet ihn damit aus. Neue Rahmen beim Anklicken oder Auswählen nie in `--accent`.
- «Darstellung» wählt die Farben (`users.color_mode`) und die Ansicht der eigenen Seite (`themes.layout`). Farben stehen als `light-dark(hell, dunkel)` in `globals.css`, das Attribut `data-theme` am `<html>` legt sie fest. Die Ansicht mit breitem Titelbild ist dasselbe Markup mit der Klasse `layout-banner` (`app/banner.css`).
- «Beitragsansicht» (`/studio/beitragsansicht`) stellt ein, wie die Beiträge auf der Seite stehen: Anordnung, Spalten, Bildform, Titel, Angaben, Reihenfolge und Anzahl. Alles liegt in `themes.post_display`; Felder, Startwerte und was in welcher Ansicht wirkt, stehen in `packages/core/src/post-display.ts`. Seite, Vorschau und «Mein Bereich» nutzen dieselben Kacheln (`components/post-tiles.tsx`, `app/post-views.css`). Die Spalten richten sich nach der Breite der Beiträge, nicht nach dem Fenster. Reihenfolge und Anzahl schickt das Web bei `GET /v1/creators/:handle/posts` als `sort` und `limit` mit.

## Onboarding

- `/start` führt in fünf Schritten zum Entwurf der Seite, `/seite` zeigt ihn. Der Stand liegt in der Datenbank: Schritt 2 bis 5 sichern jede Eingabe (`PUT /v1/onboarding/steps/{n}?complete=false`), «Weiter» schliesst den Schritt ab.
- Regeln und Vorschläge (Adresse, Funktionen je Tätigkeit, Preise) stehen in `packages/core/src/onboarding.ts`.
- Bilder lädt der Browser direkt in den Bucket. Der Worker prüft sie, entfernt Metadaten und legt zwei Grössen als WebP ab.
- Unter 18 Jahren braucht es die Zustimmung der gesetzlichen Vertretung: E-Mail-Link, `/einwilligung`, dann Ausweisprüfung mit Stripe Identity. Das Ergebnis kommt über den Webhook `<API>/webhooks/stripe` (Ereignis `identity.verification_session.verified`). Ohne Stripe-Schlüssel meldet die Seite, dass die Prüfung gerade nicht möglich ist.
- Der Ablauf wird nur gemessen, wenn jemand auf `/registrieren` oder im Konto eingewilligt hat.

## Mein Bereich

- Auf `/seite` bearbeitet der Creator Texte, Bilder und Abschnitte direkt auf der Seite. `/seite/ansicht` zeigt die Seite als Besucher, Follower oder Mitglied.
- Nach dem Hochladen eines Titelbilds öffnet sich der Vollbildeditor. «Anpassen» öffnet ihn später erneut. Erst «Speichern» übernimmt Bild und Ausschnitt zusammen. Die API speichert den Bildanker und den Zoom in Prozent. 100 % füllt den Rahmen aus, bei 400 % ist die maximale Vergrösserung erreicht. Das Original bleibt erhalten.
- Was vor dem Veröffentlichen fehlt, entscheidet allein die API (`apps/api/src/lib/publish.ts`): Zustimmung unter 18, zweiter Faktor, erster Beitrag, fertige Stufen. Die Auszahlung ist nicht Pflicht; bis sie bestätigt ist, bleiben bezahlte Angebote verborgen.
- Öffentliche Seiten liegen unter `name.<Domain>` und brauchen dafür einen DNS-Eintrag und ein Zertifikat für `*.<Domain>`. `proxy.ts` leitet sie auf `/c/name`. Läuft Ovateo unter einer blossen IP-Adresse, gilt `/c/name` direkt. Damit Fans auch auf diesen Seiten angemeldet sind, muss `COOKIE_DOMAIN` gesetzt sein (`.<Domain>`).
- Auszahlungskonten legt die API bei Stripe Connect an (Accounts v2). Ereignisziel: `<API>/webhooks/stripe/accounts` mit `v2.core.account[requirements].updated` und `v2.core.account[configuration.recipient].capability_status_updated`, eingestellt auf Ereignisse des eigenen Kontos («Your account», `@self`), nicht der verbundenen. Fehlt eine Meldung, fragt `GET /v1/payout-account` den Stand selbst ab: bei offenen Angaben höchstens alle 20 Sekunden, sonst stündlich. Als offen zählt nur, was Stripe jetzt braucht (`openRequirements`), nicht `eventually_due`. Ohne Stripe-Schlüssel meldet die Seite, dass die Einrichtung gerade nicht möglich ist.
- Unter 18 lautet das Auszahlungskonto auf die gesetzliche Vertretung (`payout_accounts.holder = guardian`). Voraussetzung ist ihre erteilte Einwilligung. Den Weg zu Stripe bekommt sie per E-Mail auf `/einwilligung/auszahlung`; der Link gilt, bis die Auszahlung bestätigt ist, höchstens 14 Tage. Ab 18 kann der Creator ein eigenes Konto anlegen. Es ersetzt das bisherige sofort, bezahlte Angebote ruhen bis zur Bestätigung.

## Persönliche Startbegleitung

Der [Leitfaden für die ersten zehn Creator](docs/creator-pilot.md) enthält Einladung, Gesprächsablauf und Auswertung. Die API zeigt die freiwillige Anmeldung unter `/studio/pilot` mit `CREATOR_PILOT_MODE=practice` für Testkonten oder `CREATOR_PILOT_MODE=real` für die echte Gruppe. Ohne Einstellung bleibt der Aufruf ausgeblendet. Admins mit zweitem Faktor verwalten die Gruppe unter `/admin/pilot`. Die Einstellung gibt keine Zahlungen frei und versendet keine Nachrichten.

## Studio

- `/studio` mit Beiträgen, Kalender, Angeboten und Einstellungen. Ein Bereich steht erst in der Seitenleiste, wenn er gebaut und die Funktion eingeschaltet ist (`components/studio/shell.tsx`).
- Die Seitenleiste (`components/sidebar.tsx`, auch im Admin-Bereich) ordnet die Bereiche in Kategorien. Ein neuer Bereich gehört in `menu()` in `shell.tsx` in eine davon. Was jemand auf- oder zuklappt, steht im Cookie `sidebar`, damit schon der Server die Leiste richtig zeichnet.
- Geplante Beiträge veröffentlicht der Worker, er schaut jede Minute nach. Ohne laufenden Worker erscheint keiner. Datum und Uhrzeit gelten in der Zeitzone des Kontos (`packages/core/src/time.ts`).
- Gesperrt ist, was zwischen den Paywall-Marken steht; ohne Marke der ganze Text (`lockBlocks` in `packages/core/src/page.ts`). Bilder tragen ihre Sperre selbst. Die Ansicht im Editor (`apps/web/lib/post-content.ts`) bildet nach, was `postViews` in der API nach dem Speichern liefert; Änderungen gehören an beide Stellen.
- Formatierter Text: Der Editor ist Tiptap, gespeichert wird aber kein HTML. Jeder Baustein trägt reinen Text und daneben Auszeichnungen mit Anfang und Ende (`packages/core/src/rich-text.ts`). Seite (`components/rich-text.tsx`) und E-Mail (`emailBody` im Worker) bauen daraus ihre Ausgabe; eine neue Auszeichnung gehört an alle drei Stellen.
- Audio und Dateien liegen im Bucket und gehen nie über die API: `POST /v1/media/:id/link` prüft den Zugang und gibt einen Link, der fünf Minuten gilt. Dateien kommen immer als Anhang. Erlaubte Arten und Grössen stehen in `packages/core/src/uploads.ts`. Link und Umfrage sind immer ganz gesperrt. Titel und Cover (nur Audio und Video) gehören zum Anhang im Beitrag (`post_media`); das Cover ist gesperrt wie sein Audio.
- Videos (I-6) laufen auf dem eigenen Server, ohne bezahlten Dienst. Der Worker wandelt sie mit ffmpeg in höchstens zwei Fassungen um (`apps/worker/src/video.ts`): immer nur eines auf einmal, mit der tiefsten Priorität und höchstens `VIDEO_THREADS` Kernen. Aufwendige Videos (mehr als fünf Minuten Full HD, 4K zählt vierfach) kommen in eine eigene Schlange und pausieren, solange ein kurzes läuft (`video-turns.ts`). Den Stand legt der Worker in Redis ab, der Editor zeigt daraus die Restzeit. Danach löscht er das Original. Eine Stunde in 1080p belegt je nach Bild 1 bis 2.5 GB. Lange Videos entstehen in Teilen von rund zwei Minuten, die bis zum Schluss unter `videos/<id>/teile/` im Bucket liegen: Wird der Worker mittendrin beendet, fehlt danach nur der angefangene Teil. Ein Neustart zählt nicht als gescheiterter Versuch (`unless-stopped.ts`). Beim Veröffentlichen muss niemand warten: Der Beitrag gilt als geplant und erscheint, sobald das Video bereit ist.
- Wiedergabe: `POST /v1/media/:id/link` prüft den Zugang und gibt ein unterschriebenes Abspiel-Token. Die Listen (HLS) liefert die API nur mit diesem Token, die Abschnitte holt der Browser über signierte Links direkt aus dem Bucket. Der Bucket muss dafür Teilabrufe (`Range`) und Abrufe von anderen Adressen (CORS, `pnpm bucket:setup`) erlauben. Wer einen Link weitergibt, gibt das Video weiter, bis er abläuft: nach anderthalbmal der Dauer plus 30 Minuten. Ein Video-Dienst liesse sich in `apps/api/src/lib/video.ts` und `apps/worker/src/video.ts` einsetzen.
- Kapitel, Untertitel und freier Ausschnitt gehören zum Video, nicht zum Beitrag (`PATCH /v1/media/:id`, `/v1/media/:id/captions`). Untertitel legt der Browser als WebVTT direkt in den Bucket, `.srt` wandelt er vorher um; lesen kann sie nur, wer ein Abspiel-Token hat. Der freie Ausschnitt (M-4) ist eine eigene Datei mit den ersten Sekunden, die der Worker schneidet. Ihn sehen alle, solange der Beitrag hinter Milchglas steht.
- Grenzen für Videos (S-7) stehen in `plans`. Der Player meldet abgespielte Sekunden; was Käufer und Mitglieder schauen, zählt getrennt und läuft immer. Ist das kostenlose Abspielen aufgebraucht, pausieren Videos für alle anderen bis zum Monatsende (UTC). Bei 80 und 100 % geht je einmal im Monat eine E-Mail an den Creator. Dateien, die in keinem Beitrag und keiner Nachricht mehr stehen, löscht der Cron nach einer Woche, gelöschte Beiträge samt Dateien nach 31 Tagen. Verkaufte Beiträge bleiben, gemeldete bis zum Entscheid.
- Umrechnungsvorschlag (E-7): Der Worker holt beim ersten Start und danach alle sechs Stunden die Referenzkurse der EZB (`apps/worker/src/exchange-rates.ts`) und braucht dafür Zugang zu `www.ecb.europa.eu`. Die Kurse dienen nur dem Vorschlag im Editor, nie der Abrechnung.
- Beiträge per E-Mail (I-8): Jede Minute reiht der Worker erschienene Beiträge mit `send_as_email` ein (`apps/worker/src/post-email.ts`). Sie gehen an Follower, die zugestimmt haben und den Beitrag lesen dürfen; beim Versand prüft er beides noch einmal. Eine eigene Warteschlange mit fünf Nachrichten pro Sekunde hält Anmeldungen frei, das Kontingent des E-Mail-Dienstes teilen sich aber beide. Abmelden geht ohne Anmeldung über `/abmelden` und den Knopf im Mailprogramm. Rückläufer und Beschwerden meldet Resend an `<API>/webhooks/email` (`apps/api/src/routes/email-webhook.ts`); dafür braucht die API `RESEND_WEBHOOK_SECRET` und in Resend ein Ziel für `email.delivered`, `email.bounced` und `email.complained`. Dauerhaft unzustellbare Adressen und Beschwerden kommen in `email_suppressions`. Anmelden bleibt nach einer Beschwerde möglich.
- Sammlungen und Serien haben eine feste Reihenfolge, auch auf der Seite. Öffentlich nennt die API nur Beiträge, die jemand dort auch sieht. Die Suche findet Titel und frei lesbaren Text, nie Gesperrtes (`search_text`).
- Preisvorlagen (V-6) und die Startwerte neuer Beiträge halten Zugang, Preis und Sichtbarkeit als Kopie fest: Wer eine Vorlage ändert, ändert keine Beiträge. Die Stärke des Milchglases, die Länge des Anrisses und der gezeigte Umfang (M-7) gelten je Seite; ein Beitrag mit eigener Einstellung (`preview_settings`) weicht davon ab. Das Rohbild bleibt in jeder Stärke gesperrt, `?blur=` wirkt nur für den Creator selbst.
- Anriss (M-7): Setzt der Creator im Text keine Paywall-Marke, gibt die API ohne Zugang den Anfang frei (`teaserOf` in `@aera/core/rich-text`), nie mehr als die Hälfte des Textes. Am Anfang ist die Länge null. Durchsuchbar ist dieser Teil nicht.
- Früherer Zugang (I-4): Eine Zugangsregel mit `available_from` in der Zukunft öffnet noch nichts. Mindestens eine Regel gilt sofort. Ab dem Datum lässt `can_access` die übrigen von selbst hinein, kein Auftrag muss dafür laufen.
- Mehrere Beiträge ändern (V-6): `PATCH /v1/posts` speichert jeden Beitrag für sich. Scheitert einer, bleibt er unverändert und steht in `failed`.
- Mitglieder (ST-4): Die Liste umfasst Follower, laufende und beendete Mitgliedschaften und alle mit gültigem Zugang (`apps/api/src/lib/members.ts`). Namen und Adressen brauchen den zweiten Faktor. Die E-Mail-Adresse steht nur bei Mitgliedern und bei Followern, die E-Mails zugestimmt haben; auch die Suche verrät sie sonst nicht. Ein Segment ist eine gespeicherte Auswahl, keine Liste von Personen. Von Hand gegebener Zugang (`source_type = 'manual'`) macht niemanden zum zahlenden Mitglied; nur er lässt sich hier entziehen.
- Einnahmen (ST-5): Ausstehendes und angehaltenes Geld steht in `transfers`; was schon beim Creator auf dem Konto bei Stripe liegt, und die Auszahlungen auf das Bankkonto fragt die API bei Stripe ab (`balance` und `recent` in `apps/api/src/lib/payouts.ts`). Antwortet Stripe nicht, steht das da statt einer Null. Der Rhythmus der Auszahlung geht mit der Freigabe des Kontos an Stripe. Lehnt Stripe ihn ab, gilt «täglich», und die Freigabe bleibt.
- Auswertungen (ST-3, V-8): `apps/api/src/lib/analytics.ts` rechnet Umsatz, Kündigungen und gerettete Zahlungen aus den Zahlungen und `subscription_events`. Umsatz steht vor Gebühren und nach Rückerstattungen. Besuche kommen als Tageswerte aus `analytics_daily` (`visits`, je Herkunft) und `post_stats_daily`; solange dort nichts steht, erscheinen sie im Studio nicht.
- Kohorten (ST-7): `cohorts` in `apps/api/src/lib/analytics.ts` rechnet beim Aufruf aus `subscription_events`, ohne eigene Tabelle. Gezählt werden Personen im Monat ihres ersten Eintritts. Wer nach n Monaten noch dabei ist, prüft es je Person auf den Zeitpunkt genau; ein Wert erscheint erst, wenn alle aus dem Monat so weit sind.
- Suche (SN-4, `components/studio/find.tsx`): Beiträge und Mitglieder sucht die API mit denselben Regeln wie in den Listen, Angebote, Sammlungen und Einstellungen der Browser. Eine neue Einstellung kommt mit Suchwörtern in `messages/search-*.ts` und mit ihrem Ort in `SETTINGS`; neue Bereiche des Menüs findet die Suche von selbst. Das Fenster ist ein eigenes und nicht das der Formulare: Der Fokus bleibt im Suchfeld (`role="combobox"`), die Pfeiltasten bewegen nur die Auswahl.
- Monatsabrechnungen (ST-5): Der Cron legt nach jedem Monat je Creator und Währung eine Zeile in `creator_statements` an (`packages/db/src/statements.ts`), aus dem Kontobuch und in Schweizer Zeit. Fehlende Monate holt er nach. Das PDF entsteht beim Abrufen (`apps/api/src/lib/statement.ts`). Eine Zeile für die MWST erscheint erst, wenn Zahlungen MWST enthalten.
- Exporte (ST-5, ST-6): `POST /v1/exports` legt einen Auftrag an, der Worker baut die Datei (`apps/worker/src/creator-export.ts`): Tabellen als CSV, Inhalte als ZIP mit einem Ordner je Beitrag. Medien fliessen stückweise aus dem Bucket ins Archiv und zurück, ohne ganz im Speicher zu liegen. Von jeder Art bleibt nur der neuste Export, höchstens sieben Tage; abgelaufene entfernt der Cron. Bilder sind in der Fassung der Seite dabei, weil das Original nach der Bearbeitung gelöscht wird. Lizenzschlüssel und Nachrichten fehlen.
- Archivieren nimmt einen Beitrag von der Seite und behält sein Erscheinungsdatum. Angepinnt ist höchstens ein Beitrag.
- Produkte (E-6) brauchen zum Erscheinen einen Preis in der Währung des Creators und etwas zu liefern: Dateien oder Lizenzschlüssel. Dateien laufen mit `purpose: product` über dieselben Uploads und Links wie in Beiträgen. Wer ein Produkt hat, entscheidet `can_access`; `GET /v1/products/:id/delivery` liefert dann Dateien und eigene Schlüssel, auch nach dem Archivieren. Schlüssel liegen verschlüsselt in der Datenbank (hängen an `APP_SECRET`), zugeteilt werden sie beim Abschluss der Bestellung (`completeOrder`). Ist der Vorrat leer, verkauft die Kasse nichts mehr; wer den letzten Schlüssel knapp verpasst hat, bekommt den ersten neuen.
- Kennzahlen kommen aus der Datenbank. Bis Zahlungen möglich sind, stehen sie auf null.
- Startseite (ST-2, `components/studio/overview.tsx`, `activity.tsx`): `GET /v1/studio/overview` liefert Umsatz, Mitglieder und Beitragsaufrufe je Tag samt gleich langer Vorperiode, `GET /v1/studio/activity` alles, was Fans zuletzt getan haben (`apps/api/src/lib/overview.ts`). Aufrufe sind die Summe von `post_stats_daily.views`, darin stecken auch jene ohne Zugang. Jede Rolle im Team bekommt nur ihren Teil; was sie nicht sehen darf, ist `null` und fehlt in der Ansicht. Eine neue Art von Aktivität braucht einen Zweig in `activity`, den Wert in `openapi.yaml` und einen Satz in `studio.board.did`.
- Die API zählt je IP und Minute 1200 lesende und 300 ändernde Anfragen, weil eine Ansicht über zehn Adressen liest.

## Team

- Der Inhaber lädt unter `/studio/team` Personen ein und gibt ihnen Rollen (ST-9): Redaktion, Moderation, Postfach, Finanzen (`packages/core/src/team.ts`). Das gibt es in Tarifen mit `plans.team_roles`. Endet der Tarif, ruht der Zugang, die Liste bleibt.
- Eine Einladung hängt an der E-Mail-Adresse und gilt 14 Tage. Annehmen kann sie nur, wer mit dieser Adresse angemeldet ist, darum steht im Link kein Geheimnis. Unter `/team` nimmt man an, wechselt die Seite oder verlässt ein Team.
- Eine Sitzung handelt immer für genau eine Seite: `sessions.team_creator_id`, sonst die eigene. Für eine fremde Seite braucht es den zweiten Faktor. Browser schicken die offene Seite als `x-workspace` mit; hat jemand in einem anderen Fenster gewechselt, lehnt die API mit `workspace_changed` ab.
- Rechte vergibt jede Route selbst: `config: { team: ['editorial'] }` lässt die Redaktion zu, `team: 'any'` jedes Mitglied. **Ohne Angabe kommt nur der Inhaber hinein.** Dieselben Rollen stehen als `x-team-roles` in `openapi.yaml`, und `apps/api/test/isolation.test.ts` prüft jede Rolle gegen jede Route. Ob jemand auf eine einzelne Seite zugreifen darf, beantwortet `actsFor`. Rundnachrichten und Wunsch-Anfragen gehören zum Postfach, die Angebote dazu bestimmt der Inhaber; Video-Calls, Gruppen-Sessions, Rabatte, Automationen, Empfehlungen und Aktionsseiten bleiben beim Inhaber. Im Web entscheiden `may` und `mayOpen` (`apps/web/lib/team.ts`), was im Studio steht.
- Was das Team schreibt, erscheint im Namen der Seite. In Nachrichten sieht nur die Seite, wer geschrieben hat (`sent_by`). Löscht ein Mitglied sein Konto, bleiben diese Texte; sie gehen mit der Seite (`packages/db/src/deletion.ts`).
- Einladungen, geänderte Rollen und Erstattungen durch das Team stehen in `audit_log`.

## Postfach

Creator lesen und schreiben unter `/studio/postfach`, Fans unter `/postfach`. Das Gespräch beginnt der Fan über «Nachricht» auf der Seite des Creators (`/nachricht/<name>`, auf der Hauptdomain, weil nur dort die Anmeldung gilt).

- Wer schreiben darf, legt der Creator unter «Regeln» fest (`inbox_settings.who_can_write`). Ohne Eintrag gilt: Follower und Mitglieder; wer noch nicht folgt, folgt mit der ersten Nachricht. Kann auf einer Seite niemand Mitglied werden und nur Mitglieder dürfen schreiben, fehlt dort «Nachricht», und das Studio sagt es dem Creator. Die Regel gilt für jede Nachricht, nicht nur für die erste. Wer gesperrt ist, erfährt nur, dass der Creator keine Nachrichten annimmt.
- Neue Nachrichten kommen über einen WebSocket auf `/v1/realtime`. Er meldet nur, in welchem Gespräch sich etwas getan hat; den Inhalt holt die Seite über die API. Redis verteilt die Meldungen, darum dürfen mehrere APIs laufen. Fällt die Verbindung aus, baut die Seite sie neu auf und lädt nach.
- Ein Proxy vor der Webseite muss die Kopffelder `Upgrade` und `Connection` durchreichen. Ohne das erscheinen neue Nachrichten erst nach dem Wechsel zurück ins Fenster oder beim Neuladen.
- Bezahlte Nachrichten (`packages/db/src/inbox.ts`): Der Text entsteht mit der Bestellung und bleibt verborgen, bis die Zahlung da ist; erst dann beginnt die Frist. Jede Antwort des Creators erledigt alle offenen bezahlten Nachrichten des Gesprächs und gibt ihre Überweisung frei. Nach Ablauf der Frist erstattet der Worker innert einer Minute. Unter 18 gibt es keine bezahlten Nachrichten.
- Hat ein Fan die Nachricht eines Creators nach fünf Minuten nicht gelesen, erhält er eine E-Mail. Weitere folgen erst, wenn er das Gespräch geöffnet hat. Abbestellen lässt sie sich je Creator im Konto (Art `message`).
- Jede Person kann auf eine Nachricht mit einem Smiley reagieren (`reactions.message_id`, Auswahl in `packages/core/src/inbox.ts`). Unter der letzten eigenen Nachricht steht «Gesendet» oder «Gelesen», bei beiden Seiten; `/v1/realtime` meldet das Lesen als `seen`.
- Rechts vom Gespräch sieht der Creator Angaben zum Fan und seine Regeln, auf schmalen Bildschirmen hinter der Schaltfläche mit dem «i». Die E-Mail-Adresse steht dort unter denselben Bedingungen wie bei den Mitgliedern.
- Anhänge: höchstens zehn je Nachricht (Bild, Video, Audio, Datei; `media_assets.purpose = 'message'`). Fans dürfen sie schicken, sobald der Creator im Gespräch geantwortet hat, bis 50 MB je Datei und 3 Minuten je Video; ihre Uploads liegen unter `uploads/fans/` und gehören keinem Creator. Nur der Creator kann einen Preis verlangen. Eine Nachricht mit Video wartet (`messages.status = 'preparing'`), bis es umgewandelt ist; danach stellt der Worker sie von selbst zu (`deliverPrepared`). Bis dahin sieht sie nur, wer sie schreibt, und kann sie verwerfen. Läuft währenddessen eine bezahlte Frist ab, gilt die Antwort trotzdem. Videos des Creators zählen zu seinen Grenzen, jene von Fans zu keiner. Mit einem Preis (`message_unlocks`) sind alle Anhänge der Nachricht gesperrt: Der Fan sieht nur ihre Art und bei Bildern eine unkenntliche Fassung, nie den Dateinamen. Den Zugang entscheidet auch hier `can_access`. Einen Preis gibt es erst mit eingerichteter Auszahlung und ab 18.
- Eine Nachricht hat höchstens 2000 Zeichen, je Creator gibt es höchstens 50 Vorlagen.
- Rundnachrichten (D-5, `/studio/rundnachrichten`, `packages/db/src/broadcasts.ts`): Empfänger sind alle Follower, laufenden Mitglieder und Käufer, eingegrenzt mit derselben Auswahl wie bei den Segmenten (Stufe, Dauer, Stand, Kaufverhalten). Der Worker prüft jede Minute, was fällig ist, wartet auf Videos und legt jeder Person eine eigene Nachricht ins Gespräch (`messages.broadcast_id`). Bricht er ab, macht er beim nächsten Lauf bei den übrigen weiter. Scheitern kann der Versand an einer defekten Datei oder einer Seite, die nicht mehr online ist; dann lässt er sich wiederholen. Im Postfach des Creators rückt eine Rundnachricht kein Gespräch nach oben (`conversations.creator_last_at`), und der Fan erfährt nicht, dass andere sie auch haben. Sie gibt keine bezahlte Nachricht frei. Mitteilungen auf die Geräte bekommen alle, die sie eingeschaltet haben. E-Mails gehen nur an laufende Mitglieder und an Follower, die E-Mails zugestimmt haben. Höchstens fünf in 24 Stunden.
- Wunsch-Anfragen (D-6, `/studio/anfragen`, `packages/db/src/requests.ts`): Der Creator legt unter «Angebote» fest, was Fans bestellen können, mit Preis, Lieferfrist (1 bis 30 Tage) und eigenen Fragen. Die Angebote stehen auf seiner Seite bei den übrigen, sobald Postfach und Auszahlung aktiv sind, nie unter 18. Fans füllen das Formular unter `/anfragen/neu/<handle>/<Angebot>` aus, brauchen ein Konto und zahlen sofort. Danach hat der Creator höchstens sieben Tage für den Entscheid und die Lieferfrist ab Zahlung für die Lieferung. Abgelehnt, vom Fan vor der Zusage zurückgezogen oder abgelaufen heisst immer: ganze Erstattung (`closeRequest`, `expireRequests`). Die Lieferung ist eine Nachricht im Gespräch; erst sie gibt die Überweisung frei. Ein Video darf dabei noch umgewandelt werden, dann steht die Anfrage auf `delivering`. Solange sie angenommen ist, darf der Fan im Gespräch kostenlos schreiben und Dateien schicken. 24 Stunden vor jeder Frist bekommt der Creator eine E-Mail.
- Video-Calls (D-7, `/studio/calls`, `packages/db/src/bookings.ts`): Der Creator legt unter «Angebote» Titel, Dauer und Preis fest und unter «Zeiten» seine Woche, Pausen zwischen Terminen, Vorlauf und Frist für Absagen. Freie Zeiten rechnet `callSlots` mit denselben Regeln wie die Terminbuchung der Link-Seite; beide Arten von Terminen sperren sich gegenseitig. Die Zeiten gelten in der Zeitzone des Creators, Fans sehen sie in ihrer. Beim Bezahlen ist die Zeit gut eine halbe Stunde reserviert.
  - Absagen und Umbuchen: Der Fan darf bis zur Frist des Creators kostenlos absagen und dreimal verschieben. Der Creator sagt bis zum Beginn ab oder bittet um eine andere Zeit; dann darf der Fan bis zum Beginn kostenlos absagen. Jede Absage erstattet alles.
  - Nach dem Call gibt `settleBookings` die Überweisung frei, wenn der Creator spätestens zur Hälfte im Raum war. Sonst bekommt der Fan sein Geld automatisch zurück. Kommt der Fan nicht, gilt der Call als gehalten.
  - Kalenderabgleich: Der Worker liest alle 15 Minuten den verbundenen Kalender (iCal-Adresse) und merkt sich nur, wann er besetzt ist. In der Gegenrichtung abonniert der Creator seine Calls über eine geheime Adresse (`/v1/calendars/<Token>`). Erinnerungen gehen einen Tag und eine Stunde vorher per E-Mail und als Mitteilung raus.
  - Video-Raum (`/calls/<id>/raum`, `apps/web/lib/call-connection.ts`): offen von zehn Minuten vor bis zehn Minuten nach dem Call. Die Browser verbinden sich über WebRTC, die API reicht nur ihre Meldungen weiter (`routes/call-room.ts`). Mit `TURN_HOST` läuft alles über coturn, siehe [deploy/vps/README.md](deploy/vps/README.md); nichts wird aufgezeichnet.
- Gruppen-Sessions (D-8, `/studio/calls/gruppen`, `packages/db/src/group-sessions.ts`): Der Creator setzt eine feste Zeit, die Dauer, einen Preis und zwei oder drei Plätze. Die Session belegt seine Agenda wie ein Call. Beim Bezahlen ist ein Platz gut eine halbe Stunde reserviert; kommt eine Zahlung zu spät und ist alles vergeben, geht das Geld zurück. Jede Person hat höchstens einen Platz. Fans geben ihn bis zur Frist des Creators kostenlos auf, danach nicht mehr. Der Creator sagt bis zum Beginn ganz ab, dann bekommen alle ihr Geld. Sind Plätze verkauft, stehen Zeit und Dauer fest. Abschluss, Erstattung und Erinnerungen folgen den Regeln der Calls (`settleSessions`).
  - Video-Raum (`/calls/gruppe/<id>/raum`, `apps/web/lib/group-connection.ts`): wie bei Calls, nur verbindet sich jeder Browser mit jedem anderen. Es gibt keinen Dienst, der die Bilder verteilt, darum sind es höchstens drei Fans (`SEATS_MAX`). Zugelassen, weitergereicht und festgehalten wird in `routes/group-room.ts`. Der Creator zeigt auf Wunsch seinen Bildschirm, bittet einzelne um Ruhe und entfernt sie; Entfernte kommen nicht mehr hinein.
- Melden (A-3): Jede Seite kann Nachrichten der anderen melden. Die Moderation sieht dann nur diese Nachricht samt Anhängen und kann sie für beide sperren.
- E-Mail an den Creator: nach fünf Minuten, falls ungelesen, und danach erst wieder, wenn er ins Postfach geschaut hat. Bezahlte Nachrichten melden sich immer, mit Betrag und Frist. Abstellen geht im Link und unter Konto, Benachrichtigungen (`creator_tasks`).

## Automationen

- Eine Automation (`automations`) hat einen Auslöser und Schritte mit Abstand in Stunden. `triggerAutomations` (`packages/db/src/automations.ts`) plant sie in der Transaktion des Anlasses als Zeilen in `automation_runs`, der Worker führt Fälliges jede Minute aus. Den Inhalt liest er erst dann, Änderungen gelten also auch für schon Geplantes.
- Neue Auslöser kommen in `TRIGGERS` (`packages/core/src/automations.ts`) und `STILL_VALID`, neue Arten von Schritten in `RUNNERS`. `conditions` kennt `tier_ids`, `item_ids` (Käufe) und `once` (je Person nur beim ersten Anlass).
- Auslöser: neues Mitglied, Kündigung, Ende der Mitgliedschaft, Folgen, Kauf, Trinkgeld. Vor jedem Schritt prüft der Worker, ob der Anlass noch gilt: Wer die Kündigung zurücknimmt, nicht mehr folgt oder sein Geld zurückbekommen hat, ist ausgenommen. Löscht der Creator sein Konto, ruhen alle Automationen.
- Eigene Automationen (ST-8): `/studio/automationen`, höchstens 20 mit je fünf Schritten (`kind = 'custom'`). Ein Schritt schickt eine Nachricht oder schenkt Zugang (`giveAccess` in `packages/db/src/access.ts`, wie von Hand unter Mitglieder). Folgen läuft über `followCreator` (`packages/db/src/follows.ts`) und zählt je Person einmal. Mit einem neuen Auslöser verfällt, was schon geplant war. Nur der Inhaber sieht und ändert Automationen.
- Automatische Nachrichten gehen über `sendAutomatic` und tragen `messages.automatic`. Sie zählen nicht als Antwort: Bezahlte Nachrichten bleiben offen, das Gespräch gilt weiter als unbeantwortet, und der Fan darf dadurch noch keine Dateien schicken. Nur der Creator sieht den Vermerk «Automatisch».
- Willkommensablauf (B-8): `/studio/bindung`, bis zu fünf Nachrichten an neue Mitglieder. Er ist die Automation mit `kind = 'welcome'`, je Creator höchstens eine. Wer kündigt, bekommt nach dem Ende der Mitgliedschaft nichts mehr; wer zurückkommt, wird nicht nochmals begrüsst. Eine eingelöste Geschenk-Mitgliedschaft löst ihn ebenfalls aus.

## Mitglieder halten

- Sinkende Aktivität (B-7): `recordActivity` (`@aera/db/members`) hält je Mitglied und Tag eine Zeile in `member_activity` fest, sobald es die Seite des Creators öffnet oder etwas abspielt. Auf einer eigenen Domain ist niemand angemeldet, dort zählt darum nichts. Als seltener da gilt, wer in vier Wochen höchstens halb so oft kam wie in den vier davor, mit mindestens drei Tagen zum Vergleich. Der Cron löscht die Tage nach 90 Tagen.
- `POST /members/:userId/messages` lässt den Creator einem laufenden Mitglied zuerst schreiben. Danach verschwindet es für vier Wochen aus den Aufgaben auf der Startseite.
- Jahresabo (B-6): `annualOffers` (`@aera/db/annual`) nennt das Angebot unter `/mitgliedschaften`, der Worker schickt es einmal per E-Mail, ein bis fünf Tage vor der nächsten Abbuchung. Es ist am Anfang eingeschaltet (`creators.annual_offer`), der Creator ändert es unter `/studio/bindung`.
- Rückgewinnung (B-4): `queueWinBacks` (`@aera/db/win-back`) legt 30, 60 und 90 Tage nach dem Ende das Angebot aus `win_back_steps` als `offers` der Art `win_back` an. Der Worker setzt den Link beim Verschicken; er führt über `/einladung` in die Kasse wie der Wechselrabatt von Patreon. Ein Angebot gilt 14 Tage.
- Treue-Belohnungen (B-5): `grantLoyalty` (`@aera/db/loyalty`) vergibt jede Minute, was nach den Regeln in `loyalty_rules` fällig ist, je Regel und Person einmal (`loyalty_grants`). Pausen zählen nicht mit. Beiträge und Produkte werden als `entitlements` der Art `loyalty` dauerhaft freigeschaltet. Ein Rabatt läuft als Gutschein bei Stripe und wartet, solange ein anderer gilt oder jemand jährlich zahlt. Abzeichen liefert `loyaltyBadges`; sie zeigen sich, solange die Mitgliedschaft läuft.
- E-Mails mit Angeboten haben die Art `offer` und lassen sich je Creator abbestellen.

## Serien und Live Shopping

### Eine Serie veröffentlichen

1. Wähle bei der Einrichtung unter «Was machst du?» eine Branche und dein erstes Ziel. Mit «Weiter» prüfst du die einzelnen Einstellungen. «Direkt zum Angebot» übernimmt die Vorlage. Eine neue Seite bleibt bis zur Veröffentlichung ein Entwurf.
2. Bei einer bestehenden Seite öffnest du im Studio «Serien & Live Shopping» unter `/studio/serien`. «Seitenvorlage anwenden» ergänzt die für dein Ziel fehlenden Funktionen. Farben, Schrift und Layout ändern sich nur auf ausdrücklichen Wunsch. Auf einer veröffentlichten Seite wirken Änderungen sofort.
3. Erstelle eine Folge. Das Format bestimmt die Eingaben. Bei Rezepten rechnet die Einkaufsliste die Mengen pro Portion um. Übungen können einen Timer haben. Reiserouten zeigen die eingetragenen Koordinaten und verlinken die Etappen. Verknüpfe Produkte direkt mit den passenden Schritten. Fans speichern den Fortschritt in diesem Browser.
4. Ergänze bei Bedarf eine Frage mit zwei bis sechs Antworten. Angemeldete Fans können ihre Stimme ändern. Ab der ersten Stimme sind Frage und Antwortoptionen fest. Zum Abschliessen bearbeitest du die Folge und wählst «Abstimmung beenden».
5. Die Folge selbst ist öffentlich, sobald «Auf meiner öffentlichen Seite zeigen» aktiviert und gespeichert ist. Für exklusive Inhalte verknüpfst du einen Beitrag mit den gewünschten Zugriffsregeln. Mit «Als Vorlage nutzen» erstellst du die nächste Folge ohne bisherige Stimmen und Zeitmarken.

### Angebote im Stream zeigen

1. Aktiviere die Streaming-Funktionen, veröffentliche deine Angebote und richte die Auszahlung ein. Unter «Einblendung testen» kannst du für eine veröffentlichte Folge den Preis und das Ziel des QR-Codes prüfen. Der Link führt zum echten Angebot. Die Vorschau startet weder die Übertragung noch einen Rabatt und ordnet dem Stream keinen Verkauf zu. Kopiere die Quellenadresse aus dem Studio in eine Browserquelle in OBS oder Streamlabs. Verwende 960 × 260 Pixel. Die Adresse zeigt ausschliesslich öffentliche Inhalte, enthält keine Steuerung und bleibt für alle Folgen desselben Handles gleich.
2. Starte die Übertragung auf deinem Kanal und die Live-Regie zur gleichen Zeit. Die Regie zeichnet selbst kein Video auf. Je Creator kann eine Folge gleichzeitig laufen.
3. Lege die Dauer und optional den Rabatt fest und wähle «Einblenden». Die Quelle fragt alle drei Sekunden nach Änderungen. Ohne verfügbares Angebot ist sie transparent. Der QR-Code führt zum Angebot. Der Bestand wird vor dem Kauf neu geprüft.
4. Ein Live-Rabatt gilt auch für Besucher, die direkt im Shop kaufen. Für Waren gilt der günstigere Preis aus Aktionspreis und rabattiertem Variantenpreis. Mitgliedervorteile können hinzukommen. Bundles und frei wählbare Preise erhalten keinen zusätzlichen Live-Rabatt. «Ausblenden», ein neues Angebot oder das Ende der Regie beendet die vorherige Aktion.
5. Beende die Regie und ergänze den Link zur Aufzeichnung. YouTube, Twitch und Vimeo unterstützen Zeitmarken. Bei anderen HTTPS-Links wird die Aufzeichnung ohne Positionswechsel geöffnet.

### Auswertung und Betrieb

Die OBS-Quelle und die Einblendung auf der Creator-Seite rufen das öffentliche Angebot ohne Anmeldedaten ab. Bleibt eine Anfrage fünf Sekunden lang ohne Antwort, verschwindet die Einblendung. Nach drei Sekunden versucht es die Quelle erneut. Du musst OBS dafür nicht neu laden. Bei abweichender Geräteuhr richtet sich der Countdown nach der Serverzeit.

Die Statistik gruppiert bezahlte Käufe nach Angebotslink, Folge, Währung und Live- oder Replay-Aufruf. Sie verwendet die an der Kasse gespeicherten UTM-Parameter und zieht erfolgreiche Erstattungen ab. Bei Mitgliedschaften zählt die erste Zahlung. Bei gemischten Warenkörben ist der Betrag der Bestellung dem angeklickten Angebot zugeordnet. Das ist eine Zuordnung über Links, kein Nachweis für die Wirkung einer Einblendung.

Die Migration `20261228130000_creator_episodes` muss vor dem Einsatz der neuen API eingespielt sein. Für OBS und die Fan-Ansicht wird keine eigene Infrastruktur benötigt. Die bestehende Stripe-Testbeschränkung bleibt bestehen.

## Stream-Alerts

Unter `/studio/stream-alerts` legt ein Creator Quellen für OBS und Streamlabs an. Die Quelle selbst ist die Seite `/stream-alerts#<Token>`: durchsichtig, ohne Anmeldung, verbunden über `/v1/alert-stream`.

- Das Token steht hinter dem Rautezeichen und im Unterprotokoll des WebSockets, damit es in keinem Protokoll eines Servers landet. In der Datenbank liegt nur sein Hash, darum zeigt das Studio den Link genau einmal.
- Einen echten Alert hält `recordAlert` (`@aera/db/alerts`) in derselben Transaktion fest wie die Zahlung. Danach meldet `notifyAlert` (`@aera/core/alerts`) ihn an die offenen Quellen. Beides ruft der Worker auf, wenn er eine Zahlung einbucht (`stripe-event.ts`): bei Trinkgeld, neuen Mitgliedern und Käufen, nicht bei Verlängerungen und nicht bei bezahlten Nachrichten und Anhängen.
- Die Quelle bestätigt jeden gezeigten Alert. Nach einem Abbruch holt sie Unbestätigte der letzten zehn Minuten nach.
- Texte, Bild, Ton und Mindestbetrag liest die API bei jedem Alert neu. Änderungen gelten also ohne Neuladen in OBS.
- Ohne eigenen Ton spielt die Quelle einen kurzen Zweiklang aus dem Browser.

### Overlays und Nachrichten im Stream

Beides steht ebenfalls unter `/studio/stream-alerts`, die API in `routes/stream.ts`, die Abfragen in `packages/db/src/stream.ts`.

- Ein Overlay ist die Seite `/stream-overlay#<Token>` und zeigt die letzten Unterstützer, die Bestenliste oder das Finanzierungsziel. Sie fragt alle zehn Sekunden nach, das Token reist im Kopf `x-overlay-token`. Erstattete Zahlungen und bezahlte Nachrichten aus dem Postfach zählen nicht mit. Die Bestenliste rechnet mit `fx_rates` in die Währung des Creators um und lässt Fans ohne Namen weg.
- Mit Freigabe hält `recordAlert` den Alert zurück: `alert_events.released_at` bleibt leer, die Nachricht wartet in `stream_messages`. Erst die Entscheidung (`decideMessage`) gibt ihn frei, abgelehnt ohne die Nachricht.
- Die Moderation braucht kein Konto. Sie öffnet `/stream-freigabe#<Token>`; ein neuer Link oder «Sperren» beendet den alten sofort.
- Zum Vorlesen braucht die API das Programm `espeak-ng`. Es erhält den Text über die Standardeingabe und nichts verlässt den Server. Fehlt es, spricht der Browser der Quelle, sofern er eine Stimme hat; OBS hat meist keine.

## Kanäle bei Twitch, YouTube und Kick

Unter `/studio/kanaele` verknüpft ein Creator seine Kanäle. Regeln stehen in `packages/core/src/channels.ts`, die Anbindung an die drei Plattformen in `integrations.ts`, der Abgleich in `packages/db/src/channels.ts`.

- Zugangsdaten: `TWITCH_`, `YOUTUBE_` und `KICK_CLIENT_ID` samt `_CLIENT_SECRET`, gleich in API, Worker und Cron. Eine Plattform ohne beide Werte bietet das Studio nicht an. Rückkehradresse bei der Plattform: `<WEB_ORIGIN>/v1/integrations/<twitch|youtube|kick>/callback`.
- Webhooks: `<WEB_ORIGIN>/webhooks/twitch` meldet der Worker selbst an. `<WEB_ORIGIN>/webhooks/kick` trägt man bei Kick in der App ein. Beide brauchen eine öffentliche Adresse mit HTTPS, lokal kommt also nichts an.
- Die Tokens liegen verschlüsselt in `integration_accounts` (Schlüssel aus dem Geheimnis der jeweiligen Plattform; wechselt es, müssen Creator neu verknüpfen). Weist eine Plattform sie zurück, gilt der Kanal als getrennt, und die Einstellungen bleiben.
- Jede Meldung steht einmal in `integration_events`. Der Worker macht daraus den Live-Status, Alerts und die Antwort im Chat. Nachrichten aus dem Chat speichern wir nicht.
- YouTube meldet nichts von selbst. Der Worker fragt nach, mindestens alle zwei Minuten und je mehr Kanäle, desto seltener, damit das Tageskontingent von 10'000 Einheiten reicht.
- Verknüpfte Kanäle stehen als Link unter dem Namen auf der Creator-Seite (`channels` der öffentlichen Seite), auch ohne laufenden Stream und wenn die Plattform uns nicht mehr zulässt. `live` nennt nur, was gerade läuft. Für beides gilt der Schalter `show_live`.
- Die E-Mail «ist live» geht zwei Minuten nach dem Beginn raus, falls der Stream noch läuft, höchstens einmal in zwölf Stunden je Creator.
- Der Chat-Befehl nennt die Creator-Seite mit `?von=<Plattform>`. Sie zeigt dann nur den Stream dieser Plattform, weil Twitch Verweise auf Livestreams anderswo untersagt.
- Tests bilden die Plattformen mit `createFakePlatforms` (`@aera/core/testing-channels`) nach.

## Rollen bei Discord

Unter `/studio/discord` verbindet ein Creator seinen Server und ordnet jeder Stufe eine Rolle zu. Mitglieder treten unter `/mitgliedschaften` bei. Die Anbindung steht in `packages/core/src/discord.ts`, der Abgleich in `packages/db/src/discord.ts`.

- Zugangsdaten: `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` und `DISCORD_BOT_TOKEN`, gleich in API, Worker und Cron. Fehlt einer, bietet das Studio Discord nicht an.
- Bei Discord braucht die Anwendung einen Bot mit «Public Bot» und «Requires OAuth2 Code Grant», aber keine «Privileged Gateway Intents». Rückkehradresse: `<WEB_ORIGIN>/v1/discord/callback`.
- Der Worker vergleicht jede Minute die laufenden Stufen mit den vergebenen Rollen. Kauf, Kündigung und Geschenke müssen darum nichts melden. Er nimmt nur Rollen weg, die er selbst vergeben hat.
- Tokens speichern wir keine. Jenes des Mitglieds gilt nur für den Beitritt und wird danach widerrufen.
- Trennt der Creator den Server, geht der Bot, und vergebene Rollen bleiben dort. Trennt ein Mitglied sein Konto oder löscht es, verliert es sie.
- Tests bilden Discord mit `createFakeDiscord` (`@aera/core/testing-discord`) nach.

## Web-App und Mitteilungen

- Die Plattform lässt sich als Web-App installieren (`app/app.webmanifest`, `public/sw.js`), die Seite eines einzelnen Creators nicht. In der installierten App leitet `components/web-app.tsx` Klicks auf `name.<Domain>` nach `/c/name` um. Sonst öffnete das Gerät dafür ein zweites Fenster, auf dem iPhone ohne Anmeldung.
- Der Service Worker läuft nur für Angemeldete. Ohne Verbindung zeigt er `/offline`. Diese Seite kommt ohne Skripte und Dateien aus.
- Die Leseliste (`/leseliste`, Tabelle `reading_list_items`) liegt beim Konto. Jedes Gerät gleicht sich beim Öffnen einer Seite der Hauptdomain ab (`lib/reading-list.ts`): Es speichert je Beitrag eine Seite ohne Skripte aus `/leseliste/offline/<id>` samt Bildern. Ohne Verbindung zeigt der Service Worker die Liste, wo sonst `/offline` stünde.
- Gespeichert bleibt nur, was die Person beim letzten Abgleich lesen durfte. Nach dem Abmelden löscht das Gerät alles, ohne Abgleich nach 30 Tagen. Audio, Video und Dateien gibt es nur mit Verbindung.
- Mitteilungen (Web Push) brauchen `VAPID_PRIVATE_KEY` in API und Worker. Den öffentlichen Schlüssel leitet `@aera/core/push` daraus ab. Auf iPhone und iPad gibt es sie erst in der installierten App.
- Ein Gerät hängt an seiner Sitzung (`push_subscriptions.session_id`): Wer sich dort abmeldet, bekommt nichts mehr. Nach der nächsten Anmeldung desselben Kontos meldet sich das Gerät selbst wieder an.
- Verschickt wird über die Warteschlange `push` (`apps/worker/src/push.ts`). Eine neue Art braucht einen Eintrag in `pushJob` (`@aera/core/queues`), in `notices` und, wenn sie einstellbar sein soll, in `NOTIFICATIONS` (`@aera/core/page`). Der Worker prüft beim Versand nochmals, ob der Anlass noch gilt.
- Der Worker ruft die Adresse auf, die das Gerät nennt. Darum lässt `isPushEndpoint` nur die Dienste der Browser zu.

## Admin-Bereich

- `/admin` öffnet sich nur mit einer Rolle und zweitem Faktor. Routen legen die Rolle mit `config.role` fest: `moderator` oder `admin`; ein Admin darf alles, was die Moderation darf. Auszahlungen anhalten und das Protokoll lesen darf nur ein Admin.
- Rechte vergeben Admins unter `/admin/konten`, die eigenen ändert immer jemand anderes. Den ersten Admin gibt es nur über den Server: im Ordner der API `node dist/set-role.js admin <E-Mail>`, zurücknehmen mit `none`. Das Konto muss es schon geben.
- `/admin/konten` zeigt alle Konten (A-12). Löschen läuft über denselben Weg wie im Konto (`deletion_requests`, mit `by_staff`), nachts durch den Cron. Eigene Mitgliedschaften und den Tarif kündigt dabei der Worker.
- Jede Handlung schreibt mit `audit()` einen Eintrag in `audit_log`, in derselben Transaktion. Die Datenbank verhindert Ändern und Löschen.
- Gemeldet wird unter `/melden`, auch ohne Konto; `reportUrl` in `apps/web/lib/site.ts` baut den Link. Die Fristen stehen in `packages/core/src/moderation.ts`.
- Massnahmen setzen den Status des Inhalts auf `blocked`, den von Seite oder Konto auf `suspended`. Beim Aufheben gilt wieder der Stand von vorher (`previous_status`). Wer neue Wege baut, einen Status zu ändern, darf `blocked` und `suspended` nicht überschreiben.
- Unter «Creator» wird jede Seite vor der ersten Auszahlung gesichtet. Ohne `review_status = 'approved'` überweist der Worker nichts. In der Warteschlange stehen Seiten, die online sind oder auf Geld warten. Nach einer Ablehnung kann der Creator um eine neue Sichtung bitten.
- Die Support-Ansicht zeigt nur Admins ein Konto, nur lesend, 30 Minuten lang und nur mit Grund. Jeder Abruf steht im Protokoll.
- Jeder fertige Upload kommt in die Warteschlange unter `/admin/uploads` (`content_scans`, Art `manual_sample`). Er ist in dieser Zeit schon sichtbar. Anhänge privater Nachrichten bleiben aussen vor.
- Vorher prüft der Worker automatisch (`scan.ts`): ClamAV jede Datei auf Viren (`CLAMAV_HOST`), Shield von Project Arachnid Bilder und Videos auf bekannte Missbrauchsdarstellungen (`SHIELD_USERNAME`, `SHIELD_PASSWORD`). Erst danach ist ein Upload `ready`. Ein Treffer sperrt die Datei sofort, ohne Person dahinter (`moderation_actions.created_by` leer); aufheben lässt er sich unter «Massnahmen». Das Original bleibt als Beleg im Bucket. Bei Viren erhält der Creator eine E-Mail, bei Shield erhalten sie nur die Admins.
- Ist ein Dienst nicht eingerichtet oder nicht erreichbar, geht der Upload trotzdem durch. `scan_missing` holt die Prüfung jede Minute nach, auch für alles, was vor der Einrichtung schon da war. Anhänge privater Nachrichten prüft nur ClamAV, sie gehen nicht an Shield.
- ClamAV läuft als eigener Container (`clamav` in `docker-compose.yml`, auch für ARM) und holt neue Signaturen selbst von `database.clamav.net`. Er hört nur im internen Netz.
- `/admin/zahlungen` zeigt Rückbuchungen, Erstattungen und was Stripe als riskant einstuft. Erstatten läuft über denselben Weg wie im Studio; Beweise zu einer Rückbuchung reicht man bei Stripe ein.
- `/admin/server` zeigt den Zustand des Servers nur zum Ansehen. Den Bericht schreibt der Server selbst (`deploy/vps/server-bericht.py`), die API liest die Datei aus `SERVER_REPORT_FILE`. Neue Warteschlangen gehören in `QUEUES` (`packages/core/src/queues.ts`), sonst fehlen sie dort.
- Kennzahlen rechnen direkt aus Zahlungen und Kontobuch, Tage beginnen um Mitternacht in Zürich. Der Trichter zum Einrichten zählt nur, wer der Messung zugestimmt hat.
- Schalter stehen in `packages/core/src/flags.ts` und in der Tabelle `feature_flags`; eine Route fragt mit `requireFlag` nach. Fehlt der Eintrag, gilt die Funktion als eingeschaltet.
- Eine Gebührenregel wird nie geändert, sondern durch eine neue abgelöst. Welche gilt, entscheidet der Zeitpunkt der Zahlung; eine Regel für einen Creator geht der allgemeinen vor.
- Hinweise (`system_messages`) stehen über jeder Seite, auch über den Seiten der Creator.
- Die betroffene Person erhält eine E-Mail mit der Begründung. Ist `SUPPORT_EMAIL` beim Worker gesetzt, steht darin auch, wohin sie sich wenden kann.

## Design der Creator-Seite

- `/studio/design` ändert `themes`. Klassen und Farben jeder Creator-Seite kommen aus `pageLook` (`apps/web/lib/color.ts`), Schriften und Logo aus `app/design.css`. Eine neue Schrift braucht einen Eintrag in `PAGE_FONTS` (`packages/core/src/theme.ts`), in `openapi.yaml`, in `design.css` und in den Texten.
- Mit eigenem Hintergrund leitet `palette` alle Töne aus zwei Farben ab und hält jeden Text über Kontrast 4.5. Ohne ihn gelten die Farben aus `globals.css`; `scheme-light` und `scheme-dark` legen die Helligkeit fest.
- Der Hinweis «Erstellt mit Ovateo» lässt sich nur im Pro-Tarif ausblenden (`plan_required`). Der Schalter steht im selben Bereich. Endet Pro, erscheint der Hinweis wieder.

## Mehrsprachige Seiten

- Die Oberfläche, das Hilfecenter und die Anmeldelinks unterstützen Deutsch, Englisch, Spanisch, Französisch, Italienisch, Niederländisch und Portugiesisch. `PAGE_LOCALES` in `packages/core/src/translation.ts` ist die gemeinsame Liste für Web und API.
- Beim ersten Aufruf entscheidet `Accept-Language` mit den Gewichtungen des Browsers. Regionale Varianten wie `fr-CH` und `pt-BR` verwenden die passende Grundsprache. Ohne passenden Eintrag gilt standardmässig Deutsch. Eine manuelle Auswahl im Sprachmenü hat Vorrang. «Automatisch» entfernt das Sprach-Cookie der aktuellen Domain.
- Die Texte liegen unter `apps/web/messages`. `apps/web/lib/languages.test.ts` vergleicht die Sprachdateien und prüft unter anderem Platzhalter und die Hilfesuche. Die Rechtstexte unter `apps/web/legal` sind in allen sieben Sprachen verfügbar.
- Transaktionsmails, Belege, Monatsabrechnungen und Zertifikate unterstützen alle sieben Sprachen. E-Mails verwenden die gespeicherte Sprache des Empfängers, bei Terminbuchungen und Wartelisten die Sprache der Anmeldung. Für [Rechnungen und Belegmails von Stripe](https://docs.stripe.com/invoicing/customize#customer-preferred-languages) übergibt die API die Kontosprache beim Anlegen des Stripe-Kunden und beim Speichern der Sprache im Profil.
- Die Flaggenbilder im Sprachmenü stammen von [Flagpedia](https://flagpedia.net/download/api) und werden lokal ausgeliefert.
- `creators.locale` bezeichnet die Originalsprache. Unter `/studio/sprachen` können Creator für jede weitere Sprache einen eigenen Entwurf bearbeiten und veröffentlichen. Das betrifft Profil, Abschnitte, Mitgliedschaften, Produkte und Link-Seiten. Beiträge bleiben in ihrer Sprache.
- `page_translations` enthält je Creator und Zielsprache die Übersetzungen der Originaltexte. Wenn sich ein Original ändert oder die Übersetzung fehlt, erscheint das Original. Neue lesbare Felder in Abschnitten gehören in `KEYS` in `packages/core/src/translation.ts`.
- Die API übersetzt mit `translator` beim Ausliefern der öffentlichen Seite. Belege und Bestellungen nennen die Originalnamen. `?sprache=fr` öffnet die französische Fassung. Jede veröffentlichte Sprache hat eine eigene Adresse für Suchmaschinen (`hreflang`).

## Link-Seite und Suchmaschinen

- `/studio/links` und `/studio/suche` ändern die Seiten `links` und `home` eines Creators. Besucher sehen die Link-Seite unter `name.<Domain>/links`, mit `LINK_ORIGIN` zusätzlich unter `<kurze Domain>/name`.
- Die Link-Seite besteht aus Bausteinen (`packages/core/src/link-page.ts`), je einer Zeile in `page_sections`; ihr Aussehen steht in `pages.settings`. Was dort fehlt, folgt dem Design der ganzen Seite.
- Der Editor sichert nur vollständige Bausteine. Fehlt etwas, bleibt der letzte vollständige Stand auf der Seite.
- Die Bausteinbibliothek lässt sich durchsuchen und nach Kategorien filtern. Ein Highlight kombiniert ein Bild mit einem Aufruf, eine Sammlung bündelt bis zu 24 Links. Stimmen zeigen bis zu zwölf Zitate. Für den Vorher-nachher-Vergleich braucht es zwei Bilder. Unter «Aussehen» gibt es eine eigene Kurzbeschreibung und die Wahl zwischen Raster und Liste für Angebote und Beiträge.
- Die grosse Vorschau erlaubt das Ausprobieren von Suche, Merklisten, Sammlungen, Zitaten und Vergleichen. Änderungen an Bausteinen lassen sich im geöffneten Editor bis zu 50 Schritte zurücknehmen.
- Die öffentliche Suche erscheint ab vier Einträgen oder sobald eine Sammlung vorhanden ist. Die Merkliste speichert nur Kennungen pro Seite und Browser unter `ovateo.links.<Seiten-ID>`. Die Vorschau schreibt keine Favoriten. `hide_tools` blendet Suche, Filter und Merkliste aus.
- Bei gesperrten Links (Code, ab 18, Follower) nennt die öffentliche Seite die Adresse nicht; erst `POST /v1/link-blocks/:id/open` gibt sie heraus. «Ab 18» ist eine Angabe der Besucher, keine Prüfung.
- Player von YouTube, Spotify und anderen laden erst nach einem Klick, vorher erfährt der Dienst nichts.
- Weitere Link-Seiten sind Zeilen in `pages` mit einem `slug` und liegen unter `/links/<slug>` oder `<LINK_ORIGIN>/<name>/<slug>`. Ihre Zahlen stehen in `analytics_daily` mit `<Kennung der Seite>|` vor der Dimension.
- Anfragen aus dem Kontaktformular stehen in `link_requests` und im Studio unter «Anfragen». Eine E-Mail gibt es nur zur ersten ungelesenen, damit eine Flut das Kontingent nicht aufbraucht. Der Cron löscht sie nach einem Jahr.
- Termine stehen in `link_bookings`, freie Zeiten rechnet `packages/core/src/booking.ts` aus den Angaben des Bausteins. Der Worker schickt beiden Seiten eine E-Mail mit Kalenderdatei. Der Link darin öffnet `/termin#<Token>`, wo die Person absagen kann. Auch Termine löscht der Cron nach einem Jahr.
- Beim Umzug von Linktree kopiert der Creator seine Seite selbst und fügt sie ein (`apps/web/lib/link-import.ts`). Der Server liest dort nie: Linktree verbietet in seinen Bedingungen, dass Programme Profile auslesen.
- Aufrufe und Klicks zählen als Tageswerte in `analytics_daily` (`links_views`, `links_devices`, `links_clicks`), ohne Cookies und ohne Angaben zu einzelnen Besuchern.
- Titel, Vorschaubild und strukturierte Daten kommen aus `apps/web/lib/seo.ts`. Seiten im Entwurf sind nicht öffentlich und stehen in keiner Sitemap; von bezahlten Inhalten erscheint nur, was auch ohne Kauf zu lesen ist.
- Ohne eigenes Bild zeichnet `/vorschaubild` eine Karte in den Farben der Seite. Neue öffentliche Bilder bekommen die Fassung `og_image` (JPEG, 1200 × 630), ältere fallen auf `display` zurück.
- Jede Creator-Adresse hat ihre eigene `sitemap.xml` und `robots.txt`. Die Hauptdomain nennt nur ihre eigenen Seiten.
- Unter `/studio/suche` sehen Creator die Hauptadresse, den Status der Veröffentlichung und die Vorschau. Der Titel fällt auf den Namen zurück, die Beschreibung auf die Kurzbeschreibung oder den sichtbaren «Über mich»-Text. Die öffentliche Suche unter `/entdecken` berücksichtigt auch die beiden Suchfelder und verlinkt die aktive Hauptdomain.
- Die Sitemaps für Ovateo und das Hilfecenter enthalten die sieben Sprachfassungen. Bei Creatorn haben nur die übersetzbaren Seiten eigene Adressen je veröffentlichter Sprache. Beiträge, Diskussionen und Aktionen behalten eine einzige Hauptadresse. Umgeleitete Link-Seiten entfallen.
- Nach einer Veröffentlichung lassen sich Erreichbarkeit und Indexierung mit der URL-Prüfung in der Google Search Console kontrollieren. Die Vorschau im Studio zeigt die hinterlegten Angaben. Welche Seiten Google in der Suche und in KI-Antworten anzeigt, entscheidet Google.

## Kurzlinks und Herkunft

- `/l/<code>` leitet auf die Seite des Creators und gibt Kurzlink und UTM-Angaben in der Adresse mit (`?l=`, `utm_*`). Die Seite reicht sie beim Weiterklicken weiter; auf dem Gerät wird nichts gespeichert. Die Kasse liest sie mit `purchaseSource` (`apps/web/lib/visit.ts`).
- Jeder Aufruf meldet sich bei `POST /v1/visits` und erhöht Tageswerte in `analytics_daily`: `page_views`, `visits` je Kanal, `link_clicks` je Kurzlink. Je Beitrag zählt `post_stats_daily`; die Herkunft `page` heisst dort: von der Seite des Creators. Eigene Besuche, Suchmaschinen und Neuladen zählen nicht.
- Käufe und Umsatz eines Kurzlinks kommen aus `orders`, `subscriptions` und `payments` über `tracking_link_id`.

## Privater Podcast-Feed

- Schaltet der Creator es unter `/studio/einstellungen` ein (`creators.podcast_enabled`), holt sich jeder angemeldete Fan unter `/bibliothek/podcasts` eine eigene Adresse `/v1/podcast/<geheim>`. Der Feed enthält das Audio aller Beiträge, die `can_access` ihm gerade öffnet, höchstens 300 Folgen.
- Das Geheimnis entsteht aus `podcast_feeds.id`, `version` und `APP_SECRET` und steht weder in der Datenbank noch im Protokoll der API. Eine neue Adresse erhöht `version`.
- Jede Folge leitet nach erneuter Prüfung auf einen Link zum Bucket, der vier Stunden gilt. Laden an einem Tag mehr als 20 Anschlüsse über denselben Feed, bekommen weitere eine Absage.
- Die Kennung einer Folge (`guid`) darf sich nie ändern, sonst erscheint sie in den Apps doppelt.

## Wasserzeichen in Downloads

- Schaltet der Creator es unter `/studio/einstellungen` ein (`creators.watermark_downloads`), tragen PDF, JPG, PNG und WebP bis 60 MB beim Herunterladen Name und Code der Person (`packages/core/src/watermark.ts`). Eine E-Mail-Adresse steht nie darin. Audio und Video sind nicht betroffen; Gäste ohne Konto, der Creator selbst und das Team von Ovateo bekommen das Original.
- `POST /media/:id/link` antwortet mit 202, bis der Worker die Kopie gezeichnet hat (Warteschlange `watermarks`, `apps/worker/src/watermark.ts`). Der Browser fragt jede Sekunde nach. Kopien liegen unter `copies/` im Bucket, der Cron löscht sie nach einem Tag.
- `download_marks` behält den Code, damit der Creator nachsehen kann, wer die Datei geladen hat. Lässt sich eine Datei nicht zeichnen, etwa ein verschlüsseltes PDF, gibt es einen Tag lang das Original.

## Kauf-Buttons für andere Websites

- `/studio/knoepfe` erzeugt einen Link als HTML mit eigenem Aussehen (`packages/core/src/buy-button.ts`). Es gibt kein Skript und keinen Rahmen: Die Kasse öffnet sich immer auf der Seite des Creators, denn `frame-ancestors` verbietet das Einbetten.
- `/kaufen/tip`, `/kaufen/tier.<id>` und `/kaufen/product.<id>` auf der Adresse des Creators suchen den heutigen Preis und leiten in die Kasse. Diese Adressen stehen auf fremden Websites und dürfen sich nie ändern. Gibt es das Angebot nicht mehr, erscheint die Seite.

## Eigene Domain

- `/studio/domain` verbindet bis zu fünf Domains. Nötig sind ein A- oder CNAME-Eintrag und ein TXT-Eintrag, der den Besitz beweist. Erst danach ist eine Domain für andere vergeben.
- Der Worker prüft jede Minute (`packages/db/src/domains.ts`): `pending_dns`, dann `issuing_certificate`, dann `active`. Er fragt die Nameserver der Domain selbst (`packages/core/src/dns.ts`), damit neue Einträge sofort gelten. Eine aktive Domain fällt erst nach zwei gescheiterten Prüfungen weg.
- Das Zertifikat holt der Server: `deploy/vps/README.md`. `active` heisst, dass HTTPS wirklich antwortet.
- `proxy.ts` zeigt unter der eigenen Domain die Seite und leitet weitere Domains auf die Hauptadresse um. `siteUrl` (API) und `url` der öffentlichen Seite nennen die Hauptadresse; `siteLinks` bleibt auf der Adresse, die gerade offen ist.
- Kaufen führt von einer eigenen Domain auf `name.<Domain>` und öffnet dort die Kasse (`?kaufen=…`), damit der Zugang danach gilt.
- Anmelden und Folgen laufen auf der Hauptdomain und führen danach auf `name.<Domain>` zurück, denn das Sitzungs-Cookie gilt auf einer fremden Domain nicht.

## Creator wirbt Creator

- `/w/<code>` führt zur Registrierung. Der Code reist in der Adresse mit (`?werber=`), auch durch die Anmeldung per E-Mail, und zählt, wenn Schritt 1 den Creator anlegt.
- Der Anteil steht im Kontobuch (`ledger_entries`, Konto `referral_share`). `bookReferralShare` läuft mit jeder Buchung einer Zahlung, Erstattung oder Rückbuchung in derselben Transaktion.
- Der Worker überweist ihn am Monatsanfang (`planReferralShares` in `apps/worker/src/settlement.ts`), je Creator und Währung einmal und nur an geprüfte Creator mit aktiver Auszahlung; sonst sammelt er sich an. Erstattungen kürzen die nächste Überweisung. Diese Überweisungen hängen an keiner Zahlung und brauchen verfügbares Guthaben auf dem Stripe-Konto der Plattform; fehlt es, versucht der Worker es stündlich wieder. Automatische Auszahlungen der Plattform dürfen das Konto darum nicht leeren.

## Empfehlungen

- Fans werben Fans (W-4): Der Creator schaltet das Programm unter `/studio/empfehlungen` ein und wählt Freimonat oder Guthaben (`fan_referral_programs`). Follower finden ihren Link unter `/empfehlen`. `/e/<code>` leitet auf die Seite weiter, der Code reist als `?von=` mit und geht erst mit dem Kauf an die API (`referralCode` in `apps/web/lib/visit.ts`).
- Die erste Zahlung einer geworbenen Person merkt eine Belohnung vor (`planReward`), im selben Schritt wie die Zahlung. Der Worker gibt sie nach 14 Tagen frei (`releaseRewards`), sofern nichts erstattet ist. Ein Freimonat verschiebt bei Stripe die nächste Abbuchung und wartet bis zu einem Jahr auf eine laufende Mitgliedschaft. Die Grenzen stehen in `packages/core/src/growth.ts`.
- Guthaben (`credits`) ist ein Journal je Fan, Creator und Währung. Es gilt nur für Beiträge und Produkte und lässt sich nicht auszahlen. Die Kasse zieht es zuletzt ab, also nach einem Rabattcode; `orders.total_minor` ist der Rest, `credit_minor` der eingelöste Teil. Deckt es alles, schliesst die API die Bestellung ohne Stripe ab. `alignCredit` gibt es bei Abbruch und voller Erstattung zurück.
- Creator empfehlen sich gegenseitig (W-5, `creator_recommendations`): Eine Seite fragt an, die andere sagt zu. Erst dann stehen beide auf der Seite des anderen. Wer ablehnt, wird von derselben Seite nicht nochmals gefragt. Geld fliesst keines.

## Aktionsseiten

- `/aktion/<slug>` (W-6, `campaign_pages`) kündigt eine Stufe, ein Produkt oder einen Beitrag an. Vor dem Start nennt die API das Angebot nicht. Die Seite selbst verkauft nichts zu früh oder zu spät: Zu kaufen ist, was veröffentlicht ist, und das steuert der Creator beim Angebot.
- Auf die Warteliste kommen Angemeldete mit einem Klick, alle anderen nach der Bestätigung unter `/warteliste`. Zum Start schickt der Worker genau eine E-Mail, aber erst, wenn das Angebot zu kaufen ist (`queueWaitlists`). Der Cron löscht die Adressen eine Woche danach (`cleanUpWaitlists`).

## Fans

- Jedes Konto ist zuerst ein Mitgliedskonto und landet nach dem Anmelden unter `/uebersicht` (F-10); eine eigene Seite kommt freiwillig über `/start` dazu. Dort stehen die neuen Beiträge aller Creator, denen man folgt oder bei denen man Mitglied ist (`GET /v1/feed`), auch gesperrte, aber nur mit dem, was auf der Seite des Creators ebenfalls zu sehen ist.
- `/entdecken` (F-11) zeigt alle Seiten, die online sind und bei der Sichtung nicht abgelehnt wurden, auch ohne Konto (`GET /v1/creators`, `apps/api/src/lib/discover.ts`). Die Suche geht über Name, Adresse und Beschreibung, die Themen über `creators.creator_types`. Die neusten Seiten stehen zuerst, Zahlen zu Followern gibt es nicht.
- Registrieren auf der Seite eines Creators (F-12, `components/join.tsx`) schickt einen Anmelde-Link, der sich das Folgen merkt (`login_tokens.follow_creator_id`). Erst das Öffnen des Links legt es an. Auf einer eigenen Domain führt der Knopf auf die Hauptdomain, weil die Anmeldung dort nicht gilt.
- Kommentare und Reaktionen (I-7) sieht und schreibt nur, wer Zugang zum Beitrag hat. Antworten stehen eine Ebene tief; wem eine Antwort in der Unterhaltung gilt, steht in `comments.reply_to_id` und erscheint als @Name. Dazu kommen bis vier Bilder oder Videos (`comment_media`), geprüft und begrenzt wie im Forum (Zweck `community`, 50 MB, drei Minuten). Wie viele es sind und welche Smileys als Reaktion gelten, steht in `packages/core/src/page.ts`.
- Kommentare verwaltet der Creator unter dem Beitrag und unter `/studio/kommentare`, im Team auch die Rolle Moderation: beantworten, verbergen, löschen, einen anpinnen, Personen sperren und das Kommentieren je Beitrag ausschalten. Verborgenes sehen nur noch er und wer es geschrieben hat. Sperren (`community_bans`) und Wortfilter (`word_filters`) gelten gemeinsam mit den Foren. `blocked` setzt allein die Plattform, dann ist der Kommentar für alle weg. Neue Kommentare meldet die Glocke im Studio und, wo eingeschaltet, das Gerät, nie eine E-Mail (`community_notices`, Art `post_comment`, abschaltbar im Konto). Der Cron entfernt Gelöschtes samt Dateien nach 30 Tagen endgültig (`purgeComments`).
- Die Bibliothek (F-4) liegt unter `/bibliothek` auf der Hauptdomain und zeigt, wem man folgt, wo man Mitglied ist und was man gekauft hat. Einzeln Gekauftes bleibt auch nach dem Archivieren offen. Angemeldete setzen Audio dort fort, wo sie aufgehört haben (`content_progress`). Neue Bereiche für Fans kommen in `components/fan-shell.tsx` dazu.
- Ein Profilbild wählt jede Person im Konto unter «Profil» (`users.avatar_media_id`, Zweck `avatar`, höchstens 512 Pixel). Es steht bei ihren Kommentaren, in Foren und Chats, im Postfach und in der Mitgliederliste des Creators, unter `/studio/kommentare` und unter `/admin/konten`; ohne Bild stehen die Anfangsbuchstaben oder ein Avatar aus dem Paket des Creators. Creator treten überall mit dem Bild ihrer Seite auf. Ein Bild sehen alle, solange es jemand trägt. Der Cron löscht ersetzte und entfernte nach einem Tag (`cleanUpAvatars`).
- Avatar-Pakete (`/studio/avatare`, `creators.avatar_pack`, Bilder mit Nano Banana 3 erzeugt): Wählt der Creator eines der fünf Pakete, bekommt jedes Mitglied ohne eigenes Bild auf seiner Seite und in seinem Studio eines der 32 Motive daraus. Welches, folgt aus der Kennung der Person (`packages/core/src/avatar-packs.ts`), darum bleibt es immer dasselbe und braucht keine Tabelle. Die API liefert Bilder von Mitgliedern nur über `memberImage` und `memberImages` (`apps/api/src/lib/images.ts`); neue Stellen nehmen dieselben. Die Dateien liegen unter `apps/web/public/avatare` und gelten im Browser ein Jahr. Ein weiteres Paket braucht 32 Bilder, einen Eintrag in `AVATAR_PACKS`, die Prüfregel in der Datenbank, `openapi.yaml` und die Texte.
- Eigene Avatar-Pakete (`avatar_packs`, `avatar_pack_images`, gewählt über `creators.own_avatar_pack_id`): Der Creator lädt unter `/studio/avatare` bis zu 10 Pakete mit je 1 bis 64 Bildern hoch, JPG, PNG oder WebP bis 5 MB und mindestens 256 Pixel auf der kürzeren Seite. Die Grenzen stehen in `packages/core/src/avatar-packs.ts`, die Anleitung im Studio liest sie von dort. Der Worker schneidet quadratisch auf 512 Pixel zu. Jedes Bild erhält je Person eine Punktzahl, das höchste gewinnt (`pickAvatar`): Ändert sich ein Paket, behalten fast alle ihr Gesicht. Jeder sieht ein Bild, sobald es in einem Paket steckt; gesperrte fallen heraus. Was in keinem Paket mehr steckt, löscht der Cron nach einem Tag (`cleanUpAvatars`).
- Benachrichtigungen (F-6) stehen im Konto je Creator und Art. Neue Beiträge hängen allein an `follows.email_opt_in_at`, alle anderen Arten an `notification_prefs`. Eine weitere Art kommt in `FAN_NOTIFICATIONS` dazu, sobald der Worker sie verschickt. Antworten auf Kommentare gehen eine Minute später hinaus, damit man sie noch ändern oder löschen kann.
- Datenexport und Löschung (F-7) stehen im Konto unter «Datenschutz». Der Worker legt den Export als JSON in den Bucket, der Cron entfernt ihn nach 7 Tagen. Eine Löschung führt der Cron 14 Tage nach dem Antrag aus: Er entfernt Dateien und Angaben zur Person, die Zeile in `users` bleibt für Bestellungen und Buchungen stehen (`packages/db/src/deletion.ts`). Wer eine neue Tabelle mit Angaben zu Personen anlegt, ergänzt sie dort und in `apps/worker/src/personal-data.ts`. Eigene Mitgliedschaften und den eigenen Tarif kündigt man vorher selbst.
- Löscht ein Creator sein Konto, verkauft seine Seite ab dem Antrag nichts mehr, und der Worker kündigt die Mitgliedschaften auf das Ende der bezahlten Zeit. Gelöscht wird erst, wenn alle abgelaufen, das Geld überwiesen und Rückbuchungen entschieden sind. Einzeln Gekauftes behalten die Käufer in der Bibliothek, unter «Gelöschte Seite». Ein offener Anteil fürs Werben verfällt.
- Mitgliedschaften (F-5, B-2, B-3) liegen unter `/mitgliedschaften`, Zahlungen mit Beleg unter `/kaeufe`. Kündigen braucht zwei Klicks. Nur wer einen Grund nennt, sieht einmal ein Angebot; «Trotzdem kündigen» steht gleich daneben. Was ein Wechsel kostet und ab wann er gilt, sagt allein die API.
- Den persönlichen Rabatt beim Kündigen legt der Creator unter `/studio/angebote` fest (`creators.retention_percent_off`, `retention_months`). Er kommt beim Grund «zu teuer» vor der tieferen Stufe und der jährlichen Zahlung, nur auf Monatspreise und höchstens einmal in zwölf Monaten (`mayRetain`). Es gilt der gezeigte Rabatt (`offers`), einen Tag lang. Ein Wechsel auf jährliche Zahlung beendet jeden laufenden Rabatt.

## Foren

- Ein Creator legt Foren unter `/studio/forum` an, Besucher sehen sie unter `name.<Domain>/forum`. Lesen, Themen erstellen und Antworten haben je eigene Regeln in `forum_access_rules`; `can_access` prüft sie wie bei Beiträgen, auch für Bilder und Videos aus dem Forum.
- Gesperrte Foren zeigen die Titel, Texte stehen hinter Milchglas und verlassen die API nicht. Mit `titles_public = false` verschwinden auch die Titel. Suchmaschinen erhalten nur, was ohne Anmeldung zu sehen ist.
- Ein Thema mit Verkaufseinstellungen gehört zu einem gewöhnlichen Beitrag (`forum_threads.post_id`). Zugriff, Preis und Kauf kommen von dort.
- Automatische Regeln (`packages/core/src/forum.ts`): Freigabe für Neue, Mindestalter des Kontos, Mindestansehen, Links, Pause zwischen Einträgen, Wortfilter. Was sie zurückhalten, wartet unter `/forum/moderation`.
- Moderatoren gelten für alle Foren eines Creators. Ernannt werden sie einzeln, oder sie haben im Team die Rolle Moderation (ST-9); beides beantwortet `is_moderator` in der Datenbank. Sie schreiben unter ihrem eigenen Namen, nicht im Namen der Seite. Foren einrichten kann nur der Inhaber. Stummgeschaltete lesen weiter, dürfen aber weder schreiben noch abstimmen; Gesperrte sehen nur noch Öffentliches. Entfernen verlangt einen Grund, jeder Schritt steht im Verlauf. Rechtswidriges meldet man zusätzlich der Plattform wie bei Beiträgen.
- Mitteilungen zu Antworten und Erwähnungen stehen unter `/mitteilungen`. Zu einem Thema geht eine E-Mail und eine Mitteilung auf die Geräte, danach erst wieder eine, wenn die Person es geöffnet hat.
- Der Worker liest für Themen mit Link nur Titel und Beschreibung der fremden Seite, nie über private Adressen. Der Cron löscht Entferntes nach 30 Tagen endgültig.
- Eine Fragerunde (FO-18) ist ein Thema vom Typ `questions` mit Zeitraum (`forum_question_rounds`, höchstens 14 Tage) und Preisen (`forum_question_prices`). Nur der Creator eröffnet sie. Einträge der obersten Ebene sind Fragen; ob eine beantwortet ist, sagt eine direkte Antwort des Creators darunter.
- Eine bezahlte Frage wartet bei der Bestellung in `forum_paid_questions` und wird erst mit der Zahlung zu einem Eintrag (`packages/db/src/forum.ts`). Die Antwort gibt die Überweisung frei. Fehlt sie drei Tage nach dem Ende der Runde, oder verschwindet die Frage vorher, erstattet der Worker von selbst (`refundQuestions`). Bezahlte Antworten lassen sich nur noch ändern. Betrag und Frist sehen allein der Creator und wer gefragt hat.
- Das Wiki eines Forums (FO-19) liegt unter `/forum/<Forum>/wiki`. Creator und Moderation schreiben es, lesen dürfen es alle, die das Forum lesen. Wer auf einem alten Stand speichert, bekommt `wiki_changed` statt etwas zu überschreiben. Die letzten 50 Fassungen bleiben in `forum_wiki_revisions`.
- Die Auswertung (FO-20, `apps/api/src/lib/forum-stats.ts`) steht unter `/studio/forum/auswertung`, auch für die Moderation. Aktiv ist, wer schreibt oder wertet, ohne den Creator. Der Vergleich zur Mitgliederbindung erscheint erst ab fünf Mitgliedern je Gruppe und ist ein Zusammenhang, kein Beweis.
- Hochgeladen wird auch von Creator-Adressen aus. Die Freigabe dafür setzt `setup:bucket` vor dem Start der API.

## Chat-Kanäle

- Ein Kanal ist ein Forum mit `forums.kind = 'chat'` und genau einem verborgenen Thema (`forum_threads.type = 'chat'`). Seine Nachrichten sind `forum_comments` darin. Zugriff, Wortfilter, Moderation, Meldungen, Mitteilungen, Export und Löschung gelten darum für Foren und Kanäle gleich. Dazu kommen nur Bilder (`forum_comment_media`), Reaktionen (`forum_reactions`) und der gelesene Stand (`chat_reads`).
- Creator legen Kanäle unter `/studio/chat` an, Besucher finden sie unter `name.<Domain>/chat`. `?nachricht=<id>` führt zu einer Nachricht und öffnet ihre Unterhaltung.
- `/v1/realtime?creator=<handle>` meldet nur Kennungen (`packages/core/src/realtime.ts`), den Inhalt lädt der Browser über die API, die den Zugriff jedes Mal prüft. Die Verbindung kommt auch von `name.<Domain>`, nginx muss WebSockets dort also durchreichen. Steht keine, fragt die Seite alle 15 Sekunden nach.
- Grenzen stehen in `packages/core/src/forum.ts`: 4000 Zeichen, vier Bilder, zehn Reaktionen zur Auswahl, Antworten eine Ebene tief.

## Käufe

- Bestellung, Freischaltung und Buchung stehen in `packages/db/src/purchases.ts`; API und Worker benutzen nur diese Funktionen. `createOrder` legt eine Bestellung an, `completeOrder` schliesst sie nach der Zahlung ab und schaltet frei, `syncSubscription` übernimmt den Stand einer Mitgliedschaft, `recordPayment` und `bookPayment` halten die Zahlung und ihre Verteilung fest. Alle dürfen mehrmals laufen, ohne doppelt zu wirken.
- Was nach einem Kauf sonst noch geschieht, gehört in `completeOrder` oder `syncSubscription`, damit es in derselben Transaktion läuft.
- Eine Bestellung hat genau eine Position. Trinkgeld schaltet nichts frei. Kauf und Abo machen zum Follower (`source = 'checkout'`), ohne Zustimmung zu E-Mails.
- Gebühren kommen aus `fee_rules`, je Tarif und Erlösart. Die Einträge im Kontobuch ergeben je Zahlung null; das prüft die Datenbank.

## Rabattcodes und Aktionen

- Creator legen sie unter `/studio/rabatte` an (`promo_codes`): 5 bis 90 %, für alles mit festem Preis, eine Art oder ein einzelnes Angebot. Danach lassen sich nur noch Ende und Höchstzahl ändern. «Beenden» archiviert den Code, sein Name ist dann wieder frei.
- `?rabatt=<Code>` an jeder Seite des Creators füllt das Feld in der Kasse aus. Ein ungültiger Code hält den Kauf an, statt still zum vollen Preis zu verkaufen.
- Jede Person löst einen Code einmal ein. `claimPromo` (`apps/api/src/lib/discount.ts`) hält die Einlösung frei, bevor die Bestellung entsteht; gescheiterte und abgelaufene Käufe geben sie wieder frei.
- Bei einmaligen Käufen steht der Nachlass in `orders.discount_minor`. Bei Mitgliedschaften entsteht ein persönlicher Rabatt in `offers` (`kind = 'promo'`) samt Gutschein bei Stripe, bei jährlicher Zahlung nur für die erste Rechnung.
- Eine befristete Aktion ist ein Eintrag in `promo_codes` ohne `code`, dafür mit `name` und Ende. Sie gilt von selbst, je Person beliebig oft. Die Seite bekommt sie als `sale` am Preis (`salePrice`) und zeigt daneben den normalen.
- Rabatte lassen sich nicht zusammenlegen, es gilt der höhere. Kein Preis fällt unter CHF 1. Trinkgeld, freie Preiswahl und Nachrichten haben keinen Rabatt.

## Probezeit

- `tiers.trial_days` (1 bis 14 Tage) gilt für neue Mitglieder, einmal je Person und Creator (`trialFor`). Stripe führt sie als `trial_period_days`; bezahlt wird erst danach, eine Karte ist aber von Anfang an hinterlegt.
- Zugang gibt es ab dem ersten Tag. Als Umsatz zählt die Mitgliedschaft erst mit der ersten Zahlung (`trial_converted_at`).
- Der Worker schickt eine E-Mail zum Beginn und eine zwei Tage vor dem Ende (`@aera/db/trials`).

## Geschenk-Mitgliedschaften

- Eine Stufe lässt sich für 1, 3, 6 oder 12 Monate verschenken (`tiers.giftable`), ausser sie hat begrenzte Plätze. Es ist eine einmalige Bestellung (`order_items.kind = 'gift'`) mit einer Zeile in `gifts`; die Gebühr entspricht der einer Mitgliedschaft.
- Der Code steht in der Adresse `/geschenk/<Code>`. Wer schenkt, sieht ihn nach der Zahlung, in der E-Mail und unter «Käufe». Mit `recipient_email` schickt der Worker das Geschenk direkt.
- `redeemGift` (`@aera/db/gifts`) macht daraus ein Zugriffsrecht mit `source_type = 'gift'` und Enddatum. Weitere Geschenke derselben Stufe schliessen daran an. Eine volle Erstattung entzieht den Zugang.

## Verkaufsregeln je Beitrag

- `posts.sales_rules` (Aufbau und Rechenregeln in `packages/core/src/sales-rules.ts`) enthält Mitgliederpreis, Einführungspreis, Stückzahl, Preis der ersten Käufer, Miete, späteren Preis und Schalter (V-9 bis V-14). Vorlagen übernehmen sie ohne feste Daten. `apps/api/src/lib/post-rules.ts` prüft sie gegen Zugang und Preis.
- Es gilt immer nur der günstigste Preis aus Regeln, Aktionen und Rabattcode. Beträge gelten in der Währung des Creators, in den anderen nur Prozente. Bei freier Preiswahl gibt es keine Preisregeln.
- `claimPost` sperrt den Beitrag beim Kauf, damit die Stückzahl auch bei gleichzeitigen Käufen stimmt. Laufende Zahlungen zählen mit, bis sie ablaufen.
- «Nach N Tagen für alle» steht als datierte Regel in `post_access_rules`, sobald der Tag des Erscheinens feststeht (`alignRelease`). `can_access` braucht dafür nichts Neues.
- Eine Miete steht in `order_items.access_hours` und ergibt bei der Zahlung das Enddatum des Zugriffsrechts. Den späteren Preis setzt der Worker (`applyLaterPrices`) als neuen Preis und löscht die Regel.
- Auch Beiträge lassen sich verschenken (`gifts.post_id`), zum normalen Preis.

## Zeitpass und Bundles

- Ein Zeitpass (`passes`, 24 Stunden oder 7 Tage) öffnet alle erschienenen Beiträge des Creators, ausser jenen, bei denen «Im Zeitpass enthalten» ausgeschaltet ist (`posts.sales_rules.in_pass`). Produkte gehören nicht dazu. Die Prüfung steht in `can_access`.
- Wer während eines laufenden Zeitpasses einen weiteren kauft, verlängert: Der neue beginnt, wenn der alte endet.
- Ein Bundle (`bundles`, `bundle_items`) verkauft 2 bis 20 Produkte zu einem festen Preis. Steht eines davon nicht mehr im Shop, ruht das Bundle.
- Die Bestellung hält fest, was im Bundle war (`order_items.bundle_product_ids`). Käufer behalten diesen Inhalt, auch wenn der Creator das Bundle später ändert.
- Die Gebühr folgt bei Bundles den Produkten, beim Zeitpass den Beiträgen. Rabattcodes und Aktionen für «Alles» gelten auch hier.

## Umsatz teilen

- Unter `/studio/kooperationen` bietet ein Creator anderen einen Anteil an (P-1, P-3): an einem Beitrag, einem Produkt, einem Kurs oder an der ganzen Seite, dort nach Einnahmen getrennt. Eingeladen wird per E-Mail oder Adresse der Seite, gültig 30 Tage. Die Regeln stehen in `packages/core/src/splits.ts`.
- Der Anteil gilt ab der Zusage (`splits`) und wird nie geändert, nur beendet und neu angeboten. Beenden kann jede Seite sofort; massgebend ist, wann der Fan bezahlt hat. Annehmen geht nur mit aktivem Auszahlungskonto, sonst bliebe das Geld liegen. Wer noch keine Seite hat, sieht die Einladung unter `/beteiligungen`.
- Gerechnet wird von dem, was dem Creator nach allen Gebühren bleibt: zuerst die Anteile an den Inhalten, danach vom Rest jene an der ganzen Seite. Abgerundet wird zugunsten des Creators, je Ziel gehen höchstens 90 % weg. Bei Bundles verteilt sich der Betrag nach dem normalen Preis der Produkte und Kurse (`order_items.bundle_values`).
- `bookPayment` bucht die Zahlung wie bisher ganz für den Creator und verschiebt die Anteile mit einer zweiten Buchung (Art `split`, `packages/db/src/splits.ts`). Jede Seite bekommt eine eigene Überweisung. Eine Erstattung oder Rückbuchung holt von allen den gleichen Teil zurück.
- Wer einen Anteil bekommt, sieht Betrag und Inhalt, aber nie den Fan (`GET /v1/me/split-income`). In der Monatsabrechnung stehen weitergegebene und erhaltene Anteile für sich.

### Gemeinsame Bundles

- Ein Bundle gehört einem Creator (`bundles.creator_id`), andere steuern eigene Produkte bei und bekommen einen festen Anteil (P-2, `bundle_partners`). Eingeladen wird im Editor des Bundles, zugesagt unter `/studio/kooperationen`.
- Die Zusage umfasst Preis, Anteil und die eigenen Produkte. Ein neuer Preis braucht von allen eine neue Zusage; bis dahin ruht das Bundle (`isAgreed` in `apps/api/src/lib/bundles.ts`). Steigt jemand aus, der schon dabei war, wird es wieder zum Entwurf (`leaveBundles`). Weil alle dem Preis zugesagt haben, gelten weder Rabattcodes noch Aktionen.
- Es steht auf den Seiten aller, verkauft wird es nur auf jener des Besitzers. Dessen Tarif bestimmt die Gebühr. Die Bestellung hält Anteile und Inhalt fest (`order_items.bundle_shares`).
- Zuerst bekommt jeder Partner seinen Teil, danach gelten auf jedem Teil die Vereinbarungen dieser Seite (`shareJointly`). Der Zugriff auf ein Produkt gehört der Seite, die es anbietet: Anders als bei einem reinen Anteil sieht sie darum den Käufer, und er folgt ihr. Das steht auf der Seite des Bundles.

### Gast-Beiträge

- Ein Creator lädt unter `/studio/kooperationen` eine andere Seite ein, einen Beitrag zu schreiben (P-4, `guest_posts`), auf Wunsch mit Thema und Anteil. Der Gast schreibt ihn wie jeden eigenen und reicht ihn ein; das ist zugleich die Zusage zum Anteil. Mit Anteil braucht er dafür ein aktives Auszahlungskonto.
- Beim Einreichen legt die API auf der anderen Seite eine Kopie als Entwurf an (`copyPost` in `apps/api/src/lib/guest-posts.ts`). Sie gehört danach ganz jener Seite, samt eigener Dateien: Preis, Zugang, Speicher und Löschen gelten wie bei jedem anderen Beitrag. Preis, Zugang und Schlagwörter kommen nicht mit.
- Die Dateien kopiert der Worker (`media_assets.copied_from`, `apps/worker/src/media-copy.ts`). Geprüft sind sie schon; ist das Original inzwischen gesperrt oder gelöscht, scheitert die Kopie.
- Vor der Veröffentlichung kann die Seite den Entwurf mit einem Hinweis zurückgeben und der Gast ihn zurückziehen, danach nicht mehr. Der Name des Gasts steht beim Beitrag, solange es sein Konto gibt.

## Kurse

Ein Kurs (`courses`) besteht aus Modulen und Lektionen (`modules`, `lessons`; K-1 bis K-4). Eine Lektion ist ein Video, ein Text, eine Datei oder ein Quiz, jede kann dazu einen Text haben. Regeln für API und Web stehen in `packages/core/src/courses.ts`.

- **Studio:** `/studio/kurse` listet die Kurse, `/studio/kurse/<id>` zeigt Module und Lektionen. Kurse bearbeitet nur der Inhaber. Erscheinen kann ein Kurs erst mit einer Lektion und mit einem Preis oder einer Stufe.
- **Zugang:** `can_access` kennt `course` und `lesson`. Wer kauft, behält den Kurs, auch wenn er später zurückgenommen oder gelöscht wird. Über eine Stufe (`course_tiers`) gilt er, solange die Mitgliedschaft läuft und der Kurs veröffentlicht ist. Ein Bundle kann Kurse enthalten (`bundle_courses`).
- **Zeitplan:** Ein Modul öffnet sofort, nach `release_days` oder an `release_at`. Tage zählen ab dem ersten Zugang der Person, frühestens ab dem Erscheinen des Kurses (`module_opens_at`).
- **Lernen:** `/bibliothek/kurs/<id>` öffnet die Lektion, bei der es weitergeht. `lesson_progress` hält Öffnen, Abschluss und das beste Ergebnis im Quiz fest, die Stelle im Video steht wie bei Beiträgen in `content_progress`. Die Lösung eines Quiz verlässt den Server nur für den Creator.
- **Zertifikat:** Nach der letzten Lektion stellt sich die Person ein PDF aus (`certificates`). Name und Nummer stehen danach fest, das PDF bleibt auch nach dem Ende des Zugangs abrufbar.

## Finanzierungsziel

- Unter `/studio/ziel` sammelt ein Creator für etwas Bestimmtes (E-11). Es ist höchstens ein Ziel offen; es steht zuoberst auf der Seite und im Overlay `goal`.
- Der Stand ist nirgends gespeichert. `goalProgress` (`packages/db/src/goals.ts`) zählt die Zahlungen seit dem Start, vor Gebühren und ohne Erstattetes: nur Trinkgeld oder alles, je nach `counts`. Fremde Währungen zählen zum Kurs am Tag der Zahlung.
- Nach dem letzten Tag bleibt das Ziel mit seinem Stand stehen, bis der Creator es beendet oder ein neues startet. Das Geld gehört ihm in jedem Fall, auch wenn das Ziel nicht erreicht wird.

## KI-Verwaltung

Unter `/admin/ki` verwalten Admins mit zweitem Faktor die Modelle und Tageslimits für Creator-Entwürfe und Video-Highlights. [Einrichtung und Messung](docs/wachstum.md#ki-verwaltung).

## Highlights

Der Worker erneuert seine Bereitschaft in Redis alle 15 Sekunden. Bleibt sie 45 Sekunden aus, nimmt die API keine neue Suche an. Ohne den FFmpeg-Filter `ass` meldet sich der Worker nicht bereit.

- Unter `/studio/highlights` macht ein Creator aus einem langen Video kurze Clips im Hochformat, mit Untertiteln und der Adresse seiner Seite, für TikTok, Reels und Shorts (HL-1, nicht in der PRD). Er wählt aus, ändert und lädt herunter. Selbst veröffentlicht Ovateo nichts.
- Eine Suche (`highlight_runs`) läuft im Worker in drei Schritten: Ton in Text (`transcribe.ts`), Stellen aussuchen (`highlight-choice.ts`), schneiden (`cutClip` in `highlights.ts`). Sie teilt sich die Warteschlange mit den langen Videos und hält an, solange ein kurzes umgewandelt wird. Was schon erkannt ist, liegt so lange in Redis (`highlights:gehoert:<id>`), damit es nach einem Neustart dort weitergeht. Bei einem langen Video, das noch umgewandelt wird, sucht der Worker schon im geprüften Original (`searchOriginal`, vor jedem Teil), und auch die Clips entstehen daraus. Der Ausschnitt folgt auf Wunsch den Personen (`framing = 'follow'`, Vorgabe für neue Clips): `faces.ts` findet mit YuNet (MIT, liegt unter `apps/worker/models`) Gesichter, ohne sie jemandem zuzuordnen, `camera.ts` plant daraus eine ruhige Fahrt. Scheitert das, bleibt der Ausschnitt fest. Jede Änderung an einem Clip erhöht `revision` und schneidet ihn neu.
- Die Spracherkennung läuft auf dem eigenen Server: Parakeet TDT 0.6b v3 mit `sherpa-onnx`, 25 Sprachen Europas, in einem eigenen Prozess mit rund 1.5 GB Speicher. Nur der Text geht an OpenAI (Startmodell `gpt-6.3-astra`), ohne Bild, Ton und Namen und mit `store: false`.
- Der Worker braucht `SPEECH_MODEL_DIR` und `OPENAI_API_KEY`. Fehlt eines, zeigt das Studio, dass Highlights noch eingerichtet werden; das meldet er der API über `highlights:bereit` in Redis. Einrichtung: `deploy/vps/README.md`.
- Wie viele Minuten Video im Monat drin sind, steht in `plans.highlight_minutes_per_month`: Pro 300, Premium 900, Business 1800. Sie zählen ab der letzten Abbuchung des Tarifs (`usagePeriod`); ist die neuste noch offen, gilt der bezahlte Monat davor weiter. Gescheiterte Suchen zählen nicht.
- Für die Browser-Tests gibt es Nachbildungen von beidem (`fake-openai.mjs`, `fake-speech.mjs`).

## Erstattung und Rückbuchung

- `requestRefund` aus `@aera/db/refunds` merkt eine Erstattung in der laufenden Transaktion vor. Der Worker löst sie innert einer Minute bei Stripe aus. Das gilt auch für automatische Erstattungen, etwa bei unbeantworteten Nachrichten.
- Der Creator gibt nur seinen Anteil zurück; die Zahlungsgebühr trägt die Plattform (AN-3). Vorgemerkte Überweisungen werden gekürzt, schon überwiesenes Geld holt `reverseTransfers` zurück.
- Eine volle Erstattung entzieht den Zugriff. Betrifft sie die laufende Zeit einer Mitgliedschaft, endet diese sofort.
- Eine Rückbuchung belastet den Creator, sobald Stripe das Geld abzieht. Gewinnt er den Streit, erhält er seinen Anteil wieder. Die Gebühr von Stripe für den Streitfall trägt die Plattform (`platform_cost`).

## Mitgliedschaften

- `apps/api/src/routes/subscriptions.ts`: ansehen, pausieren, wechseln, kündigen. Zuerst ändert die API den Stand bei Stripe, dann hält sie ihn mit `@aera/db/memberships` fest; das Ereignis von Stripe bestätigt ihn.
- Eine Pause kennt Stripe nicht: Der Zugriff ruht hier, bei Stripe rückt nur die nächste Abbuchung um die Dauer der Pause nach hinten (`trial_end`). So geht keine bezahlte Zeit verloren. Der Worker beendet abgelaufene Pausen jede Minute.
- Teurer oder von Monat auf Jahr gilt sofort, der Unterschied wird belastet. Alles andere gilt ab der nächsten Abbuchung (`pending_price_id`).
- Der Grund einer Kündigung ist freiwillig. Angeboten werden Pause, tiefere Stufe, Jahresabo oder ein persönlicher Rabatt.
- Belege entstehen beim Herunterladen als PDF (`apps/api/src/lib/receipt.ts`).
- Unter `/konto/zahlungsarten` hat jede Währung einen Standard. Wer ihn wechselt oder eine Zahlungsart hinterlegt, stellt alle Mitgliedschaften dieser Währung um. Eingegeben wird sie direkt bei Stripe (SetupIntent). Mit dem Ereignis `setup_intent.succeeded` stellt der Worker alle Mitgliedschaften der Währung um und versucht offene Abbuchungen nochmals. Entfernen geht nur, solange keine Mitgliedschaft die Zahlungsart braucht.
- Zahlungsrettung (B-1, AN-5): Scheitert eine Verlängerung, entsteht ein Eintrag in `dunning_cases` (`packages/db/src/dunning.ts`). Der Fan bekommt höchstens drei E-Mails: gleich, zwei Tage vor dem Ende der Karenz und wenn der Zugang ruht. Die Schaltfläche führt zur Zahlungsart, Gäste meldet der Link an. Nach 21 Tagen beendet der Worker die Mitgliedschaft. Gelingt die Zahlung vorher, gilt sie als gerettet (`payments.is_recovered`) und zählt so in den Auswertungen.
- Die Versuche selbst macht Stripe. Dort unter «Billing», «Umsatzrückgewinnung» die Wiederholungen auf drei Wochen stellen und die Mitgliedschaft danach «überfällig» lassen, sonst endet sie früher als bei uns. Die eigenen E-Mails von Stripe zu gescheiterten Zahlungen bleiben aus.

## Kasse

- Die Kasse ist ein Dialog auf der Creator-Seite (`apps/web/components/checkout`): Angaben, Zahlung, Bestätigung. Seiten umschliesst `CheckoutProvider`, jeder Kaufknopf ist ein `BuyButton` mit `item`. Bezahlt wird mit Stripe Checkout Sessions und dem Payment Element; Kartendaten erreichen Ovateo nie.
- Abgeschlossen wird ein Kauf nur durch die Ereignisse von Stripe im Worker (`apps/worker/src/stripe-event.ts`), nie durch die Rückkehr des Browsers. Der Dialog fragt jede Sekunde nach dem Stand und holt den Inhalt dann ohne Neuladen.
- Gäste brauchen nur eine E-Mail-Adresse. Ist sie neu, entsteht ein Gastkonto mit eigener Sitzung. Gehört sie zu einem bestehenden Konto, kommt der Zugang nur per E-Mail. Gastsitzungen gelten an geschützten Routen nur mit `guests: true`.
- Ohne eingerichtete Auszahlung erscheint kein bezahltes Angebot. `apps/worker/src/settlement.ts` überweist den Anteil des Creators erst, wenn die Auszahlung aktiv und die Seite geprüft ist.
- Braucht `STRIPE_SECRET_KEY` in API und Worker, `STRIPE_WEBHOOK_SECRET` in der API und `STRIPE_PUBLISHABLE_KEY` im Web. Vorerst gelten nur Testschlüssel.
- MWST wird erst ab CHF 100'000 Umsatz ausgewiesen; bis dahin bleibt `VAT_NUMBER` leer, und die Steuer steht überall auf null. Mit einer Nummer in API und Worker ist sie in jedem Preis enthalten (`packages/core/src/vat.ts`, dort stehen auch die Annahmen). Der Worker hält sie dann in `payments.tax_minor`, im Kontobuch (Konto `tax`) und mit Satz und Nummer in `tax_records` fest.
- Die Browser-Tests laufen gegen eine Nachbildung von Stripe (`apps/web/e2e/fake-stripe.mjs`).
- Alarme (`apps/worker/src/health-alarm.ts`): Admins erhalten eine E-Mail, wenn Ereignisse von Stripe länger als 15 Minuten warten oder wenn in 24 Stunden mindestens 30 % der Zahlungen scheitern und das doppelt so viel ist wie in der Woche davor. Derselbe Alarm kommt höchstens alle sechs Stunden.

## Tarife

- Creator wechseln, kündigen und finden ihre Rechnungen unter `/studio/tarif` (S-7). Preis und Grenzen stehen in `plans`, die Gebühren in `fee_rules`. Wer den Preis ändert, leert `plans.stripe_price_id`; laufende Abos behalten ihren Preis. Auch beim Wechsel vom Testmodus auf echtes Geld muss das Feld leer sein.
- Pro, Premium und Business sind ein Abo bei Stripe mit `plan_creator_id` in den Metadaten. Freigeschaltet wird es nur durch die Ereignisse von Stripe (`syncPlan` in `packages/db/src/plans.ts`). Diese Zahlungen gehören der Plattform und stehen nicht in `payments`. Im Kontobuch steht ihr Erlös ohne Creator (`plan/…` in `source_key`), nach Erstattungen und Rückbuchungen; so zählt er in den Kennzahlen mit (A-8). Wer welchen Tarif bezahlt hat, steht daneben in `plan_payments`, nur für die Liste unter `/admin/zahlungen`. Auch die Rechnungen stellt Stripe aus, mit den Angaben aus dem Stripe-Konto; `VAT_NUMBER` wirkt dort nicht.
- Welche Gebühr gilt, entscheidet der Tarif zur Zeit der Zahlung. Bei jedem Wechsel speichert PostgreSQL den abgelaufenen Tarif mit seinem Endzeitpunkt in `creator_plan_history`. So bleibt die Zuordnung auch nach weiteren Wechseln erhalten. Bei der Umstellung lässt sich nur der letzte bereits gespeicherte Wechsel übernehmen. Eine Kündigung gilt auf das Ende des bezahlten Monats. Scheitert eine Abbuchung, bleibt der Tarif sieben Tage bestehen; danach beendet der Worker das Abo (`endUnpaidPlans`).
- Die Zahlungsart teilt sich der Tarif mit den Mitgliedschaften desselben Kontos in Franken, weil TWINT nur eine Ermächtigung je Person erlaubt.
- Welcher Tarif bezahlt ist, erkennt der Worker an der Kennung des Preises (`planPriceId`). Nach oben gilt ein Wechsel sofort und kostet den Unterschied für den Rest des Monats. Nach unten gilt er mit der nächsten Abbuchung und steht bis dahin in `creator_plans.pending_plan_code`.
- Was ein Tarif enthält, steht in den Spalten von `plans`, die Anzahl Link-Seiten in `PLAN_LINK_PAGES` (`packages/core/src/flags.ts`). In Premium und Business kommen Videos beim Umwandeln vor den anderen an die Reihe (`videoPriority`), kurze aber weiter vor langen. Beiträge per E-Mail tragen dort nur den Namen des Creators (`brand` in `apps/worker/src/email.ts`), verschickt von derselben Adresse.

## Umzug von Patreon

- `/studio/umzug` liest die Mitgliederliste, die Patreon unter «Audience» als CSV ausgibt (`@aera/core/patreon`). Die Spalten wählt der Creator beim Export, darum sucht das Einlesen nach mehreren Namen. Ehemalige und kostenlose Mitglieder bleiben weg, die Datei wird sofort gelöscht.
- Je Seite gibt es einen Umzug. Eine neuere Datei ergänzt ihn; wer schon eingeladen ist oder sich abgemeldet hat, behält diesen Stand.
- Eingeladen wird erst, wenn die Seite online, die Auszahlung aktiv und jede zugeordnete Stufe veröffentlicht ist. Der Worker schickt jede Einladung einmal, über dieselbe Warteschlange wie Beiträge, und legt den Wechselrabatt in `offers` an.
- `/einladung#<Token>` zeigt Stufe und Rabatt und führt mit `?einladung=<Token>` auf die Seite des Creators. `apps/api/src/lib/discount.ts` rechnet den Rabatt in der Kasse ab, bei Stripe als Gutschein für die vereinbarten Monate. Er gilt für Monatspreise; eingelöst ist er, sobald die Mitgliedschaft beginnt (`syncSubscription`).
- Über die Schnittstelle von Patreon geht es nicht: Den Zugang dazu kann nur ein Creator mit gestarteter Kampagne anlegen.

## Startseite

- `/` stammt aus dem Vorgängerprojekt: Komponenten in `apps/web/components/home`, Texte in `messages/home-*.ts`, Bilder und Filme in `public/beispiele`.
- Die Beispielprofile sind erfunden und überall als «Beispiel» gekennzeichnet (`examples.ts`). Gebühren stehen in `packages/core/src/fees.ts`.
- Mit reduzierter Bewegung oder ohne Skripte steht jede Szene still und ist trotzdem vollständig.

## Rechtstexte

Die vier Seiten `/impressum`, `/datenschutz`, `/inhaltsrichtlinie` und `/nutzungsbedingungen` liegen unter `apps/web/legal/`. Für den Livebetrieb in Web und API dieselben Werte für `LEGAL_NAME` und `LEGAL_ADDRESS` hinterlegen. Web und Worker verwenden `SUPPORT_EMAIL`. Die im Web hinterlegte `VAT_NUMBER` erscheint im Impressum, sofern sie gesetzt ist.

Bei Änderungen der Rechtstexte alle Übersetzungen abgleichen und `LEGAL_VERSION` in `packages/core/src/legal.ts` aktualisieren. Das Datum steht auf den Seiten und in neuen Nachweisen für Messung und Zustimmung der gesetzlichen Vertretung. Frühere Nachweise bleiben unverändert. Der Sprach- und Navigationstest steht in `apps/web/e2e/legal.spec.ts`.

Hosting und Sicherungen liegen bei netcup in Deutschland. Für Cloudflare und Shield von Project Arachnid beschreibt der Text die Verarbeitung ab Aktivierung. Vor dem Einschalten die konkreten Datenflüsse, Empfängerländer und vertraglichen Garantien mit den Angaben abgleichen. Bei Angeboten an EU-Verbraucher insbesondere die Online-Widerrufsfunktion und eine mögliche Vertretung nach Art. 27 DSGVO prüfen.

## Betrieb auf Railway

Je Dienst liegt eine `railway.json` in `apps/<dienst>`. Der API-Dienst führt vor dem Start die Migrationen aus und richtet die Upload-Freigabe des Buckets ein. Web braucht `BUCKET_ENDPOINT`, `BUCKET_NAME` und `BUCKET_URL_STYLE`, damit der Browser dorthin hochladen darf; API, Worker und Cron brauchen alle `BUCKET_`-Werte. Der Worker braucht ausserdem ffmpeg und ffprobe (`RAILPACK_DEPLOY_APT_PACKAGES=ffmpeg`) und unter `/tmp` freien Platz für das Dreifache des grössten Videos. Variablen: siehe `.env.example`.
