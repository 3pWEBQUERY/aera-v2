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

# Vermittler für Video-Calls (D-7)

Bild und Ton gehen verschlüsselt über coturn. So kommen Calls auch hinter strengen Netzen zustande, und Fan und Creator erfahren die IP-Adresse der anderen Seite nicht. Ohne coturn verbinden sich die Browser direkt; dann scheitert ein Teil der Calls, und die Adressen sind für die andere Seite sichtbar.

1. `apt-get install coturn`. Der Dienst braucht wenig Speicher und fast keine Rechenleistung, aber Bandbreite: rund 3 Mbit/s je Call und Richtung, bei einer vollen Gruppen-Session rund 9 Mbit/s. Sie belegt zwölf der 40 Verbindungen, die `turnserver.conf` zulässt; so gehen drei zugleich oder entsprechend mehr Calls.
2. `openssl rand -hex 32` erzeugt das Geheimnis. `turnserver.conf` aus diesem Ordner nach `/etc/turnserver.conf` kopieren, die Platzhalter ersetzen und die Rechte einschränken: `chown root:turnserver` und `chmod 640`.
3. In der Firewall öffnen: 3478 für TCP und UDP, 49160 bis 49200 für UDP.
4. `systemctl enable --now coturn`, dann `journalctl -u coturn` ansehen.
5. In die Umgebung der API eintragen und sie neu starten: `TURN_HOST=<Adresse oder Name des Servers>` und `TURN_SECRET=<dasselbe Geheimnis>`. Ein Name muss direkt auf den Server zeigen, nicht auf einen Proxy.
6. Prüfen: einen Call mit zwei Geräten in verschiedenen Netzen öffnen. `journalctl -u coturn` zeigt danach `ALLOCATE processed, success`.

Für die Signalisierung muss nginx WebSocket-Upgrades für `/v1/bookings/<id>/live` und `/v1/group-sessions/<id>/live` direkt an die API weiterreichen. Die Vorlage `aera-api.conf` mit `/etc/nginx/snippets/aera-api.conf` abgleichen und im HTTPS-Serverblock vor allgemeineren regulären Ausdrücken einbinden. Danach `nginx -t && systemctl reload nginx` ausführen. Beim Beitritt zum gebuchten Termin müssen beide Teilnehmer HTTP 101 erhalten.

# Bericht über den Server (A-11)

`/admin/server` zeigt Platz, Auslastung, Dienste, Sicherung, Fassung und die letzten Fehler. Das Skript `server-bericht.py` misst jede Minute und schreibt eine JSON-Datei; die API liest sie nur und braucht keinen Zugriff auf Docker. Nötig ist Python ab 3.11, sonst nichts.

1. `/etc/aera/server-bericht.env` anlegen:

   ```
   CONTAINER="api=aera-api-1 worker=aera-worker-1 web=aera-web-1 postgres=aera-postgres-1 redis=aera-redis-1 bucket=aera-bucket-1"
   DIENSTE="nginx=nginx.service"
   ORDNER="media=/var/lib/docker/volumes/aera_bucket/_data database=/var/lib/docker/volumes/aera_postgres/_data backups=/var/backups/aera snapshots=/opt/aera/sicherungen"
   SICHERUNGEN=/var/backups/aera
   SICHERUNG_DIENST=aera-sicherung.service
   CRON_DIENST=aera-cron.service
   IMAGE=aera-app
   ZERTIFIKAT=/etc/letsencrypt/live/<Name>/fullchain.pem
   ```

   Nur was hier steht, erscheint im Bericht. Fehlt eine Zeile, bleibt der Teil dazu leer.

2. `aera-server-bericht.service` und `.timer` nach `/etc/systemd/system/` kopieren (Pfad zum Skript anpassen), dann `systemctl daemon-reload` und `systemctl enable --now aera-server-bericht.timer`.
3. Den Ordner `/var/lib/aera-bericht` nur lesend in den Container der API einbinden, nicht die einzelne Datei: `/var/lib/aera-bericht:/bericht:ro`. Dazu bei der API `SERVER_REPORT_FILE=/bericht/server.json` setzen und sie neu starten.
4. Prüfen: `systemctl start aera-server-bericht.service`, dann `journalctl -u aera-server-bericht`. Jede Messung, die ausfällt, steht dort mit einer Zeile.

