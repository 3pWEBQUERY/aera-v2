# Aera

Creator-Plattform (Arbeitstitel). Massgebend ist [docs/spec/PRD-v2.md](docs/spec/PRD-v2.md).

## Aufbau

| Ordner | Inhalt |
| --- | --- |
| `apps/web` | Next.js: alle Seiten; leitet `/v1` an die API weiter |
| `apps/api` | Fastify: REST-API, Sitzungen, Zugriffsprüfung |
| `apps/worker` | BullMQ: E-Mails und alles, was nicht sofort antworten muss |
| `apps/cron` | Aufräumarbeiten nach Zeitplan |
| `packages/db` | Prisma-Schema, Migrationen, Datenbank-Client |
| `packages/core` | Gemeinsames: Warteschlangen, Tokens, Umgebungsvariablen |
| `docs/spec` | PRD, Datenbankschema, API-Beschreibung |

## Lokal starten

Voraussetzungen: Node 22, pnpm (`corepack enable`), Docker.

```bash
docker compose up -d
pnpm install
cp .env.example .env          # APP_SECRET ausfüllen: openssl rand -base64 32
pnpm db:migrate
pnpm dev                      # http://localhost:3000
```

E-Mails landen ohne `SMTP_URL` als Dateien in `.mail/`; dort steht der Link zur Anmeldung.

## Prüfen

```bash
pnpm lint && pnpm typecheck && pnpm test      # braucht Postgres und Redis
pnpm build && pnpm test:e2e                   # ganze Abläufe im Browser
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

## Betrieb auf Railway

Je Dienst liegt eine `railway.json` in `apps/<dienst>`. Der API-Dienst führt vor dem Start die Migrationen aus. Variablen: siehe `.env.example`.
