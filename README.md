# Aera

Creator-Plattform (Arbeitstitel). Dieses Repository enthält zurzeit die Vorgaben für Stufe 1.

| Datei | Inhalt |
| --- | --- |
| [docs/spec/PRD-v2.md](docs/spec/PRD-v2.md) | Massgebende Produktbeschreibung |
| [docs/spec/schema.sql](docs/spec/schema.sql) | Datenbankschema für PostgreSQL 16 oder neuer, mit Prüfregeln und Triggern |
| [docs/spec/schema-tests.sql](docs/spec/schema-tests.sql) | Prüfungen zum Schema, laufen in einer Transaktion |
| [docs/spec/schema.prisma](docs/spec/schema.prisma) | Aus der Datenbank erzeugtes Prisma-Schema |
| [docs/spec/openapi.yaml](docs/spec/openapi.yaml) | API für Stufe 1, OpenAPI 3.1 |
| [docs/spec/abdeckung-stufe-1.md](docs/spec/abdeckung-stufe-1.md) | Zuordnung jeder Anforderung zu Tabellen und Operationen |

`schema.sql` ist führend. Prüfregeln, Trigger, die Funktion `can_access` und einige eindeutige Indizes kennt Prisma nicht; sie gehören als SQL in die erste Migration.
