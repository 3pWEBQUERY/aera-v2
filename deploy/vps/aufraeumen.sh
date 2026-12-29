#!/usr/bin/env bash
# Gemeinsame Bereinigung für ausrollen.sh und den unabhängigen systemd-Timer.
set -euo pipefail
umask 077
cd /opt/aera
case "$*" in
  '') dry=0 ;;
  --dry-run) dry=1 ;;
  *) echo "Aufruf: $0 [--dry-run]" >&2; exit 2 ;;
esac

# ausrollen.sh vererbt seine Sperre auf FD 9. Der Timer muss dieselbe Sperre nehmen.
lock=/var/lock/aera-ausrollen
if [[ ! /proc/self/fd/9 -ef "$lock" ]]; then exec 9>>"$lock"; fi
flock -n -E 75 9 || {
  result=$?
  if (( result != 75 )); then exit "$result"; fi
  echo "Veröffentlichung läuft, Bereinigung übersprungen."
  exit 0
}

current=$(docker image inspect -f '{{.Id}}' aera-app:current)
previous=$(docker image inspect -f '{{.Id}}' aera-app:davor)
if [[ -z "$current" || -z "$previous" || "$current" == "$previous" ]]; then
  echo "Kein eindeutiger Rückweg, Bereinigung abgebrochen." >&2
  exit 1
fi
containers=$(docker ps -aq | xargs -r docker container inspect -f '{{.Name}} {{.Image}} {{.State.Running}} {{range .Mounts}}{{.Source}} {{end}}')
for service in web api worker; do
  if ! grep -Fq "/aera-$service-1 $current true " <<< "$containers"; then
    echo "$service läuft nicht auf der aktuellen Fassung, Bereinigung abgebrochen." >&2
    exit 1
  fi
done

# Beim Umtaggen kann ein früheres Release seinen letzten Namen verlieren.
# Für namenlose Images zählen nur die IDs, die hier bereits als live oder davor bekannt waren.
history=/var/lib/aera/ausgerollte-images
if (( !dry )); then
  mkdir -p /var/lib/aera
  touch "$history"
  for id in "$current" "$previous"; do
    grep -Fxq "$id" "$history" || echo "$id" >> "$history"
  done
fi

# Neuere Builds könnten noch auf ihre Freigabe warten. Auch gestoppte Container schützen ihr Image.
older=$(docker image ls -a --no-trunc --filter before=aera-app:current --format '{{.Repository}} {{.Tag}} {{.ID}}')
while read -r repo tag id; do
  [[ "$id" =~ ^sha256:[0-9a-f]{64}$ ]] || continue
  [[ "$id" != "$current" && "$id" != "$previous" && "$containers" != *"$id"* ]] || continue
  if [[ "$repo" == aera-app && "$tag" =~ ^((fm|mac[0-9]+)-)?[0-9a-f]{7,40}(-[a-zA-Z0-9_.-]+)?$ ]]; then
    ref="$repo:$tag"
    actual=$(docker image inspect -f '{{.Id}}' "$ref")
    [[ "$actual" == "$id" ]] || exit 1
  elif [[ "$repo:$tag" == '<none>:<none>' && -f "$history" ]] && grep -Fxq "$id" "$history"; then
    count=$(docker image inspect -f '{{len .RepoTags}}' "$id")
    [[ "$count" == 0 ]] || continue
    ref=$id
  else
    continue
  fi
  echo "Altes Image: $ref"
  if (( !dry )); then docker image rm "$ref"; fi
done <<< "$older"

# Nur die entbehrliche Quellkopie eines abgeschlossenen Rollouts entfernen.
# Protokolle, Prüfsummen und lokale Patches bleiben für spätere Veröffentlichungen erhalten.
images=$(docker image ls -aq --no-trunc)
[[ "$images" == *"$current"* && "$images" == *"$previous"* ]] || exit 1
mounts=$(findmnt -rn -o TARGET)
for dir in /opt/aera/rollout-*; do
  source_dir=$dir/source
  [[ -d "$source_dir" && ! -L "$dir" && ! -L "$source_dir" ]] || continue
  [[ -f "$dir/candidate" && -f "$dir/activation.log" ]] || continue
  id=$(<"$dir/candidate")
  [[ "$id" =~ ^sha256:[0-9a-f]{64}$ && "$images" != *"$id"* && "$containers" != *"$id"* ]] || continue
  [[ "$containers" != *"$dir"* && "$mounts" != *"$dir"* ]] || continue
  [[ -n $(find "$dir/activation.log" -type f -mmin +1440 -print) ]] || continue
  grep -Eq '^(Verified production |Mac activation succeeded$)' "$dir/activation.log" || continue
  echo "Alte Arbeitskopie: $source_dir"
  if (( !dry )); then rm -r --one-file-system -- "$source_dir"; fi
done

echo "Ungenutzter Build-Cache, mindestens eine Stunde alt, 6 GB Reserve"
if (( !dry )); then
  docker buildx prune --builder default --force --filter until=1h --reserved-space 6GB | tail -1
fi
