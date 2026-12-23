# Eigene Domains auf dem VPS (S-2)

nginx und Let's Encrypt stellen die Domains der Creator bereit. Die Anwendung prüft DNS und Zertifikat selbst; der Server braucht nur einmal diese Schritte:

1. `openssl rand -hex 32` erzeugen und als `DOMAINS_TOKEN` in die Umgebung der API eintragen, dann die API neu starten.
2. `/etc/aera/eigene-domains.env` anlegen (Rechte 600):

   ```
   DOMAINS_URL=http://127.0.0.1:<Port der API>/internal/domains
   DOMAINS_TOKEN=<derselbe Wert>
   ACME_EMAIL=<Adresse für Let's Encrypt>
   ```

3. Den Teil der bestehenden Seite, der an das Web weiterleitet, nach `/etc/nginx/snippets/aera-seite.conf` legen, damit ihn auch die eigenen Domains nutzen. Er enthält nur `location`-Blöcke und Grenzen, kein `listen`, `server_name` oder Zertifikat. `Host` muss unverändert weitergehen: `proxy_set_header Host $host;`.
4. `aera-eigene-domains.service` und `.timer` nach `/etc/systemd/system/` kopieren (Pfad zum Skript anpassen), dann `systemctl daemon-reload` und `systemctl enable --now aera-eigene-domains.timer`.
   Liegt certbot nicht im normalen Pfad (`command -v certbot`), seinen Ordner im Dienst eintragen: `Environment=PATH=<Ordner von certbot>:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin`. Auf dem jetzigen Server ist das nötig.
5. Prüfen: `systemctl start aera-eigene-domains.service` und `journalctl -u aera-eigene-domains`. Ohne eigene Domains entsteht nur eine leere Datei `aera-eigene-domains.conf`.

`/internal/domains` darf von aussen nicht erreichbar sein; das Web leitet nur `/v1` an die API weiter, also genügt es, dort nichts zu ändern. Ohne `DOMAINS_TOKEN` antwortet die Adresse mit 404.

Die Zertifikate heissen `eigene-domain-<Domain>`. Das Skript löscht alle mit diesem Präfix, deren Domain nicht mehr in der Liste steht. Kein anderes Zertifikat darf so beginnen.

Erneuern übernimmt der Timer von certbot. Nach der Umstellung auf Cloudflare entfallen Skript und Timer; die Prüfung im Worker bleibt gleich.

## Kurze Domain für Link-Seiten (S-5)

Sobald es die Domain gibt, sind die Link-Seiten zusätzlich unter `https://<kurze Domain>/<name>` erreichbar. Die bisherigen Adressen gelten weiter.

1. Beim Anbieter der Domain einen A-Eintrag (und AAAA, falls vorhanden) auf den Server setzen.
2. Zertifikat mit certbot ausstellen. Sein Name darf nicht mit `eigene-domain-` beginnen, sonst löscht es das Skript oben.
3. In nginx einen `server`-Block für die Domain anlegen, mit diesem Zertifikat und `include /etc/nginx/snippets/aera-seite.conf;`.
4. `LINK_ORIGIN=https://<kurze Domain>` in die Umgebung von Web und API eintragen und beide neu starten.
5. Prüfen: `https://<kurze Domain>/<name>` zeigt die Link-Seite, `https://<kurze Domain>/` führt zur Hauptdomain.
