#!/bin/bash
# Cloud-managed Developer ID. Collect is repeatable and never uploads a second time.
set -euo pipefail
cd "$(dirname "$0")/.."
export OVATEO_DISTRIBUTION=xcode
export OVATEO_JOBS="${OVATEO_JOBS:-1}"
case "${1:-}" in
    submit)
        ../../node_modules/.bin/tsx Scripts/Website.mts --check
        ../../node_modules/.bin/tsx Scripts/Localize.mts --check
        xcodegen generate
        Scripts/package.sh
        ;;
    collect|wait)
        work="${2:-$(cat dist/distribution.path)}"
        while true; do
            if Scripts/distribute.sh collect "$work"; then break; else result=$?; fi
            if [[ "$1" != wait || "$result" != 75 ]]; then exit "$result"; fi
            sleep 90
        done
        if [[ "$(cat dist/distribution.path)" != "$work" ]]; then
            echo "Ein neueres Archiv liegt vor. Ausgabe bleibt unverändert." >&2
            exit 1
        fi
        Scripts/make-image.sh "$(cat "$work/approved.path")"
        Scripts/verify-image.sh
        ;;
    *)
        echo "Usage: Scripts/release.sh submit | collect | wait" >&2
        exit 2
        ;;
esac
