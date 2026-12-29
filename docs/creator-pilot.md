# Die ersten zehn Creator persönlich begleiten

Eine Person aus dem Team begleitet jeden Creator vom ersten Entwurf bis zur ersten Gutschrift auf dem Bankkonto. Der Creator entscheidet, was er anbietet, wann er veröffentlicht und mit wem er seine Seite teilt. Die Begleitung soll zeigen, was ohne Hilfe gelingt und wo Ovateo nachbessern muss.

## Vor dem ersten Gespräch

- **Betrieb klären.** In einer isolierten Umgebung die API mit `CREATOR_PILOT_MODE=practice` starten und den Ablauf mit Testkonten proben, einschliesslich Abbruch, fehlendem Zugriff und Erstattung. Erst für die Aufnahme echter Personen `CREATOR_PILOT_MODE=real` in der vorgesehenen API-Umgebung aktivieren. Ohne Aktivierung bleibt die Anmeldung ausgeblendet.
- **Echte Zahlungen separat freigeben.** Die Aufnahme echter Creator lässt die bestehende Zahlungssperre unverändert. Vor dem ersten Echtgeldverkauf [Zahlungsbetrieb](zahlungsbetrieb.md) und [Freigabe vor der ersten echten Zahlung](spec/PRD-v2.md#tore) prüfen. Solange die Freigabe fehlt, nur Einrichtung und Vorschau begleiten. Testkonten, interne Käufe und simulierte Auszahlungen zählen nie zum Live-Ergebnis.
- **Zehn Personen finden.** Über einen öffentlichen Aufruf zur freiwilligen Anmeldung unter `/studio/pilot` einladen. Die Warteliste einer Aktion gilt für den Start dieses Angebots. Weder diese Adressen noch Fan-Listen, Analyse-Einwilligungen oder bestehende Supportfälle für die Anwerbung nutzen.
- **Ein Angebot pro Person wählen.** Möglichst neue Creator mit einer konkreten Idee und einem eigenen Weg zu ihren Fans auswählen. Verschiedene Einstiege abdecken, etwa einen Download, eine Mitgliedschaft oder einen einzelnen bezahlten Beitrag. Bei zehn belegten Plätzen weitere Interessierte vorerst informieren, ohne zusätzliche Profile auf Vorrat anzulegen.
- **Verantwortung vereinbaren.** Eine feste Ansprechperson, einen gewünschten Kontaktweg und einen ersten Termin festlegen. Die Vorlagen unten vor dem Versenden anpassen. Der Pilot läuft in persönlichen Gesprächen. Ein im Admin gesetzter Termin verschickt keine Nachricht.

### Einladung zum Mitmachen

> Wir begleiten zehn Creator persönlich beim Start mit Ovateo. Hast du ein Angebot, das du deinen Fans zeigen möchtest? Für den ersten Termin planen wir 25 Minuten. Danach melden wir uns zu vereinbarten Zeitpunkten, bis die erste Auszahlung angekommen ist oder du aufhören möchtest. Wenn du eine eigene Seite bei Ovateo hast, kannst du dich unter [Link zu /studio/pilot] freiwillig melden. Falls du schon beim Anlegen der Seite Unterstützung möchtest, schreib mir vorab an [Kontaktweg].

### Vom Interesse zur Aufnahme

1. Unter `/admin/pilot` die Betriebsart und die Liste der Freiwilligen prüfen. Nur die Person, der die Seite gehört, kann sich im Studio anmelden. Eine Bewerbung belegt noch keinen Platz.
2. Vor der persönlichen Antwort prüfen, ob die Anmeldung noch besteht. Die Kontaktfreigabe gilt für die Rückmeldung an die E-Mail-Adresse des Kontos. Den gewünschten Termin und das konkrete Angebot klären.
3. Erst mit ausdrücklicher Zusage zur Begleitung und nach Prüfung des Creator-Profils aufnehmen. Bei einer direkt vereinbarten Teilnahme die bestätigte Seitenadresse unter `/admin/creator` suchen, mit dem Creator abgleichen und in der Detailansicht die Aufnahme bestätigen. In der Pilotübersicht den nächsten Kontakt festhalten.

> Hoi [Name], danke für dein Interesse am Pilot. Ich bin [Name] und begleite dich persönlich. Was möchtest du als Erstes anbieten? Passt dir [Termin] für ein kurzes Gespräch?
>
> Unser Admin-Team schaut für diesen Pilot nach, wann dein Konto und deine Seite angelegt wurden, wann du veröffentlicht hast und wann der erste Verkauf bestätigt wurde. Wir halten kurze Gesprächsnotizen, Hindernisse, Folgetermine und den von dir bestätigten Tag der ersten Gutschrift fest. Damit verbessern wir den Einstieg bei Ovateo. Die Teilnahme ist freiwillig. Du kannst deine Anmeldung auch nach der Aufnahme unter [Link zu /studio/pilot] zurückziehen. Möchtest du teilnehmen und darf ich dich über [Kanal] zu den vereinbarten Terminen kontaktieren?

Die Einwilligung zur Begleitung umfasst weder ein öffentliches Zitat noch eine Aufzeichnung. Ist die Gruppe voll, genügt eine kurze Antwort auf die Anfrage.

> Hoi [Name], danke für dein Interesse. Die zehn Plätze sind im Moment vergeben. Wenn du beim Start an einer bestimmten Stelle festhängst, findest du unter [Link zur Hilfe] Anleitungen und unseren Kontakt.

## Das erste Gespräch in 25 Minuten

| Zeit | Gemeinsam tun | Beobachten |
| --- | --- | --- |
| 0–3 Min. | «Was soll ein Fan bei dir kaufen können? Was bekommt er dafür?» Eine Leistung und einen Preis festhalten. | Besteht bereits ein Mitgliedskonto? Ist das Material bereit? |
| 3–18 Min. | Den Creator selbst über `/registrieren` oder mit seinem bestehenden Konto über `/start` gehen lassen. Den Entwurf unter `/seite` öffnen und die Veröffentlichung versuchen. | Erst zuhören. «Was erwartest du hier?» Bei Bedarf einen Hinweis geben und den betroffenen Schritt notieren. |
| 18–23 Min. | In `/studio` unter «Dein erster Verkauf» das Angebot und die Auszahlung prüfen. Mit «Fansicht prüfen» Leistung, Preis und Zugang ansehen. | Ist das Angebot für einen ausgeloggten Fan sichtbar und nach der Zahlungsfreigabe kaufbar? Was fehlt noch? |
| 23–25 Min. | Den nächsten Schritt und einen Termin vereinbaren. Der Creator kann mit «Seitenlink teilen» selbst seinen Kanal wählen. | Wer macht was bis wann? Bei einer offenen Prüfung den nächsten Blick auf den Status vereinbaren. |

Den Bildschirm vor Passwörtern, Sicherheitscodes, Ausweisen und Bankangaben ausblenden. Die Person gibt diese Angaben selbst im vorgesehenen Formular ein. Für die Begleitung reichen Produktbeobachtungen. Keine Kontodaten, Fan-Namen, Kontaktdaten, Belege oder Gesprächsprotokolle in den Notizen ablegen.

## Persönlich nachfassen

Jeweils nur den passenden Anlass nutzen. Bei einem früheren Erfolg gleich zum nächsten offenen Schritt wechseln. Zu Beginn jedes Arbeitstags die fälligen Kontakte in `/admin/pilot` durchgehen. Nach jedem Gespräch ein konkretes Hindernis, die vereinbarte Handlung und den nächsten Kontakt festhalten.

| Anlass | Persönliche Nachricht |
| --- | --- |
| Nach dem Start | «Hoi [Name], du hast heute [Schritt] geschafft. Du kümmerst dich um [Aufgabe], ich prüfe [offene Frage]. Passt [Termin] für einen kurzen Austausch?» |
| Nach zwei Tagen, falls noch offen | «Wo bist du nach [letzter Schritt] stehen geblieben? Wenn du magst, schauen wir uns genau diese Stelle gemeinsam an.» |
| Tag 7 ohne Verkauf | «Wo hast du [Angebot] geteilt? Was wollten deine Fans noch wissen? Lass uns zusammen prüfen, ob Preis und Leistung vor dem Kauf klar sind.» |
| Nach dem ersten Verkauf | «Dein erster Verkauf ist bestätigt. Findest du ihn unter Einnahmen? Hat dein Fan den Zugang wie erwartet erhalten? Bitte schick mir keine Kundendaten.» |
| Wenn eine Auszahlung erwartet wird | «Ist die erste Gutschrift von Ovateo auf deinem Bankkonto angekommen? Falls ja, an welchem Tag? Das Datum genügt. Falls sie noch fehlt, vereinbaren wir einen neuen Termin.» |
| Tag 30 oder zum Abschluss | «Was konntest du allein erledigen? Wo hättest du fast aufgehört? Welche eine Änderung hätte dir am meisten geholfen? Möchtest du weitere Unterstützung?» |
| Bei einem gewünschten Ausstieg im Gespräch | «Danke, dass du mir Bescheid gibst. Ich stoppe die weiteren Termine. Wenn du magst, kannst du mir sagen, woran es lag. Du musst nichts begründen. Du kannst deine Pilotdaten auch unter [Link zu /studio/pilot] entfernen lassen.» |

**Beispiel für eine knappe Notiz**

«Preis in der Fansicht fehlt. Auszahlung wird geprüft. Creator prüft den Status am Freitag. Ich melde mich am Montag.» Das vereinbarte Datum im Termin erfassen. Erfolgt keine Antwort, einmal zum vereinbarten Zeitpunkt nachfragen und danach pausieren. Keine Gründe vermuten.

## Hindernisse gemeinsam lösen

| Beobachtung | Nächster Schritt |
| --- | --- |
| Veröffentlichung gesperrt | Die offenen Aufgaben auf `/seite` prüfen. Je nach Einrichtung fehlen etwa der zweite Faktor unter `/konto/sicherheit`, die Zustimmung der gesetzlichen Vertretung, ein erster Beitrag oder fertige Stufen. Hilfe unter `/hilfe/artikel/seite-veroeffentlichen`. |
| Seite online, Preis fehlt | Unter `/studio/angebote` die Veröffentlichung des Angebots prüfen. Die Seite kann online sein, während bezahlte Angebote noch auf die Bestätigung der Auszahlung warten. Unter `/seite` offene Angaben prüfen. Hilfe unter `/hilfe/artikel/auszahlung`. |
| Angebot sichtbar, kein Kauf | Gemeinsam den geteilten Link ohne Anmeldung öffnen. In `/studio/auswertungen` prüfen, ob Besucher ankommen. Bei wenigen Besuchen den Kanal besprechen, sonst die häufigste Frage der Fans direkt beim Angebot beantworten. Eine Änderung auf einmal ausprobieren. |
| Zahlung gemeldet, Zugang fehlt | Keinen zweiten Kauf veranlassen. Unter `/admin/zahlungen` den Status prüfen, unter `/admin/server` nach offenen Ereignissen sehen. Dem Fan `/hilfe/artikel/kauf-finden` nennen. Abweichungen nach dem [Zahlungsleitfaden](zahlungsbetrieb.md#offene-vorgänge) untersuchen lassen. |
| Einnahmen sichtbar, Gutschrift fehlt | Unter `/studio/einnahmen` den Stand ansehen. Admin prüft Seitenfreigabe, offene Angaben und mögliche Sperren. Eine Überweisung an das verbundene Konto belegt noch keinen Bankeingang. Nur den vom Creator bestätigten Tag eintragen, bei Unsicherheit offen lassen. |

Bei einem unberechtigten Zugriff, einer doppelten Belastung oder einer fehlerhaften Auszahlung den betroffenen Ablauf stoppen und die zuständige Person für den Betrieb einschalten. Den Creator zum vereinbarten Zeitpunkt auch dann informieren, wenn die Klärung noch läuft.

## Was die Übersicht misst

- Für die Inbetriebnahme die Datenbank sichern, die Migration `20261229223000_creator_pilot` mit `pnpm db:migrate` einspielen und den Prisma-Client mit `pnpm db:generate` aktualisieren. API, Worker und Web gemeinsam ausliefern. Die Migration enthält keine Teilnehmer. Die Admin-Ansicht benötigt einen bestätigten zweiten Faktor. Im Übungsbetrieb sind nur reservierte Testadressen wie `@example.com` oder `.test` zugelassen. Konten der Plattform und die bekannten Demoseiten sind ausgeschlossen.
- Die Messung beginnt bei der Registrierung des Kontos. Der erste Besuch ist der früheste verfügbare Tag mit externen Besuchen in der vorhandenen Statistik. Es werden keine neuen Besucherprofile angelegt. Ein fehlender Wert belegt nicht, dass niemand zu Besuch war.
- Für den ersten Verkauf zählt die früheste bestätigte positive Zahlung eines Fans, solange sie erfolgreich oder teilweise erstattet ist. Eine volle Erstattung kann diesen Zeitpunkt zu einer späteren Zahlung verschieben. Nur mit explizitem Live-Nachweis des Zahlungsdienstes zählt sie für die echte Gruppe. Alte Buchungen ohne Modus bleiben dort ausgeschlossen.
- Die Zeit bis zur Freischaltung läuft vom gespeicherten Zahlungszeitpunkt bis zum ersten nutzbaren, eindeutig zugehörigen Zugriffsrecht. Der Zahlungszeitpunkt stammt vom Anlegen der später erfolgreichen Belastung. Bei verzögerten Zahlarten kann die Bankbestätigung später kommen. Die Messung ist dann nur ein Anhaltspunkt. Bei fehlender Zuordnung, etwa bei Waren, bleibt das Feld leer.
- Die Auszahlungsprognose kommt aus den beim Aufruf der Auszahlungen synchronisierten Bankbewegungen. Weder ein Transfer noch das von Stripe erwartete Datum beweisen, dass das Geld auf dem Konto ist. Erst nach persönlicher Bestätigung unter «Gespräch erfassen» den Eingangstag eintragen. Nie Kontoauszüge oder Bankdaten anfordern.
- Beim Beenden friert der letzte Stand ein, der Platz bleibt belegt. Bei Widerruf entfernt das System die Anmeldung, Gesprächsnotizen und gespeicherten Messwerte des Piloten. Das gilt auch beim Löschen des Kontos. Im unveränderbaren Admin-Protokoll bleiben die Aktion und die interne Vorgangskennung ohne Gesprächsinhalt. Die ursprünglichen Kauf- und Kontodaten werden durch den Widerruf nicht verändert. Nach Abschluss der Auswertung die nicht mehr benötigten Pilotdaten löschen.

## Auswerten und abschliessen

- **Wöchentlich und nach 30 Tagen** in `/admin/pilot` die Zahl der aufgenommenen Personen, Veröffentlichungen, ersten Verkäufe und bestätigten Gutschriften prüfen. Die Zeit läuft ab Registrierung. Bei älteren Mitgliedskonten zusätzlich den Beginn des Creator-Profils betrachten. Der Aufnahmetag und der erste Gesprächstermin setzen die Uhr nicht zurück.
- **Erste Verkäufe nach 7 und 30 Tagen** jeweils als Anzahl mit Erfolg von allen bereits so lange beobachtbaren Konten nennen. Noch laufende Zeitfenster separat ausweisen. Bei einem leeren Nenner «noch nicht auswertbar» schreiben. Fehlende Ereignisse bleiben offen. Der Eingang der Auszahlung ist nur auf den Kalendertag genau bekannt. Zeitbezug ist Zürich.
- **Produktziele separat prüfen.** Die [Zielwerte](spec/PRD-v2.md#ziele-und-messgrössen) sehen unter 15 Minuten bis zur Veröffentlichung vor. Für die [Abnahme](spec/PRD-v2.md#abnahmekriterien-stufe-1) zusätzlich eine Stufe, einen Beitrag und die Stripe-Anmeldung im Testmodus prüfen. Den Zugang innert fünf Sekunden ab bestätigter Zahlung separat testen. Aus einer Kaufbestätigung allein lässt sich diese Dauer nicht ablesen.
- **Offene Fälle weiter begleiten.** Tag 30 ist ein Zwischenstand. Bei einem Abbruch nur den mitgeteilten Grund festhalten. Bei Widerruf die Kontaktplanung beenden und die Pilotdaten über die Löschfunktion entfernen. Keine Kopien in einem zweiten Verteiler oder im Projekt ablegen.
- **Nächste Verbesserung auswählen.** Im Team die schwierigste Stelle, die Zahl der Betroffenen und eine konkrete Änderung besprechen. Festlegen, wer sie bis wann umsetzt und woran sich beim nächsten Durchlauf eine Verbesserung erkennen lässt. Zehn Aufnahmen und zehn bestätigte erste Gutschriften getrennt berichten.

### Vorlage für die interne Wochenbesprechung

> Stand [Datum], [Testbetrieb oder Livebetrieb]. Von [Anzahl] begleiteten Personen haben [Anzahl] veröffentlicht, davon [Anzahl] ohne Hilfe. Nach sieben Tagen hatten [Anzahl] von [auswertbar] einen ersten Verkauf, nach 30 Tagen [Anzahl] von [auswertbar]. [Anzahl] haben ihre erste Gutschrift bestätigt. Noch offen sind [Anzahl] Fälle. [Anzahl] Personen haben die Begleitung beendet. Die grösste Hürde war [Beobachtung]. [Verantwortliche Person] prüft bis [Termin] die Änderung [Massnahme] anhand von [Messgrösse].
