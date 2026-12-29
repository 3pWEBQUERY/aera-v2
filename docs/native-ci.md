# Native Apps prüfen

Der [Workflow für die nativen Apps](../.github/workflows/native.yml) läuft bei Pull Requests, Pushes auf `main` und auf manuellen Start. Die Jobs verwenden die [GitHub-Runner](https://github.com/actions/runner-images) `xcode-27` (Apple Silicon) und `windows-2025` (x64). Die Tests benötigen keine Live-Konten, Zahlungsdaten oder Signierzertifikate. Der Workflow veröffentlicht keine Builds.

## Vorbereitung für macOS und Windows

Mit Node.js 24 und der in [package.json](../package.json) festgelegten pnpm-Version im Projektstamm ausführen.

```sh
pnpm install --frozen-lockfile --filter aera --filter '@aera/api...'
```

Dadurch stehen auch die Testwerkzeuge des Stammprojekts und der generierte Prisma-Client zur Verfügung.

## iOS und macOS

Mit Xcode 27 die `xcodebuild`-Schritte aus dem Workflow im jeweiligen App-Verzeichnis ausführen. Für einen lokalen Lauf `RUNNER_TEMP` auf ein eigenes temporäres Verzeichnis setzen. Bei iOS wählt `simctl` zusammen mit `jq` einen verfügbaren iPhone-Simulator. Die Tests im Target `OvateoTests` laufen ohne Gerätetests.

Auf macOS zuerst die Tests mit `TEST_RUNNER_OVATEO_TEST_HOST=1` und `-skip-testing:OvateoTests/BackendContractTests` ausführen. Für beide Läufe dasselbe `OVATEO_DERIVED_DATA`-Verzeichnis verwenden. Die Backendtests starten separat aus `apps/macos` mit PostgreSQL 16 und Valkey oder Redis im Suchpfad.

```sh
export PATH="$(brew --prefix postgresql@16)/bin:$PATH"
bash Scripts/isolated-tests.sh --mac Scripts/MacContract.test.mts
```

Das Skript startet temporäre Dienste auf der Loopback-Adresse und entfernt die Testdaten beim Beenden. Das Xcode-Protokoll liegt unter `apps/macos/dist/contract-xcode.log`. Die optionalen Live- und Vorschautests bleiben deaktiviert.

## Windows

In `apps/windows` mit .NET SDK 10 oder neuer, der Go-Version aus [go.mod](../apps/windows/Calls/go.mod) und einer MSYS2-UCRT64-Shell mit GCC, pkg-config, Opus und libvpx ausführen.

```sh
dotnet build Tests -c Release
node --import tsx Tests/Interop.mts
(cd Calls && CGO_ENABLED=1 go test -mod=readonly -count=1 ./...)
node Calls/build.mjs
dotnet build App -c Release
```

Der Interop-Test startet die .NET-Prüfungen und tauscht synthetische Daten mit dem TypeScript-Client aus. Der Go-Test verbindet zwei lokale WebRTC-Teilnehmer. Der letzte Schritt bettet die erzeugte Medienkomponente in die WPF-App ein.