Aus den Logs gehen nur Art und erste Zeile eines Fehlers in den Bericht. E-Mail-Adressen, Links, IP-Adressen, lange Zahlen, Schlüssel, Kennungen von Stripe und alles in Anführungszeichen schwärzt das Skript vorher.

# Alte Ovateo-Versionen aufräumen

`ausrollen.sh` ruft nach einer erfolgreichen Veröffentlichung `/opt/aera/aufraeumen.sh` auf.
Für Veröffentlichungen mit einem eigenen Aktivierungsskript läuft dieselbe Prüfung zusätzlich
alle vier Stunden per systemd. Beide Wege benutzen die Sperre `/var/lock/aera-ausrollen`.
Der Timer überspringt einen belegten Termin. Die nächste Prüfung erfolgt regulär.

Installation als root auf dem VPS aus dem Projektverzeichnis mit Bash und Docker Buildx

```sh
install -m 0700 deploy/vps/aufraeumen.sh /opt/aera/aufraeumen.sh
install -m 0644 deploy/vps/aera-aufraeumen.{service,timer} /etc/systemd/system/
systemctl daemon-reload
/opt/aera/aufraeumen.sh --dry-run
systemctl enable --now aera-aufraeumen.timer
systemctl list-timers aera-aufraeumen.timer
journalctl -u aera-aufraeumen.service -n 30
```

- Web, API und Worker müssen auf `aera-app:current` laufen. Die markierte Vorversion
  `aera-app:davor` muss existieren und eine eigene Image-ID haben. Alle Namen beider
  Images und die Images aller Container bleiben erhalten, auch bei gestoppten Containern.
- Entfernt werden ältere Releases von `aera-app` mit Commit-Kennung, einschliesslich
  der Varianten `macN-` und `fm-`. Namenlose Images werden nur berücksichtigt, wenn ihre
  ID in `/var/lib/aera/ausgerollte-images` als ehemalige aktive oder vorherige Fassung belegt ist.
- Von abgeschlossenen Rollouts ohne verbleibendes Image wird nach 24 Stunden nur die
  Arbeitskopie `rollout-*/source` entfernt. Patches, Protokolle und Prüfsummen bleiben liegen.
- Der gemeinsame Standard-Builder gibt ungenutzten Cache nach einer Stunde mit einer
  Reserve von 6 GB frei. Volumes, Datenbanksicherungen und `aera-rueckweg` bleiben erhalten.

# Highlights (HL-1)

Der Worker schreibt bei langen Videos mit, was gesprochen wird, und braucht dafür ein Sprachmodell (rund 670 MB). Es liegt neben dem Image auf dem Server, damit nicht jede neue Fassung es mitträgt.

1. Modell holen und prüfen:

   ```sh
   mkdir -p /opt/aera/sprachmodell
   cd /opt/aera/sprachmodell
   curl -fLO https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2
   echo "daf34ca320386195087cf4a8fe1080b50cc3da2a5648a6a06291f69be5ca18e8  sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2" | sha256sum -c
   tar xjf sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2 --strip-components=1
   rm sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2
   chmod -R a+rX /opt/aera/sprachmodell
   ```

2. Den Ordner nur lesbar in den Container des Workers einhängen, etwa `/opt/aera/sprachmodell:/sprachmodell:ro`, und dort `SPEECH_MODEL_DIR=/sprachmodell` setzen.
3. Speichergrenze des Workers auf 3.5 GB anheben: Das Modell braucht rund 1.5 GB, daneben kann ein kurzes Video umgewandelt werden.
4. Schlüssel von OpenAI als `OPENAI_API_KEY` nur beim Worker eintragen, in einer Datei, die nur root lesen darf (`/etc/aera/openai.env`, Rechte 600). Danach den Worker neu starten.

Gemessen am 24.12.2026 mit 3 Kernen: rund 7 bis 8 Minuten für eine Stunde Ton. Fehlt Modell oder Schlüssel, läuft alles andere weiter, und das Studio zeigt, dass Highlights noch eingerichtet werden.

