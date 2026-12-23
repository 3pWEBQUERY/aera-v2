# Aera

Creator-Plattform (Arbeitstitel). Massgebend ist [docs/spec/PRD-v2.md](docs/spec/PRD-v2.md).

## Aufbau

| Ordner          | Inhalt                                                                                   |
| --------------- | ---------------------------------------------------------------------------------------- |
| `apps/web`      | Next.js: alle Seiten; leitet `/v1` an die API weiter                                     |
| `apps/api`      | Fastify: REST-API, Sitzungen, Zugriffsprüfung                                            |
| `apps/worker`   | BullMQ: E-Mails, Bilder, Meldungen von Stripe und alles, was nicht sofort antworten muss |
| `apps/cron`     | Aufräumarbeiten nach Zeitplan                                                            |
| `packages/db`   | Prisma-Schema, Migrationen, Datenbank-Client                                             |
| `packages/core` | Gemeinsames: Warteschlangen, Tokens, Umgebungsvariablen                                  |
| `docs/spec`     | PRD, Datenbankschema, API-Beschreibung                                                   |

## Lokal starten

Voraussetzungen: Node 22, pnpm (`corepack enable`), Docker.

```bash
docker compose up -d
pnpm install
cp .env.example .env          # APP_SECRET ausfüllen: openssl rand -base64 32
pnpm db:migrate
pnpm bucket:setup             # erlaubt dem Browser, Bilder direkt hochzuladen
pnpm dev                      # http://localhost:3000
```

E-Mails landen ohne `SMTP_URL` als Dateien in `.mail/`; dort steht der Link zur Anmeldung.

## Prüfen

```bash
pnpm lint && pnpm typecheck && pnpm test      # braucht Postgres und Redis
pnpm build && pnpm test:e2e                   # ganze Abläufe im Browser, braucht auch den Bucket
```

Die API-Tests vergleichen jede Antwort mit `docs/spec/openapi.yaml`. Wer eine Route ändert, passt zuerst die Beschreibung an.

## Datenbank

Die erste Migration ist der Inhalt von `docs/spec/schema.sql`. Danach gelten die Migrationen in `packages/db/prisma/migrations`.
Prisma kennt weder Prüfregeln, Trigger, `can_access` noch Indizes auf Ausdrücken. Neue Migrationen darum als SQL schreiben,
anwenden und das Prisma-Schema mit `pnpm --filter @aera/db exec prisma db pull` nachziehen. Ein Test vergleicht beides.

## Anmeldung

- Ohne Passwort: E-Mail-Link (15 Minuten, einmal gültig), Passkey, Apple, Google. Apple und Google erscheinen erst, wenn ihre Zugangsdaten gesetzt sind. Rückkehradresse: `<WEB_ORIGIN>/v1/auth/oauth/<google|apple>/callback`.
- Wer eine Authenticator-App eingerichtet hat, bestätigt jede Anmeldung damit oder mit einem Passkey. Für Creator und Admins gilt das auch, wenn sie nur einen Passkey haben.
- Routen legen ihren Schutz mit `config.access` fest: `user`, `partial` (auch vor dem zweiten Faktor) oder `second_factor` (`x-second-factor` in der API-Beschreibung).
- Schreibende Anfragen mit Sitzung brauchen das Kopffeld `X-CSRF-Token` mit dem Wert des Cookies `csrf`.
- Passkeys hängen an der Domain. Wechselt `WEB_ORIGIN` auf eine andere Domain, müssen alle ihre Passkeys neu anlegen.

## Konto

- `/konto` zeigt links die Bereiche und rechts den gewählten; auf dem Handy zuerst nur die Liste. Jeder Bereich hat eine Adresse, etwa `/konto/sicherheit`. Liste und Reihenfolge stehen in `apps/web/lib/account.ts`.
- «Darstellung» wählt die Farben (`users.color_mode`) und die Ansicht der eigenen Seite (`themes.layout`). Farben stehen als `light-dark(hell, dunkel)` in `globals.css`, das Attribut `data-theme` am `<html>` legt sie fest. Die Ansicht mit breitem Titelbild ist dasselbe Markup mit der Klasse `layout-banner` (`app/banner.css`).

## Onboarding

