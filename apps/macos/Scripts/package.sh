#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Ausserhalb von iCloud Drive bauen. Finder-Metadaten in Bundles verhindern die Signierung.
work="$HOME/Library/Caches/com.ovateo.macos-build"
mkdir -p "$work" dist
scratch="$(mktemp -d "$work/pack.XXXXXXXX")"
trap 'rm -rf "$scratch"' EXIT
app="$scratch/Ovateo.app"
if [[ "${OVATEO_DISTRIBUTION:-}" == xcode && -n "${OVATEO_PROFILE:-}${SIGN_IDENTITY:-}${NOTARY_PROFILE:-}" ]]; then
    echo "Xcode verwaltet die Signatur. Manuelle Signaturoptionen entfernen." >&2
    exit 1
fi
swift Scripts/Artwork.swift --icon
iconutil --convert icns --output Config/Ovateo.icns dist/Ovateo.iconset
xcodebuild -project Ovateo.xcodeproj -scheme Ovateo -configuration Release \
  -destination 'generic/platform=macOS' -derivedDataPath "$work/DerivedData" \
  -jobs "${OVATEO_JOBS:-1}" ARCHS='arm64 x86_64' ONLY_ACTIVE_ARCH=NO CODE_SIGNING_ALLOWED=NO build
ditto --norsrc "$work/DerivedData/Build/Products/Release/Ovateo.app" "$app"
Scripts/reader.sh "$app"
binary="$app/Contents/MacOS/Ovateo"
rtc="$app/Contents/Frameworks/WebRTC.framework/WebRTC"
for arch in arm64 x86_64; do
    lipo "$binary" -verify_arch "$arch"
    lipo "$rtc" -verify_arch "$arch"
done
otool -arch all -L "$binary" "$rtc" > "$scratch/libraries"
grep -q '/SwiftUI.framework/' "$scratch/libraries"
if grep -Eq '/(WebKit|UIKit)\.framework/' "$scratch/libraries"; then
    echo "Unerwartete UI-Abhängigkeit" >&2
    exit 1
fi
entitlements="$scratch/app.entitlements"
cp Config/Ovateo.entitlements "$entitlements"
if [[ -n "${OVATEO_PROFILE:-}" ]]; then
    : "${SIGN_IDENTITY:?Developer ID Application zum Profil angeben}"
    cp "$OVATEO_PROFILE" "$app/Contents/embedded.provisionprofile"
    security cms -D -i "$OVATEO_PROFILE" > "$scratch/profile.plist"
    team=$(/usr/libexec/PlistBuddy -c 'Print :TeamIdentifier:0' "$scratch/profile.plist")
    [[ "$team" == CY2659G6Q3 ]] || { echo "Unpassendes Team im Profil" >&2; exit 1; }
    /usr/libexec/PlistBuddy -c "Add :com.apple.application-identifier string $team.com.ovateo.mac" \
        -c "Add :com.apple.developer.team-identifier string $team" "$entitlements"
    if /usr/libexec/PlistBuddy -c "Print :Entitlements:com.apple.developer.associated-domains" "$scratch/profile.plist" >/dev/null 2>&1; then
        /usr/libexec/PlistBuddy -c 'Add :com.apple.developer.associated-domains array' \
            -c 'Add :com.apple.developer.associated-domains:0 string applinks:ovateo.com' \
            -c 'Add :com.apple.developer.associated-domains:1 string webcredentials:ovateo.com' "$entitlements"
    fi
    push=$(/usr/libexec/PlistBuddy -c "Print :Entitlements:com.apple.developer.aps-environment" "$scratch/profile.plist" 2>/dev/null || true)
    if [[ "$push" == production || "$push" == development ]]; then
        /usr/libexec/PlistBuddy -c "Add :com.apple.developer.aps-environment string $push" "$entitlements"
    fi
fi
if [[ -n "${NOTARY_PROFILE:-}" && -z "${SIGN_IDENTITY:-}" ]]; then
    echo "Für die Notarisierung ist SIGN_IDENTITY erforderlich." >&2
    exit 1
fi
sign=(--force --sign "${SIGN_IDENTITY:--}")
# Ad-hoc signatures have no team ID for hardened library validation. Match
# Xcode's local signing mode. Distribution always signs both binaries with
# the same Developer ID, a timestamp and the hardened runtime.
if [[ "${OVATEO_DISTRIBUTION:-}" == xcode ]]; then
    codesign "${sign[@]}" --options runtime "$app/Contents/Frameworks/WebRTC.framework"
    codesign "${sign[@]}" --options runtime --entitlements Config/OvateoApple.entitlements "$app"
    codesign --verify --deep --strict --all-architectures "$app"
    Scripts/distribute.sh submit "$app"
    exit 0
elif [[ -n "${SIGN_IDENTITY:-}" ]]; then
    sign+=(--timestamp)
    codesign "${sign[@]}" --options runtime "$app/Contents/Frameworks/WebRTC.framework"
    codesign "${sign[@]}" --options runtime --entitlements "$entitlements" "$app"
else
    codesign "${sign[@]}" "$app/Contents/Frameworks/WebRTC.framework"
    codesign "${sign[@]}" --entitlements "$entitlements" "$app"
fi
codesign --verify --deep --strict --verbose=2 "$app"
Scripts/make-image.sh "$app"
