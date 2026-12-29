#!/bin/bash
# Developer ID with Xcode's signed-in team and managed certificate.
# No export of private keys. Only "submit" sends an archive for notarization.
set -euo pipefail
cd "$(dirname "$0")/.."
mode="$1"
input="$2"
cache="$HOME/Library/Caches/com.ovateo.macos-build"
if [[ "$mode" == submit || "$mode" == export ]]; then
    work=$(mktemp -d "$cache/distribution.XXXXXXXX")
    archive="$work/Ovateo.xcarchive"
    mkdir -p "$archive/Products/Applications"
    ditto --norsrc "$input" "$archive/Products/Applications/Ovateo.app"
    echo "$work" >dist/distribution.path
    python3 - "$archive" "$work/Export.plist" "$mode" <<'PY'
import datetime
import plistlib
import sys
from pathlib import Path

archive = Path(sys.argv[1])
app = archive / "Products/Applications/Ovateo.app"
info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
assert info["CFBundleIdentifier"] == "com.ovateo.mac"
properties = {key: info[key] for key in ("CFBundleIdentifier", "CFBundleShortVersionString", "CFBundleVersion")}
properties.update(ApplicationPath="Applications/Ovateo.app", Team="CY2659G6Q3", Architectures=["arm64", "x86_64"])
date = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
metadata = dict(ArchiveVersion=2, Name="Ovateo", SchemeName="Ovateo", CreationDate=date, ApplicationProperties=properties)
(archive / "Info.plist").write_bytes(plistlib.dumps(metadata))
options = dict(method="developer-id", signingStyle="automatic", teamID="CY2659G6Q3",
               destination="upload" if sys.argv[3] == "submit" else "export")
Path(sys.argv[2]).write_bytes(plistlib.dumps(options))
PY
    xcodebuild -exportArchive -allowProvisioningUpdates -archivePath "$archive" \
      -exportOptionsPlist "$work/Export.plist" -exportPath "$work/export" >"$work/export.log" 2>&1 || {
        echo "Developer-ID-Export fehlgeschlagen. Siehe $work/export.log" >&2
        exit 1
    }
    if [[ "$mode" == submit ]]; then
        echo "Zur Notarisierung eingereicht. Archiv in $work"
        exit 0
    fi
    app="$work/export/Ovateo.app"
elif [[ "$mode" == collect ]]; then
    work="$input"
    archive="$work/Ovateo.xcarchive"
    test -d "$archive"
    destination=$(mktemp -d "$work/accepted.XXXXXXXX")
    xcodebuild -exportNotarizedApp -archivePath "$archive" -exportPath "$destination" \
      >"$work/notarization.log" 2>&1 || {
        if grep -q 'is processing and not ready for distribution' "$work/notarization.log"; then
            rmdir "$destination" 2>/dev/null || true
            echo "Apple verarbeitet die Einreichung noch." >&2
            exit 75
        fi
        echo "Kein notarisiertes Paket verfügbar. Siehe $work/notarization.log" >&2
        exit 1
    }
    app="$destination/Ovateo.app"
else
    echo "Usage: $0 submit|export /path/to/Ovateo.app | collect /path/to/distribution" >&2
    exit 2
fi
if [[ "$mode" == export ]]; then Scripts/verify-distribution.sh "$app"; fi
printf '%s\n' "$app" >"$work/approved.path"