- `/start` führt in fünf Schritten zum Entwurf der Seite, `/seite` zeigt ihn. Der Stand liegt in der Datenbank: Schritt 2 bis 5 sichern jede Eingabe (`PUT /v1/onboarding/steps/{n}?complete=false`), «Weiter» schliesst den Schritt ab.
- Regeln und Vorschläge (Adresse, Funktionen je Tätigkeit, Preise) stehen in `packages/core/src/onboarding.ts`.
- Bilder lädt der Browser direkt in den Bucket. Der Worker prüft sie, entfernt Metadaten und legt zwei Grössen als WebP ab.
- Unter 18 Jahren braucht es die Zustimmung der gesetzlichen Vertretung: E-Mail-Link, `/einwilligung`, dann Ausweisprüfung mit Stripe Identity. Das Ergebnis kommt über den Webhook `<API>/webhooks/stripe` (Ereignis `identity.verification_session.verified`). Ohne Stripe-Schlüssel meldet die Seite, dass die Prüfung gerade nicht möglich ist.
- Der Ablauf wird nur gemessen, wenn jemand auf `/registrieren` oder im Konto eingewilligt hat.

## Mein Bereich

- `/seite` ist die Arbeitsfläche: Texte, Bilder und Abschnitte ändert der Creator direkt auf der Seite, jede Eingabe wird gesichert. `/seite/ansicht` zeigt die Seite als Besucher, Follower oder Mitglied.
- Was vor dem Veröffentlichen fehlt, entscheidet allein die API (`apps/api/src/lib/publish.ts`): Zustimmung unter 18, zweiter Faktor, erster Beitrag, fertige Stufen. Die Auszahlung ist nicht Pflicht; bis sie bestätigt ist, bleiben bezahlte Angebote verborgen.
- Öffentliche Seiten liegen unter `name.<Domain>` und brauchen dafür einen DNS-Eintrag und ein Zertifikat für `*.<Domain>`. `proxy.ts` leitet sie auf `/c/name`. Läuft Aera unter einer blossen IP-Adresse, gilt `/c/name` direkt. Damit Fans auch auf diesen Seiten angemeldet sind, muss `COOKIE_DOMAIN` gesetzt sein (`.<Domain>`).
- Auszahlungskonten legt die API bei Stripe Connect an (Accounts v2). Ereignisziel: `<API>/webhooks/stripe/accounts` mit `v2.core.account[requirements].updated` und `v2.core.account[configuration.recipient].capability_status_updated`. Ohne Stripe-Schlüssel meldet die Seite, dass die Einrichtung gerade nicht möglich ist.

## Studio

