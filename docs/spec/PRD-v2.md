# PRD Creator-Plattform

Fassung 2, 22. Dezember 2026 · @Alexander

> Bereinigte Fassung von `PRD.md` vom 10. Dezember 2026; das Original bleibt unverändert. Stellen mit «AN-…» beruhen auf Annahmen, die Abschnitt 15 auflistet. Zu dieser Fassung gehören `schema.sql`, `schema.prisma`, `openapi.yaml` und `abdeckung-stufe-1.md`.

## 1. Überblick

Die Creator-Plattform (Arbeitstitel) ist ein Werkzeug, mit dem Creator unter eigener Marke Geld verdienen: Mitgliedschaften, Einzelkäufe, bezahlter Direktkontakt, Kurse und Live-Events laufen über einen einzigen Checkout. Patreon entwickelt sich zum sozialen Netzwerk mit eigenem Feed. Auf Creator-Seiten geht diese Plattform den umgekehrten Weg: Die Fans gehören dem Creator, die Seite trägt seine Marke, und jede Funktion wird daran gemessen, ob sie seinen Umsatz erhöht.

### Leitsätze

1. **Der Creator besitzt Marke, Fan-Beziehung und Daten.** Eigene Domain, eigenes Design, vollständiger Export jederzeit.
2. **Jede Erlösart, ein Checkout.** Abo, Einzelkauf, Trinkgeld, Nachricht, Call, Kurs und Ticket nutzen dasselbe Zahlungs- und Zugriffssystem.
3. **Die Plattform arbeitet für den Umsatz.** Sie rettet Zahlungen, hält Mitglieder, gewinnt Gekündigte zurück und belohnt Empfehlungen.
4. **Bezahlt wird im Web.** So fällt keine App-Store-Gebühr auf Creator-Umsatz an.
5. **Kein Algorithmus lenkt Fans zu fremden Creatorn.** Empfehlungen gibt es nur, wenn ein Creator sie selbst ausspricht.

### Ziele und Messgrössen

| Ziel | Messgrösse | Zielwert (Vorschlag) |
| --- | --- | --- |
| Mehr Geld beim Creator | Plattformgebühr auf Web-Umsatz | 5 % im Standard-Tarif, 2 % in Pro, 1 % in Premium, 0 % in Business, 0 % auf Trinkgeld |
| Mehr Umsatz pro Fan | Umsatzanteil ausserhalb von Abos, 6 Monate nach Start eines Creators | ≥ 30 % |
| Längere Mitgliedschaften | Monatliche Kündigungsrate zahlender Mitglieder | < 6 % |
| Gerettete Zahlungen | Anteil fehlgeschlagener Abbuchungen, die doch noch eingehen | ≥ 50 % |
| Schneller Start | Zeit von Registrierung bis veröffentlichter Seite | < 15 Minuten |
| Wachstum ohne Vertrieb | Anteil neuer Creator über Empfehlung, Import und Suche | ≥ 60 % |
| Tragfähigkeit | Creator mit mindestens einer Auszahlung, 12 Monate nach Start | 300 |

### Nicht-Ziele

- Kein Fremd-Feed auf Creator-Seiten: Dort stehen nie andere Creator. Entdecken und Neuigkeiten gibt es nur im Mitgliederbereich (F-10, F-11; Entscheid vom 23. Dezember 2026).
- Keine Erwachseneninhalte (Begründung in Abschnitt 2).
- Keine Werbeanzeigen im Produkt.
- Kein Versand physischer Ware in den Stufen 1 bis 4.

## 2. Annahmen und offene Entscheide

Drei äussere Vorgaben bestimmen den Zuschnitt: Stripe schliesst Erwachseneninhalte aus und verlangt für Creator-Plattformen eine Freigabe, Apple verlangt ausserhalb der USA den In-App-Kauf, und TWINT erlaubt pro Händler und Kunde nur eine Ermächtigung.

### Gesetzte Annahmen

