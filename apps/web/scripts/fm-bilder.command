#!/bin/zsh
# Finder-Start für den lokalen FM27-Import. Keine Installation und kein Netzwerk.
set -eu
umask 077
cd "${0:A:h}"
folder="$HOME/Library/Application Support/Ovateo/Vereinsheft"
reader="$PWD/Programm/ovateo-bilder.py"
[[ -f "$reader" ]] || reader="$PWD/../public/fm-reader/ovateo-bilder.py"

for py in "$HOME"/.local/share/uv/python/cpython-3.14*/bin/python3(N) /opt/homebrew/bin/python3.14 /usr/local/bin/python3.14; do
  if [[ -x "$py" ]]; then
    "$py" -I -B -W ignore::UserWarning "$reader" "$@"
    if [[ "${1:-}" != '--help' ]]; then
      open "$folder"
    fi
    exit 0
  fi
done
echo "Für den lokalen Import wird Python 3.14 benötigt." >&2
exit 1
