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
- Audio und Dateien liegen im Bucket und gehen nie über die API: `POST /v1/media/:id/link` prüft den Zugang und gibt einen Link, der fünf Minuten gilt. Dateien kommen immer als Anhang. Erlaubte Arten und Grössen stehen in `packages/core/src/uploads.ts`; auf Viren geprüft werden sie noch nicht. Link und Umfrage sind immer ganz gesperrt. Titel und Cover (nur Audio) gehören zum Anhang im Beitrag (`post_media`); das Cover ist gesperrt wie sein Audio.
- Beiträge per E-Mail (I-8): Jede Minute reiht der Worker erschienene Beiträge mit `send_as_email` ein (`apps/worker/src/post-email.ts`). Sie gehen an Follower, die zugestimmt haben und den Beitrag lesen dürfen; beim Versand prüft er beides noch einmal. Eine eigene Warteschlange mit fünf Nachrichten pro Sekunde hält Anmeldungen frei, das Kontingent des E-Mail-Dienstes teilen sich aber beide. Abmelden geht ohne Anmeldung über `/abmelden` und den Knopf im Mailprogramm. Rückläufer und Beschwerden des Dienstes werden noch nicht gelesen.
- Sammlungen und Serien haben eine feste Reihenfolge, auch auf der Seite. Öffentlich nennt die API nur Beiträge, die jemand dort auch sieht. Die Suche findet Titel und frei lesbaren Text, nie Gesperrtes (`search_text`).
- Preisvorlagen (V-6) und die Startwerte neuer Beiträge halten Zugang, Preis und Sichtbarkeit als Kopie fest: Wer eine Vorlage ändert, ändert keine Beiträge. Die Stärke des Milchglases und der gezeigte Umfang (M-7) gelten je Seite; ein Beitrag mit eigener Einstellung (`preview_settings`) weicht davon ab. Das Rohbild bleibt in jeder Stärke gesperrt, `?blur=` wirkt nur für den Creator selbst.
- Mehrere Beiträge ändern (V-6): `PATCH /v1/posts` speichert jeden Beitrag für sich. Scheitert einer, bleibt er unverändert und steht in `failed`.
- Archivieren nimmt einen Beitrag von der Seite und behält sein Erscheinungsdatum. Angepinnt ist höchstens ein Beitrag.
- Kennzahlen kommen aus der Datenbank. Bis Zahlungen möglich sind, stehen sie auf null.
- Die API zählt je IP und Minute 1200 lesende und 300 ändernde Anfragen, weil eine Ansicht über zehn Adressen liest.

## Design der Creator-Seite

- `/studio/design` ändert `themes`. Klassen und Farben jeder Creator-Seite kommen aus `pageLook` (`apps/web/lib/color.ts`), Schriften und Logo aus `app/design.css`. Eine neue Schrift braucht einen Eintrag in `PAGE_FONTS` (`packages/core/src/theme.ts`), in `openapi.yaml`, in `design.css` und in den Texten.
- Mit eigenem Hintergrund leitet `palette` alle Töne aus zwei Farben ab und hält jeden Text über Kontrast 4.5. Ohne ihn gelten die Farben aus `globals.css`; `scheme-light` und `scheme-dark` legen die Helligkeit fest.
- Der Hinweis «Erstellt mit aera» lässt sich nur im Pro-Tarif ausblenden (`plan_required`). Einen Schalter dafür gibt es erst, wenn der Tarif zu kaufen ist.

## Link-Seite und Suchmaschinen

- `/studio/links` und `/studio/suche` ändern die Seiten `links` und `home` eines Creators. Besucher sehen die Link-Seite unter `name.<Domain>/links`.
- Titel, Vorschaubild und strukturierte Daten kommen aus `apps/web/lib/seo.ts`. Seiten im Entwurf sind nicht öffentlich und stehen in keiner Sitemap; von bezahlten Inhalten erscheint nur, was auch ohne Kauf zu lesen ist.
- Ohne eigenes Bild zeichnet `/vorschaubild` eine Karte in den Farben der Seite. Neue öffentliche Bilder bekommen die Fassung `og_image` (JPEG, 1200 × 630), ältere fallen auf `display` zurück.
- Jede Creator-Adresse hat ihre eigene `sitemap.xml` und `robots.txt`. Die Hauptdomain nennt nur ihre eigenen Seiten.

## Kurzlinks und Herkunft