## Hilfecenter

Die Webanwendung bedient den reservierten Host `help.<Hauptdomain>`. Die öffentliche Adresse
ergibt sich aus `WEB_ORIGIN`. Die E-Mail-Adresse im Kontaktbereich stammt aus `SUPPORT_EMAIL`.

Auf dem Ovateo-VPS zeigt der DNS-Eintrag für `help.ovateo.com` auf den Webserver. Der vorhandene
HTTP-Block für Subdomains bedient die ACME-Challenge. Einmalig mit dem vorhandenen Certbot das
Zertifikat `ovateo-help` für `help.ovateo.com` über Webroot `/var/www/pulsr-acme` ausstellen.
Anschliessend `ovateo-help.conf` unter `/etc/nginx/conf.d/` installieren und nach
`nginx -t` den Dienst mit `systemctl reload nginx` neu laden. Die Datei bleibt ausserhalb der
automatisch erzeugten Creator-Konfiguration. Unter `https://help.ovateo.com/sitemap.xml`
stehen die Themen und die einzelnen Artikel.

## Football Manager

Der Host `fm.ovateo.com` liefert das Verzeichnis und die Hefte unter `/<handle>/<slug>`.
Die [Vorlage](ovateo-fm.conf) verwendet dieselben Web- und TLS-Snippets wie das Hilfecenter.
Der Web-Proxy muss den ursprünglichen Host und das Protokoll erhalten.

1. Vor der Freigabe die Datenbankmigrationen sowie API, Worker und Web samt lokalem FM-Reader ausrollen.
2. Den DNS-Eintrag für `fm.ovateo.com` auf den Webserver richten und die HTTP-Challenge über den bestehenden ACME-Webroot prüfen.
3. Das Zertifikat mit `certbot certonly --webroot -w /var/www/pulsr-acme --cert-name ovateo-fm -d fm.ovateo.com` ausstellen.
4. Die Vorlage separat unter `/etc/nginx/conf.d/ovateo-fm.conf` installieren und mit `nginx -t && systemctl reload nginx` aktivieren.
5. Den Host mit aktivierter Zertifikatsprüfung, eine veröffentlichte Folge, den Lesestand nach Anmeldung und den Rückweg zur Kasse prüfen. Der globale Schalter liegt unter `/admin/plattform`. Die [Betriebsanleitung](../../docs/fm/README.md) beschreibt Freigaben und Rückweg.

## Soziale Profile im Designbereich

Manuell eingetragene Profil-Links funktionieren ohne App-Zugänge. Für den einmaligen Import
jeden Anbieter als Web-App registrieren und den exakten Rücksprung eintragen.

