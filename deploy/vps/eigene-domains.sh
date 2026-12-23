#!/usr/bin/env bash
# Zertifikate und nginx für die eigenen Domains der Creator (S-2). Läuft jede Minute über systemd, siehe README.md.
#
# Die API nennt die Domains, deren DNS-Einträge stimmen. Für neue holt das Skript ein Zertifikat, für entfernte räumt es
# auf. Ob eine Domain läuft, prüft der Worker selbst über HTTPS; zurückmelden muss das Skript nichts.
set -euo pipefail

: "${DOMAINS_URL:?z. B. http://127.0.0.1:4000/internal/domains}" "${DOMAINS_TOKEN:?}" "${ACME_EMAIL:?}"
CONF=${CONF:-/etc/nginx/conf.d/aera-eigene-domains.conf}
SITE=${SITE:-/etc/nginx/snippets/aera-seite.conf}
LIVE=${LIVE:-/etc/letsencrypt/live}
STATE=${STATE:-/var/lib/aera-domains}
WEBROOT=$STATE/webroot
# Nicht mit «aera-» beginnen: So heissen die Zertifikate der Creator-Seiten (aera-<Name>), und das Aufräumen unten
# würde das einer Seite namens «domain-…» löschen.
PREFIX=eigene-domain-
# Auf Servern ohne IPv6 auf 0 setzen, sonst startet nginx nicht.
IPV6=${IPV6:-1}
# Let's Encrypt erlaubt fünf Fehlversuche je Domain und Stunde.
RETRY_MINUTES=${RETRY_MINUTES:-15}
# Je Lauf höchstens so viele neue, damit der nächste Lauf nicht lange wartet.
PER_RUN=${PER_RUN:-10}

mkdir -p "$WEBROOT/.well-known/acme-challenge" "$STATE/failed"
exec 9>"$STATE/lock"
flock -n 9 || exit 0

# Scheitert die Abfrage, bleibt alles, wie es ist.
list=$(curl --fail --silent --show-error --max-time 20 -H "Authorization: Bearer $DOMAINS_TOKEN" "$DOMAINS_URL")
domains=()
while IFS= read -r domain; do
  [[ -z $domain ]] && continue
  if [[ ! $domain =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ || $domain == *..* ]]; then
    echo "Unerwarteter Name in der Liste, Abbruch: $domain" >&2
    exit 1
  fi
  domains+=("$domain")
done <<<"$list"

listen() {
  echo "  listen $1;"
  if ((IPV6)); then echo "  listen [::]:$1;"; fi
}
has_cert() { [[ -s $LIVE/$PREFIX$1/fullchain.pem && -s $LIVE/$PREFIX$1/privkey.pem ]]; }

write_conf() {
  local next=$STATE/nginx.conf domain
  {
    echo '# Von eigene-domains.sh erzeugt, nicht von Hand ändern.'
    for domain in "${domains[@]}"; do
      cat <<EOF
server {
$(listen 80)
  server_name $domain;
  location /.well-known/acme-challenge/ { root $WEBROOT; }
  location / { return 301 https://\$host\$request_uri; }
}
EOF
      has_cert "$domain" || continue
      cat <<EOF
server {
$(listen '443 ssl')
  server_name $domain;
  ssl_certificate $LIVE/$PREFIX$domain/fullchain.pem;
  ssl_certificate_key $LIVE/$PREFIX$domain/privkey.pem;
  include $SITE;
}
EOF
    done
  } >"$next"
  cmp -s "$next" "$CONF" && return 0
  if [[ -f $CONF ]]; then cp "$CONF" "$STATE/nginx.conf.alt"; else : >"$STATE/nginx.conf.alt"; fi
  cp "$next" "$CONF"
  if ! nginx -t 2>"$STATE/nginx.log"; then
    cat "$STATE/nginx.log" >&2
    cp "$STATE/nginx.conf.alt" "$CONF"
    echo 'nginx nimmt die neue Fassung nicht an, die alte gilt weiter.' >&2
    exit 1
  fi
  nginx -s reload
  # Das Neuladen läuft im Hintergrund. Ohne Pause fragt Let's Encrypt noch die alte Fassung.
  sleep 2
}

write_conf

new=0
for domain in "${domains[@]}"; do
  has_cert "$domain" && continue
  [[ -n $(find "$STATE/failed" -name "$domain" -mmin "-$RETRY_MINUTES") ]] && continue
  ((++new > PER_RUN)) && break
  if certbot certonly --non-interactive --agree-tos --email "$ACME_EMAIL" --webroot -w "$WEBROOT" \
    --cert-name "$PREFIX$domain" -d "$domain" --deploy-hook 'nginx -s reload'; then
    rm -f "$STATE/failed/$domain"
  else
    touch "$STATE/failed/$domain"
  fi
done
((new)) && write_conf

# Entfernte Domains: Das Zertifikat liesse sich nicht mehr erneuern.
for path in "$LIVE/$PREFIX"*; do
  [[ -d $path ]] || continue
  domain=${path##*/"$PREFIX"}
  printf '%s\n' "${domains[@]}" | grep -qxF "$domain" && continue
  certbot delete --non-interactive --cert-name "$PREFIX$domain"
done
exit 0
