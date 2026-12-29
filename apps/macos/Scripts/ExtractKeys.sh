#!/bin/bash
# Refresh the compiler's SwiftUI keys (including interpolated Text) after a source change.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist
cache="$HOME/Library/Caches/com.ovateo.macos-build/DerivedData"
xcodebuild -project Ovateo.xcodeproj -scheme Ovateo -configuration Debug \
  -destination "platform=macOS,arch=$(uname -m)" -derivedDataPath "$cache" \
  -jobs "${OVATEO_JOBS:-1}" SWIFT_EMIT_LOC_STRINGS=YES build >dist/extract.log
node - "$cache/Build/Intermediates.noindex/Ovateo.build/Debug/Ovateo.build/Objects-normal/$(uname -m)" <<'JS'
const fs = require('node:fs');
const root = process.argv[2];
const keys = new Set();
for (const file of fs.readdirSync(root).filter(name => name.endsWith('.stringsdata'))) {
  const {source, tables} = JSON.parse(fs.readFileSync(root + '/' + file, 'utf8'));
  if (!source || !fs.existsSync(source)) continue;
  for (const {key} of tables?.Localizable ?? []) if (key.trim()) keys.add(key);
}
if (!keys.size) throw new Error('No SwiftUI strings found');
fs.writeFileSync('Scripts/SwiftKeys.json', JSON.stringify([...keys].sort(), null, 2) + '\n');
JS
../../node_modules/.bin/tsx Scripts/Localize.mts