- `/studio` mit Beiträgen, Kalender, Angeboten und Einstellungen. Ein Bereich steht erst in der Seitenleiste, wenn er gebaut und die Funktion eingeschaltet ist (`components/studio/shell.tsx`).
- Geplante Beiträge veröffentlicht der Worker, er schaut jede Minute nach. Ohne laufenden Worker erscheint keiner. Datum und Uhrzeit gelten in der Zeitzone des Kontos (`packages/core/src/time.ts`).
- Gesperrt ist, was zwischen den Paywall-Marken steht; ohne Marke der ganze Text (`lockBlocks` in `packages/core/src/page.ts`). Bilder tragen ihre Sperre selbst. Die Ansicht im Editor (`apps/web/lib/post-content.ts`) bildet nach, was `postViews` in der API nach dem Speichern liefert; Änderungen gehören an beide Stellen.
- Formatierter Text: Der Editor ist Tiptap, gespeichert wird aber kein HTML. Jeder Baustein trägt reinen Text und daneben Auszeichnungen mit Anfang und Ende (`packages/core/src/rich-text.ts`). Seite (`components/rich-text.tsx`) und E-Mail (`emailBody` im Worker) bauen daraus ihre Ausgabe; eine neue Auszeichnung gehört an alle drei Stellen.
- Audio und Dateien liegen im Bucket und gehen nie über die API: `POST /v1/media/:id/link` prüft den Zugang und gibt einen Link, der fünf Minuten gilt. Dateien kommen immer als Anhang. Erlaubte Arten und Grössen stehen in `packages/core/src/uploads.ts`; auf Viren geprüft werden sie noch nicht. Link und Umfrage sind immer ganz gesperrt. Titel und Cover (nur Audio) gehören zum Anhang im Beitrag (`post_media`); das Cover ist gesperrt wie sein Audio.
- Beiträge per E-Mail (I-8): Jede Minute reiht der Worker erschienene Beiträge mit `send_as_email` ein (`apps/worker/src/post-email.ts`). Sie gehen an Follower, die zugestimmt haben und den Beitrag lesen dürfen; beim Versand prüft er beides noch einmal. Eine eigene Warteschlange mit fünf Nachrichten pro Sekunde hält Anmeldungen frei, das Kontingent des E-Mail-Dienstes teilen sich aber beide. Abmelden geht ohne Anmeldung über `/abmelden` und den Knopf im Mailprogramm. Rückläufer und Beschwerden des Dienstes werden noch nicht gelesen.
- Sammlungen und Serien haben eine feste Reihenfolge, auch auf der Seite. Öffentlich nennt die API nur Beiträge, die jemand dort auch sieht. Die Suche findet Titel und frei lesbaren Text, nie Gesperrtes (`search_text`).
- Preisvorlagen (V-6) und die Startwerte neuer Beiträge halten Zugang, Preis und Sichtbarkeit als Kopie fest: Wer eine Vorlage ändert, ändert keine Beiträge. Die Stärke des Milchglases und der gezeigte Umfang (M-7) gelten je Seite; ein Beitrag mit eigener Einstellung (`preview_settings`) weicht davon ab. Das Rohbild bleibt in jeder Stärke gesperrt, `?blur=` wirkt nur für den Creator selbst.
- Mehrere Beiträge ändern (V-6): `PATCH /v1/posts` speichert jeden Beitrag für sich. Scheitert einer, bleibt er unverändert und steht in `failed`.
- Mitglieder (ST-4): Die Liste umfasst Follower, laufende und beendete Mitgliedschaften und alle mit gültigem Zugang (`apps/api/src/lib/members.ts`). Namen und Adressen brauchen den zweiten Faktor. Die E-Mail-Adresse steht nur bei Mitgliedern und bei Followern, die E-Mails zugestimmt haben; auch die Suche verrät sie sonst nicht. Ein Segment ist eine gespeicherte Auswahl, keine Liste von Personen. Von Hand gegebener Zugang (`source_type = 'manual'`) macht niemanden zum zahlenden Mitglied; nur er lässt sich hier entziehen.
- Einnahmen (ST-5): Ausstehendes und angehaltenes Geld steht in `transfers`; was schon beim Creator auf dem Konto bei Stripe liegt, und die Auszahlungen auf das Bankkonto fragt die API bei Stripe ab (`balance` und `recent` in `apps/api/src/lib/payouts.ts`). Antwortet Stripe nicht, steht das da statt einer Null. Der Rhythmus der Auszahlung geht mit der Freigabe des Kontos an Stripe.
- Auswertungen (ST-3, V-8): Öffentliche Seiten melden jeden Aufruf an `POST /v1/visits`. Gezählt werden nur Tageswerte je Herkunft (`sourceOf` in `packages/core/src/sources.ts`), nie Personen; eigene Aufrufe zählen nicht, wenn `COOKIE_DOMAIN` gesetzt ist. Umsatz, Kündigungen und gerettete Zahlungen rechnet `apps/api/src/lib/analytics.ts` aus den Zahlungen und `subscription_events`. Umsatz steht vor Gebühren und nach Rückerstattungen.
- Exporte (ST-5, ST-6): `POST /v1/exports` legt einen Auftrag an, der Worker baut die Datei (`apps/worker/src/creator-export.ts`): Tabellen als CSV, Inhalte als ZIP mit einem Ordner je Beitrag. Medien fliessen stückweise aus dem Bucket ins Archiv und zurück, ohne ganz im Speicher zu liegen. Von jeder Art bleibt nur der neuste Export, höchstens sieben Tage; abgelaufene entfernt der Cron. Bilder sind in der Fassung der Seite dabei, weil das Original nach der Bearbeitung gelöscht wird. Lizenzschlüssel und Nachrichten fehlen.
- Archivieren nimmt einen Beitrag von der Seite und behält sein Erscheinungsdatum. Angepinnt ist höchstens ein Beitrag.
- Kennzahlen kommen aus der Datenbank. Bis Zahlungen möglich sind, stehen sie auf null.
- Die API zählt je IP und Minute 1200 lesende und 300 ändernde Anfragen, weil eine Ansicht über zehn Adressen liest.

## Startseite

- `/` stammt aus dem Vorgängerprojekt: Komponenten in `apps/web/components/home`, Texte in `messages/home-*.ts`, Bilder und Filme in `public/beispiele`.
- Die Beispielprofile sind erfunden und überall als «Beispiel» gekennzeichnet (`examples.ts`). Gebühren stehen in `packages/core/src/fees.ts`.
- Mit reduzierter Bewegung oder ohne Skripte steht jede Szene still und ist trotzdem vollständig.

## Betrieb auf Railway

Je Dienst liegt eine `railway.json` in `apps/<dienst>`. Der API-Dienst führt vor dem Start die Migrationen aus und richtet die Upload-Freigabe des Buckets ein. Web braucht `BUCKET_ENDPOINT`, `BUCKET_NAME` und `BUCKET_URL_STYLE`, damit der Browser dorthin hochladen darf; API, Worker und Cron brauchen alle `BUCKET_`-Werte. Variablen: siehe `.env.example`.
