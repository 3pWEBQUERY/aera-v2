#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
# Unverändertes gemeinsames Clientmodul samt Lizenz für den eigenständigen Xcode-Build.
tools=(node_modules/.pnpm/esbuild@*/node_modules/esbuild/bin/esbuild)
out=apps/ios/Ovateo/EmailProof.js
{
  echo '/* Generated from packages/core/src/proof.ts by apps/ios/Scripts/refresh-email-proof.sh.'
  cat packages/core/node_modules/@noble/hashes/LICENSE
  echo '*/'
  "${tools[0]}" packages/core/src/proof.ts --platform=browser --target=safari17 --bundle --minify --global-name=OvateoProof
} > "$out.tmp"
mv "$out.tmp" "$out"