- `/l/<code>` leitet auf die Seite des Creators und gibt Kurzlink und UTM-Angaben in der Adresse mit (`?l=`, `utm_*`). Die Seite reicht sie beim Weiterklicken weiter; auf dem Gerät wird nichts gespeichert. Die Kasse liest sie mit `purchaseSource` (`apps/web/lib/visit.ts`).
- Jeder Aufruf meldet sich bei `POST /v1/visits` und erhöht Tageswerte in `analytics_daily`: `page_views`, `visits` je Kanal, `link_clicks` je Kurzlink. Je Beitrag zählt `post_stats_daily`; die Herkunft `page` heisst dort: von der Seite des Creators. Eigene Besuche, Suchmaschinen und Neuladen zählen nicht.
- Käufe und Umsatz eines Kurzlinks kommen aus `orders`, `subscriptions` und `payments` über `tracking_link_id`.

## Eigene Domain

- `/studio/domain` verbindet bis zu fünf Domains. Nötig sind ein A- oder CNAME-Eintrag und ein TXT-Eintrag, der den Besitz beweist. Erst danach ist eine Domain für andere vergeben.
- Der Worker prüft jede Minute (`packages/db/src/domains.ts`): `pending_dns`, dann `issuing_certificate`, dann `active`. Er fragt die Nameserver der Domain selbst (`packages/core/src/dns.ts`), damit neue Einträge sofort gelten. Eine aktive Domain fällt erst nach zwei gescheiterten Prüfungen weg.
- Das Zertifikat holt der Server: `deploy/vps/README.md`. `active` heisst, dass HTTPS wirklich antwortet.
- `proxy.ts` zeigt unter der eigenen Domain die Seite und leitet weitere Domains auf die Hauptadresse um. `siteUrl` (API) und `url` der öffentlichen Seite nennen die Hauptadresse; `siteLinks` bleibt auf der Adresse, die gerade offen ist.
- Anmelden und Folgen laufen auf der Hauptdomain und führen danach auf `name.<Domain>` zurück, denn das Sitzungs-Cookie gilt auf einer fremden Domain nicht.

## Creator wirbt Creator

- `/w/<code>` führt zur Registrierung. Der Code reist in der Adresse mit (`?werber=`), auch durch die Anmeldung per E-Mail, und zählt, wenn Schritt 1 den Creator anlegt.
- Der Anteil steht im Kontobuch (`ledger_entries`, Konto `referral_share`). Wer eine Zahlung oder Erstattung bucht, ruft in derselben Transaktion `bookReferralShare` aus `@aera/db/referrals` auf.

## Umzug von Patreon

- `/studio/umzug` liest die Mitgliederliste, die Patreon unter «Audience» als CSV ausgibt (`@aera/core/patreon`). Die Spalten wählt der Creator beim Export, darum sucht das Einlesen nach mehreren Namen. Ehemalige und kostenlose Mitglieder bleiben weg, die Datei wird sofort gelöscht.
- Je Seite gibt es einen Umzug. Eine neuere Datei ergänzt ihn; wer schon eingeladen ist oder sich abgemeldet hat, behält diesen Stand.
- Eingeladen wird erst, wenn die Seite online, die Auszahlung aktiv und jede zugeordnete Stufe veröffentlicht ist. Der Worker schickt jede Einladung einmal, über dieselbe Warteschlange wie Beiträge, und legt den Wechselrabatt in `offers` an.
- `/einladung#<Token>` zeigt Stufe und Rabatt und führt mit `?einladung=<Token>` auf die Seite des Creators. Die Kasse löst den Rabatt ein und setzt danach `import_members.joined_subscription_id` und `offers.redeemed_at`; das ist noch offen.
- Über die Schnittstelle von Patreon geht es nicht: Den Zugang dazu kann nur ein Creator mit gestarteter Kampagne anlegen.

## Startseite

- `/` stammt aus dem Vorgängerprojekt: Komponenten in `apps/web/components/home`, Texte in `messages/home-*.ts`, Bilder und Filme in `public/beispiele`.
- Die Beispielprofile sind erfunden und überall als «Beispiel» gekennzeichnet (`examples.ts`). Gebühren stehen in `packages/core/src/fees.ts`.
- Mit reduzierter Bewegung oder ohne Skripte steht jede Szene still und ist trotzdem vollständig.

## Betrieb auf Railway

Je Dienst liegt eine `railway.json` in `apps/<dienst>`. Der API-Dienst führt vor dem Start die Migrationen aus und richtet die Upload-Freigabe des Buckets ein. Web braucht `BUCKET_ENDPOINT`, `BUCKET_NAME` und `BUCKET_URL_STYLE`, damit der Browser dorthin hochladen darf; API, Worker und Cron brauchen alle `BUCKET_`-Werte. Variablen: siehe `.env.example`.