| Thema | Annahme | Grund |
| --- | --- | --- |
| Name | Arbeitstitel «Creator-Plattform» | Name und Domain sind offen |
| Startmarkt | Deutschsprachige Creator in CH, DE, AT; Oberfläche Deutsch und Englisch | Sprache und lokale Zahlungsarten als Vorteil |
| Creator-Typen | Alle Creator und Streamer ohne Schwerpunkt: Streaming, Video, Podcast, Musik, Kunst, Fotografie, Text, Gaming, Bildung, Coaching, Fitness und weitere | Jeder Creator stellt sich seine Erlösarten selbst zusammen; einzige Ausnahme sind Erwachseneninhalte |
| Inhalte | Keine Erwachseneninhalte | Stripe arbeitet nicht mit Anbietern von Erwachseneninhalten ([Stripe](https://support.stripe.com/questions/prohibited-and-restricted-businesses-list-faqs)) |
| Zahlungsanbieter | Stripe Connect; die Plattform ist Vertragspartnerin des Fans | Eine TWINT-Ermächtigung pro Fan gilt dann für alle Creator ([Stripe](https://docs.stripe.com/payments/twint)) |
| Oberfläche | Web zuerst, installierbar als Web-App; native iOS-App in Stufe 3 | Apple verlangt für Freischaltungen den In-App-Kauf und verbietet ausserhalb der USA Links zum Web-Kauf ([Apple](https://developer.apple.com/app-store/review/guidelines/)) |
| Gebühr | 5 % Plattformgebühr im Standard-Tarif, 2 % in Pro, 1 % in Premium, 0 % in Business, 0 % auf Trinkgeld; Zahlungsgebühren ohne Aufschlag | Patreon verlangt von neuen Creatorn 10 % ([Patreon](https://support.patreon.com/hc/articles/11111747095181)) |
| Währungen | CHF, EUR, USD | Startmarkt plus internationale Fans |
| Mindestalter | Creator und Fans ab 16 Jahren | Vorgabe; für Creator unter 18 gelten die Regeln unter dieser Tabelle |
| Betrieb | Railway: Dienste, Postgres, Redis, Bucket | Vorgabe |

### Creator unter 18 Jahren

Creator können ab 16 Jahren starten. Für 16- und 17-Jährige gelten vier Regeln:

- **Auszahlung über die gesetzliche Vertretung.** Stripe verlangt bei Kontoinhabern unter 18 Jahren eine gesetzliche Vertretung, die das Konto mitträgt; bei Express- und Custom-Konten gibt es diesen Weg nur in bestimmten Ländern ([Stripe](https://support.stripe.com/questions/age-requirement-to-create-a-stripe-account)). Ob die Schweiz, Deutschland und Österreich dazugehören, ist bei Stripe zu klären; andernfalls erhalten minderjährige Creator ein Standard-Konto mit der gesetzlichen Vertretung als Inhaberin.
- **Einwilligung bei der Registrierung.** Die gesetzliche Vertretung stimmt zu und wird identifiziert, bevor die Seite veröffentlicht wird.
- **Kein bezahlter Direktkontakt.** Bezahlte Nachrichten und Anhänge, Wunsch-Anfragen und 1:1-Calls (D-2, D-3, D-6, D-7) sind gesperrt. Mitgliedschaft, Beiträge, Trinkgeld, Live und Stream-Alerts bleiben offen.
- **Altersprüfung.** Creator geben das Geburtsdatum in Schritt 1 des Onboardings an, Fans bestätigen das Mindestalter bei Kontoeröffnung oder Kauf (AN-7); mit dem 18. Geburtstag entfallen die Einschränkungen.

Ob Minderjährige als Creator ohne Weiteres Verträge schliessen dürfen, ist für die Schweiz und die EU rechtlich zu klären (Abschnitt 12).

### Offene Entscheide

- [ ] Stripe-Freigabe als Content-Plattform einholen, sobald die Seite online ist, weil Stripe sie erst dann prüfen kann (entschieden am 22. Dezember 2026). Gebaut wird im Stripe-Testmodus; echte Zahlungen beginnen erst nach der Freigabe.
- [ ] Name und Domain festlegen.
- [ ] Rechtsform der Betreiberin wählen (Einzelfirma oder GmbH); sie bestimmt Haftung, Stripe-Konto und Steuerpflicht.
- [ ] Steuerliche Rolle der Plattform durch eine Treuhandstelle bestätigen lassen (MWST Schweiz, Umsatzsteuer EU).
- [ ] Entwickler-Zugänge bei Twitch, YouTube und Kick einrichten; bei YouTube Freigabe der App und Kontingent klären.
- [x] Tarifgrenzen: Nur der Pro-Tarif enthält den abschaltbaren Hinweis, Team-Rollen und die API (entschieden am 22. Dezember 2026).
- [x] Gebühr auf Trinkgeld: 0 % (entschieden am 22. Dezember 2026).
- [x] Videogrenze je Tarif: von Claude im Auftrag von Alexander festgelegt (Abschnitt 9).
- [x] Anteil für «Creator wirbt Creator»: 20 % der Plattformgebühr (entschieden am 22. Dezember 2026).
- [x] Berechnungsgrundlage der Plattformgebühr: Betrag ohne Steuer (entschieden am 22. Dezember 2026).
- [x] Zahlungsgebühr bei voller Erstattung: trägt die Plattform (entschieden am 22. Dezember 2026).
- [x] Preis für Pro CHF 39, Plattformgebühr 5 % und 2 % (entschieden am 22. Dezember 2026).
- [x] Video-Dienst: vorerst keiner. Alexander will dafür nichts bezahlen, darum läuft Video auf dem eigenen Server (23. Dezember 2026). Mux oder Cloudflare Stream bleiben später möglich.
- [ ] Weg für die iOS-App mit Apple klären (Abschnitt 7).

## 3. Zielgruppen, Rollen und Abgrenzung zu Patreon

Die Plattform bedient alle Creator und Streamer, die mit einer bestehenden Reichweite Geld verdienen wollen, und deren Fans. Sie konkurriert nicht um Aufmerksamkeit, sondern um den Zahlungsweg.

### Zielgruppen

| Gruppe | Beispiele | Wichtigste Funktionen |
| --- | --- | --- |
| Streamer | Gaming, Talk, IRL, E-Sport auf Twitch, YouTube, Kick | Stream-Alerts, Trinkgeld, Mitgliedschaft, bezahlte Nachrichten im Stream, Live mit Ticket |
| Video-Creator | YouTube, TikTok, Instagram | Mitgliedschaft, Einzelfreischaltung, früher Zugang |
| Podcaster und Audio | Podcasts, Hörspiele | Privater Feed, Bonusfolgen, Mitgliedschaft |
| Musiker | Bands, Produzenten, DJs | Veröffentlichungen als Produkt, freie Preiswahl, Live, Finanzierungsziel |
| Künstler und Fotografen | Illustration, Comics, Fotografie, 3D | Galerien, Auftragsarbeiten über Wunsch-Anfragen, Dateien mit Wasserzeichen |
| Autoren und Journalisten | Serien, Newsletter, Blogs | Beiträge als E-Mail, Serien, Einzelfreischaltung |
| Wissens-Creator und Coaches | Bildung, Fitness, Ernährung, Business, Sprachen | Calls, Kurse, Feedback, Gruppen-Sessions |
| Entwickler und Modder | Spiele, Mods, Tools, Vorlagen | Downloads, Lizenzschlüssel, früher Zugang |
| Communities und Clubs | Fan-Clubs, Interessengruppen | Community-Kanäle, Mitgliedschaft, Events |
| Wechsler von Patreon | Creator mit bestehenden zahlenden Mitgliedern | Umzug ohne Mitgliederverlust |
| Fans | Unterstützen einen oder mehrere Creator | Einfach zahlen, alles an einem Ort, kein Abo-Zwang |

### Rollen

| Rolle | Rechte |
| --- | --- |
| Besucher | Öffentliche Seiten und Vorschauen sehen, kaufen als Gast |
| Fan | Konto, Bibliothek, Käufe, Nachrichten, Community |
| Creator (Inhaber) | Alles auf der eigenen Seite, Auszahlungen, Team; in Stufe 1 gehört zu jedem Konto höchstens eine Creator-Seite (AN-12) |
| Team-Mitglied (ab Stufe 2, Pro-Tarif) | Je nach Rolle: Redaktion, Moderation, Postfach, Finanzen |
| Kooperationspartner | Anteil an gemeinsamen Angeboten, Einsicht in deren Umsatz |
| Marke (Sponsor) | Anfrage stellen, Auftrag verfolgen, zahlen |
| Plattform-Moderation | Meldungen bearbeiten, Inhalte und Konten sperren |
| Plattform-Admin | Konten und Rechte, Gebühren, Schalter, Auszahlungssperren, Audit-Protokoll |

### Abgrenzung zu Patreon

| Bereich | Patreon, Stand Dezember 2026 | Diese Plattform |
| --- | --- | --- |
| Plattformgebühr | 10 % für neue Creator | 5 %, im Pro-Tarif 2 %; 0 % auf Trinkgeld |
| Zahlungsgebühr | In EUR 3,4 % + 0.35; dazu 2,5 % bei Währungswechsel | Kosten des Zahlungsanbieters ohne Aufschlag |
| Käufe auf dem iPhone | 30 % Apple-Gebühr auf Käufe in der App | Kauf im Web; In-App-Kauf nur, wo Apple ihn verlangt |
| Marke | Seite auf patreon.com, Feed mit anderen Creatorn | Eigene Domain, eigenes Design, kein Fremd-Feed |
| Erlösarten | Mitgliedschaft, Shop, Livestream mit Ticket | Zusätzlich Einzelfreischaltung, freie Preiswahl, bezahlte Nachrichten, Wünsche, Calls, Kurse, Bundles |
| Bindung | Rabatt beim Kündigen, Probezeit, Geschenk | Zusätzlich Pause, Treue-Belohnungen, Rückgewinnung, Auswertung geretteter Zahlungen |
| Wachstum | Entdeckungs-Feed der Plattform | Fan-Empfehlungen mit Belohnung, Creator wirbt Creator |
| Kooperation | Kein automatischer Umsatz-Split | Split je Angebot, gemeinsame Bundles |
| Sponsoring | Keine Werkzeuge | Media-Kit, Anfrageseite, Auftragsverwaltung |
| Zahlungsarten | Karte, Apple Pay, PayPal, Venmo | Karte, Apple Pay, Google Pay, TWINT, SEPA-Lastschrift |

Gebühren und Zahlungsarten stammen aus [Patreons Gebührenübersicht](https://support.patreon.com/hc/articles/11111747095181). Die Zeilen Kooperation und Sponsoring beruhen auf Vorwissen und sind vor dem Start gegen Patreons Hilfeseiten zu prüfen.

### Weitere Wettbewerber

Neben Patreon gibt es drei Gruppen von Wettbewerbern. Am nächsten am eigenen Konzept ist Passes; für Streamer sind die Trinkgeld-Werkzeuge ohne Plattformgebühr der härteste Vergleich.

| Anbieter | Gruppe | Gebühr | Schwerpunkt |
| --- | --- | --- | --- |
| [Passes](https://sacra.com/chat/h/dac4c691-9834-406f-b887-430a165a1af1/) | Mitgliedschaft und Verkauf | 10 % plus 0.30 Dollar je Zahlung | Bezahlte Nachrichten, Calls, Livestreams, Mitgliedschaften |
| [Fanfix](https://passes.com/blog/posts/passes-vs-patreon-vs-fanfix-which-creator-platform-is-best-for-you) | Mitgliedschaft und Verkauf | 20 % | Bezahlte Direktnachrichten, Mitgliedschaften |
| [Steady](https://quasa.io/de/media/steady-oder-patreon-gleiche-10-prozent-andere-zusatzkosten) | Mitgliedschaft und Verkauf | 10 % plus Zahlungsgebühren | Deutschsprachiger Raum, Journalisten und Podcaster |
| Ko-fi | Mitgliedschaft und Verkauf | 0 % auf Trinkgeld, 5 % auf Mitgliedschaften und Shop | Einfacher Einstieg, Künstler |
| Buy Me a Coffee | Mitgliedschaft und Verkauf | 5 % | Trinkgeld, einfache Mitgliedschaft |
| Fourthwall | Mitgliedschaft und Verkauf | 5 % | Merch plus Mitgliedschaft |
| Whop | Mitgliedschaft und Verkauf | 2,7 % plus 30 Cent | Digitale Produkte, bezahlte Communities |
| Substack | Mitgliedschaft und Verkauf | 10 % | Bezahlte Newsletter |
| [Streamlabs](https://streamlabs.com/donations) | Streamer | 0 % auf Trinkgeld | Alerts, Overlays, Trinkgeld-Seite |
| [StreamElements](https://support.streamelements.com/hc/en-us/articles/10474710869394-Tipping-Overview) | Streamer | 0 % auf Trinkgeld | Alerts, Overlays, Chatbot |
| Twitch, YouTube, Kick | Streamer | Creator-Anteil an Abos: 50 bis 70 %, 70 %, 95 % | Eigene Abos der Streaming-Plattformen |
| Skool | Community und Kurse | 9 oder 99 Dollar im Monat | Community plus Kurse |
| Circle | Community und Kurse | ab 89 Dollar im Monat | Community, Kurse, Events |
| Discord | Community und Kurse | Server-Abos nur für Betreiber in den USA, 10 % | Kostenloser Echtzeit-Chat |

Die Gebühren stammen aus einer Recherche vom 10. Dezember 2026 und zum Teil von Vergleichsseiten; vor Entscheiden sind sie an den Preisseiten der Anbieter zu prüfen.

Auf Trinkgeld verlangt die Plattform wie Streamlabs, StreamElements und Ko-fi keine Plattformgebühr (entschieden am 22. Dezember 2026). Die Zahlungsgebühr fällt weiterhin an.

## 4. Funktionen: Seite, Inhalte, Erlösarten

Jede Anforderung trägt eine Kennung und die Stufe, in der sie ausgeliefert wird (Stufen in Abschnitt 13). Grundregel für alle Erlösarten: Jeder Kauf erzeugt ein Zugriffsrecht, und eine einzige Prüfung entscheidet überall, wer was sehen darf.

### Creator-Seite und Marke

| ID | Anforderung | Stufe |
| --- | --- | --- |
| S-1 | Seite unter eigener Subdomain direkt nach der Registrierung (https://creatorX.domain.com) | 1 |
| S-2 | Eigene Domain mit automatischem TLS-Zertifikat | 1 |
| S-3 | Baukasten mit Abschnitten (Kopf, Über mich, Angebote, Beiträge, Kurse, Termine, FAQ), frei anzuordnen | 1 |
| S-4 | Design: Farben, Schrift, Logo, heller und dunkler Modus | 1 |
| S-5 | Kompakte Link-Seite für das Profil in sozialen Netzwerken, mit allen Angeboten | 1 |
| S-6 | Suchmaschinen: eigene Titel und Beschreibungen, strukturierte Daten, Sitemap, Vorschaubilder | 1 |
| S-7 | Hinweis «Erstellt mit …» im Seitenfuss, ab dem Pro-Tarif abschaltbar | 1 |
| S-8 | Mehrsprachige Seiten | 2 |
| S-9 | Einbettbare Kauf-Buttons für fremde Websites | 2 |

### Inhalte

| ID | Anforderung | Stufe |
| --- | --- | --- |
| I-1 | Beitragstypen: Text, Bild und Galerie, Video, Audio, Datei, Umfrage, Link | 1 |
| I-2 | Zugriff und Preis je Beitrag einzeln einstellbar; Einzelheiten in V-1 bis V-15 | 1 |
| I-3 | Vorschau für Gesperrtes hinter Milchglas; Einzelheiten in M-1 bis M-14 | 1 |
| I-4 | Entwürfe, Zeitplanung, früherer Zugang für höhere Stufen über ein Startdatum je Zugangsregel | 1 |
| I-5 | Sammlungen, Serien, Schlagworte, Suche | 1 |
| I-6 | Video mit adaptivem Streaming, Kapiteln und Untertiteln | 1 |
| I-7 | Kommentare, Reaktionen, Anpinnen | 1 |
| I-8 | Jeder Beitrag geht auf Wunsch als E-Mail an die berechtigten Fans | 1 |
| I-9 | Privater Podcast-Feed je Mitglied | 2 |
| I-10 | Zusätzlicher Leak-Schutz: persönliches Wasserzeichen in PDF- und Bild-Downloads; signierte, kurzlebige Links gelten schon ab Stufe 1 (Abschnitt 12) | 2 |
| I-11 | Automatische Untertitel und Übersetzung Deutsch–Englisch | 4 |

### Erlösarten und Preise

| ID | Anforderung | Stufe |
| --- | --- | --- |
| E-1 | Mitgliedschaftsstufen, monatlich und jährlich, mit Platzlimit und Vorteilsliste | 1 |
| E-2 | Kostenlose Follower-Stufe als E-Mail-Liste | 1 |
| E-3 | Einzelfreischaltung eines Beitrags zum Festpreis | 1 |
| E-4 | Freie Preiswahl mit Mindestpreis für Beiträge und Produkte | 1 |
| E-5 | Trinkgeld, einmalig, mit Nachricht | 1 |
| E-6 | Digitale Produkte: Datei, Dateipaket, Lizenzschlüssel | 1 |
| E-7 | Preise je Währung (CHF, EUR, USD) mit Umrechnungsvorschlag | 1 |
| E-8 | Zeitpass: Vollzugriff für 24 Stunden oder 7 Tage | 2 |
| E-9 | Bundles aus mehreren Produkten | 2 |
| E-10 | Probezeit, Rabattcodes, befristete Aktionen, Geschenk-Mitgliedschaften | 2 |
| E-11 | Finanzierungsziel mit Zielbetrag und Fortschrittsanzeige | 3 |
| E-12 | Lizenzen mit mehreren Plätzen für Gruppen und Firmen | 4 |

### Verkaufseinstellungen je Beitrag

Jeder Beitrag hat im Editor ein eigenes Verkaufsfeld. Der Creator legt dort fest, wer den Beitrag sieht, was er kostet und wie sich beides über die Zeit ändert; die Startwerte kommen aus einer Vorlage.

| ID | Anforderung | Stufe |
| --- | --- | --- |
| V-1 | Zugang je Beitrag: öffentlich, kostenlose Follower, eine oder mehrere Stufen, Einzelkauf; auch kombiniert als «in Stufe enthalten oder einzeln kaufbar» | 1 |
| V-2 | Preisart: Festpreis oder freie Preiswahl mit Mindest- und Vorschlagspreis; Preis je Währung | 1 |
| V-3 | Paywall-Marke im Editor: Alles darüber ist frei, alles darunter gesperrt; mehrere Marken für Teilabschnitte | 1 |
| V-4 | Sperre je Medium: einzelne Bilder einer Galerie, einzelne Dateien oder Tonspuren frei oder gesperrt | 1 |
| V-5 | Ansicht «als Nicht-Mitglied», «als Follower» und «als Stufe X» direkt im Editor | 1 |
| V-6 | Standardwerte je Seite, speicherbare Preisvorlagen, Massenänderung für mehrere Beiträge | 1 |
| V-7 | Preis und Zugang jederzeit änderbar; der neue Preis gilt ab sofort, bisherige Käufer behalten ihren Zugang | 1 |
| V-8 | Auswertung je Beitrag: Aufrufe, Anteil der Vorschau-Besucher, die kaufen, Umsatz, Herkunft | 1 |
| V-9 | Mitgliederpreis: Rabatt oder Gratiszugang je Stufe, zum Beispiel Stufe A 50 %, Stufe B enthalten | 2 |
| V-10 | Weitere Zeitregeln: automatische Freigabe für alle nach N Tagen, Einführungspreis bis zu einem Datum, Ablaufdatum des Angebots | 2 |
| V-11 | Mengenregeln: begrenzte Stückzahl mit Restanzeige; Staffel «die ersten N Käufer zahlen X» | 2 |
| V-12 | Zugriffsdauer: dauerhaft oder Miete für 48 Stunden, 7 Tage oder 30 Tage | 2 |
| V-13 | Automatische Preisregel: Preis nach N Tagen senken oder erhöhen, je Beitrag oder als Vorlage | 2 |
| V-14 | Schalter je Beitrag: verschenkbar, Rabattcodes zulässig, im Zeitpass enthalten, Kommentare nur für Käufer | 2 |
| V-15 | Preis-Test: zwei Preise für denselben Beitrag im Vergleich | 4 |

Regeln:

- Treffen mehrere Regeln auf einen Fan zu, gilt der für ihn günstigste Zugang.
- Preisänderungen wirken nie rückwirkend.
- Eine Miete endet automatisch; das Zugriffsrecht trägt dafür ein Enddatum.
- Jede Einstellung wird in `post_access_rules` und `prices` gespeichert und in `sales_settings_log` mit Zeitpunkt protokolliert.
- Eine Preisänderung bei einer Stufe gilt nur für neue Mitgliedschaften; laufende behalten ihren Preis.
- Alle gesperrten Teile eines Beitrags folgen denselben Zugangsregeln und demselben Preis (AN-13).
- Einzeln verkaufte Beiträge lassen sich archivieren, aber nicht löschen, damit Käufer ihren Zugang behalten (AN-14).

### Vorschau hinter Milchglas

Gesperrte Inhalte erscheinen für Nicht-Berechtigte hinter Milchglas: Form und Umfang sind erkennbar, der Inhalt nicht. Der gesperrte Inhalt selbst verlässt den Server nie.

| ID | Anforderung | Stufe |
| --- | --- | --- |
| M-1 | Milchglas-Darstellung für gesperrten Text, Bilder, Galerien, Video, Audio und Dateien | 1 |
| M-2 | Text: frei lesbarer Anriss bis zur Paywall-Marke; der Rest erscheint als verschwommene Platzhalterzeilen in ursprünglicher Länge | 1 |
| M-3 | Bilder: vom Server erzeugte, stark weichgezeichnete Kleinfassung; das Original wird nicht ausgeliefert | 1 |
| M-4 | Video und Audio: weichgezeichnetes Standbild mit Dauer; wahlweise frei abspielbarer Ausschnitt der ersten Sekunden | 1 |
| M-5 | Galerien: Der Creator bestimmt, wie viele Bilder frei sichtbar sind; die übrigen stehen hinter Milchglas mit Zähler | 1 |
| M-6 | Dateien: Name, Typ und Grösse wahlweise sichtbar oder verborgen; Download gesperrt | 1 |
| M-7 | Einstellung je Seite und je Beitrag: Stärke des Milchglases in drei Stufen, Länge des Anrisses, sichtbare Angaben (Titel, Datum, Medienzahl, Dauer, Kommentarzahl) | 1 |
| M-8 | Sichtbarkeit je Beitrag wählbar: hinter Milchglas, nur Titel sichtbar oder für Nicht-Mitglieder ganz verborgen | 1 |
| M-9 | Fläche über dem Milchglas: Schloss-Symbol, eigener Text des Creators, Preis und Schaltfläche «Freischalten» oder «Mitglied werden»; gezeigt wird die günstigste Zugangsart | 1 |
| M-10 | Nach dem Kauf löst sich das Milchglas ohne Neuladen der Seite auf | 1 |
| M-11 | Suchmaschinen und Link-Vorschauen erhalten nur den freien Anriss; gesperrte Beiträge sind als kostenpflichtig ausgezeichnet | 1 |
| M-12 | Screenreader erhalten statt der Platzhalter den Hinweis «gesperrter Inhalt» mit Preis und Aktion | 1 |
| M-13 | Milchglas im Forum: Gesperrte Foren zeigen die Titel der Themen, die Inhalte stehen hinter Milchglas | 2 |
| M-14 | Test zweier Vorschau-Varianten gegeneinander, etwa Anrisslänge oder Stärke | 4 |

Technische Regeln:

- Das Milchglas entsteht auf dem Server. Ein Weichzeichner im Browser über dem echten Inhalt ist nicht zulässig, weil er sich entfernen lässt.
- Platzhalterzeilen bestehen aus Fülltext gleicher Länge, nie aus dem echten Text.
- Die weichgezeichneten Bildfassungen erzeugt der Worker beim Upload in drei Stärken und in kleiner Auflösung.
- Im Browser liegt über der bereits unkenntlichen Fassung eine Glasfläche mit Hintergrund-Weichzeichnung; sie ist reine Gestaltung.
- Ob jemand die Vorschau oder den Inhalt sieht, entscheidet dieselbe Zugriffsprüfung wie überall (Abschnitt 11).

## 5. Funktionen: Direktkontakt, Kurse, Live, Community

Bezahlter Direktkontakt ist die Erlösart mit dem höchsten Umsatz pro Fan und steht deshalb schon in Stufe 1. Kurse und Live folgen in Stufe 3, weil sie auf fertige Video- und Zahlungsbausteine aufsetzen.

### Direktkontakt

| ID | Anforderung | Stufe |
| --- | --- | --- |
| D-1 | Postfach zwischen Creator und Fan; der Creator legt fest, wer schreiben darf | 1 |
| D-2 | Bezahlte Nachricht: Der Fan zahlt für eine Nachricht mit Antwortfrist; ohne Antwort wird automatisch erstattet | 1 |
| D-3 | Bezahlter Anhang: Der Creator sendet Bild, Video oder Datei gesperrt, der Fan schaltet gegen Preis frei | 1 |
| D-4 | Postfach-Filter (bezahlt, unbeantwortet, Frist läuft ab), Vorlagen, Schnellantworten | 1 |
| D-5 | Rundnachricht an Segmente nach Stufe, Dauer und Kaufverhalten | 2 |
| D-6 | Wunsch-Anfragen: Angebotstypen (persönliches Video, Feedback, Gruss) mit Preis, Lieferfrist und Formular; Annahme oder Ablehnung; Erstattung bei Ablehnung oder Fristablauf | 2 |
| D-7 | Buchbare 1:1-Calls: Verfügbarkeit, Zeitzonen, Kalenderabgleich, Pufferzeiten, Video-Raum im Browser, Erinnerungen, Regeln für Absage und Umbuchung | 2 |
| D-8 | Gruppen-Sessions mit Platzlimit | 3 |

### Kurse

| ID | Anforderung | Stufe |
| --- | --- | --- |
| K-1 | Aufbau Kurs, Module, Lektionen; Lektionstypen Video, Text, Datei, Quiz | 3 |
| K-2 | Fortschritt, Fortsetzen an letzter Stelle, Abschluss-Zertifikat als PDF | 3 |
| K-3 | Freischaltung sofort oder nach Zeitplan | 3 |
| K-4 | Verkauf einzeln, im Bundle oder als Teil einer Stufe | 3 |
| K-5 | Aufgaben mit Abgabe und Rückmeldung | 4 |
| K-6 | Kohorten mit Startdatum und eigenem Community-Kanal | 4 |

### Live

| ID | Anforderung | Stufe |
| --- | --- | --- |
| L-1 | Livestream aus dem Browser und per RTMP aus OBS | 3 |
| L-2 | Zugriff öffentlich, nach Stufe oder mit Ticket; Aufzeichnung wird zum Beitrag | 3 |
| L-3 | Mehrere Hosts und Gäste auf der Bühne | 3 |
| L-4 | Live-Chat mit Moderation, hervorgehobenes Trinkgeld, bezahlte Fragen | 3 |
| L-5 | Geplante Events mit Erinnerung und Kalendereintrag | 3 |

### Streaming-Werkzeuge

Streamer verdienen während der Sendung. Die Plattform bringt Zahlungen deshalb sichtbar in den laufenden Stream, auch wenn dieser auf Twitch, YouTube oder Kick läuft.

| ID | Anforderung | Stufe |
| --- | --- | --- |
| SW-1 | Stream-Alerts als Browser-Quelle für OBS und Streamlabs: Trinkgeld, neue Mitglieder und Käufe mit eigenem Design und Ton | 1 |
| SW-2 | Overlays für letzte Unterstützer und Bestenliste; das Overlay für das Finanzierungsziel folgt mit E-11 in Stufe 3 | 2 |
| SW-3 | Bezahlte Nachricht im Stream mit Vorlesefunktion; Freigabe durch den Streamer oder die Moderation | 2 |
| SW-4 | Twitch, YouTube und Kick anbinden; Einzelheiten in SA-1 bis SA-7 | 2 |
| SW-5 | Gleichzeitiges Streamen auf die eigene Seite und auf externe Plattformen | 3 |
| SW-6 | Clips aus Livestreams als Beitrag oder zum Teilen | 3 |
| SW-7 | Aufzeichnungen automatisch als Archiv für Mitglieder | 3 |

Zu SW-5: Nach übereinstimmenden Berichten erlaubt Twitch gleichzeitiges Streamen allen ohne Exklusivvertrag, solange der Twitch-Stream nicht schlechter ist und Zuschauer nicht auf einen Livestream anderswo gelenkt werden. Die Richtlinien aller drei Plattformen sind vor Stufe 3 am Original zu prüfen.

### Anbindung von Twitch, YouTube und Kick

Creator verknüpfen ihre Kanäle bei Twitch, YouTube und Kick über die offiziellen Schnittstellen dieser Plattformen. TikTok Live bietet keine offizielle Schnittstelle für Live-Daten; dort bleibt es bei einem Profil-Link.

| Plattform | Verknüpfung | Was die Plattform liefert | Zu beachten |
| --- | --- | --- | --- |
| Twitch | OAuth, Freigabe durch den Streamer | Echtzeit-Meldungen über EventSub: Kanal geht live, neue Follower, neue Abonnenten, Cheers; Player und Chat zum Einbetten | Einbettung nur über HTTPS und mit Angabe der einbettenden Domain |
| YouTube | OAuth mit dem Google-Konto des Kanals | Live-Events anlegen, planen und starten; Player zum Einbetten | Abfragen verbrauchen Kontingent; Bedarf vor dem Start berechnen |
| Kick | OAuth 2.1 über eine Kick-Entwickler-App | Öffentliche API für Kanal und Livestream; Webhooks für Live-Status, Chat-Nachrichten und neue Abonnenten | Junge Schnittstelle; Umfang vor dem Bau an Kicks Dokumentation prüfen |
| TikTok Live | Keine offizielle Schnittstelle | Profil-Link auf der Creator-Seite | Inoffizielle Zugänge werden nicht genutzt |

Quellen: [Twitch EventSub](https://dev.twitch.tv/docs/eventsub/), [Twitch Embed](https://dev.twitch.tv/docs/embed/), [YouTube Live Streaming API](https://developers.google.com/youtube/v3/live), [Kick Dev Docs](https://raw.githubusercontent.com/KickEngineering/KickDevDocs/main/README.md). Die Angaben zu Kicks Webhooks stammen aus der Dokumentation von Client-Bibliotheken.

| ID | Anforderung | Stufe |
| --- | --- | --- |
| SA-1 | Kanal bei Twitch, YouTube und Kick verknüpfen und wieder trennen; mehrere Kanäle je Creator | 2 |
| SA-2 | Live-Status auf der Creator-Seite: Hinweis «Jetzt live» mit eingebettetem Player der jeweiligen Plattform, daneben Trinkgeld und Mitgliedschaft | 2 |
| SA-3 | Ereignisse der Plattformen (neue Abonnenten, Follower, Cheers) erscheinen in Alerts und Overlays neben den eigenen Zahlungen | 2 |
| SA-4 | Fans und Mitglieder erhalten eine Mitteilung, sobald ein verknüpfter Kanal live geht | 2 |
| SA-5 | Chat-Befehl im Twitch- und Kick-Chat verweist auf Mitgliedschaft und Angebote | 2 |
| SA-6 | Abonnenten-Abgleich: Wer den Creator auf Twitch oder Kick abonniert hat und sein Konto verknüpft, erhält nach Wahl des Creators eine Stufe oder einen Rabatt | 3 |
| SA-7 | Auswertung je Plattform: Umsatz auf der eigenen Seite während und nach jedem Stream | 3 |

Technische Umsetzung:

- Zugangs-Tokens liegen verschlüsselt in `integration_accounts`; eingehende Ereignisse in `integration_events`, je Ereignis-ID nur einmal verarbeitet.
- Twitch und Kick melden Ereignisse an `/webhooks/twitch` und `/webhooks/kick`. Den Status bei YouTube fragt der Worker in Abständen ab.
- Verknüpfungen verwaltet die API unter `/v1/integrations`.
- Der Twitch-Player verlangt die einbettende Domain als Parameter. Bei eigenen Domains der Creator setzt die Seite diesen Wert automatisch.
- Der Chat-Befehl (SA-5) verweist nie auf einen Livestream ausserhalb der jeweiligen Plattform.

### Community

| ID | Anforderung | Stufe |
| --- | --- | --- |
| C-1 | Kanäle je Creator, Zugriff nach Stufe | 2 |
| C-2 | Threads, Reaktionen, Erwähnungen, Bilder | 2 |
| C-3 | Moderation: Rollen, Stummschalten, Sperren, Wortfilter, Meldungen | 2 |
| C-4 | Mitgliederprofil mit Abzeichen für Stufe und Dauer | 2 |
| C-5 | Discord-Anbindung: Rollen automatisch nach Stufe | 2 |

### Community-Forum

Jeder Creator kann eigene Foren eröffnen, aufgebaut wie ein Diskussionsforum mit Abstimmungen: Themen, verschachtelte Antworten, Hoch- und Runterwerten. Die Foren gehören zur Seite des Creators und folgen seinen Zugriffsregeln. Kanäle (C-1 bis C-5) sind Echtzeit-Chat; Foren sind dauerhafte, durchsuchbare Diskussionen.

| ID | Anforderung | Stufe |
| --- | --- | --- |
| FO-1 | Beliebig viele Foren je Seite, jedes mit Name, Beschreibung, Symbol, Titelbild und Regeln | 2 |
| FO-2 | Zugriff je Forum getrennt für Lesen, Themen erstellen und Antworten: öffentlich, Follower oder bestimmte Stufen | 2 |
| FO-3 | Themen-Typen: Text, Bild und Galerie, Video, Link mit Vorschau, Umfrage | 2 |
| FO-4 | Hoch- und Runterwerten von Themen und Antworten; Punktestand sichtbar | 2 |
| FO-5 | Verschachtelte Antworten; Äste lassen sich einklappen, tiefe Äste öffnen über einen Fortsetzungs-Link | 2 |
| FO-6 | Sortierung der Themen: Angesagt, Neu, Beste (Tag, Woche, Monat, gesamt), Umstritten; der Antworten: Beste, Neu, Alt | 2 |
| FO-7 | Kennzeichen für Themen und für Mitglieder; Filter nach Kennzeichen | 2 |
| FO-8 | Anpinnen, Ankündigungen, Thema sperren, Thema als beantwortet markieren | 2 |
| FO-9 | Antworten des Creators hervorgehoben; Abzeichen für Stufe und Mitgliedsdauer am Namen | 2 |
| FO-10 | Ansehen je Mitglied und Forum aus erhaltenen Wertungen; Rangliste zuschaltbar | 2 |
| FO-11 | Editor mit Formatierung, Zitat, Code, Spoiler-Markierung und Erwähnungen | 2 |
| FO-12 | Thema speichern und ihm folgen; Mitteilung bei Antworten und Erwähnungen | 2 |
| FO-13 | Suche über Themen und Antworten, je Forum und über alle Foren des Creators | 2 |
| FO-14 | Moderation: Moderatoren ernennen, Warteschlange für Meldungen, Entfernen mit Begründung, Stummschalten, Sperren, Wortfilter | 2 |
| FO-15 | Automatische Regeln: Freigabepflicht für neue Mitglieder, Mindestalter des Kontos, Mindestansehen zum Erstellen von Themen, Link-Beschränkung, Bremse für die Beitragsfrequenz | 2 |
| FO-16 | Themen des Creators mit Verkaufseinstellungen: Ein Thema lässt sich wie ein Beitrag sperren und einzeln verkaufen (V-1 bis V-14, Vorschau nach M-13) | 2 |
| FO-17 | Öffentliche Foren sind für Suchmaschinen lesbar; gesperrte liefern nur die Titel | 2 |
| FO-18 | Fragerunde: zeitlich begrenztes Thema, in dem der Creator Fragen beantwortet; bezahlte Fragen stehen oben | 3 |
| FO-19 | Wiki-Seite je Forum | 3 |
| FO-20 | Auswertung: aktive Mitglieder, neue Themen, Antwortzeit des Creators, Einfluss auf die Mitgliederbindung | 3 |

Ergänzungen beim Bau (24.12.2026): Moderatoren gelten für alle Foren und Kanäle eines Creators, nicht je Forum. Der Punktestand beginnt bei 0, die eigene Stimme zählt nicht mit. Das Ansehen ist die Summe der Punkte sichtbarer eigener Einträge. Titel gesperrter Foren lassen sich je Forum ganz verbergen. Fragerunden eröffnet nur der Creator, für höchstens 14 Tage; kostenlose Fragen gehen immer, bezahlte brauchen ein Konto. Ohne Antwort bis drei Tage nach dem Ende geht der Betrag zurück. Das Wiki ist eine Seite je Forum, geschrieben von Creator und Moderation, mit den letzten 50 Fassungen. Die Auswertung vergleicht, ob im Forum Aktive eher Mitglied bleiben, ab fünf Mitgliedern je Gruppe.

Technische Umsetzung:

- Tabellen: siehe Abschnitt 11, Bereich Forum.
- Der Antwortbaum liegt als Pfad je Antwort in der Datenbank, damit einzelne Äste ohne den ganzen Baum laden.
- Die Reihenfolge «Angesagt» berechnet der Worker aus Punktestand und Alter und hält sie im Cache.
- Jedes Mitglied hat je Eintrag eine Stimme und kann sie ändern; Stimmen gesperrter Konten zählen nicht.
- API: `/v1/forums`, `/v1/forums/{id}/threads`, `/v1/threads/{id}/comments`, `/v1/votes`.
- Ein einzeln verkauftes Thema (FO-16) erzeugt ein Zugriffsrecht vom Typ `forum_thread`.
- Forenbeiträge durchlaufen dieselbe Inhaltsprüfung und denselben Meldeweg wie Beiträge (A-2 bis A-5).

## 6. Funktionen: Bindung, Wachstum, Kooperation, Sponsoring

Hier entsteht der messbare Mehrumsatz: Die Plattform hält Mitglieder, bringt neue ohne Werbebudget und öffnet zwei Einnahmequellen, die Creator sonst ausserhalb abwickeln.

### Mitgliederbindung

| ID | Anforderung | Stufe |
| --- | --- | --- |
| B-1 | Zahlungsrettung: gestaffelte Wiederholversuche, Nachricht mit Ein-Klick-Aktualisierung der Zahlungsart, 7 Tage Karenz mit Zugriff; danach ruht der Zugriff, bis die Zahlung gelingt oder das Abo endet (AN-5) | 1 |
| B-2 | Kündigungsablauf fragt den Grund und bietet passend Pause, tiefere Stufe, persönlichen Rabatt oder Jahresabo an; Rabattcodes folgen erst mit E-10 | 1 |
| B-3 | Mitglieder pausieren selbst für 1 bis 3 Monate; währenddessen keine Belastung und kein Zugriff (AN-4) | 1 |
| B-4 | Rückgewinnung: automatische Angebote 30, 60 und 90 Tage nach der Kündigung | 2 |
| B-5 | Treue-Belohnungen: Regeln «nach N Monaten» lösen Inhalt, Abzeichen, Rabatt oder Bonusprodukt aus | 2 |
| B-6 | Angebot zum Jahresabo nach zwei bezahlten Monaten | 2 |
| B-7 | Risiko-Hinweis im Studio für Mitglieder mit sinkender Aktivität | 2 |
| B-8 | Willkommensablauf: automatische Nachrichtenfolge für neue Mitglieder | 2 |

### Wachstum ohne Vertrieb

| ID | Anforderung | Stufe |
| --- | --- | --- |
| W-1 | Patreon-Import: Stufen und Mitgliederliste übernehmen, Einladung mit persönlichem Link und Wechselrabatt | 1 |
| W-2 | Creator wirbt Creator: 12 Monate Anteil an der Plattformgebühr des geworbenen Creators, 20 % | 1 |
| W-3 | Herkunftsmessung: Kurzlinks, UTM-Parameter, Umsatz je Kanal | 1 |
| W-4 | Fan-Empfehlungen: persönlicher Link, Belohnung als Freimonat oder Guthaben | 2 |
| W-5 | Gegenseitige Empfehlungen zwischen Creatorn, freiwillig und sichtbar auf der Seite | 2 |
| W-6 | Aktionsseiten mit Countdown, Wartelisten vor dem Start | 2 |

Zu W-1: Zahlungsdaten lassen sich nicht von Patreon übernehmen. Mitglieder schliessen neu ab; der Wechselrabatt gleicht die Hürde aus. Der genaue Umfang von Patreons Schnittstelle ist vor dem Bau zu prüfen.

Zu W-4: Fans erhalten Guthaben und Freimonate, kein Bargeld. Auszahlungen an Privatpersonen wären eine Geldübermittlung, die Stripe nicht unterstützt.

### Kooperationen

| ID | Anforderung | Stufe |
| --- | --- | --- |
| P-1 | Umsatz-Split je Beitrag, Produkt, Kurs oder Event in Prozent; Verteilung bei jeder Zahlung automatisch | 3 |
| P-2 | Gemeinsame Bundles mehrerer Creator | 3 |
| P-3 | Feste Anteile für Mitwirkende wie Schnitt oder Moderation | 3 |
| P-4 | Gast-Beiträge auf der Seite eines anderen Creators | 3 |

### Sponsoring

| ID | Anforderung | Stufe |
| --- | --- | --- |
| SP-1 | Media-Kit aus Plattformdaten und verknüpften Kanälen, als Seite und PDF | 4 |
| SP-2 | Anfrageseite für Marken mit Paketen und Preisen | 4 |
| SP-3 | Auftragsverwaltung: Angebot, Status, Rechnung, Zahlung über die Plattform | 4 |
| SP-4 | Kennzeichnung gesponserter Beiträge | 4 |

## 7. Fan-Erlebnis und iOS-App

Fans kaufen im Web in höchstens drei Schritten und finden alles Gekaufte in einer Bibliothek. Die native iOS-App kommt in Stufe 3, weil Apples Zahlungsregeln sonst den Start bremsen.

### Fan-Erlebnis

| ID | Anforderung | Stufe |
| --- | --- | --- |
| F-1 | Ein Konto für alle Creator; Anmeldung per E-Mail-Link, Passkey, Apple oder Google | 1 |
| F-2 | Checkout in höchstens drei Schritten, Gastkauf nur mit E-Mail möglich | 1 |
| F-3 | Zahlungsarten: Karte, Apple Pay, Google Pay, TWINT, SEPA-Lastschrift | 1 |
| F-4 | Bibliothek mit allen gekauften und abonnierten Inhalten, Fortsetzen an letzter Stelle | 1 |
| F-5 | Mitgliedschaft in zwei Klicks pausieren, wechseln oder kündigen; Belege als PDF | 1 |
| F-6 | Benachrichtigungen per E-Mail, je Creator und Art einstellbar | 1 |
| F-7 | Datenexport und Kontolöschung im Konto | 1 |
| F-8 | Installierbare Web-App mit Push-Mitteilungen und Offline-Leseliste | 2 |
| F-9 | Native iOS-App für Fans und Creator: Inhalte, Postfach, Live, Push, Upload vom Gerät | 3 |
| F-10 | Mitgliederbereich als Start nach der Anmeldung: neue Beiträge aller Creator, denen man folgt, und Vorschläge | 1 |
| F-11 | Creator entdecken: Suche nach Name und Thema, auch ohne Konto | 1 |
| F-12 | Registrierung auf der Creator-Seite; man folgt danach und hat mit demselben Konto den Mitgliederbereich | 1 |

### Zahlungsregeln in der iOS-App

Apple schreibt je Fall einen anderen Weg vor ([App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), Abschnitte 1.2.1, 3.1.1 und 3.1.3).

| Fall | Apples Regel | Umsetzung |
| --- | --- | --- |
| Inhalte freischalten, ausserhalb der USA | In-App-Kauf Pflicht; kein Link und kein Hinweis auf den Web-Kauf | In-App-Kauf über StoreKit; der Creator wählt, ob der Preis in der App um Apples Anteil steigt |
| Inhalte freischalten, App Store USA | Link zum Web-Kauf erlaubt | Web-Checkout als Standard |
| App Stores der EU | Externer Kauf nur mit Apples Zusatzbedingungen und Gebühren | Vor Stufe 3 prüfen; bis dahin In-App-Kauf |
| 1:1-Calls in Echtzeit | Vom In-App-Kauf ausgenommen | Zahlung über Stripe auch in der App |
| Gruppen-Sessions und Live | In-App-Kauf Pflicht | StoreKit |
| Trinkgeld | Über In-App-Kauf erlaubt | StoreKit |

Apple behandelt die App als Creator-App: Sie braucht Meldewege, Moderation und eine Altersbeschränkung für Inhalte über der Altersfreigabe der App.

## 8. Creator-Studio und Admin-Bereich

Das Studio zeigt dem Creator, wo Geld entsteht und wo es verloren geht. Der Admin-Bereich schützt die Plattform vor unzulässigen Inhalten und Zahlungsausfällen, beides Bedingungen des Zahlungsanbieters.

### Creator-Studio

| ID | Anforderung | Stufe |
| --- | --- | --- |
| ST-1 | Onboarding in fünf Schritten bis zum Entwurf der Seite; Einzelheiten in ON-1 bis ON-11 | 1 |
| ST-2 | Startseite: Umsatz heute und im Monat, neue Mitglieder, offene Aufgaben mit Frist | 1 |
| ST-3 | Auswertungen: wiederkehrender Monatsumsatz, Umsatz je Erlösart und Beitrag, Kündigungsrate, gerettete Zahlungen, Herkunft | 1 |
| ST-4 | Mitgliederverwaltung: Liste, Filter, Segmente, Notizen | 1 |
| ST-5 | Einnahmen: Saldo, Auszahlungsplan, Gebühren je Zahlung, Export für die Buchhaltung | 1 |
| ST-6 | Vollständiger Export: Mitglieder mit E-Mail, Inhalte, Umsätze | 1 |
| ST-7 | Kohorten-Auswertung nach Eintrittsmonat | 2 |
| ST-8 | Automationen nach dem Muster Wenn–Dann, zum Beispiel neues Mitglied löst Nachricht aus | 2 |
| ST-9 | Team mit Rollen: Redaktion, Moderation, Postfach, Finanzen; nur im Pro-Tarif | 2 |
| ST-10 | Öffentliche API, Webhooks, Anbindung an Zapier und Make; nur im Pro-Tarif | 4 |
| ST-11 | Preis-Experimente: zwei Preise für eine Stufe im Vergleich | 4 |

### Aufbau der Plattform

Die Plattform besteht aus vier Bereichen. Der Creator bewegt sich zwischen den ersten drei, der Fan sieht den ersten und den vierten.

| Bereich | Für wen | Inhalt |
| --- | --- | --- |
| Öffentliche Creator-Seite | Besucher und Fans | Profil, Angebote, Beiträge, Forum, Live |
| Mein Bereich | Creator | Die eigene Seite im Bearbeitungsmodus, mit Checkliste bis zum Livegang |
| Studio | Creator und Team | Verwaltung von Inhalten, Angeboten, Mitgliedern und Einnahmen |
| Fan-Bereich | Fans | Bibliothek, Mitgliedschaften, Postfach, Benachrichtigungen |

### Onboarding

Nach rund fünf Minuten sieht der Creator seine eigene Seite als Entwurf. Auszahlung und Identitätsprüfung gehören nicht ins Onboarding: An dieser Stelle brechen die meisten ab, deshalb folgt sie erst, wenn der Creator etwas verkaufen will.

1. **Name, Adresse der Seite und Geburtsdatum.** Die Adresse wird während der Eingabe geprüft; aus dem Geburtsdatum folgt, ob ON-9 gilt. Hier zweigt auch «Von Patreon umziehen» ab.
2. **Creator-Typ.** Mehrfachauswahl, zum Beispiel Streamer, Podcast, Kunst oder Coaching.
3. **Bereiche und Funktionen.** Schalter für Beiträge, Mitgliedschaft, Shop, Trinkgeld, Postfach und Stream-Werkzeuge, vorbelegt nach Schritt 2. Forum (Stufe 2) und Kurse (Stufe 3) erscheinen mit ihrer Stufe.
4. **Aussehen.** Profilbild, Titelbild und eine Farbe; daneben läuft eine Vorschau der Seite mit.
5. **Erstes Angebot.** Eine Mitgliedschaftsstufe oder Trinkgeld mit Preisvorschlag; überspringbar.

| ID | Anforderung | Stufe |
| --- | --- | --- |
| ON-1 | Registrierung per E-Mail-Link, Apple oder Google; danach beginnt sofort Schritt 1 | 1 |
| ON-2 | Schritt 1: Name, Adresse mit Prüfung der Verfügbarkeit und Geburtsdatum; Abzweigung zum Patreon-Import | 1 |
| ON-3 | Schritt 2: Creator-Typ als Mehrfachauswahl | 1 |
| ON-4 | Schritt 3: Bereiche und Funktionen als Schalter, vorbelegt nach Creator-Typ | 1 |
| ON-5 | Schritt 4: Profilbild, Titelbild, Farbe mit Vorschau | 1 |
| ON-6 | Schritt 5: erstes Angebot mit Preisvorschlag; überspringbar | 1 |
| ON-7 | Jeder Schritt speichert sofort; Abbrechen und Fortsetzen auf jedem Gerät | 1 |
| ON-8 | Fortschrittsanzeige; Zurück ohne Datenverlust; kein Schritt verlangt mehr als drei Eingaben | 1 |
| ON-9 | Creator unter 18: Die Einwilligung der gesetzlichen Vertretung folgt direkt nach Schritt 1 | 1 |
| ON-10 | Auszahlung und Identitätsprüfung liegen ausserhalb des Onboardings; sie sind Voraussetzung für bezahlte Angebote. Die Seite darf ohne sie live gehen, bezahlte Angebote bleiben bis zur Bestätigung verborgen | 1 |
| ON-11 | Messung: Abbruchquote je Schritt und Zeit bis zum Entwurf | 1 |

Vorbelegung der Schalter in Schritt 3:

| Creator-Typ | Eingeschaltet |
| --- | --- |
| Streamer | Beiträge, Mitgliedschaft, Trinkgeld, Stream-Werkzeuge |
| Video und Podcast | Beiträge, Mitgliedschaft |
| Musik | Beiträge, Shop, Trinkgeld |
| Kunst und Fotografie | Beiträge, Shop, Mitgliedschaft |
| Text | Beiträge, Mitgliedschaft |
| Wissen und Coaching | Beiträge, Mitgliedschaft, Postfach |
| Community | Mitgliedschaft; Forum, sobald es verfügbar ist |

### Mein Bereich

Nach dem Onboarding landet der Creator auf seiner eigenen Seite, so wie Fans sie sehen werden, im Bearbeitungsmodus. Die Seite ist die Arbeitsfläche; ins Studio muss er für den Anfang nicht.

| ID | Anforderung | Stufe |
| --- | --- | --- |
| MB-1 | Die Seite öffnet im Bearbeitungsmodus mit dem Status «Entwurf, noch nicht öffentlich» | 1 |
| MB-2 | Bearbeiten direkt auf der Seite: Texte und Bilder ändern, Abschnitte verschieben, hinzufügen, entfernen | 1 |
| MB-3 | Umschalter in der Kopfleiste: Seite, Studio, Als Fan ansehen | 1 |
| MB-4 | Knopf «Erstellen» in jeder Ansicht: Beitrag, Produkt, Stufe; mit den späteren Stufen auch Stream und Forenthema | 1 |
| MB-5 | Checkliste bis zum Livegang: zweiten Faktor einrichten, Auszahlung einrichten (nur für bezahlte Angebote nötig), ersten Beitrag veröffentlichen, Stufen fertigstellen, Seite veröffentlichen; jeder Punkt führt an die passende Stelle | 1 |
| MB-6 | Was im Onboarding erledigt wurde, ist in der Checkliste bereits abgehakt | 1 |
| MB-7 | Leere Abschnitte zeigen den nächsten Schritt mit einer Schaltfläche | 1 |
| MB-8 | Veröffentlichen ist möglich, sobald die Pflichtpunkte erfüllt sind; die Seite nennt, was noch fehlt. Pflicht sind der erste Beitrag, fertige Stufen, der zweite Faktor (AN-6) und unter 18 die Einwilligung; die Auszahlung ist keine Pflicht | 1 |
| MB-9 | Nach der Veröffentlichung ersetzt eine Übersicht die Checkliste: Umsatz, neue Mitglieder, offene Aufgaben | 1 |
| MB-10 | Checklistenpunkt «Kanal verknüpfen» für Twitch, YouTube und Kick | 2 |

### Aufbau des Studios

Das Studio hat eine Seitenleiste, die nach Aufgaben gegliedert ist. Sie zeigt nur, was der Creator eingeschaltet hat; so bleibt das Studio trotz des grossen Funktionsumfangs klein.

| Punkt | Inhalt |
| --- | --- |
| Start | Umsatz heute und im Monat, neue Mitglieder, offene Aufgaben mit Frist |
| Inhalte | Beiträge, Sammlungen, Kurse |
| Angebote | Stufen, Produkte, Aktionen |
| Community | Forum, Kanäle, Postfach |
| Live | Streams, Alerts, verknüpfte Kanäle |
| Mitglieder | Liste, Segmente, Notizen |
| Einnahmen | Saldo, Auszahlungen, Belege |
| Auswertungen | Umsatz, Kündigungen, Herkunft |
| Einstellungen | Funktionen, Design, Domain, Team, Anbindungen |

| ID | Anforderung | Stufe |
| --- | --- | --- |
| SN-1 | Seitenleiste nach Aufgaben; auf dem Handy eine untere Leiste mit den vier meistgenutzten Punkten und «Mehr» | 1 |
| SN-2 | Die Navigation zeigt nur eingeschaltete Funktionen; unter «Funktionen» lassen sich weitere jederzeit zuschalten | 1 |
| SN-3 | Das Abschalten einer Funktion blendet sie aus und löscht keine Daten | 1 |
| SN-4 | Suche über Inhalte, Mitglieder und Einstellungen | 2 |

### Gestaltungsregeln

- Zuerst fürs Handy entworfen; jede Aufgabe lässt sich am Telefon vollständig erledigen.
- Keine leere Ansicht ohne nächsten Schritt.
- Sinnvolle Startwerte statt Pflichtfelder: Preise, Stärke des Milchglases und Forenregeln sind vorbelegt und später änderbar.
- Höchstens eine hervorgehobene Hauptaktion je Ansicht.
- Ansprache in der Du-Form, Schaltflächen beginnen mit einem Verb.

### Admin-Bereich

| ID | Anforderung | Stufe |
| --- | --- | --- |
| A-1 | Creator-Prüfung: Stand der Identitätsprüfung bei Stripe, Sichtung der Seite vor der ersten Auszahlung | 1 |
| A-2 | Automatische Prüfung jedes Uploads auf verbotene Inhalte, dazu Stichproben von Hand | 1 |
| A-3 | Meldungen von Nutzern in einer Warteschlange mit Fristen | 1 |
| A-4 | Massnahmen: Inhalt sperren, Konto sperren, Auszahlung anhalten, mit Begründung an den Betroffenen | 1 |
| A-5 | Meldeweg für Urheberrechtsverletzungen | 1 |
| A-6 | Zahlungsübersicht: Rückbuchungen, Erstattungen, Betrugsverdacht | 1 |
| A-7 | Support-Ansicht: Konto nur lesend einsehen, jeder Zugriff protokolliert | 1 |
| A-8 | Plattform-Kennzahlen: Zahlungsvolumen, Plattformerlös, aktive Creator | 1 |
| A-9 | Schalter für Funktionen, Gebührenregeln, Systemmeldungen | 1 |
| A-10 | Unveränderbares Audit-Protokoll aller Admin-Aktionen | 1 |
| A-11 | Server ansehen: Platz, Auslastung, Dienste, Sicherung, Fassung, Warteschlangen, Fehler | 1 |
| A-12 | Konten verwalten: alle Konten ansehen und suchen, anlegen, ändern, sperren, freischalten, löschen, Rechte im Admin-Bereich vergeben | 1 |

## 9. Zahlungen, Auszahlungen, Gebühren, Steuern

Alle Zahlungen laufen über Stripe Connect. Die Plattform ist Vertragspartnerin des Fans, zieht den Betrag ein und überweist dem Creator seinen Anteil; Kartendaten berühren die eigenen Server nie.

### Geldfluss

1. Der Fan zahlt im Checkout. Stripe belastet die Zahlungsart auf dem Konto der Plattform.
2. Die Plattform bucht den Betrag im eigenen Kontobuch: Brutto, Steuer, Zahlungsgebühr, Plattformgebühr, Anteil je Empfänger. Gebucht wird in der Währung der Zahlung; die Einträge ergeben je Währung null.
3. Ein Transfer bringt jeden Anteil auf das Stripe-Konto des Empfängers. Bei einem Split entstehen mehrere Transfers aus einer Zahlung.
4. Stripe zahlt nach Plan auf das Bankkonto des Creators aus: täglich, wöchentlich oder monatlich.

Bei bezahlten Nachrichten, Wünschen und Calls folgt der Transfer erst nach der Lieferung. Läuft die Frist ab, wird der Fan automatisch erstattet. Die Antwortfrist für bezahlte Nachrichten legt der Creator zwischen 1 und 30 Tagen fest, Startwert 7 Tage (AN-11).

Ein Transfer muss die Währung haben, in der Stripe die Zahlung auf dem Plattformkonto abrechnet ([Stripe](https://docs.stripe.com/connect/separate-charges-and-transfers)). Damit EUR- und USD-Zahlungen nicht vor dem Transfer umgerechnet werden, braucht die Plattform je Währung ein eigenes Abrechnungskonto; das ist bei der Einrichtung mit Stripe zu klären.

### Zahlungsarten

| Zahlungsart | Markt | Besonderheit |
| --- | --- | --- |
| Karte, Apple Pay, Google Pay | Alle | 3-D Secure bei Bedarf |
| TWINT | Kunden in der Schweiz, nur CHF | 0.50 bis 5'000 CHF je Zahlung; wiederkehrende Zahlungen möglich; keine verzögerte Abbuchung |
| SEPA-Lastschrift | Euro-Raum | Für Abos; Rückgabe durch die Bank möglich |

TWINT erlaubt pro Händler und Kunde nur eine aktive Ermächtigung; eine zweite widerruft die erste ([Stripe](https://docs.stripe.com/payments/twint)). Die Plattform speichert deshalb genau eine Ermächtigung je Fan und nutzt sie für alle Abos bei allen Creatorn. Ein Stripe-Kunde kann keine zwei aktiven Abos in verschiedenen Währungen haben ([Stripe](https://docs.stripe.com/billing/customer)). Die Plattform legt deshalb je Fan und Währung einen Stripe-Kunden an; die TWINT-Ermächtigung liegt immer beim CHF-Kunden und bleibt damit einmalig. TWINT verlangt zudem Preise in CHF spätestens im Checkout und ein Impressum mit Name und Adresse.

### Abos, Erstattungen, Rückbuchungen

- Abos laufen über Stripe Billing; Pause, Stufenwechsel und Jahresabo sind dort abgebildet.
- Eine volle Erstattung entzieht das Zugriffsrecht und holt den Creator-Anteil zurück; bei einer Teilerstattung bleibt der Zugriff und der Anteil sinkt entsprechend. Bei voller Erstattung verzichtet die Plattform auf ihre Gebühr und trägt die Zahlungsgebühr, weil der Creator nur seinen Anteil zurückgibt.
- Eine Rückbuchung belastet den Anteil des Creators. Neue Creator erhalten Transfers deshalb in den ersten 90 Tagen mit 7 Tagen Verzögerung (AN-9).
- Stripe Radar prüft jede Zahlung; neue Konten haben Betragsgrenzen.

### Gebührenmodell

Tarifgrenzen, Preise und Gebührensätze hat Alexander am 22. Dezember 2026 entschieden. Die Videogrenzen hat Claude in seinem Auftrag festgelegt.

| | Standard | Pro | Premium | Business |
| --- | --- | --- | --- | --- |
| Preis | CHF 0 im Monat | CHF 39 im Monat | CHF 99 im Monat | CHF 149 im Monat |
| Plattformgebühr | 5 % | 2 % | 1 % | 0 % |
| Plattformgebühr auf Trinkgeld | 0 % | 0 % | 0 % | 0 % |
| Alle Erlösarten und Werkzeuge der jeweiligen Stufe | Ja | Ja | Ja | Ja |
| Plattform-Hinweis abschaltbar (S-7, Stufe 1) | Nein | Ja | Ja | Ja |
| Team-Rollen (ST-9, Stufe 2) | Nein | Ja | Ja | Ja |
| Öffentliche API und Webhooks (ST-10, Stufe 4) | Nein | Ja | Ja | Ja |
| Videos beim Umwandeln bevorzugt | Nein | Nein | Ja | Ja |
| Beiträge per E-Mail nur unter dem Namen des Creators | Nein | Nein | Ja | Ja |
| Weitere Link-Seiten | 10 | 10 | 50 | 100 |
| Gespeichertes Video | 5 Stunden | 40 Stunden | 100 Stunden | 200 Stunden |
| Abspielen kostenloser Videos im Monat | 5'000 Minuten | 20'000 Minuten | 60'000 Minuten | 150'000 Minuten |
| Abspielen durch zahlende Fans | Ohne Grenze | Ohne Grenze | Ohne Grenze | Ohne Grenze |

Premium und Business samt Preis und Gebühr hat Alexander am 23. Dezember 2026 entschieden, ihre Grenzen und Vorteile hat Claude festgelegt.

Pro lohnt sich ab CHF 1'300 Monatsumsatz ohne Trinkgeld, weil 3 % davon CHF 39 ergeben. Business lohnt sich gegenüber Pro ab CHF 5'500. Premium ist nach der Gebühr allein nie der günstigste Tarif, dort zählen die Grenzen und Vorteile.

Regeln für die Videogrenzen:

- Als kostenlos gilt jedes Abspielen ohne bezahltes Zugriffsrecht, also durch Besucher und Follower. Was zahlende Fans schauen, zählt nicht, damit ein Kauf nie an der Grenze scheitert.
- Ist der Speicher voll, lassen sich keine weiteren Videos hochladen. Bestehende bleiben abspielbar.
- Ist das kostenlose Abspielen aufgebraucht, pausieren kostenlose Videos bis zum Monatsende. Der Creator wird bei 80 % und bei 100 % benachrichtigt.
- Ein Wechsel nach unten löscht nichts; neue Uploads sind erst unter der Grenze wieder möglich.
- Bei Cloudflare Stream kosten 1'000 gespeicherte Minuten 5 US-Dollar im Monat und 1'000 abgespielte Minuten 1 US-Dollar ([Cloudflare](https://www.cloudflare.com/products/cloudflare-stream/)). Voll ausgeschöpft kostet ein Standard-Creator die Plattform damit höchstens 6.50 US-Dollar im Monat, ein Pro-Creator 32 US-Dollar, jeweils ohne das Abspielen durch zahlende Fans.

Die Plattformgebühr rechnet auf dem Betrag ohne Steuer (entschieden am 22. Dezember 2026). Preise, die Fans sehen, enthalten die Steuer (AN-2).

Rechenbeispiel für eine Zahlung von EUR 10 im Standard-Tarif, ohne Steuer und kein Trinkgeld: Bei Patreon gehen 1.00 Plattformgebühr und 0.69 Zahlungsgebühr ab, dem Creator bleiben 8.31. Hier gehen 0.50 Plattformgebühr und 0.59 Zahlungsgebühr ab, es bleiben 8.91. Die 0.59 beruhen auf einer angenommenen Stripe-Gebühr von 2,9 % + 0.30; der tatsächliche Satz steht in Stripes Preisliste für die Schweiz.

### Steuern

- Stripe Tax berechnet die Steuer je Land des Fans und weist sie auf dem Beleg aus.
- Weil die Plattform gegenüber dem Fan verkauft, trägt voraussichtlich sie die Mehrwertsteuerpflicht in der Schweiz und in der EU. Das ist vor dem Start durch eine Treuhandstelle zu bestätigen.
- Schweiz: Unter CHF 100'000 Jahresumsatz besteht keine Pflicht zur MWST ([ESTV](https://www.estv.admin.ch/de/mwst-steuerpflicht-auslaendische-unternehmen)). Es zählt der Umsatz im In- und Ausland. Verkauft die Plattform selbst an die Fans, zählen voraussichtlich deren ganze Zahlungen, nicht nur die Plattformgebühr; das bestätigt die Treuhandstelle. Bis zur Grenze ist die Schweizer Steuer null und erscheint nicht auf dem Beleg.
- EU: Für digitale Leistungen an Privatpersonen gilt die Steuer am Wohnort des Fans, und die Kleinbetragsgrenze von EUR 10'000 gilt nicht für Anbieter ausserhalb der EU ([Revenue](https://www.revenue.ie/en/vat/vat-on-services/electronic-services/vat-and-electronically-supplied-services/index.aspx)). Bei Fans in Deutschland und Österreich fällt deshalb voraussichtlich ab der ersten Zahlung Umsatzsteuer an. Alternativ startet der Verkauf nur für Fans in der Schweiz.
- Der Creator erhält monatlich eine Abrechnung über seine Anteile und Gebühren.
- Fans erhalten für jede Zahlung einen Beleg als PDF.
- Der Checkout hält fest, dass der Fan dem sofortigen Beginn und den Folgen für das Widerrufsrecht zugestimmt hat. Der Wortlaut ist rechtlich zu klären (Abschnitt 12).

### Alternative Zahlungsanbieter

Stripe ist der Hauptanbieter. Als Ausweichweg kommen nur Anbieter infrage, die Verkäufer prüfen, Zahlungen aufteilen und auszahlen; sonst läge fremdes Geld auf dem Konto der Plattform.

| Anbieter | Eignung | Zu klären |
| --- | --- | --- |
| [Payrexx](https://payrexx.com/en/solutions/marketplaces) (Schweiz) | Split-Zahlungen, Händlerprüfung und Auszahlung aus einer Hand; TWINT, PostFinance, Karten | Abos mit Split und Zulassung von Creator-Inhalten |
| [Mollie Connect](https://docs.mollie.com/connect/overview) | Marktplatz-Modell mit Aufteilung auf mehrere Verkäufer; TWINT für Händler in der Schweiz | Split-Zahlungen müssen beantragt werden |
| [Adyen for Platforms](https://docs.adyen.com/marketplaces/get-started) | Komplettlösung für grosse Marktplätze | Einstieg nur über Anfrage; eher für grosse Volumen |
| [PayPal Multiparty](https://developer.paypal.com/platforms/) | Zahlungen an Verkäufer mit Plattformgebühr; sinnvoll als zusätzliche Zahlungsart | Freigabe der Plattform; jeder Creator braucht ein PayPal-Konto |

Mangopay scheidet aus, weil es nur Firmen mit Sitz im EWR oder in Grossbritannien annimmt. Die Zahlungsschicht wird so gebaut, dass der Anbieter hinter einer eigenen Schnittstelle liegt und sich austauschen lässt.

## 10. Architektur auf Railway

Web, API, Worker und Zeitsteuerung laufen als vier Dienste in einem Railway-Projekt, zusammen mit Postgres, Redis und einem privaten Bucket. Zahlungen, Video, Calls und E-Mail kommen von spezialisierten Diensten.

*(Im Original steht hier ein Architektur-Diagramm. Die Tabellen «Eigene Dienste» und «Externe Dienste» darunter enthalten denselben Inhalt.)*

Anfragen erreichen Web und API über Cloudflare. Der Worker erledigt alles, was nicht sofort antworten muss; die externen Dienste melden Ereignisse per Webhook zurück.

### Eigene Dienste

| Dienst | Technik | Aufgabe |
| --- | --- | --- |
| web | Next.js, TypeScript | Creator-Seiten, Fan-Bereich, Studio, Admin; auf dem Server gerendert |
| api | Node.js, Fastify, Prisma | REST, WebSocket, Webhook-Eingang, Zugriffsprüfung |
| worker | BullMQ auf Redis | E-Mails, Bildvarianten, Wasserzeichen, Webhook-Verarbeitung, Importe, Auswertungen |
| cron | Railway Cron | Fristen, Rückgewinnungsangebote, Treue-Regeln, Abgleich mit Stripe, Papierkorb leeren |
| Postgres | Railway | Alle Geschäftsdaten und das Kontobuch |
| Redis | Railway | Warteschlangen, Anfragebegrenzung, Verteilung der WebSocket-Nachrichten |
| Bucket | Railway, S3-kompatibel | Bilder, Dateien, Anhänge, Exporte, Zertifikate |

### Umgang mit dem Bucket

- Railway-Buckets sind ausschliesslich privat ([Railway](https://docs.railway.com/storage-buckets)). Geschützte Dateien gehen über signierte Links direkt vom Bucket an den Fan.
- Uploads gehen vom Browser per signiertem Link direkt in den Bucket, nicht durch die API.
- Öffentliche Bilder wie Profil, Titelbild und Vorschauen liefert die API aus; Cloudflare hält sie im Cache.
- Der Bucket bietet weder Ablaufregeln noch Versionierung. Aufräumen und Papierkorb übernimmt der Cron-Dienst.
- Jede Umgebung hat ihren eigenen Bucket mit eigenen Zugangsdaten.
- Speicher kostet 0.015 US-Dollar je GB und Monat; Abrufe direkt aus dem Bucket sind kostenlos.

### Externe Dienste

| Dienst | Aufgabe | Grund für den Zukauf |
| --- | --- | --- |
| Stripe | Zahlungen, Abos, Auszahlungen, Steuerberechnung, Betrugsprüfung | Regulierter Zahlungsverkehr |
| Mux oder Cloudflare Stream | Video-Upload, Umwandlung, geschütztes Streaming, Livestream | Der Bucket speichert Dateien, wandelt aber kein Video um |
| LiveKit | 1:1-Calls, Gruppen-Sessions, Bühne mit mehreren Hosts | Echtzeit-Video braucht eigene Infrastruktur |
| Cloudflare | DNS, Cache, Firewall, Zertifikate für die Domains der Creator | Zertifikate für viele fremde Domains |
| E-Mail-Dienst | Belege, Benachrichtigungen, Beitrags-Mails | Zustellbarkeit |
| Web Push und APNs | Push-Mitteilungen | Vorgabe der Betriebssysteme |

### Umgebungen

- Produktion, Staging und eine Umgebung je Pull Request.
- Auslieferung aus dem Git-Repository; Migrationen laufen vor dem Start des neuen Stands.
- Staging nutzt Stripes Testmodus.

## 11. Datenmodell und API

Zwei Tabellen tragen das System: `entitlements` hält jedes Zugriffsrecht, `ledger_entries` jede Geldbewegung. Alles andere beschreibt Angebote, Inhalte und Abläufe um diese beiden herum.

### Grundsätze

- Schlüssel sind UUIDs (Version 7); Zeitangaben in UTC.
- Geldbeträge sind Ganzzahlen in der kleinsten Einheit plus Währung, nie Kommazahlen.
- Jede Tabelle mit Creator-Daten trägt `creator_id`; jede Abfrage filtert darauf.
- Das Kontobuch wird nur ergänzt, nie geändert. Die Einträge einer Zahlung ergeben zusammen null.
- Inhalte werden zuerst als gelöscht markiert und nach 30 Tagen entfernt.
- Schema und Migrationen laufen über Prisma.

### Tabellen nach Bereich

Die Spalte «Stufe 1» entspricht `schema.sql`. Die Spalte «Spätere Stufen» nennt Tabellen, die mit ihrer Funktion dazukommen; ihre Felder werden erst dann festgelegt.

| Bereich | Stufe 1 | Spätere Stufen |
| --- | --- | --- |
| Konten | users, sessions, login\_tokens, passkeys, oauth\_accounts, mfa\_factors, platform\_roles, notification\_prefs, privacy\_consents, deletion\_requests | push\_subscriptions (F-8) |
| Zahlungsarten | stripe\_customers, payment\_methods | |
| Creator | creators, creator\_features, guardian\_consents, onboarding\_events, payout\_accounts, plans, creator\_plans, pages, page\_sections, themes, custom\_domains | creator\_members (Team, ST-9), page\_translations (S-8) |
| Inhalte | posts, post\_blocks, post\_media, post\_access\_rules, media\_assets, media\_variants, media\_captions, collections, collection\_posts, tags, post\_tags, comments, reactions, polls, poll\_options, poll\_votes | podcast\_feeds (I-9) |
| Angebote | tiers, products, product\_files, license\_keys, prices, pricing\_templates, sales\_settings\_log, offers, fx\_rates | bundles, bundle\_items, promo\_codes, passes (E-8), funding\_goals (E-11), price\_tests (V-15, ST-11) |
| Käufe | orders, order\_items, payments, subscriptions, subscription\_events, dunning\_cases, cancellation\_feedback, entitlements, follows, content\_progress | gifts, license\_seats (E-12) |
| Direktkontakt | inbox\_settings, inbox\_prices, conversations, messages, message\_attachments, message\_unlocks, paid\_messages, message\_templates | broadcasts (D-5), request\_types, requests, booking\_types, availability\_rules, bookings, group\_sessions (D-8) |
| Streaming-Werkzeuge | alert\_widgets, alert\_rules, alert\_events | overlay\_widgets (SW-2), stream\_messages (SW-3) |
| Anbindungen | | integration\_accounts, integration\_events (SA-1 bis SA-5), fan\_channel\_links, subscriber\_benefits (SA-6), discord\_role\_mappings (C-5) |
| Kurse | | courses, modules, lessons, lesson\_progress, certificates, assignments, submissions (K-5), cohorts (K-6) |
| Live | | live\_events, live\_tickets, live\_hosts (L-3), live\_chat\_messages (L-4) |
| Community-Kanäle | | channels, channel\_members, channel\_messages, community\_bans, word\_filters (C-3, FO-14) |
| Forum | | forums, forum\_access\_rules (FO-2), forum\_threads, forum\_comments, forum\_votes, forum\_flairs, forum\_members, forum\_moderators, forum\_auto\_rules (FO-15), forum\_thread\_follows (FO-12), forum\_wiki\_pages (FO-19) |
| Bindung und Wachstum | referral\_links, referral\_conversions, tracking\_links, imports, import\_tiers, import\_members | loyalty\_rules, loyalty\_grants, automations, credits, creator\_recommendations (W-5), campaign\_pages, waitlist\_entries (W-6) |
| Kooperation und Sponsoring | | splits, split\_shares, media\_kits, sponsor\_packages, sponsor\_inquiries, sponsor\_deals |
| Geld | ledger\_transactions, ledger\_entries, fee\_rules, transfers, payouts, refunds, disputes, tax\_records, creator\_statements, idempotency\_keys, webhook\_events | |
| Mitglieder und Auswertung | member\_notes, member\_segments, analytics\_daily, post\_stats\_daily, video\_usage\_monthly, export\_jobs | cohort\_stats (ST-7) |
| E-Mail | email\_messages, email\_suppressions | |
| Betrieb | reports, content\_scans, moderation\_actions, support\_access\_sessions, audit\_log, feature\_flags, system\_messages | api\_keys, webhook\_endpoints (ST-10) |

`webhook_events` ersetzt `stripe_events` und nimmt auch Ereignisse von Video- und E-Mail-Dienst auf.

### Zugriffsrecht

Ein Eintrag in `entitlements` besteht aus: `user_id`, `creator_id`, `resource_type` (tier, post, product, message\_unlock; später course, live\_event, pass, forum\_thread), `resource_id`, `source_type` (subscription, order, gift, loyalty, manual), `source_id`, `starts_at`, `ends_at`, `revoked_at`, `revoke_reason`. Kostenloses Folgen ist kein Kauf und steht in `follows`; die Zugriffsprüfung berücksichtigt beides.

Eine einzige Prüfung beantwortet, ob ein Nutzer eine Ressource sehen darf. API, Medien-Links, Chat und Live rufen dieselbe Prüfung auf; kein Bereich entscheidet selbst. Im Schema heisst sie `can_access`.

Gastkäufe legen ein Gastkonto an. Gehört die E-Mail-Adresse schon zu einem Konto, kommt der Zugang nur über den Link in der E-Mail, nie direkt im Browser (AN-8).

### API

Die API ist REST unter `/v1` mit JSON, beschrieben in OpenAPI 3.1. Listen blättern per Cursor. Jede schreibende Zahlungsanfrage trägt einen Idempotenz-Schlüssel. Chat, Live-Chat und Benachrichtigungen laufen über WebSocket.

Die Pfade der Stufe 1 beschreibt `openapi.yaml` vollständig. In der letzten Spalte steht, was mit späteren Stufen dazukommt.

| Bereich | Pfade in Stufe 1 | Zweck | Spätere Stufen |
| --- | --- | --- | --- |
| Anmeldung | /v1/auth | E-Mail-Link, Passkey, OAuth, zweiter Faktor, Sitzungen | |
| Konto | /v1/me, /v1/email-unsubscribe, /v1/privacy-consent | Profil, Zahlungsarten, Benachrichtigungen, Belege, Löschung | |
| Onboarding | /v1/onboarding, /v1/handles, /v1/guardian-consents | Fünf Schritte, Adresse prüfen, Einwilligung | |
| Creator und Seite | /v1/creators, /v1/pages, /v1/domains | Profil, Baukasten, Design, Funktionen, Veröffentlichung, eigene Domain | |
| Inhalte | /v1/posts, /v1/comments, /v1/media, /v1/collections, /v1/tags | Beiträge, Kommentare, Uploads, signierte Abruf-Links | |
| Angebote | /v1/tiers, /v1/products, /v1/pricing-templates, /v1/price-suggestions | Stufen, Produkte, Preise, Vorlagen | /v1/bundles, /v1/promo-codes |
| Kauf | /v1/checkout, /v1/orders, /v1/subscriptions | Checkout, Pause, Wechsel, Kündigung | |
| Bibliothek | /v1/library | Gekaufte Inhalte des Fans | |
| Direktkontakt | /v1/conversations, /v1/inbox | Postfach, bezahlte Nachrichten, Vorlagen | /v1/requests, /v1/bookings |
| Streaming-Werkzeuge | /v1/alert-widgets, /v1/alert-events, /v1/alert-stream | Stream-Alerts | |
| Anbindungen | | | /v1/integrations |
| Kurse und Live | | | /v1/courses, /v1/live-events |
| Community | | | /v1/channels, /v1/forums, /v1/threads, /v1/votes |
| Wachstum | /v1/imports, /v1/invites, /v1/referrals, /v1/tracking-links, /v1/visits, /l | Patreon-Import, Creator wirbt Creator, Kurzlinks, Herkunft | /v1/loyalty |
| Studio | /v1/studio, /v1/analytics, /v1/members, /v1/segments, /v1/exports | Startseite, Auswertungen, Mitglieder, Exporte | /v1/team |
| Einnahmen | /v1/balance, /v1/payments, /v1/payout-account, /v1/payouts, /v1/statements, /v1/plans | Saldo, Gebühren, Auszahlung, Abrechnung, Tarif | |
| Meldungen | /v1/reports | Inhalte melden | |
| Admin | /v1/admin | Prüfung, Meldungen, Sperren, Schalter | |
| Echtzeit | /v1/realtime | WebSocket für Postfach und Kaufbestätigung | Chat, Live-Chat |
| Eingehend | /webhooks/stripe, /webhooks/email | Signatur prüfen, speichern, im Worker verarbeiten | /webhooks/twitch, /webhooks/kick |

Eingehende Webhooks werden mit ihrer Ereignis-ID gespeichert. Ein doppelt zugestelltes Ereignis löst keine zweite Buchung aus.

## 12. Sicherheit, Datenschutz, Recht, Qualität

Bezahlte Inhalte sind nur so viel wert wie ihr Schutz, und die Plattform verwaltet fremdes Geld. Zugriffsschutz, Nachvollziehbarkeit und Wiederherstellbarkeit sind deshalb Anforderungen der Stufe 1.

### Sicherheit

- Anmeldung ohne Passwort: E-Mail-Link, Passkey, Apple, Google. Zweiter Faktor ist Pflicht für Creator und Admins. Creator richten ihn spätestens vor der ersten Veröffentlichung oder der Auszahlung ein; ein Passkey genügt (AN-6).
- Sitzungen in Cookies mit HttpOnly, Secure und SameSite; Schutz gegen Cross-Site-Request-Forgery.
- Jede Berechtigung wird auf dem Server geprüft. Automatische Tests belegen die Trennung zwischen Creatorn.
- Dateien liegen im privaten Bucket. Abruf-Links sind signiert und gelten höchstens 5 Minuten; Video läuft mit signierten Abspiel-Tokens.
- Kartendaten gehen direkt an Stripe und nie über eigene Server.
- Uploads: Typ- und Grössenprüfung, Virenprüfung, Entfernen von Standortdaten aus Bildern.
- Anfragebegrenzung je Konto und IP, Bot-Schutz bei Registrierung und Checkout, Web-Firewall.
- Zugangsdaten liegen in Railway-Variablen, getrennt je Umgebung.
- Postgres: tägliche Sicherung plus Wiederherstellung auf einen Zeitpunkt; eine Probe-Wiederherstellung pro Quartal.
- Der Bucket kennt keine Versionierung. Gelöschte Dateien wandern deshalb für 30 Tage in einen Papierkorb-Pfad.

### Datenschutz

- Massgebend sind das Schweizer Datenschutzgesetz und die DSGVO für Fans in der EU.
- Betrieb in einer EU-Region von Railway. Die Region eines Buckets lässt sich nach dem Anlegen nicht ändern.
- Verträge zur Auftragsbearbeitung mit allen Drittanbietern.
- Datenexport und Löschung auf Antrag innert 30 Tagen, im Konto selbst auslösbar.
- Messung des Nutzerverhaltens nur mit Einwilligung. Aufrufzahlen (V-8, W-3) entstehen als Tageswerte ohne Personenbezug; die Herkunft eines Kaufs steht nur an der Bestellung selbst (AN-15).

### Recht

Diese Punkte sind vor dem Start durch Fachpersonen zu klären; das Dokument ersetzt keine Rechtsberatung.

- [ ] Nutzungsbedingungen für Creator und für Fans, Inhaltsrichtlinie, Impressum, Datenschutzerklärung
- [ ] Widerrufsrecht für digitale Inhalte bei Fans in der EU
- [ ] Pflichten als Hosting-Plattform in der EU (Meldeweg, Begründung von Sperren, Transparenz)
- [ ] Finanzmarktrecht: Bestätigung, dass der Geldfluss über Stripe keine eigene Bewilligung erfordert
- [ ] Meldepflichten der Plattform über Einkünfte der Creator gegenüber Steuerbehörden
- [ ] Jugendschutz und Mindestalter
- [ ] Kennzeichnung von Werbung in gesponserten Beiträgen

### Qualität

| Merkmal | Anforderung |
| --- | --- |
| Ladezeit Creator-Seite | Grösstes Element sichtbar in unter 2,5 Sekunden auf dem Handy |
| Antwortzeit API | 95 % der Lesezugriffe unter 300 ms |
| Verfügbarkeit | 99,9 % im Monat |
| Zugriff nach Kauf | Aktiv innert 5 Sekunden |
| Barrierefreiheit | WCAG 2.2, Stufe AA |
| Browser | Die zwei neuesten Versionen von Safari, Chrome, Firefox, Edge |
| Last | 10'000 Mitglieder je Creator, 1'000 gleichzeitige Zuschauer je Live-Event |
| Tests | Zahlungs- und Zugriffslogik zu mindestens 90 % abgedeckt; Checkout, Kündigung und Zahlungsrettung als Ende-zu-Ende-Tests im Stripe-Testmodus |
| Überwachung | Fehlererfassung, strukturierte Logs, Alarm bei Webhook-Rückstau und steigender Zahlungsfehlerquote |

## 13. Releaseplan und Abnahme

Die Plattform entsteht in vier Stufen. Stufe 1 enthält alles, was ein Creator braucht, um umzuziehen und vom ersten Tag an mehr zu verdienen; jede weitere Stufe beginnt erst, wenn das Tor davor erreicht ist.

*(Im Original steht hier ein Diagramm des Releaseplans. Massgebend ist die Spalte «Stufe» in den Abschnitten 4 bis 8 und die Tabelle «Tore» darunter.)*

Welche Anforderung in welche Stufe gehört, steht in der Spalte «Stufe» der Abschnitte 4 bis 8.

### Tore

| Tor | Kriterium (Vorschlag) |
| --- | --- |
| Vor Stufe 1 | Rechtsform und Steuerrolle sind geklärt |
| Vor der ersten echten Zahlung | Die Seite ist online, und Stripe hat die Plattform freigegeben; bis dahin läuft der Checkout nur im Testmodus |
| Nach Stufe 1 | 10 Creator haben mindestens eine Auszahlung erhalten; alle Abnahmekriterien unten sind erfüllt |
| Nach Stufe 2 | Monatliche Kündigungsrate zahlender Mitglieder unter 6 % über drei Monate |
| Nach Stufe 3 | Die iOS-App ist im App Store freigegeben; Kurse und Live laufen bei mindestens 5 Creatorn |

### Abnahmekriterien Stufe 1

1. Ein neuer Creator veröffentlicht in unter 15 Minuten eine Seite mit einer Stufe und einem Beitrag, einschliesslich Stripe-Anmeldung im Testmodus.
2. Ein Fan schliesst mit Karte und mit TWINT eine Mitgliedschaft ab; der Zugriff ist innert 5 Sekunden aktiv.
3. Ein zweites TWINT-Abo desselben Fans bei einem anderen Creator nutzt die bestehende Ermächtigung; das erste Abo läuft weiter.
4. Ein Beitrag mit Einzelpreis bleibt für Nicht-Käufer gesperrt; die Datei ist ohne gültigen signierten Link nicht abrufbar.
5. Eine fehlgeschlagene Abbuchung löst Wiederholversuche und Nachrichten aus; nach Aktualisierung der Zahlungsart läuft das Abo ohne Unterbruch weiter.
6. Ein Mitglied pausiert für einen Monat, wird in dieser Zeit nicht belastet und ist danach automatisch wieder aktiv.
7. Eine bezahlte Nachricht ohne Antwort innert Frist wird automatisch vollständig erstattet.
8. Das Studio zeigt je Zahlung Brutto, Steuer, Zahlungsgebühr, Plattformgebühr und Netto; die Kontobuch-Einträge jeder Zahlung ergeben null.
9. Eine volle Erstattung entzieht den Zugriff und bucht den Creator-Anteil zurück.
10. Ein doppelt zugestellter Stripe-Webhook erzeugt keine zweite Buchung.
11. Der Patreon-Import übernimmt Stufen und Mitgliederliste; jedes Mitglied erhält eine Einladung mit persönlichem Link.
12. Eine eigene Domain ist nach dem DNS-Eintrag innert 10 Minuten mit gültigem Zertifikat erreichbar.
13. Ein gemeldeter Inhalt erscheint in der Warteschlange; eine Sperre wirkt sofort und steht im Audit-Protokoll.
14. Der Creator exportiert Mitglieder, Inhalte und Umsätze vollständig.
15. Kein Creator sieht Daten eines anderen; automatische Tests belegen das für jede API-Route.
16. Alle Seiten bestehen die automatische Prüfung der Barrierefreiheit ohne kritischen Befund.

## 14. Risiken

Das grösste Risiko zeigt sich erst nach dem Bau: Stripe prüft die Plattform, wenn die Seite online ist. Lehnt Stripe dann ab, steht eine fertige Plattform ohne Zahlungsweg da.

| Risiko | Auswirkung | Gegenmassnahme |
| --- | --- | --- |
| Stripe lehnt nach dem Bau ab oder verlangt Änderungen | Kein Zahlungsweg trotz fertiger Plattform; der Start verzögert sich, Zahlungsteil und Inhaltsregeln müssen angepasst werden | Seite so früh wie möglich online stellen, mit Impressum, Preisen und Inhaltsrichtlinie, und die Anfrage dann sofort einreichen; Zahlungsanbieter hinter eigener Schnittstelle halten (Abschnitt 9); einen Ausweichanbieter schon während des Baus prüfen |
| Umfang zu gross für eine Person | Stufe 1 verzögert sich | Stufen strikt einhalten; Video, Calls und Steuerberechnung als fertige Dienste einkaufen |
| Kaltstart | Keine Creator, kein Umsatz | Patreon-Import, Creator wirbt Creator, öffentliche Seiten für Suchmaschinen; die ersten 20 bis 50 Creator persönlich gewinnen |
| Unzulässige Inhalte | Sperre durch Stripe, Haftung | Prüfung vor erster Auszahlung, automatische Upload-Prüfung, Meldeweg mit Fristen |
| Rückbuchungen und Betrug | Verlust für die Plattform | Verzögerte Transfers für neue Creator, Stripe Radar, Betragsgrenzen |
| Apples Regeln | App abgelehnt oder 30 % Abzug | Web zuerst; iOS-App erst in Stufe 3 und nach Klärung mit Apple |
| Steuerpflicht als Verkäuferin | Nachzahlungen | Stripe Tax ab der ersten Zahlung, Treuhand vor dem Start |
| Patreon zieht bei Funktionen nach | Vorsprung schrumpft | Schwerpunkt auf eigener Marke und Direktkontakt, die Patreons Netzwerk-Kurs widersprechen |
| Videokosten | Marge sinkt | Grenzen je Tarif (Abschnitt 9), Kosten je Creator überwachen |
| Abhängigkeit von Railway | Ausfall trifft alles | Sicherungen ausserhalb von Railway; Speicher bleibt dank S3-Schnittstelle umziehbar |

## 15. Annahmen dieser Fassung

Diese Annahmen füllen Lücken, damit Schema und API vollständig sind. Alexander hat sie am 22. Dezember 2026 bestätigt. AN-15 ist zusätzlich mit dem Datenschutz zu klären.

| Nr. | Annahme |
| --- | --- |
| AN-1 | Die Plattformgebühr rechnet auf dem Betrag ohne Steuer. |
| AN-2 | Angezeigte Preise enthalten die Steuer. |
| AN-3 | Bei voller Erstattung gibt der Creator nur seinen Anteil zurück; die Zahlungsgebühr trägt die Plattform. |
| AN-4 | Während einer Pause ruht der Zugriff; Preis und Stufe bleiben erhalten. |
| AN-5 | Nach 7 Tagen Karenz ruht der Zugriff. Die Wiederholversuche laufen bis 21 Tage nach der ersten fehlgeschlagenen Abbuchung, dann endet das Abo. |
| AN-6 | Creator richten den zweiten Faktor vor der ersten Veröffentlichung oder der Auszahlung ein. Ein Passkey gilt als zweiter Faktor. |
| AN-7 | Das Geburtsdatum ist die dritte Eingabe in Schritt 1. Fans bestätigen nur, dass sie mindestens 16 sind. |
| AN-8 | Ein Gastkauf legt ein Gastkonto an. Bei bekannter E-Mail-Adresse kommt der Zugang nur per E-Mail-Link. |
| AN-9 | Als neu gilt ein Creator in den ersten 90 Tagen nach der ersten Zahlung. |
| AN-10 | Der Anteil für geworbene Creator beträgt 20 % der Plattformgebühr. |
| AN-11 | Die Antwortfrist für bezahlte Nachrichten liegt zwischen 1 und 30 Tagen, Startwert 7. |
| AN-12 | In Stufe 1 gehört zu jedem Konto höchstens eine Creator-Seite. |
| AN-13 | Alle gesperrten Teile eines Beitrags haben denselben Zugang und Preis, auch bei mehreren Paywall-Marken. |
| AN-14 | Verkaufte Beiträge und Produkte lassen sich nur archivieren. |
| AN-15 | Tageswerte ohne Personenbezug brauchen keine Einwilligung. Das ist mit dem Datenschutz zu klären. |

## Quellen

- [Patreon: Creator fees overview](https://support.patreon.com/hc/articles/11111747095181)
- [Stripe: TWINT payments](https://docs.stripe.com/payments/twint)
- [Stripe: Prohibited and Restricted Businesses List, FAQs](https://support.stripe.com/questions/prohibited-and-restricted-businesses-list-faqs)
- [Stripe: Customers](https://docs.stripe.com/billing/customer)
- [Stripe: Separate charges and transfers](https://docs.stripe.com/connect/separate-charges-and-transfers)
- [Railway: Storage Buckets](https://docs.railway.com/storage-buckets)
- [Apple: App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
