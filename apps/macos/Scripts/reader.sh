#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
target="$1/Contents"
root="$HOME/Library/Caches/com.ovateo.macos-build/fm-python"
ver=3.14.11
arm="$root/cpython-$ver-macos-aarch64-none"
intel="$root/cpython-$ver-macos-x86_64-none"
if [[ ! -e "$arm/lib/libpython3.14.dylib" || ! -e "$intel/lib/libpython3.14.dylib" ]]; then
    uv python install --install-dir "$root" --no-bin --no-registry "cpython-$ver-macos-x86_64-none" "cpython-$ver-macos-aarch64-none"
fi
work="$(mktemp -d "$root/reader.XXXXXXXX")"
trap 'rm -rf "$work"' EXIT
mkdir -p "$target/Frameworks" "$target/Resources" "$target/MacOS"
library="$target/Frameworks/libpython3.14.dylib"
lipo -create "$arm/lib/libpython3.14.dylib" "$intel/lib/libpython3.14.dylib" -output "$library"
install_name_tool -id @executable_path/../Frameworks/libpython3.14.dylib "$library"
for arch in arm64 x86_64; do
    headers="$arm/include/python3.14"
    if [[ "$arch" == x86_64 ]]; then headers="$intel/include/python3.14"; fi
    xcrun clang -Os -arch "$arch" -mmacosx-version-min=14.0 -I "$headers" Scripts/FMReader.c "$library" -o "$work/$arch"
done
helper="$target/MacOS/OvateoFM"
lipo -create "$work/arm64" "$work/x86_64" -output "$helper"
# Include only local parsing modules. The reader never needs package management,
# network clients, a browser, Tk or access to a system Python installation.
for module in _bisect _blake2 _bz2 _csv _decimal _heapq _hmac _json _lzma _md5 _pickle _random _sha1 _sha2 _sha3 _statistics _struct _uuid _zstd array binascii fcntl grp math mmap unicodedata zlib; do
    file="lib/python3.14/lib-dynload/$module.cpython-314-darwin.so"
    lipo -create "$arm/$file" "$intel/$file" -output "$target/Frameworks/$module.so"
done
python3 Scripts/reader-archive.py "$arm/lib/python3.14" "$target/Resources/OvateoReader.zip"
cp ../web/public/fm-reader/LICENSE-fmsave.txt "$target/Resources/"
cp "$arm/lib/python3.14/LICENSE.txt" "$target/Resources/LICENSE-Python.txt"
sign=(--force --sign "${SIGN_IDENTITY:--}")
if [[ -n "${SIGN_IDENTITY:-}" ]]; then sign+=(--timestamp --options runtime); fi
if [[ "${OVATEO_DISTRIBUTION:-}" == xcode ]]; then sign+=(--options runtime); fi
for object in "$library" "$target/Frameworks/"*.so; do
    codesign "${sign[@]}" "$object"
done
codesign --force --sign - "$helper"
python3 Scripts/test-reader.py "$1"
for arch in arm64 x86_64; do lipo "$helper" -verify_arch "$arch"; done
"$helper" Scripts/FMReader.c '' | grep -q '"error":"file"'
codesign "${sign[@]}" --entitlements Scripts/FMReader.entitlements "$helper"
