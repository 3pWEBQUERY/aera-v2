#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
work="$HOME/Library/Caches/com.ovateo.macos-build"
scratch="$(mktemp -d "$work/image.XXXXXXXX")"
trap 'rm -rf "$scratch"' EXIT
app="$1"
image="$scratch/Ovateo.dmg"
sign=(--force --timestamp --sign "${SIGN_IDENTITY:--}")
codesign --verify --deep --strict --all-architectures "$app"
if [[ "${OVATEO_DISTRIBUTION:-}" == xcode ]]; then
    xcrun stapler validate "$app"
    spctl --assess --type execute --verbose=2 "$app"
    Scripts/verify-distribution.sh "$app"
fi
if [[ ! -x "$work/pack-env/bin/python" ]]; then python3 -m venv "$work/pack-env"; fi
"$work/pack-env/bin/python" -m pip install --disable-pip-version-check \
    'dmgbuild==1.6.5' 'ds-store==1.3.1' 'mac-alias==2.2.2'
swift Scripts/Artwork.swift --installer
"$work/pack-env/bin/python" Scripts/build-image.py "$app" "$image"
if [[ -n "${SIGN_IDENTITY:-}" ]]; then codesign "${sign[@]}" "$image"; fi
if [[ -n "${NOTARY_PROFILE:-}" ]]; then
    xcrun notarytool submit "$image" --keychain-profile "$NOTARY_PROFILE" --wait
    xcrun stapler staple "$image"
    xcrun stapler validate "$image"
fi
hdiutil verify "$image"
mv -f "$image" dist/Ovateo.dmg
(cd dist && shasum -a 256 Ovateo.dmg > Ovateo.dmg.sha256)
echo "Fertig: $PWD/dist/Ovateo.dmg"
