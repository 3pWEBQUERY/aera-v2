import { legalTexts } from './types';

export const legalDe = legalTexts(({ operator, imprint, contact }) => ({
  contents: 'Inhaltsverzeichnis',
  updated: 'Stand vom',
  others: 'Weitere Texte',
  names: {
    impressum: 'Impressum',
    datenschutz: 'Datenschutz',
    inhaltsrichtlinie: 'Inhaltsrichtlinie',
    nutzungsbedingungen: 'Nutzungsbedingungen',
  },
  pages: {
    impressum: {
      title: 'Impressum',
      lead: 'Anbieter und Kontakt für die Plattform Ovateo, die Creator-Seiten und den Verkauf über die Ovateo-Kasse.',
      sections: [
        {
          title: 'Anbieter und Vertragspartner',
          body: [...imprint, contact],
        },
        {
          title: 'Bestellungen und Kundendienst',
          body: [
            `Bei Käufen über die Ovateo-Kasse schliesst du den Vertrag mit dem oben genannten Anbieter. Bei Fragen zu einer Abbuchung, zur Lieferung oder zum Zugang erreichst du uns unter ${contact}. Gib nach Möglichkeit die Bestell- oder Belegnummer an. Sende uns keine vollständigen Zahlungsdaten.`,
            'Deine Belege findest du unter [Käufe](/kaeufe), Versand und Rückgaben unter [Bestellungen](/bestellungen). Geschäfte auf verlinkten externen Websites schliesst du mit dem dort angegebenen Anbieter ab.',
          ],
        },
        {
          title: 'Inhalte und Rechte',
          body: [
            'Wir verantworten die eigenen Informationen von Ovateo. Creator gestalten ihre Seiten, beschreiben ihre Angebote und veröffentlichen Inhalte in eigener Verantwortung. Die Rechte an Texten, Bildern, Tonaufnahmen, Videos, Software und Marken verbleiben bei den jeweiligen Berechtigten.',
            'Die Startseite verwendet auch KI-generierte Bilder, Filme und fiktive Profile. Eine bestimmte Reichweite oder ein Einkommen sind damit nicht zugesichert.',
            'Verletzungen von Urheberrechten, Persönlichkeitsrechten oder unserer [Inhaltsrichtlinie](/inhaltsrichtlinie) kannst du auch ohne Konto über das [Meldeformular](/melden) melden.',
          ],
        },
        {
          title: 'Datenschutz und rechtliche Anfragen',
          body: [
            `Für Auskunftsbegehren, Einsprachen und andere rechtliche Anliegen erreichst du uns per Post an der oben genannten Adresse oder per E-Mail an ${contact}. Wie wir Personendaten bearbeiten, steht in der [Datenschutzerklärung](/datenschutz).`,
          ],
        },
      ],
    },
    datenschutz: {
      title: 'Datenschutzerklärung',
      lead: 'Hier erfährst du, welche Personendaten Ovateo beim Besuch, beim Kauf und beim Betrieb einer Creator-Seite bearbeitet und wie du über deine Daten bestimmst.',
      sections: [
        {
          title: 'Verantwortlicher und Geltungsbereich',
          body: [
            `Verantwortlich für die Datenbearbeitung durch Ovateo ist ${operator}. Du erreichst uns unter ${contact} und per Post an der im [Impressum](/impressum) genannten Adresse.`,
            'Diese Erklärung gilt für die Website, die Web-App, das Hilfecenter, das Studio, die von Ovateo betriebenen Creator- und Link-Seiten sowie die Kasse. Sie gilt auch, wenn du ohne Konto einkaufst, eine Meldung machst oder eine Einladung erhältst.',
            'Es gilt das Schweizer Datenschutzgesetz (DSG). Die Datenschutz-Grundverordnung der EU (DSGVO) beachten wir, soweit die jeweilige Bearbeitung in ihren Anwendungsbereich fällt.',
          ],
        },
        {
          title: 'Besuch, Anmeldung und Kontosicherheit',
          body: [
            'Beim Aufruf übermittelt dein Gerät die IP-Adresse, den Zeitpunkt, die angeforderte Adresse, Browser- und Geräteangaben, die Sprache und gegebenenfalls die verweisende Seite. Wir bearbeiten diese Angaben für die Auslieferung, Fehlerdiagnose, Begrenzung von Anfragen und Abwehr von Angriffen.',
            'Zum Konto gehören E-Mail-Adresse, Anzeigename, Profilbild und Einstellungen. Du meldest dich per E-Mail-Link, Passkey oder über einen angebotenen Anmeldedienst an. Bei Passkeys speichern wir Kennung und öffentlichen Schlüssel. Fingerabdruck oder Gesichtsdaten zur Geräteentsperrung erhält Ovateo nicht.',
            'Zu jeder Sitzung erfassen wir IP-Adresse, Browser und letzte Aktivität. Für die zusätzliche Absicherung verwalten wir den zweiten Faktor und Wiederherstellungscodes. Unter [Geräte](/konto/geraete) kannst du Sitzungen prüfen und beenden. Für Supportfälle können berechtigte Mitarbeitende begründete, protokollierte Lesezugriffe auf Konto- und Bestellangaben für jeweils 30 Minuten öffnen.',
            'Ovateo ist ab 16 Jahren zugänglich. Bei Creatorn benötigen wir das Geburtsdatum. Bei Minderjährigen bearbeiten wir zusätzlich Name und E-Mail-Adresse der gesetzlichen Vertretung, ihre Entscheidung, den Stand der akzeptierten Bedingungen und die Referenz der Identitätsprüfung.',
          ],
        },
        {
          title: 'Käufe, Auszahlungen und Versand',
          body: [
            'Wir erfassen Angebot, Bestellzeitpunkt, Preis, Währung, Rabatte, Guthaben, Steuern, Zahlungsstatus, Belege, Rückerstattungen und Zugriffsrechte. Bei Gastkäufen ordnen wir die Bestellung der angegebenen E-Mail-Adresse zu. Für Geschenke und Einladungen erhalten wir Kontaktdaten auch von der einladenden oder schenkenden Person.',
            'Zahlungsdaten gibst du direkt bei [Stripe](https://stripe.com/privacy) ein. Stripe bearbeitet Zahlungs- und Gerätedaten, prüft Betrugsrisiken und führt Zahlungen und Auszahlungen aus. Wir erhalten Referenzen, Status, Zahlungsart und je nach Verfahren die Kartenmarke oder die letzten vier Stellen. Die vollständige Kartennummer erhalten wir nicht.',
            'Für Auszahlungen und die Zustimmung einer gesetzlichen Vertretung kann Stripe Identitäts- und Ausweisdaten direkt erheben. Stripe bearbeitet Daten für eigene gesetzliche Prüfpflichten auch in eigener Verantwortung. Ovateo erhält den Prüfstatus und die für die Abwicklung erforderlichen Kontoinformationen.',
            'Für Waren, Auftragsarbeiten, Abholungen, Monatspakete und Rückgaben bearbeiten wir Name, E-Mail-Adresse, Lieferanschrift, Varianten, Personalisierungswünsche, Lieferart, Sendungsnummer, Status und Rückgabegrund. Der ausführende Creator erhält die Bestell- und Kontaktdaten und gibt die für die Zustellung nötigen Angaben an das Transportunternehmen weiter.',
          ],
        },
        {
          title: 'Wer deine Inhalte und Aktivitäten sieht',
          body: [
            'Wir speichern die Texte, Bilder, Audio- und Videodateien, die du uns übermittelst, und erstellen die für Vorschau und Wiedergabe benötigten Fassungen. Bei Bildern, die wir für die Anzeige neu erstellen, entfernen wir die Kameradaten einschliesslich der Standortangaben. Nach erfolgreicher Verarbeitung löschen wir das Bildoriginal. Dateien, die du als Download anbietest, können weiterhin eigene Metadaten enthalten.',
            {
              list: [
                'Öffentliche Profile, Beiträge, Vorschaubilder und Links sind weltweit abrufbar und können in Suchmaschinen erscheinen. In Foren, Chats und Kommentaren sehen die jeweils Zugangsberechtigten deinen Namen, dein Bild und deine Beiträge. Das gilt auch für bezahlte Fragen in einer Fragerunde.',
                'Creator sehen, ob du ihrer Seite folgst, welche Stufe du gebucht hast und was du bei ihnen gekauft, kommentiert oder geschrieben hast. Sie können zur Betreuung interne Notizen zu Mitgliedern hinterlegen. In Mitgliederlisten und Exporten ist die E-Mail-Adresse für Mitglieder und für Follower mit E-Mail-Zustimmung sichtbar. Kontaktformulare, Termine und Versandbestellungen geben die zur Bearbeitung angegebenen Daten an die jeweilige Seite weiter.',
                'Berechtigte Teammitglieder handeln im Namen der Seite. Je nach Rolle können sie Beiträge bearbeiten, moderieren, Nachrichten und Anhänge lesen und beantworten oder Zahlungen einsehen. Eine Nachricht an eine Seite kann daher mehrere Personen erreichen. Im Gespräch zeigen wir den Lesestatus.',
                'Bei einem gemeinsamen Bundle erhalten die beteiligten Anbieter der gekauften Produkte Angaben zu deinem Zugang. Wer lediglich am Umsatz beteiligt ist, sieht in der Abrechnung Inhalt und Anteil ohne Käuferidentität.',
                'Im Livestream können Anzeigename, Kauf, Mitgliedschaft, Trinkgeld und Betrag in Einblendungen oder Ranglisten erscheinen. Eine Nachricht zum Trinkgeld kann vorab moderiert, veröffentlicht und vorgelesen werden.',
              ],
            },
            'Wer als Creator Daten für eigene Zwecke weiterverwendet, etwa nach einem Export oder für die eigene Kundenbetreuung, ist für diese Bearbeitung selbst verantwortlich. Du kannst dich für Anliegen zur Plattform jederzeit an uns wenden.',
          ],
        },
        {
          title: 'Lernen, Downloads, Termine und Video',
          body: [
            'Wir speichern Leselisten, Sammlungen, Wiedergabepositionen, Kursfortschritt, Quizresultate, Abstimmungen und Reaktionen. So kannst du fortfahren, wo du aufgehört hast. Wiedergabezeiten dienen auch der Abrechnung von Nutzungslimits.',
            'Geschützte Downloads können deinen Namen und einen individuellen Code tragen. Der Creator kann die Kopie damit einem Download zuordnen. Bei persönlichen Podcast-Links erfassen wir den letzten Abruf und zählen für einen Tag die verschiedenen Netzanschlüsse, um geteilte Zugänge zu erkennen.',
            'Bei Buchungen speichern wir Termin, Zeitzone, Thema, Platz, Änderungen und Anwesenheitszeiten für die Durchführung und Abrechnung. Beim Kalenderabgleich verwenden wir den privaten Kalenderlink und übernehmen die belegten Zeiten. Wer deinen persönlichen Kalenderlink kennt, kann die darüber freigegebenen Termine lesen.',
            'Bei Einzel- und Gruppenanrufen sehen die Teilnehmenden deinen Namen sowie die von dir freigegebenen Bilder, Töne und Bildschirminhalte. Die Übertragung erfolgt verschlüsselt direkt zwischen den Geräten oder über einen Vermittlungsserver. Bei direkter Verbindung können andere Teilnehmende deine IP-Adresse erfahren. Ovateo zeichnet die Gespräche nicht auf.',
          ],
        },
        {
          title: 'Benachrichtigungen, Empfehlungen und Auswertungen',
          body: [
            'Ein Kauf, eine Mitgliedschaft oder die erste Nachricht kann dazu führen, dass du der Seite folgst. Eine Bestellung allein erteilt keine Zustimmung zum Versand neuer Beiträge per E-Mail. Kontosicherheit, Belege, Buchungen und Änderungen an laufenden Verträgen können erforderliche Mitteilungen auslösen.',
            'Für freiwillige Mitteilungen, neue Beiträge, Live-Hinweise, Wartelisten, Angebote und Erinnerungen berücksichtigen wir deine Auswahl und die jeweilige Beziehung zur Seite. Du kannst sie unter [Benachrichtigungen](/konto/benachrichtigungen), über den Abmeldelink oder in den Geräteeinstellungen ändern. Notwendige Vertrags- und Sicherheitsnachrichten bleiben davon unberührt.',
            'Creator können nach Stufe, Dauer, Käufen oder Kündigung Empfänger auswählen und Nachrichten, Rabatte oder Treuevorteile automatisch auslösen. Wir vergleichen die Besuchstage der letzten vier Wochen mit den vier Wochen davor. Warst du zuvor an mindestens drei Tagen aktiv und kommst höchstens noch halb so oft, erhält der Creator einen Hinweis auf die gesunkene Aktivität. Die einzelnen Besuchstage zeigt dieser Hinweis nicht.',
            'Wir zählen Aufrufe und Klicks pro Tag. Kurzlinks, Kampagnenparameter und Empfehlungscodes in der Adresse erlauben es uns, Käufe einer Quelle zuzuordnen, Erfolge auszuwerten und Prämien gutzuschreiben. Die einzelnen Schritte beim Einrichten einer Creator-Seite messen wir nur nach Zustimmung. Beim Widerruf löschen wir die zugeordneten Messereignisse.',
            'Für einen Wechsel von Patreon können Creator Mitgliederlisten mit E-Mail-Adressen und Stufen importieren. Wir lesen die für die Einladung und den Rabatt benötigten Angaben ein und löschen die hochgeladene Datei. Der Abmeldelink in der Einladung verhindert erneute Einladungen zu diesem Wechsel.',
          ],
        },
        {
          title: 'Zwecke und rechtliche Grundlagen',
          body: [
            'Wir bearbeiten Personendaten nach den Grundsätzen des DSG. Soweit eine Rechtfertigung erforderlich ist, kommen insbesondere deine Einwilligung, ein überwiegendes privates oder öffentliches Interesse oder eine gesetzliche Grundlage in Betracht. Soweit die DSGVO anwendbar ist, gilt folgende Zuordnung.',
            {
              table: [
                ['Zweck', 'Grundlage nach Art. 6 Abs. 1 DSGVO'],
                [
                  'Konto, Bestellungen, Kommunikation, Bereitstellung, Versand und Auszahlung',
                  'Vertragsanbahnung und Vertragserfüllung (Bst. b)',
                ],
                [
                  'Buchführung, Steuern und gesetzliche Auskunftspflichten',
                  'Erfüllung einschlägiger Rechtspflichten (Bst. c)',
                ],
                [
                  'Freiwillige Messung, optionale Mitteilungen und zustimmungspflichtige Dienste',
                  'Einwilligung (Bst. a)',
                ],
                [
                  'Sicherer Betrieb, Betrugsabwehr, Moderation, Reichweitenmessung und Rechtsdurchsetzung',
                  'Berechtigte Interessen von Ovateo und Dritten nach Interessenabwägung (Bst. f)',
                ],
              ],
            },
            'Ohne die für eine Funktion erforderlichen Angaben können wir diese Leistung nicht erbringen. Das betrifft etwa die Lieferung ohne Lieferadresse. Die Entscheidung gegen die freiwillige Messung hat keinen Einfluss auf deinen Zugang.',
          ],
        },
        {
          title: 'Hosting, Zustellung und weitere Dienstleister',
          body: [
            'Die [netcup GmbH](https://www.netcup.com/de/kontakt/datenschutzerklaerung) stellt die Server in Deutschland bereit. Dort liegen die Anwendung, die Datenbank, hochgeladene Dateien und Sicherungskopien. Wir betreiben und betreuen Ovateo von der Schweiz aus.',
            'Ab Aktivierung des Schutzdienstes leitet [Cloudflare](https://www.cloudflare.com/privacypolicy/) Anfragen über sein Netzwerk, wehrt Angriffe ab und kann Inhalte zwischenspeichern. Dabei fallen IP-Adresse, aufgerufene Adresse, Verbindungs- und Browserdaten sowie Sicherheitsprotokolle an. Je nach Schutzfunktion können technisch erforderliche Cookies gesetzt werden.',
            'Für E-Mails erhält [Resend](https://resend.com/legal/privacy-policy) die Empfängeradresse, Betreff und Inhalt. Rückläufer und Beschwerden helfen uns, unzustellbare oder unerwünschte Sendungen zu stoppen. Für Push-Mitteilungen verwenden wir Geräteabonnements und die Zustelldienste von Apple, Google, Mozilla oder Microsoft. Der Mitteilungsinhalt wird für dein Gerät verschlüsselt.',
            'Wenn ein Creator die optionale Highlight-Suche für ein Video startet, wandelt unser Server den Ton in Text um. [OpenAI](https://developers.openai.com/api/docs/guides/your-data) erhält zur Auswahl von Ausschnitten den Text mit Zeitangaben. Dieser kann Namen und andere gesprochene Personendaten enthalten. Wir übermitteln dafür weder das Video noch die Tonspur.',
            'Wenn du Astra aktivierst, erhält OpenAI deine Anfrage, bis zu acht vorherige Gesprächsschritte und passende Inhalte deiner Creator-Seite. Für Spracheingabe und Vorlesen kann der Browser eigene Dienste nutzen. Ovateo speichert die letzten 100 Aufträge mit Antworten und Bearbeitungsstand als Text, keine Tonaufnahmen. Du kannst den Verlauf in den Einstellungen von Astra löschen.',
            'Wir verkaufen keine Personendaten. Wir geben erforderliche Angaben an Behörden und Gerichte weiter, wenn eine gesetzliche Pflicht besteht oder dies zum Schutz Betroffener oder zur Wahrung von Rechten zulässig und erforderlich ist.',
          ],
        },
        {
          title: 'Anmelden mit Apple oder Google',
          body: [
            'Entscheidest du dich für [Apple](https://www.apple.com/legal/privacy/) oder [Google](https://policies.google.com/privacy), erfährt der Dienst von der Anmeldung bei Ovateo und erhält Verbindungsdaten wie deine IP-Adresse. Wir erhalten die Kontokennung, die E-Mail-Adresse und ihren Bestätigungsstatus. Bei Google kann die Organisationsdomain hinzukommen, bei Apple eine Weiterleitungsadresse.',
            'Wir speichern die Zuordnung, den Zeitpunkt der Verknüpfung und bei Apple ein verschlüsseltes Token zum Widerruf. Von Google behalten wir kein Anmeldetoken. Wir erhalten weder das Passwort noch Zugriff auf Kontakte oder Dateien. Ist die Zuordnung einer Adresse unsicher, bestätigen wir sie über einen E-Mail-Link.',
            'Wir verwenden diese Daten für Konto, Anmeldung und die damit verbundenen Nachrichten. Die E-Mail-Adresse geben wir nur im oben erläuterten Umfang weiter. Wir verwenden Anmeldedaten weder für personalisierte Werbung noch zum Training von KI-Modellen.',
            'Du kannst den Zugang bei [Google](https://myaccount.google.com/connections) oder [Apple](https://support.apple.com/102571) entziehen. Das löscht dein Ovateo-Konto nicht. Meldet Apple den Entzug, löschen wir die Verknüpfung und beenden deine Sitzungen. Stelle vorab sicher, dass du unter der hinterlegten E-Mail-Adresse erreichbar bleibst.',
          ],
        },
        {
          title: 'Soziale Profile, Kanäle und externe Player',
          body: [
            'Beim freiwilligen Profilimport von Instagram, Facebook, TikTok oder X fragen wir die freigegebenen Profilangaben für deinen Link ab. Wir verwenden das Zugriffstoken nur für die Abfrage, halten den Vorschlag bis zu zehn Minuten vor und veröffentlichen ihn erst, wenn du ihn speicherst. Die Berechtigung verwaltest du beim jeweiligen Dienst.',
            'Bei verbundenen Kanälen von Twitch, YouTube und Kick speichern wir Kanalkennung, Namen, Adresse, Berechtigungen und verschlüsselte Zugangstoken. Wir rufen Live-Status, Titel und Beginn ab. Bei Twitch und Kick können wir zusätzlich Namen und Ereignisse wie neue Abos, Follows, Bits oder Kicks für Stream-Einblendungen erhalten. Bei aktivierten Chatbefehlen prüfen wir eingehende Nachrichten auf den Befehl, ohne den Chatverlauf zu speichern.',
            'Ovateo verwendet die YouTube-API-Dienste für Kanalzuordnung und Live-Status. Es gelten der [Datenschutz bei Google](https://policies.google.com/privacy) und die [Richtlinie zu Nutzerdaten der Google-API-Dienste](https://developers.google.com/terms/api-services-user-data-policy) einschliesslich der Anforderungen an die eingeschränkte Nutzung. Wir verwenden diese Daten weder für Werbung noch für KI-Training. Beim Trennen im [Studio](/studio/kanaele) oder bei Löschung des Kontos entfernen wir Kanalverknüpfung und Zugangsdaten.',
            'Für [Discord](https://discord.com/privacy) speichern wir Server, Rollenzuordnung, Discord-Kennung, Namen und Beitritte. Das Zugriffstoken für den Beitritt geben wir danach zurück. An der Rolle können andere Mitglieder deine Stufe erkennen. Beim Trennen unter [Mitgliedschaften](/mitgliedschaften) entfernen wir die zugewiesenen Rollen und die Verknüpfung.',
            'Eingebettete Player von YouTube, Vimeo, Spotify, Apple, SoundCloud, TikTok, Twitch oder Kick laden nach deiner Aktivierung. Der jeweilige Anbieter erhält dabei insbesondere deine IP-Adresse und Browserangaben, kann Cookies setzen und die Nutzung einem dort angemeldeten Konto zuordnen. Wie diese Dienste die Daten für eigene Zwecke bearbeiten, erklären sie in ihren Datenschutzhinweisen.',
          ],
        },
        {
          title: 'Meldungen und automatische Dateiprüfungen',
          body: [
            'Bei einer [Meldung](/melden) bearbeiten wir den beanstandeten Inhalt, deine Angaben, Kontaktinformationen, Prüfschritte und die Entscheidung. Bei Urheberrechtsmeldungen kommen Rechteinhaber, Beschreibung des Werks und Unterschrift hinzu. Die Moderation prüft Meldungen und Stichproben. Im privaten Postfach sieht sie bei einer Meldung die gemeldete Nachricht samt Anhängen.',
            'Dateien können auf dem eigenen Server mit ClamAV auf Schadsoftware geprüft werden. Ab Aktivierung von [Shield by Project Arachnid](https://projectarachnid.com/en/) übermitteln wir Bilder und Videos zur Erkennung bekannter Missbrauchsdarstellungen an das Canadian Centre for Child Protection in Kanada. Anhänge privater Nachrichten sind von der Übermittlung an Shield ausgenommen.',
            `Meldet eine automatische Prüfung einen Treffer, kann Ovateo die Datei unmittelbar sperren und das Original als Beleg sichern. Du kannst deinen Standpunkt darlegen und unter ${contact} eine Überprüfung durch eine Person verlangen. Das gilt auch für andere automatisierte Einzelentscheidungen, die dich rechtlich oder ähnlich erheblich betreffen.`,
          ],
        },
        {
          title: 'Datenbekanntgabe ins Ausland',
          body: [
            'Wir bearbeiten Personendaten in der Schweiz und auf unseren Servern in Deutschland. Bei Zahlungsabwicklung, E-Mail-Versand, Anmeldung, Push-Diensten, sozialen Netzwerken und KI-Funktionen können insbesondere Empfänger in Irland und den USA beteiligt sein. Cloudflare kann Anfragen auch über internationale Netzwerkknoten leiten. Empfänger für Shield ist das Canadian Centre for Child Protection in Kanada. Öffentlich zugängliche Inhalte können weltweit abgerufen werden.',
            'Massgebend ist, ob der Bundesrat für das Empfängerland und die betreffende Bearbeitung einen angemessenen Schutz festgestellt hat. Bei US-Unternehmen gilt die Anerkennung des Swiss-U.S. Data Privacy Framework nur für [zertifizierte Empfänger](https://www.dataprivacyframework.gov/list) und die von ihrer Zertifizierung erfassten Daten.',
            `Fehlt ein anerkannter Schutz, setzt die Übermittlung geeignete Garantien wie an die Schweiz angepasste Standarddatenschutzklauseln und nötigenfalls zusätzliche Schutzmassnahmen oder eine anwendbare gesetzliche Ausnahme voraus. Auskunft zu Empfängern und Garantien sowie eine Kopie der anwendbaren Garantien erhältst du unter ${contact}. Weitere Informationen bietet der [EDÖB](https://www.edoeb.admin.ch/de/bekanntgabe-von-personendaten-ins-ausland).`,
          ],
        },
        {
          title: 'Cookies und Speicher auf deinem Gerät',
          body: [
            {
              table: [
                ['Cookie oder Speicher', 'Zweck und Dauer'],
                [
                  'session und csrf',
                  'Anmeldung und Schutz vor fremden Anfragen. Cookies bis zu 400 Tage, Sitzung nach 30 Tagen ohne Aktivität abgelaufen.',
                ],
                ['locale und sidebar', 'Sprache und Seitenleiste für je ein Jahr.'],
                [
                  'oauth_state, channel_state, discord_state und profile_state',
                  'Sichere Zuordnung der Anmeldung oder Freigabe für höchstens zehn Minuten.',
                ],
                ['visitor', 'Ordnet die Entscheidung zur Messung vor der Anmeldung für 24 Stunden zu.'],
                ['Sitzungsspeicher', 'Warenkorb und Rückkehr nach der Anmeldung im geöffneten Tab.'],
                [
                  'Lokaler Speicher und Web-App',
                  'Entwürfe, Geräteeinstellungen und Offline-Inhalte der Leseliste bis zur Entfernung oder Löschung der Website-Daten.',
                ],
              ],
            },
            'Stripe kann bei der Zahlung eigene Sicherheitscookies verwenden. Ovateo setzt keine Werbecookies. Du kannst Cookies im Browser ablehnen und gespeicherte Website-Daten löschen. Bei gesperrten notwendigen Cookies funktionieren Anmeldung, Verknüpfungen oder Kasse unter Umständen nicht. Die freiwillige Messung steuerst du separat unter [Datenschutz im Konto](/konto/datenschutz).',
          ],
        },
        {
          title: 'Aufbewahrung, Löschung und Sicherheit',
          body: [
            'Wir begrenzen den Zugriff durch rollenabhängige Berechtigungen, geschützte Verbindungen und zusätzliche Anmeldeprüfungen. Wir bewahren Daten so lange auf, wie es der jeweilige Zweck, offene Ansprüche und gesetzliche Pflichten erfordern.',
            {
              list: [
                'Abgelaufene Anmeldelinks entfernen wir nach einem Tag, beendete Sitzungen nach 30 Tagen. Besuchstage von Mitgliedern löschen wir nach 90 Tagen.',
                'Kontaktanfragen auf Link-Seiten und dort gebuchte vergangene Termine entfernen wir nach einem Jahr. Wartelisteneinträge entfallen in der Regel sieben Tage nach der Benachrichtigung, unbestätigte Einträge nach sieben Tagen und verbliebene Einträge 90 Tage nach Aktionsbeginn.',
                'Meldungen von Twitch und Kick bleiben 14 Tage, daraus erstellte Stream-Einblendungen 30 Tage gespeichert. Kopien mit Wasserzeichen entfernen wir nach einem Tag, die Zuordnung bleibt bis zur Löschung der Datei oder des Kontos erhalten.',
                'Datenexporte stehen sieben Tage bereit. Gelöschte Beiträge, Forenbeiträge und Kommentare werden in der Regel nach rund 30 Tagen bereinigt. Offene Meldungen, bereits verkaufte Inhalte und notwendige Nachweise können eine längere Aufbewahrung erfordern.',
                'Geschäftsbücher und Buchungsbelege bewahren wir gemäss Art. 958f OR zehn Jahre ab Ablauf des betreffenden Geschäftsjahres auf. Sicherheitsprotokolle, Meldungen und Beweise behalten wir, solange sie zur Abklärung, Abwehr oder Durchsetzung von Ansprüchen erforderlich sind.',
              ],
            },
            'Eine selbst beantragte Kontolöschung kannst du bis zur Ausführung zurücknehmen. Wir führen sie frühestens nach 14 Tagen aus. Laufende Ansprüche von Mitgliedern, Auszahlungen oder Rückbuchungen können die Frist verlängern. Wir löschen oder anonymisieren persönliche Angaben, soweit keine weiteren Aufbewahrungsgründe bestehen. In Sicherungskopien können Daten bis zur turnusmässigen Überschreibung enthalten bleiben.',
          ],
        },
        {
          title: 'Deine Rechte und Kontakt',
          body: [
            'Du kannst Auskunft über deine Personendaten und ihre Herkunft verlangen, unrichtige Angaben berichtigen lassen und unter den gesetzlichen Voraussetzungen die Löschung, ein Verbot der Bearbeitung oder Bekanntgabe sowie die Herausgabe oder Übertragung deiner Daten verlangen. Unter [Datenschutz im Konto](/konto/datenschutz) kannst du einen Export anfordern und die Löschung einleiten.',
            'Du kannst eine Einwilligung jederzeit für die Zukunft widerrufen. Soweit die DSGVO gilt, kannst du auch die Einschränkung verlangen, der Bearbeitung aus Gründen deiner besonderen Situation widersprechen und Direktwerbung samt zugehörigem Profiling jederzeit widersprechen.',
            `Richte dein Anliegen an ${contact}. Wir können zur Identifikation erforderliche Nachweise verlangen. Auskunft erteilen wir grundsätzlich kostenlos und innert 30 Tagen. Falls mehr Zeit nötig ist, informieren wir dich über den Grund und die voraussichtliche Dauer.`,
            'Du kannst dich an den [Eidgenössischen Datenschutz- und Öffentlichkeitsbeauftragten (EDÖB)](https://www.edoeb.admin.ch/de/meine-rechte-kennen-und-durchsetzen) oder, soweit die DSGVO gilt, an die zuständige Datenschutzaufsichtsbehörde wenden. Der Rechtsweg steht dir offen.',
          ],
        },
      ],
    },
    inhaltsrichtlinie: {
      title: 'Inhaltsrichtlinie',
      lead: 'Diese Regeln schützen die Menschen, die auf Ovateo veröffentlichen, miteinander sprechen und einkaufen. Sie gelten für öffentliche, geschützte und private Bereiche.',
      sections: [
        {
          title: 'Wo die Regeln gelten',
          body: [
            'Die Richtlinie gilt für Profile, Domains, Links, Beiträge, Kurse, Podcasts, Dateien, Shopangebote, Auftragsarbeiten, Foren, Chats, Nachrichten, Anrufe und Einblendungen in Streams. Sie erfasst auch Vorschauen, Gastbeiträge, bezahlte Inhalte und mit künstlicher Intelligenz erstelltes Material.',
            'Du kannst eigene Werke und rechtmässig lizenzierte Inhalte veröffentlichen. Beachte das Schweizer Recht und die für dein Angebot geltenden Vorschriften. Die folgenden Plattformregeln können darüber hinausgehen.',
          ],
        },
        {
          title: 'Minderjährige und sexuelle Inhalte',
          body: [
            'Das Mindestalter für Konten und Käufe beträgt 16 Jahre. Creator unter 18 benötigen die Zustimmung ihrer gesetzlichen Vertretung. Bezahlte Nachrichten, kostenpflichtige Anhänge, Wunsch-Anfragen, bezahlte Fragerunden, Video-Calls und Gruppen-Sessions dürfen sie nicht anbieten.',
            'Verboten sind jede Sexualisierung oder sexuelle Ausbeutung Minderjähriger, entsprechende Darstellungen auch in gezeichneter oder künstlich erzeugter Form sowie Kontaktanbahnung zu Missbrauchszwecken, Erpressung und das Anfordern intimer Aufnahmen.',
            'Auch bei Erwachsenen sind Nacktheit, Pornografie, sexuell explizite Inhalte, sexuelle Dienstleistungen, Begleitdienste und Partnervermittlung auf Ovateo ausgeschlossen. Das gilt auch für individuelle Wünsche und Angebote über externe Links.',
          ],
        },
        {
          title: 'Persönlichkeit, Urheberrecht und künstliche Intelligenz',
          body: [
            {
              list: [
                'Veröffentliche Aufnahmen, Stimmen, private Nachrichten und persönliche Angaben anderer nur mit der erforderlichen Zustimmung. Zeichne Gespräche und Gruppen-Sessions nur mit Einwilligung aller Beteiligten auf.',
                'Kläre vor der Veröffentlichung die Rechte an Bildern, Musik, Texten, Auftritten, Software, Marken und Lizenzschlüsseln. Die Erlaubnis muss die konkrete Nutzung einschliesslich Bearbeitung, Verkauf und Weitergabe abdecken.',
                'Gib dich nicht als andere Person oder Organisation aus. Kennzeichne realistisch veränderte oder künstlich erzeugte Darstellungen, wenn sie als echt missverstanden werden können. Eine Kennzeichnung ersetzt keine Einwilligung.',
                'Veröffentliche keine gestohlenen Inhalte, vertraulichen Daten, Zugangscodes oder Kopien geschützter Angebote. Entferne keine Wasserzeichen, um Kopien weiterzugeben.',
              ],
            },
          ],
        },
        {
          title: 'Schutz vor Gewalt und Belästigung',
          body: [
            'Untersagt sind Drohungen, Aufrufe zu Gewalt oder Hass, menschenverachtende Darstellungen, gezielte Belästigung, Stalking, Einschüchterung und die Veröffentlichung privater Kontaktdaten gegen den Willen Betroffener. Ebenso untersagt sind die Förderung von Selbstverletzung und konkrete Anleitungen zur Begehung von Straftaten.',
            'Respektiere Kontaktverbote, Blockierungen und die Regeln der jeweiligen Community. Eine Zahlung berechtigt niemanden, Grenzen anderer Personen zu überschreiten.',
          ],
        },
        {
          title: 'Verkauf, Werbung und verbotene Geschäfte',
          body: [
            'Beschreibe Leistung, Preis, Umfang, Lieferzeit, Zugangsdauer, verfügbare Stückzahl und wiederkehrende Kosten wahrheitsgemäss. Kennzeichne bezahlte Werbung, Sponsoring und vergütete Empfehlungen klar. Versprich nur Leistungen, die du tatsächlich erbringen darfst und kannst.',
            {
              list: [
                'Keine Fälschungen, fingierten Bewertungen, irreführenden Rabatte, manipulierten Reichweiten oder vorgetäuschten Verfügbarkeiten.',
                'Kein Glücksspiel, keine Verlosungen oder Wettbewerbe mit Einsatz und Gewinn, keine Schneeballsysteme, Renditegarantien oder Angebote zum schnellen Reichwerden.',
                'Kein Verkauf von Kryptowerten, Spielwährungen, Waffen, Drogen, Tabak oder Arzneimitteln und keine Heilversprechen.',
                'Keine Spendensammlungen, Überweisungsdienste oder Scheinumsätze. Trinkgeld ist eine freiwillige Unterstützung im Zusammenhang mit Creator-Inhalten.',
                'Kein Spam, kein Phishing, keine Schadsoftware, kein Handel mit Konten oder Personendaten und keine Umgehung von Zugriffsschutz, Zahlungsregeln oder Sperren.',
              ],
            },
            'Für Zahlungen gelten zusätzlich die [Einschränkungen von Stripe](https://stripe.com/legal/restricted-businesses). Eine erforderliche Freigabe für eine eingeschränkte Geschäftstätigkeit muss vorliegen, bevor du sie anbietest.',
          ],
        },
        {
          title: 'Einen Verstoss melden',
          body: [
            'Nutze «Melden» am betroffenen Inhalt oder gib seine Adresse im [Meldeformular](/melden) an. Für öffentlich zugängliche Inhalte genügt ohne Konto eine E-Mail-Adresse. Eine empfangene private Nachricht meldest du im Gespräch. Dabei erhält die Moderation die gemeldete Nachricht mit ihren Anhängen.',
            'Bei einer Urheberrechtsverletzung wähle «Urheberrecht», nenne den Rechteinhaber, beschreibe das geschützte Werk und füge nach Möglichkeit den Link zum Original bei. Bestätige deine Angaben nach bestem Wissen und unterschreibe die Meldung im Formular.',
            `Falls das Formular einen Inhalt nicht erfasst, schreibe an ${contact}. Nenne Fundort, Zeitpunkt und Grund. Bei Verdacht auf Missbrauch Minderjähriger genügen Fundort und Beschreibung. Lade das Material nicht herunter und leite es nicht weiter. Bei akuter Gefahr wende dich direkt an die örtliche Polizei.`,
          ],
        },
        {
          title: 'Prüfung und Massnahmen',
          body: [
            'Wir prüfen Meldungen, kontrollieren Inhalte stichprobenweise und sehen uns Creator-Seiten vor der ersten Auszahlung an. Automatische Prüfungen können Dateien bei einem Treffer sperren. Einzelheiten findest du in der [Datenschutzerklärung](/datenschutz).',
            {
              table: [
                ['Kategorie der Meldung', 'Angestrebte Bearbeitungszeit'],
                ['Schutz Minderjähriger oder rechtswidrige Inhalte', '24 Stunden'],
                ['Urheberrecht, Belästigung, Betrug oder sexuelle Inhalte', '72 Stunden'],
                ['Spam und sonstige Meldungen', '7 Tage'],
              ],
            },
            'Wir berücksichtigen Schwere, Wiederholung und Gefährdung. Wir können Inhalte sperren, Konten vorübergehend oder dauerhaft ausschliessen und betroffene Auszahlungen zur Klärung anhalten. Bei schweren Verstössen handeln wir sofort. Bei sexuellem Missbrauch Minderjähriger sperren wir die betroffenen Inhalte und Konten und schalten die zuständigen Stellen ein.',
          ],
        },
        {
          title: 'Einsprache gegen eine Entscheidung',
          body: [
            `Soweit rechtlich zulässig und mit dem Schutz Betroffener vereinbar, teilen wir dir die Massnahme und den Grund per E-Mail mit. Du kannst innert 14 Tagen ab Mitteilung an ${contact} Einsprache erheben. Nenne die betroffene Seite oder Massnahme und erläutere, weshalb wir den Entscheid ändern sollten. Füge vorhandene Rechte- oder Lizenznachweise bei.`,
            'Eine Person prüft die Entscheidung und deine Angaben erneut. Ist die Massnahme unbegründet, heben wir sie auf. Gesetzliche Ansprüche, Rechtsmittel und längere zwingende Fristen bleiben gewahrt.',
          ],
        },
      ],
    },
    nutzungsbedingungen: {
      title: 'Nutzungsbedingungen',
      lead: 'Diese Bedingungen regeln dein Konto, den Kauf von Inhalten, Waren und Dienstleistungen sowie das Anbieten und Verkaufen als Creator auf Ovateo.',
      sections: [
        {
          title: '1. Vertragspartner und Leistungsumfang',
          body: [
            `Die Plattform Ovateo wird von ${operator} betrieben. «Wir» bezeichnet diesen Anbieter. Bei Bestellungen über die Ovateo-Kasse schliesst du den Vertrag mit uns. Wir bleiben deine Anlaufstelle für die Vertragserfüllung, auch wenn ein Creator die Leistung erbringt oder die Ware versendet.`,
            'Für den konkreten Kauf gelten die Beschreibung des Angebots und die in der Kasse bestätigten Konditionen. Die [Inhaltsrichtlinie](/inhaltsrichtlinie) ist Bestandteil dieser Bedingungen. Wie wir Personendaten bearbeiten, liest du in der [Datenschutzerklärung](/datenschutz). Für Verträge auf verlinkten Drittseiten sind die dort genannten Anbieter zuständig.',
          ],
        },
        {
          title: '2. Konto, Mindestalter und Zugang',
          body: [
            'Mit der Registrierung vereinbarst du mit uns die Nutzung von Ovateo. Du musst für ein Konto oder einen Kauf mindestens 16 Jahre alt sein. Bist du noch nicht volljährig, brauchst du für Verpflichtungen, die du nicht selbständig eingehen darfst, die Zustimmung deiner gesetzlichen Vertretung.',
            'Mache zutreffende Angaben. Schütze dein E-Mail-Postfach, Passkeys, persönliche Links und Wiederherstellungscodes. Gib dein Konto nicht weiter und melde uns einen vermuteten Missbrauch umgehend. Teammitglieder nutzen eigene Zugänge.',
            'Beim Gastkauf legen wir für eine neue E-Mail-Adresse ein Gastkonto an. Gehört die Adresse bereits zu einem Konto, schicken wir den Zugang dorthin. Prüfe die Adresse vor dem Abschluss.',
          ],
        },
        {
          title: '3. Bestellung, Preis und Zahlung',
          body: [
            'Wähle das Angebot aus und prüfe in der Kasse Inhalt, Laufzeit, Menge, Lieferangaben, Preis und Währung. Bis zur verbindlichen Bestätigung kannst du über «Zurück» Angaben korrigieren oder den Vorgang abbrechen. Mit dem abschliessenden Bestellknopf gibst du eine verbindliche Bestellung ab.',
            'Wir nehmen die Bestellung durch Zahlungsbestätigung oder Freischaltung an. Bei einer Probezeit oder vollständiger Deckung durch Guthaben ist die Bestätigung der Buchung massgebend. Du erhältst eine elektronische Bestätigung. Zahlungen und Belege findest du unter [Käufe](/kaeufe).',
            'Es gilt der vor Abschluss angezeigte Gesamtbetrag einschliesslich ausgewiesener Versandkosten und anwendbarer Steuern. Zahlungen laufen über Stripe. Eine Bank oder ein Zahlungsanbieter kann eigene Wechselkurse und Gebühren anwenden. Bei Lieferungen über die Landesgrenze können zusätzlich Zölle, Einfuhrsteuern oder Abfertigungskosten anfallen, soweit diese nicht bereits enthalten sind.',
            'Rabatte gelten für die ausgewiesenen Angebote und Zeiträume. Nach einem befristeten Rabatt gilt der angegebene reguläre Preis. Empfehlungsguthaben ist an die jeweilige Seite und Währung gebunden, gilt für berechtigte Beiträge und Produkte und wird nicht bar ausbezahlt. Trinkgeld ist freiwillig und begründet keinen Anspruch auf eine Gegenleistung.',
          ],
        },
        {
          title: '4. Digitale Inhalte, Kurse und Geschenke',
          body: [
            'Du erhältst ein persönliches, nicht übertragbares Nutzungsrecht im beschriebenen Umfang. Weiterverkauf, Veröffentlichung, öffentliche Vorführung oder Weitergabe von Dateien, Lizenzschlüsseln und privaten Podcast-Links erfordern eine entsprechende Erlaubnis. Gesetzlich erlaubte Nutzungen bleiben vorbehalten.',
            'Einzeln gekaufte Inhalte bleiben bei Archivierung oder Schliessung der Creator-Seite in deiner Bibliothek zugänglich. Bei Bundles zählt der Inhalt beim Kauf. Kursmodule können nach dem angegebenen Zeitplan freigeschaltet werden. Verhindern rechtliche Gründe die weitere Bereitstellung, kannst du dich wegen Ersatz oder Erstattung an uns wenden.',
            'Mieten und Zeitpässe gelten für die angezeigte Dauer und verlängern sich nicht automatisch. Ein weiterer Zeitpass schliesst an einen laufenden Pass an. Geschenkzugänge entstehen mit Einlösung des Codes. Eine geschenkte Mitgliedschaft endet ohne automatische Abbuchung.',
          ],
        },
        {
          title: '5. Mitgliedschaften und Probezeiten',
          body: [
            'Eine Mitgliedschaft verlängert sich jeweils um den gewählten Monat oder das gewählte Jahr zum vereinbarten Preis. Du kannst unter [Mitgliedschaften](/mitgliedschaften) jederzeit auf das Ende der laufenden Periode kündigen. Der bezahlte Zugang bleibt bis dahin bestehen. Eine Änderung des öffentlichen Stufenpreises ändert deinen laufenden Preis nicht.',
            'Bei einer angebotenen Probezeit hast du sofort Zugang. Du hinterlegst eine Zahlungsart. Kündigst du nicht vor Ablauf der angezeigten Probezeit, beginnt die kostenpflichtige Mitgliedschaft zum ausgewiesenen Preis und Rhythmus.',
            'Bei einem Wechsel zeigt dir Ovateo vorab den Zeitpunkt und die Kosten. Ein Wechsel in eine teurere Stufe oder von monatlicher zu jährlicher Zahlung kann sofort eine Differenzzahlung auslösen. Während einer Pause von einem bis drei Monaten ruhen Zugang und Zahlung. Die nächste Abbuchung verschiebt sich entsprechend.',
            'Scheitert eine Verlängerung, informieren wir dich und können die Abbuchung erneut versuchen. Der Zugang bleibt grundsätzlich sieben Tage bestehen und ruht danach. Bleibt die Zahlung aus, endet die Mitgliedschaft nach 21 Tagen.',
          ],
        },
        {
          title: '6. Waren, Auftragsarbeiten und Monatspakete',
          body: [
            'Für Waren gelten die gewählte Variante, die Angaben zur Anfertigung und die Liefer- oder Abholbedingungen in der Bestellung. Prüfe Lieferadresse, Masse und Personalisierung vor dem Kauf. Der Creator organisiert die Herstellung, den Versand oder die Abholung. Unter [Bestellungen](/bestellungen) siehst du den Status und, sofern hinterlegt, die Sendungsverfolgung.',
            'Ein Monatspaket setzt eine gesonderte Anmeldung und eine aktive bezahlte Mitgliedschaft in der zugehörigen Stufe voraus. Solange die Voraussetzungen erfüllt sind und Vorrat verfügbar ist, umfasst es monatlich ein Stück der gewählten Variante einschliesslich Versand. Du kannst das Paket unter [Bestellungen](/bestellungen) abbestellen. Die Mitgliedschaft läuft unabhängig davon weiter.',
            `Melde Lieferprobleme oder Schäden möglichst rasch an ${contact}. Eine Rückgabe kannst du bei der betreffenden Bestellung anfragen. Kläre die Rücksendeadresse vor dem Versand, da sie von der Adresse im Impressum abweichen kann. Gesetzliche Rechte bleiben unabhängig von der Freigabe im System bestehen.`,
          ],
        },
        {
          title: '7. Bezahlte Nachrichten, Fragen und Wünsche',
          body: [
            'Bei einer bezahlten Nachricht gilt die angezeigte Antwortfrist ab Zahlung. Eine Antwort der Seite kann mehrere offene Nachrichten im Gespräch erledigen. Bleibt die rechtzeitige Antwort aus, erstatten wir den Betrag automatisch vollständig. Ein separat freigeschalteter Anhang umfasst den Zugang zu den angebotenen Dateien.',
            'Bezahlte Fragen erscheinen im jeweiligen Forum. Fehlt die direkte Antwort des Creators drei Tage nach Abschluss der Fragerunde oder wird die unbeantwortete Frage vorher entfernt, erfolgt die Erstattung automatisch.',
            'Bei einer Wunsch-Anfrage zahlst du im Voraus. Bis zur Annahme kannst du sie zurückziehen. Der Creator hat höchstens sieben Tage für die Entscheidung. Die im Angebot genannte Lieferfrist läuft ab Zahlung. Bei Rückzug vor Annahme, Ablehnung oder Fristablauf ohne Leistung erhältst du den vollen Betrag zurück.',
          ],
        },
        {
          title: '8. Video-Calls und Gruppen-Sessions',
          body: [
            'Massgebend sind Termin, Dauer und Absagefrist bei der Buchung. Bis zum Ablauf der Frist kannst du kostenfrei absagen oder deinen Gruppenplatz zurückgeben. Einen Einzeltermin kannst du innerhalb der Frist bis zu dreimal verschieben. Bittet der Creator beim Einzeltermin um eine andere Zeit, kannst du bis zum ursprünglichen Beginn kostenfrei absagen.',
            'Bei fristgerechter Absage, Absage durch den Creator oder wenn der Creator bis zur Hälfte der gebuchten Zeit nicht im Raum war, erhältst du den Betrag zurück. Versäumst du den Termin selbst, obwohl der Creator ihn ordnungsgemäss anbietet, bleibt der Preis geschuldet. Zwingende Rechte und Ansprüche bei technischen Leistungsstörungen bleiben vorbehalten.',
          ],
        },
        {
          title: '9. Widerruf und Rücksendung',
          body: [
            'Für Onlinekäufe besteht nach Schweizer Recht grundsätzlich kein allgemeines Widerrufsrecht. Vereinbarte Absage- und Erstattungsrechte, Ansprüche bei Mängeln und zwingende gesetzliche Widerrufsrechte bleiben bestehen.',
            'Soweit das EU-Verbraucherrecht anwendbar ist, beträgt die gesetzliche Widerrufsfrist grundsätzlich 14 Tage, bei Waren ab Erhalt, bei Dienstleistungen und digitalen Inhalten ab Vertragsschluss. Bei regelmässiger Warenlieferung über einen festgelegten Zeitraum beginnt sie mit Erhalt der ersten Ware. Gesetzliche Ausnahmen können insbesondere für individuell angefertigte Waren gelten.',
            'Bei kostenpflichtigen digitalen Inhalten ohne körperlichen Datenträger kann das Recht mit Beginn der Bereitstellung erlöschen, wenn du dem vorzeitigen Beginn ausdrücklich zugestimmt und den Verlust des Rechts bestätigt hast und wir dir die erforderliche Vertragsbestätigung übermittelt haben. Bei Dienstleistungen setzt das vorzeitige Erlöschen insbesondere die vollständige Erbringung und deine ausdrückliche Zustimmung und Kenntnisbestätigung voraus. Für eine auf deinen Wunsch bereits begonnene Leistung kann ein gesetzlich zulässiger anteiliger Betrag anfallen.',
            `Zur Ausübung genügt eine eindeutige Erklärung an ${contact} oder per Post an ${operator}. Nenne möglichst deinen Namen, das Angebot und die Bestellnummer. Eine Begründung ist nicht erforderlich. Zur Fristwahrung genügt das rechtzeitige Absenden.`,
            'Bei einem wirksamen gesetzlichen Widerruf erstatten wir die geschuldeten Beträge einschliesslich der Kosten der günstigsten angebotenen Standardlieferung grundsätzlich innert 14 Tagen ab Mitteilung über das ursprüngliche Zahlungsmittel. Waren sind grundsätzlich innert 14 Tagen ab Widerruf zurückzusenden. Bis zum Eingang der Ware oder zum Versandnachweis dürfen wir die Erstattung im gesetzlich zulässigen Umfang zurückhalten. Die direkten Rücksendekosten trägst du nur, wenn wir dich vorab darüber informiert haben und das Gesetz dies zulässt.',
          ],
        },
        {
          title: '10. Fehlende Leistungen, Mängel und Erstattungen',
          body: [
            `Prüfe gelieferte Waren, sobald es dir möglich ist, und melde erkennbare Mängel unverzüglich, verdeckte Mängel nach ihrer Entdeckung. Bei fehlendem Zugang, Falschlieferung oder Abweichungen vom Angebot erreichst du uns unter ${contact}. Beschreibe das Problem und füge, soweit verfügbar, die Belegnummer und geeignete Nachweise bei.`,
            'Die gesetzlichen Ansprüche bei Mängeln und Nichterfüllung bleiben gewahrt. Je nach Vertrag und Sachlage kommen insbesondere Erfüllung, Nachbesserung, Ersatz, Preisminderung oder Vertragsauflösung in Betracht. Erstattungen können ganz oder teilweise erfolgen. Bei einer vollständigen Rückerstattung endet der zugehörige Zugang. Betrifft sie die aktuelle Mitgliedschaftsperiode, endet diese sofort.',
          ],
        },
        {
          title: '11. Pflichten und Rechte der Creator',
          body: [
            'Für eine öffentliche Seite benötigen minderjährige Creator die bestätigte Zustimmung der gesetzlichen Vertretung. Das Auszahlungskonto läuft in diesem Fall über die gesetzliche Vertretung. Für kostenpflichtige Angebote brauchst du die freigegebene Auszahlung und die erforderliche Identitätsprüfung. Ergänzend gelten die [Bedingungen für verbundene Stripe-Konten](https://stripe.com/legal/connect-account) und die Altersgrenzen der [Inhaltsrichtlinie](/inhaltsrichtlinie).',
            'Du behältst die Rechte an deinen Werken. Für den Betrieb von Ovateo erteilst du uns ein nicht ausschliessliches, weltweit geltendes Nutzungsrecht. Wir dürfen die Inhalte im vereinbarten Umfang speichern, technisch aufbereiten, vervielfältigen, anzeigen, vertreiben und den Berechtigten zugänglich machen. Dazu dürfen wir Dienstleister einsetzen, Vorschauen erstellen und die von dir gewählten Kanäle nutzen. Das Recht gilt, solange du die Inhalte anbietest oder wir bestehende Zugangsrechte erfüllen müssen.',
            'Du sicherst die notwendigen Rechte und Einwilligungen, beschreibst deine Angebote korrekt und erfüllst die zugesagten Leistungen und Lieferfristen. Bei Waren beachtest du insbesondere Produktsicherheit, Kennzeichnung, Versandvorschriften und Rückgaben. Du unterstützt uns bei Beanstandungen und berechtigten Ansprüchen.',
            'Vergib Teamrollen nur im erforderlichen Umfang und entziehe sie bei Austritt. Verwende Daten von Fans nur für mitgeteilte, rechtmässige Zwecke. Für Mitgliederimporte, Werbenachrichten und eigene Exporte musst du die nötigen Berechtigungen haben und Abmeldungen beachten.',
            'Für verknüpfte Dienste gelten deren Bedingungen, bei YouTube die [Nutzungsbedingungen von YouTube](https://www.youtube.com/t/terms). Du verantwortest die von dir eingerichteten Chatbefehle, Einblendungen und Veröffentlichungen.',
          ],
        },
        {
          title: '12. Tarife und Gebühren für Creator',
          body: [
            {
              table: [
                ['Tarif und monatlicher Preis', 'Plattformgebühr auf Verkäufen'],
                ['Standard · CHF 0', '5 %'],
                ['Pro · CHF 39', '2 %'],
                ['Premium · CHF 99', '1 %'],
                ['Business · CHF 149', '0 %'],
              ],
            },
            'Die Gebühr richtet sich nach dem Tarif zum Zahlungszeitpunkt und dem Verkaufserlös ohne enthaltene Steuern und ohne Nettoporto. Auf Trinkgeld erheben wir keine Plattformgebühr. Die tatsächlichen Zahlungsgebühren von Stripe werden separat ohne Aufschlag abgezogen. Individuell vereinbarte Konditionen gehen vor.',
            'Kostenpflichtige Tarife werden monatlich im Voraus verrechnet. Unter [Tarif im Studio](/studio/tarif) kannst du auf das Ende des bezahlten Monats kündigen. Ein höherer Tarif gilt sofort gegen anteilige Nachzahlung, ein niedrigerer ab der nächsten Abrechnung. Bei ausbleibender Zahlung endet der bezahlte Tarif nach der siebentägigen Nachfrist.',
          ],
        },
        {
          title: '13. Abrechnung, Beteiligungen und Auszahlung',
          body: [
            'Dein Anteil ergibt sich aus der Zahlung nach Abzug von Steuern, Plattform- und Zahlungsgebühren sowie vereinbarten Beteiligungen. Bei Kooperationen gilt die zum Zahlungszeitpunkt angenommene Aufteilung. Bei einer Erstattung oder Rückbuchung korrigieren wir die betroffenen Anteile. Bereits überwiesene Beträge können entsprechend zurückgeholt oder verrechnet werden.',
            'Vor der ersten Auszahlung prüfen wir deine Seite. Voraussetzung sind eine freigegebene Seite und ein aktives Auszahlungskonto. In den ersten 90 Tagen nach der ersten Zahlung gilt üblicherweise eine Verzögerung von sieben Tagen. Bei bezahlten Antworten, Anfragen und Terminen hängt die Freigabe zusätzlich von der Leistung ab. Die Auszahlung auf dein Bankkonto folgt dem hinterlegten Rhythmus und der Bearbeitungszeit von Stripe und deiner Bank.',
            'Du erhältst eine Monatsabrechnung. Für deine eigenen Steuern, Sozialversicherungsbeiträge und sonstigen Abgaben bist du selbst verantwortlich.',
          ],
        },
        {
          title: '14. Sicherheit, Sperren und Vertragsende',
          body: [
            'Du darfst die Plattform nicht stören, Schutzmassnahmen umgehen oder Daten anderer unbefugt sammeln. Bei Verstössen können wir nach Massgabe der [Inhaltsrichtlinie](/inhaltsrichtlinie) Inhalte oder Konten sperren und betroffene Auszahlungen zur Prüfung zurückhalten. Dort findest du auch den Weg zur Einsprache.',
            'Du kannst dein Konto unter [Datenschutz im Konto](/konto/datenschutz) zur Löschung anmelden. Kündige zuerst eigene Mitgliedschaften und einen laufenden Creator-Tarif. Die Löschung erfolgt frühestens nach 14 Tagen. Sichere vorher deine Dateien und Belege. Mit der Löschung verlierst du den Zugriff auf dein Konto und deine Bibliothek.',
            'Ab dem Löschantrag verkauft deine Creator-Seite nichts mehr. Mitgliedschaften auf deiner Seite laufen bis zum Ende der bezahlten Zeit. Einzeln erworbene Inhalte bleiben für Käufer verfügbar. Offene Auszahlungen, Erstattungen und Rückbuchungen werden abgerechnet und können die Löschung verzögern.',
            'Wir können den Nutzungsvertrag mit 30 Tagen Frist kündigen, aus wichtigem Grund auch sofort. Bereits entstandene vertragliche und gesetzliche Ansprüche bleiben bestehen.',
          ],
        },
        {
          title: '15. Verfügbarkeit und Haftung',
          body: [
            'Wir betreiben Ovateo mit angemessener Sorgfalt. Wartung, Sicherheitsmassnahmen und Störungen bei Netz- oder Zahlungsdiensten können die Nutzung zeitweise einschränken. Wir garantieren keine bestimmte Reichweite oder Höhe der Einnahmen.',
            'Wir haften unbeschränkt für Absicht, grobe Fahrlässigkeit, Personenschäden und in allen Fällen zwingender gesetzlicher Haftung. Bei leichter Fahrlässigkeit ist die Haftung auf den bei Vertragsschluss vorhersehbaren, vertragstypischen Schaden begrenzt, soweit dies gesetzlich zulässig ist.',
          ],
        },
        {
          title: '16. Änderungen, Schweizer Recht und Gerichtsstand',
          body: [
            'Wesentliche Änderungen dieser Bedingungen teilen wir dir mindestens 30 Tage im Voraus per E-Mail mit. Du kannst den Vertrag vor ihrem Inkrafttreten beenden. Wo eine Zustimmung erforderlich ist, holen wir sie ein. Bereits abgeschlossene Einzelkäufe bleiben zu den vereinbarten Bedingungen bestehen.',
            'Es gilt materielles Schweizer Recht, soweit eine Rechtswahl zulässig ist. Zwingende Schutzbestimmungen am gewöhnlichen Aufenthalt von Konsumentinnen und Konsumenten bleiben vorbehalten. Für Streitigkeiten gelten die gesetzlichen Gerichtsstände. Insbesondere bleiben die zwingenden Gerichtsstände für Konsumentenverträge gewahrt.',
          ],
        },
      ],
    },
  },
}));
