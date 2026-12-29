#!/bin/bash
# Check the actual Finder install, including all embedded runtimes and architectures.
set -euo pipefail
cd "$(dirname "$0")/.."
(cd dist && shasum -a 256 -c Ovateo.dmg.sha256)
cache="$HOME/Library/Caches/com.ovateo.macos-build"
mkdir -p "$cache"
check=$(mktemp -d "$cache/check.XXXXXXXX")
volume="$check/Volume"
app="$check/Ovateo.app"
mounted=false
cleanup() {
    if $mounted; then hdiutil detach "$volume" >/dev/null || return 1; fi
    rm -rf "$check"
}
trap cleanup EXIT
mkdir "$volume"
hdiutil attach -readonly -nobrowse -mountpoint "$volume" dist/Ovateo.dmg > "$check/mount.log"
mounted=true
test "$(readlink "$volume/Applications")" = /Applications
test -f "$volume/.DS_Store"
"$cache/pack-env/bin/python" Scripts/verify-layout.py "$volume"
ditto "$volume/Ovateo.app" "$app"
hdiutil detach "$volume" >/dev/null
mounted=false
codesign --verify --deep --strict --all-architectures --verbose=1 "$app"
if [[ "${OVATEO_DISTRIBUTION:-}" == xcode ]] || codesign -dv "$app" 2>&1 | grep -q 'Authority=Developer ID Application:'; then
    Scripts/verify-distribution.sh "$app"
    xcrun stapler validate "$app"
    spctl --assess --type execute --verbose=2 "$app"
fi
test "$(plutil -extract CFBundleIdentifier raw -o - "$app/Contents/Info.plist")" = com.ovateo.mac
python3 - "$app/Contents/Info.plist" <<'PYDOC'
import plistlib, sys
with open(sys.argv[1], 'rb') as source:
    bundle = plistlib.load(source)
uti = 'com.ovateo.sponsoring-brief'
assert any(uti in item.get('LSItemContentTypes', []) and item.get('CFBundleTypeRole') == 'Viewer'
           for item in bundle.get('CFBundleDocumentTypes', []))
export = next(item for item in bundle['UTExportedTypeDeclarations'] if item['UTTypeIdentifier'] == uti)
assert 'public.json' in export['UTTypeConformsTo']
assert 'ovateobrief' in export['UTTypeTagSpecification']['public.filename-extension']
print("Dateityp .ovateobrief und zugehörige Öffnungsaktion geprüft.")
PYDOC
resources="$app/Contents/Resources"
for artwork in memberships discover; do
    cmp "../web/public/fan/$artwork.webp" "$resources/$artwork.webp"
done
for language in de en es fr it nl pt; do
    plutil -lint "$resources/$language.lproj/Localizable.strings" >/dev/null
    plutil -extract "$language.articles.40.slug" raw -o - "$resources/Help.json" >/dev/null
done
for catalog in Website PlatformHome StudioForms; do
    cmp "Config/$catalog.json" "$resources/$catalog.json"
done
for addon in ovateo-live ovateo-check; do
    cmp "../web/public/erweiterungen/$addon.mjs" "$resources/$addon.mjs"
done
test -d "$resources/beispiele"
for font in fraunces newsreader space-grotesk nunito archivo sans; do
    cmp "Config/CreatorFonts/$font.woff2" "$resources/CreatorFonts/$font.woff2"
    cmp "Config/CreatorFonts/$font-LICENSE.txt" "$resources/CreatorFonts/$font-LICENSE.txt"
done
echo "Sechs Creator-Schriften und ihre Lizenzdateien geprüft."
test ! -e "$resources/WebPages.json"
echo "Alle sieben Sprachdateien und Hilfekataloge sind enthalten."
bin="$app/Contents/MacOS/Ovateo"
frameworks="$app/Contents/Frameworks"
files=("$bin" "$frameworks/WebRTC.framework/WebRTC" "$app/Contents/MacOS/OvateoFM"
       "$frameworks/libpython3.14.dylib" "$frameworks/"*.so)
for file in "${files[@]}"; do
    for arch in x86_64 arm64; do lipo "$file" -verify_arch "$arch"; done
done
otool -arch all -L "${files[@]}" > "$check/links"
grep -q '/SwiftUI.framework/' "$check/links"
if grep -Ei '/(WebKit|UIKit|Electron)\.framework/' "$check/links"; then exit 1; fi
cmp ../web/public/fm-reader/atlas.json "$resources/atlas.json"
cmp ../../packages/core/src/fm-stadiums.json "$resources/fm-stadiums.json"
for picture in ../web/public/fm-reader/stadia/*.jpg; do
    cmp "$picture" "$resources/stadia/$(basename "$picture")"
done
echo "Stadionkatalog und alle Stadionbilder geprüft."
unzip -tq "$app/Contents/Resources/OvateoReader.zip"
echo "Build $(plutil -extract CFBundleVersion raw -o - "$app/Contents/Info.plist") · macOS $(plutil -extract LSMinimumSystemVersion raw -o - "$app/Contents/Info.plist") · $(lipo -archs "$bin")"
echo "${#files[@]} Binärdateien und die Signatur der installierten App geprüft."
if [[ "${1:-}" == --launch ]]; then
    # Only stop the independent instance in this run's fresh directory.
    open -g -n "$app"
    sleep 6
    pid=$(ps -Ao pid,comm | awk -v binary="$bin" '{ p=$1; sub(/^ *[0-9]+ +/, ""); if ($0==binary) print p }')
    if [[ ! "$pid" =~ ^[0-9]+$ || "$(ps -p "$pid" -o comm=)" != "$bin" ]]; then
        echo "Keine laufende Kopie in der Testinstallation gefunden." >&2
        exit 1
    fi
    echo "App aus dem Installationspaket gestartet."
    kill -TERM "$pid"
fi