| Anbieter | Rücksprung | Berechtigungen | Variablen der API |
| --- | --- | --- | --- |
| Instagram Login für professionelle Konten | `https://ovateo.com/v1/social-profiles/instagram/callback` | `instagram_business_basic` | `INSTAGRAM_CLIENT_ID`, `INSTAGRAM_CLIENT_SECRET` |
| X, vertrauliche Web-App mit PKCE | `https://ovateo.com/v1/social-profiles/x/callback` | `tweet.read users.read` | `X_CLIENT_ID`, `X_CLIENT_SECRET` |
| Facebook Login | `https://ovateo.com/v1/social-profiles/facebook/callback` | `public_profile,user_link` | `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET` |
| TikTok Login Kit | `https://ovateo.com/v1/social-profiles/tiktok/callback` | `user.info.basic,user.info.profile` | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` |

Zuerst den jeweiligen Zugriff für die vorgesehenen Konten beim Anbieter freischalten lassen.
Die beiden Variablen pro Anbieter erst danach im privaten API-Environment setzen und den
API-Container neu erstellen. Beim Test im Studio das richtige Konto auswählen, die öffentliche
Erreichbarkeit des zurückgegebenen Links ausserhalb der eigenen Sitzung prüfen und den Link
speichern. Falls der Anbieter keinen öffentlich erreichbaren Link liefert, die Profiladresse
manuell eintragen. Zum Abschalten des Imports die beiden Variablen entfernen und den API-Container
neu erstellen. Bestehende Links bleiben erhalten.

Die Sitzung hält den vorgeschlagenen Link maximal zehn Minuten in Redis. Zugangstoken werden
nur für die Abfrage im jeweiligen Callback verwendet. Ein Profil wird erst durch «Link speichern»
öffentlich. Durch «Entfernen» entfällt der Link auf Ovateo. Die App-Freigabe selbst lässt sich
beim jeweiligen Anbieter widerrufen.

## Physische Waren und Monatspakete

Der Shop nutzt die bestehende Stripe-Kasse. Creator aktivieren den Warenverkauf durch ein Versandprofil und die Veröffentlichung eines Produkts. Ohne passende Länderfreigabe ist die Bestellung gesperrt. Für grenzüberschreitende Angebote müssen Steuerkonfiguration, Versandbedingungen und Rückgabe vor der Freigabe je Zielmarkt geprüft werden. Ovateo berechnet weder Einfuhrabgaben noch Zollformulare. Für die Steuerberechnung einer Versandbestellung zählt das im Checkout angegebene Lieferland. Die Plattformgebühr wird auf dem Nettowarenwert berechnet.

Die beiden Migrationen für Waren und Monatspakete werden mit dem üblichen Deployment eingespielt. Der bestehende Worker bearbeitet im Minutentakt Bestellnachrichten, Verfügbarkeitsmeldungen und fällige Monatspakete. Ein Monatspaket braucht eine explizite Anmeldung und eine bezahlte aktive Mitgliedschaft der ausgewählten Stufe. Der Creator trägt das Porto. Bei fehlendem Bestand versucht der Worker es am Folgetag erneut. Bei ungültigem Versandprofil, entfernter Variante oder weggefallener Berechtigung wird die Anmeldung deaktiviert und die gespeicherte Zieladresse aus der Anmeldung entfernt.

### Manueller Versand

Vor dem Anlegen physischer Produkte oder Auftragsarbeiten speichern Creator unter `/studio/versand` mindestens ein Profil für Standardversand, Express oder Abholung. Zielgebiete, Preise, Lieferzeiten und Abholhinweise pflegen sie im Studio. Porto und Versand organisieren sie selbst. Unter `/studio/bestellungen` tragen sie den Status und bei Bedarf die Sendungsnummer und den Link zur Sendungsverfolgung ein. Dafür werden keine externen Versandzugänge benötigt.

Wird das letzte Profil entfernt, bleiben bestehende Produkte und Bestellungen erhalten. Neue Waren, das erneute Veröffentlichen von Waren und Bestellungen mit Versand oder Abholung sind bis zur erneuten Einrichtung gesperrt. Digitale Produkte bleiben davon unabhängig.

## Sponsoring-Portal

Der Host `sponsoring.ovateo.com` ist für die Plattform reserviert. Vor der ersten Aktivierung prüfen, dass es keinen gleichnamigen Creator gibt und die DNS-Adresse auf den Webserver zeigt.

1. Mit dem vorhandenen ACME-Webroot das Zertifikat ausstellen. Auf dem Ovateo-VPS verwendet der bestehende Erneuerungsdienst `/opt/pulsr/certbot/bin/certbot`.
2. [ovateo-sponsoring.conf](ovateo-sponsoring.conf) separat unter `/etc/nginx/conf.d/` installieren, mit `nginx -t` prüfen und Nginx neu laden. Die automatisch erzeugten Creator-Konfigurationen bleiben unverändert.
3. Nach dem Rollout `https://sponsoring.ovateo.com/`, die Weiterleitung von `/sponsoring` mit Suchfiltern und die Sitemap prüfen. Login, Studio, Briefing-Anfragen und Entwicklerzugänge liegen weiterhin auf der Hauptdomain. Das Portal bietet den öffentlichen PDF-Download unter `/v1/sponsoring/kit.pdf` an.

```sh
/opt/pulsr/certbot/bin/certbot certonly --webroot -w /var/www/pulsr-acme --cert-name ovateo-sponsoring -d sponsoring.ovateo.com
```
