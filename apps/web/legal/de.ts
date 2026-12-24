import type { LegalTexts, Operator } from './types';

export const legalDe = ({ name, address, email, site }: Operator): LegalTexts => ({
  draft: 'Dieser Text ist ein Entwurf. Er wird vor dem Start rechtlich geprüft und kann sich noch ändern.',
  updated: 'Stand: 24. Dezember 2026',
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
      lead: 'Wer hinter Ovateo steht und wie du uns erreichst.',
      sections: [
        {
          title: 'Betreiberin',
          body: [
            name ?? 'Name wird vor dem Start ergänzt',
            address ?? 'Adresse wird vor dem Start ergänzt',
            `Website: ${site}`,
          ],
        },
        { title: 'Kontakt', body: [`E-Mail: [${email}](mailto:${email})`] },
        {
          title: 'Inhalte der Creator',
          body: [
            'Creator verantworten, was sie auf ihren Seiten veröffentlichen. Verstösst etwas gegen Rechte oder gegen unsere [Inhaltsrichtlinie](/inhaltsrichtlinie), kannst du es [melden](/melden). Dafür brauchst du kein Konto.',
          ],
        },
        {
          title: 'Bilder und Filme auf der Startseite',
          body: [
            'Die Bilder und Filme auf der Startseite sind mit künstlicher Intelligenz erzeugt. Die dort als Beispiel gezeigten Personen und Profile gibt es nicht.',
          ],
        },
      ],
    },

    datenschutz: {
      title: 'Datenschutzerklärung',
      lead: 'Welche Daten wir bearbeiten, wozu, wer sie erhält und was du bestimmen kannst.',
      sections: [
        {
          title: 'Verantwortlich',
          body: [
            `Verantwortlich ist ${[name ?? 'die Betreiberin von Ovateo', address].filter(Boolean).join(', ')}. Fragen zum Datenschutz beantworten wir unter [${email}](mailto:${email}).`,
            'Es gilt das Schweizer Datenschutzgesetz. Für Personen in der EU gilt zusätzlich die Datenschutz-Grundverordnung (DSGVO).',
          ],
        },
        {
          title: 'Welche Daten wir bearbeiten',
          body: [
            {
              list: [
                'Konto: E-Mail-Adresse, Anzeigename, Bild, Sprache, Farben, Passkeys und zweiter Faktor. Ein Passwort gibt es nicht.',
                'Sitzungen: IP-Adresse, Browser und Zeitpunkt der letzten Nutzung, damit du fremde Anmeldungen erkennst.',
                'Creator: Geburtsdatum, Name und Inhalte der Seite, bei Personen unter 18 auch Name und E-Mail-Adresse der gesetzlichen Vertretung.',
                'Käufe: was du gekauft hast, Betrag, Währung, Belege, Marke und letzte vier Ziffern der Karte. Die ganze Kartennummer sehen wir nie.',
                'Nutzung mit Konto: wem du folgst, Kommentare, Reaktionen, Antworten in Umfragen, Nachrichten, wie weit du etwas angesehen hast und, solange du Mitglied bist, an welchen Tagen du auf der Seite des Creators warst. Er erfährt nur, dass du seltener da bist als früher. Die Tage löschen wir nach 90 Tagen.',
                'Verknüpfte Kanäle von Creatorn bei Twitch, YouTube und Kick: Einzelheiten stehen unten im Abschnitt «Verknüpfte Kanäle».',
                'Dateien, die du hochlädst. Standortangaben entfernen wir aus Bildern.',
                'Meldungen, Anfragen aus Kontaktformularen und Terminanfragen.',
                'Video-Calls: Zeit, Thema und wann beide Seiten im Raum waren. Bild und Ton gehen verschlüsselt von Browser zu Browser oder über unseren Server und werden nicht aufgezeichnet. Verbindet ein Creator seinen Kalender, speichern wir daraus nur, wann er besetzt ist.',
                'Gruppen-Sessions: Zeit, Platz und wann du im Raum warst. Alle in der Runde sehen deinen Namen und, was du über Kamera und Mikrofon zeigst. Bild und Ton gehen verschlüsselt von Browser zu Browser oder über unseren Server und werden nicht aufgezeichnet.',
                'Downloads: Lädst du eine geschützte Datei, trägt sie deinen Namen und einen Code. Der Creator kann damit nachsehen, wer sie geladen hat.',
                'Podcast-Feeds: wann dein persönlicher Link zuletzt genutzt wurde und einen Tag lang, von wie vielen Anschlüssen.',
                'Technisches Protokoll: Unsere Server halten Aufrufe mit IP-Adresse fest, um Fehler und Angriffe zu erkennen.',
              ],
            },
          ],
        },
        {
          title: 'Wozu und auf welcher Grundlage',
          body: [
            {
              table: [
                ['Zweck', 'Grundlage'],
                ['Konto, Käufe, Mitgliedschaften, Nachrichten, Auszahlungen', 'Vertrag mit dir'],
                ['Belege, Buchhaltung, Steuern', 'Gesetzliche Pflicht'],
                [
                  'Schutz vor Betrug, Schadsoftware und verbotenen Inhalten',
                  'Unser berechtigtes Interesse und gesetzliche Pflichten',
                ],
                ['E-Mails über neue Beiträge eines Creators', 'Deine Einwilligung beim Folgen'],
                [
                  'E-Mails, wenn ein Creator live geht',
                  'Deine Einwilligung beim Folgen oder deine Mitgliedschaft; jederzeit abbestellbar',
                ],
                ['Verknüpfte Kanäle', 'Vertrag mit dem Creator'],
                ['Mitteilungen auf deinen Geräten', 'Deine Einwilligung beim Einschalten'],
                ['Messung, wie die Einrichtung genutzt wird', 'Deine freiwillige Einwilligung'],
                ['Zählung der Aufrufe ohne Personenbezug', 'Unser berechtigtes Interesse'],
              ],
            },
            'Du kannst eine Einwilligung jederzeit in deinem [Konto](/konto/datenschutz) oder über den Link in der E-Mail zurückziehen.',
          ],
        },
        {
          title: 'Wer deine Daten erhält',
          body: [
            {
              list: [
                'Der Creator, dem du folgst, schreibst oder etwas abkaufst: Anzeigename und was zwischen euch geschieht. Deine E-Mail-Adresse sieht er nur, wenn du Mitglied bist oder seinen E-Mails zugestimmt hast.',
                'Zuschauer im Livestream: Streamt ein Creator, kann er bei Trinkgeld, Mitgliedschaft und Kauf deinen Anzeigenamen und den Betrag zeigen, auch in einer Bestenliste. Deine Nachricht zum Trinkgeld kann erscheinen und vorgelesen werden. Vorher sieht sie vielleicht eine Person, die für den Creator Nachrichten freigibt.',
                'Stripe für Zahlungen, Auszahlungen, den Schutz vor Betrug und die Prüfung der Identität von Creatorn ([Datenschutz bei Stripe](https://stripe.com/privacy)).',
                'Resend für den Versand unserer E-Mails ([Datenschutz bei Resend](https://resend.com/legal/privacy-policy)).',
                'Google, Apple, Mozilla oder Microsoft, wenn du Mitteilungen einschaltest. Der Anbieter deines Browsers stellt sie zu. Den Inhalt verschlüsseln wir so, dass ihn nur dein Gerät lesen kann.',
                'OpenAI, wenn du als Creator in einem Video nach Highlights suchst. Den Ton wandeln wir auf unserem eigenen Server in Text um. Nur dieser Text geht an die KI von OpenAI, die daraus Stellen vorschlägt, ohne Bild, Ton und deinen Namen. OpenAI bewahrt ihn in der Regel höchstens 30 Tage auf und trainiert damit keine Modelle ([Umgang mit Daten bei OpenAI](https://developers.openai.com/api/docs/guides/your-data)).',
                'Der Anbieter unseres Servers. Dort liegen Datenbank, Dateien und Sicherungen.',
                'Apple oder Google, wenn du dich damit anmeldest. Was dabei geschieht, steht im nächsten Abschnitt.',
                'Fremde Player: Enthält eine Link-Seite ein Video oder Musik von YouTube, Vimeo, Spotify, Apple, SoundCloud, TikTok oder Twitch, oder zeigt eine Creator-Seite einen Livestream von Twitch, YouTube oder Kick, erhält dieser Anbieter deine IP-Adresse und kann eigene Cookies setzen. Geladen wird der Player erst, wenn du ihn antippst.',
                'Behörden, wenn uns das Gesetz dazu verpflichtet.',
              ],
            },
            'Wir verkaufen keine Daten und zeigen keine Werbung.',
            'Stripe, Resend, OpenAI, Apple, Google und die Anbieter fremder Player bearbeiten Daten auch in den USA. Die Übermittlung stützt sich auf anerkannte Garantien wie das Data Privacy Framework oder Standardvertragsklauseln.',
          ],
        },
        {
          title: 'Anmeldung mit Apple oder Google',
          body: [
            'Beides ist freiwillig. Du kannst dich genauso gut mit einem Link per E-Mail oder einem Passkey anmelden.',
            'Wählst du Apple oder Google, öffnet sich deren Seite. Der Anbieter erfährt, dass du dich bei Ovateo anmeldest, und sieht technische Angaben wie deine IP-Adresse. Dafür gelten der [Datenschutz bei Apple](https://www.apple.com/legal/privacy/) und der [Datenschutz bei Google](https://policies.google.com/privacy).',
            {
              list: [
                'Von Google erhalten wir die Kennung deines Google-Kontos, deine E-Mail-Adresse, ob sie bestätigt ist und bei einem Firmenkonto dessen Domain.',
                'Von Apple erhalten wir die Kennung deines Apple-Kontos für Ovateo, deine E-Mail-Adresse, ob sie bestätigt ist, und ein Token, mit dem wir die Verbindung wieder aufheben können. Verbirgst du deine Adresse, erhalten wir nur die Weiterleitungsadresse von Apple.',
                'Nicht abgerufen werden Name, Bild, Kontakte, Kalender und Dateien. Dein Passwort sehen wir nie.',
              ],
            },
            'Wir verwenden diese Angaben nur, um dein Konto anzulegen, dich wiederzuerkennen und dir E-Mails von Ovateo zu schicken. Grundlage ist der Vertrag mit dir. Gespeichert werden die Kennung und der Zeitpunkt der Verknüpfung, bei einem neuen Konto auch die E-Mail-Adresse und bei Apple das Token, verschlüsselt. Von Google speichern wir kein Token.',
            'Betreibt der Anbieter dein Postfach nicht selbst, schicken wir dir zur Sicherheit einen Anmelde-Link und verknüpfen nichts.',
            'Angaben aus deinem Apple- oder Google-Konto verkaufen wir nicht, nutzen sie nicht für Werbung und trainieren damit keine künstliche Intelligenz. Weiter geht nur deine E-Mail-Adresse: an Dienste aus dem vorigen Abschnitt, soweit Ovateo sie braucht, etwa an Resend für den Versand, und an Creator, bei denen du Mitglied bist oder deren E-Mails du zugestimmt hast. Bei uns sieht jemand diese Angaben nur an, um dir zu helfen, die Sicherheit zu schützen oder das Gesetz einzuhalten.',
            'Die Nutzung von Daten, die Ovateo aus Google-Schnittstellen erhält, entspricht der [Richtlinie zu Nutzerdaten der Google-API-Dienste](https://developers.google.com/terms/api-services-user-data-policy), einschliesslich der Anforderungen an die eingeschränkte Nutzung.',
            {
              list: [
                'Löschst du dein Konto bei Ovateo, löschen wir Kennung und Token und widerrufen den Zugang bei Apple. In Sicherungen verschwinden sie nach 14 Tagen.',
                'Die Verbindung trennen kannst du jederzeit selbst, bei [Google unter «Verbindungen»](https://myaccount.google.com/connections) oder [in den Einstellungen deines Apple-Kontos](https://support.apple.com/102571).',
                'Trennst du sie bei Apple, melden wir dich überall ab und löschen die Verknüpfung. Dein Konto bei Ovateo bleibt bestehen. Mit einer verborgenen Adresse erreichen dich unsere E-Mails dann nicht mehr. Willst du Ovateo nicht mehr nutzen, lösche darum zuerst [dein Konto](/konto/datenschutz).',
              ],
            },
          ],
        },
        {
          title: 'Verknüpfte Kanäle bei Twitch, YouTube und Kick',
          body: [
            'Creator können ihre Kanäle freiwillig verknüpfen. Die Erlaubnis geben sie direkt bei der Plattform.',
            {
              list: [
                'Wir speichern Kennung, Namen und Adresse des Kanals, die erteilten Rechte und den Zugang der Plattform, verschlüsselt.',
                'Von allen dreien erfahren wir, ob der Kanal live ist, dazu Titel und Beginn des Streams. Das zeigen wir auf der Seite des Creators.',
                'Von Twitch und Kick erhalten wir neue Follower, Abos und verschickte Bits oder Kicks mit dem Namen der Person auf der Plattform. Der Creator kann sie als Alert im Stream zeigen. Die Meldungen löschen wir nach 14 Tagen, die Alerts nach 30 Tagen.',
                'Schaltet der Creator den Befehl im Chat ein, erhalten wir die Nachrichten im Chat und prüfen, ob eine davon der Befehl ist. Nachrichten und Namen speichern wir dabei nicht.',
              ],
            },
            'Für YouTube nutzt Ovateo die YouTube-API-Dienste und liest nur, welcher Kanal zum Konto gehört und ob er live ist. Es gilt der [Datenschutz bei Google](https://policies.google.com/privacy). Auch für diese Daten halten wir die [Richtlinie zu Nutzerdaten der Google-API-Dienste](https://developers.google.com/terms/api-services-user-data-policy) samt der eingeschränkten Nutzung ein. Wir verkaufen sie nicht, nutzen sie nicht für Werbung und trainieren damit keine künstliche Intelligenz.',
            'Trennt der Creator den Kanal im Studio oder löscht er sein Konto, löschen wir Zugang und Angaben zum Kanal sofort. Den Zugang entziehen kann er auch bei der Plattform, bei Google unter [«Verbindungen»](https://myaccount.google.com/connections).',
          ],
        },
        {
          title: 'Server bei Discord',
          body: [
            'Creator können ihren Server bei Discord verbinden. Als Mitglied trittst du ihm freiwillig bei und meldest dich dafür bei Discord an.',
            {
              list: [
                'Vom Creator speichern wir Kennung und Namen des Servers und die Rollen, die er seinen Stufen zuordnet.',
                'Von dir speichern wir Kennung und Namen deines Kontos bei Discord und auf welchen Servern du über Ovateo bist. Den Zugang, den Discord uns für den Beitritt gibt, geben wir gleich danach zurück.',
                'Discord erfährt, dass du dem Server beitrittst und welche Rolle du dort hast. Wer auf dem Server ist, sieht je nach Einstellung deine Rolle und damit deine Stufe.',
              ],
            },
            'Trennst du Discord unter «Mitgliedschaften» oder löschst du dein Konto, entfernen wir deine Rollen und löschen diese Angaben. Discord bearbeitet Daten auch in den USA, es gilt der [Datenschutz bei Discord](https://discord.com/privacy).',
          ],
        },
        {
          title: 'Prüfung von Uploads',
          body: [
            'Jede hochgeladene Datei prüfen wir auf unserem eigenen Server automatisch auf Schadsoftware. Wird etwas gefunden, sperren wir die Datei, und die Person erfährt es per E-Mail. Du kannst verlangen, dass ein Mensch den Fall ansieht.',
            'Gemeldete Inhalte und Stichproben sieht unsere Moderation an. Private Nachrichten liest sie nur, wenn jemand aus dem Gespräch sie meldet.',
          ],
        },
        {
          title: 'Cookies und Speicher im Browser',
          body: [
            {
              table: [
                ['Name', 'Wozu'],
                ['session, csrf', 'Hält dich angemeldet und schützt vor fremden Zugriffen'],
                ['locale', 'Merkt sich deine Sprache, ein Jahr lang'],
                ['sidebar', 'Merkt sich, wie du die Seitenleiste eingestellt hast, ein Jahr lang'],
                ['Anmeldung mit Apple, Google oder Discord', 'Schützt die Anmeldung, wenige Minuten lang'],
                ['Kennung für die Messung', 'Nur mit deiner Einwilligung'],
                [
                  'Web-App',
                  'Seite für unterwegs ohne Verbindung, die Beiträge deiner Leseliste und ob dieses Gerät Mitteilungen bekommt',
                ],
                ['Speicher im Browser', 'Merkt sich Entwürfe und wohin du nach der Anmeldung willst'],
              ],
            },
            'Bei einer Zahlung setzt Stripe eigene Cookies, um Betrug zu erkennen. Cookies für Werbung gibt es nicht.',
          ],
        },
        {
          title: 'Wie lange wir Daten behalten',
          body: [
            {
              list: [
                'Kontodaten, bis du dein Konto löschst.',
                'Beendete Sitzungen 30 Tage, Anmelde-Links einen Tag nach Ablauf.',
                'Belege und Buchhaltung zehn Jahre, wie es das Schweizer Recht verlangt.',
                'Anfragen aus Kontaktformularen ein Jahr.',
                'Datenexporte sieben Tage.',
                'Kopien mit Wasserzeichen einen Tag. Wer welche Datei geladen hat, bis du dein Konto löschst oder die Datei gelöscht wird.',
                'Meldungen verknüpfter Kanäle 14 Tage, Alerts daraus 30 Tage.',
                'Sicherungen 14 Tage. Danach ist Gelöschtes auch dort weg.',
              ],
            },
          ],
        },
        {
          title: 'Deine Rechte',
          body: [
            'Du kannst deine Daten ansehen, berichtigen, mitnehmen und löschen. Export und Löschung startest du selbst unter [Konto, Datenschutz](/konto/datenschutz). Du kannst einer Bearbeitung auch widersprechen oder sie einschränken lassen.',
            `Schreib uns dazu an [${email}](mailto:${email}). Wir antworten innert 30 Tagen.`,
            'Beschweren kannst du dich beim [Eidgenössischen Datenschutz- und Öffentlichkeitsbeauftragten](https://www.edoeb.admin.ch), in der EU bei der Aufsichtsbehörde an deinem Wohnort.',
          ],
        },
        {
          title: 'Mindestalter',
          body: [
            'Ovateo ist ab 16 Jahren. Erfahren wir von einem Konto einer jüngeren Person, löschen wir es.',
          ],
        },
      ],
    },

    inhaltsrichtlinie: {
      title: 'Inhaltsrichtlinie',
      lead: 'Sie gilt für alles auf Ovateo: Beiträge, Dateien, Nachrichten, Kommentare, Profile und Angebote. Auch für Inhalte, die mit künstlicher Intelligenz erzeugt wurden.',
      sections: [
        {
          title: 'Was erlaubt ist',
          body: [
            'Du darfst eigene Inhalte veröffentlichen und verkaufen, für die du alle nötigen Rechte hast. Beschreibe jedes Angebot so, dass Fans vor dem Kauf wissen, was sie erhalten. Bezahlte Werbung kennzeichnest du.',
          ],
        },
        {
          title: 'Was verboten ist',
          body: [
            {
              list: [
                'Pornografie, sexuell explizite Inhalte, sexuelle Dienstleistungen und Nacktheit',
                'Jede sexualisierte Darstellung von Personen unter 18 Jahren',
                'Aufnahmen von Personen ohne deren Einwilligung',
                'Inhalte, Musik, Software oder Lizenzschlüssel ohne die nötigen Rechte',
                'Gewaltaufrufe, Hass, Belästigung und Anleitungen zu Straftaten',
                'Glücksspiel, Verlosungen und Wettbewerbe mit Startgeld und Preis',
                'Anlageversprechen, Schneeballsysteme und «Schnell reich»-Angebote',
                'Heilversprechen und der Verkauf von Arzneimitteln, Drogen, Tabak oder Waffen',
                'Verkauf von Kryptowerten oder Spielwährung',
                'Partnervermittlung und Begleitservice',
                'Spendensammlungen und Zahlungen ohne Bezug zu deinen Inhalten',
                'Irreführende Angebote und gefälschte Bewertungen',
                'Schadsoftware',
              ],
            },
            'Zusätzlich gilt [Stripes Liste der verbotenen und eingeschränkten Geschäfte](https://stripe.com/legal/restricted-businesses).',
          ],
        },
        {
          title: 'Alter',
          body: [
            'Creator und Fans sind mindestens 16 Jahre alt. Creator unter 18 brauchen die Einwilligung ihrer gesetzlichen Vertretung und dürfen keine bezahlten Nachrichten oder Anhänge anbieten.',
          ],
        },
        {
          title: 'Wie wir prüfen',
          body: [
            {
              list: [
                'Stripe prüft die Identität jedes Creators, bevor bezahlte Angebote sichtbar werden.',
                'Jeder Upload wird automatisch auf Schadsoftware geprüft. Dazu kommen Stichproben von Hand.',
                'Vor der ersten Auszahlung sehen wir die Seite an.',
              ],
            },
          ],
        },
        {
          title: 'Inhalte melden',
          body: [
            'Jede Seite, jeder Beitrag, jeder Kommentar, jedes Produkt und jede erhaltene Nachricht lässt sich melden. Schwere Fälle sichten wir innert 24 Stunden, die übrigen innert 3 Arbeitstagen.',
            'Verletzt etwas dein Urheberrecht, wähle im [Meldeformular](/melden) «Urheberrecht». Wir fragen dann nach den Angaben, die wir dafür brauchen.',
          ],
        },
        {
          title: 'Was bei Verstössen geschieht',
          body: [
            {
              table: [
                ['Verstoss', 'Folge'],
                ['Leicht, erstmalig', 'Wir sperren den Inhalt.'],
                ['Wiederholt', 'Wir sperren das Konto vorübergehend und halten Auszahlungen an.'],
                [
                  'Schwer, etwa sexuelle Inhalte, Betrug oder Gewalt',
                  'Wir sperren das Konto sofort und dauerhaft.',
                ],
                [
                  'Sexualisierte Darstellung Minderjähriger',
                  'Wir sperren sofort und dauerhaft und melden es der zuständigen Behörde.',
                ],
              ],
            },
            `Betroffene erhalten eine Begründung per E-Mail und können innert 14 Tagen Einspruch erheben: [${email}](mailto:${email}). Einen Einspruch prüft ein Mensch. Bei Straftaten kann die Begründung entfallen.`,
          ],
        },
      ],
    },

    nutzungsbedingungen: {
      title: 'Nutzungsbedingungen',
      lead: 'Was gilt, wenn du Ovateo als Fan oder als Creator nutzt.',
      sections: [
        {
          title: '1. Wer mit wem einen Vertrag schliesst',
          body: [
            `Ovateo wird betrieben von ${[name ?? 'der im Impressum genannten Betreiberin', address].filter(Boolean).join(', ')}. Mit deinem Konto oder deinem ersten Kauf schliesst du einen Vertrag mit uns.`,
            'Kaufst du etwas auf der Seite eines Creators, ist Ovateo deine Verkäuferin. Der Creator erstellt den Inhalt und ist für ihn verantwortlich.',
          ],
        },
        {
          title: '2. Dein Konto',
          body: [
            'Du musst mindestens 16 Jahre alt sein und richtige Angaben machen. Schütze den Zugang zu deinem E-Mail-Postfach, denn darüber meldest du dich an. Gib dein Konto nicht weiter.',
            'Kaufst du als Gast, legen wir zu deiner E-Mail-Adresse ein Konto an, damit du deine Käufe wiederfindest.',
          ],
        },
        {
          title: '3. Kaufen',
          body: [
            'Der Vertrag entsteht, wenn du in der Kasse auf die Schaltfläche mit dem Betrag klickst und die Zahlung gelingt. Du erhältst einen Beleg per E-Mail.',
            'Der angezeigte Preis ist der Endpreis. Je nach Karte kann deine Bank eigene Gebühren verlangen. Zahlungen wickelt Stripe ab.',
            'Gekaufte Inhalte nutzt du persönlich. Du darfst sie nicht weitergeben, weiterverkaufen oder öffentlich zeigen, ausser der Creator erlaubt es.',
            'Archiviert ein Creator einen Beitrag oder ein Produkt, behältst du deinen Zugang. Müssen wir etwas aus rechtlichen Gründen sperren, das du gekauft hast, kannst du eine Erstattung verlangen.',
          ],
        },
        {
          title: '4. Mitgliedschaften',
          body: [
            {
              list: [
                'Eine Mitgliedschaft läuft einen Monat oder ein Jahr und verlängert sich, bis du kündigst.',
                'Kündigen kannst du jederzeit unter [Mitgliedschaften](/mitgliedschaften). Dein Zugang bleibt bis zum Ende des bezahlten Zeitraums.',
                'Du kannst sie 1 bis 3 Monate pausieren. In dieser Zeit zahlst du nichts und hast keinen Zugang.',
                'Schlägt eine Zahlung fehl, benachrichtigen wir dich und versuchen es erneut. Dein Zugang bleibt 7 Tage bestehen und ruht dann. Nach 21 Tagen ohne Zahlung endet die Mitgliedschaft.',
                'Ändert der Creator den Preis einer Stufe, behältst du deinen bisherigen Preis.',
              ],
            },
          ],
        },
        {
          title: '5. Widerruf',
          body: [
            'Wohnst du in der EU, kannst du einen Kauf grundsätzlich 14 Tage lang ohne Angabe von Gründen widerrufen.',
            'Bei digitalen Inhalten endet dieses Recht, sobald wir den Inhalt freischalten. Darum stimmst du in der Kasse ausdrücklich zu, dass du sofort Zugang willst und dein Widerrufsrecht dadurch verlierst. Bei einer bezahlten Nachricht endet es mit der Antwort.',
            `Für einen Widerruf genügt eine E-Mail an [${email}](mailto:${email}) mit deinem Namen und der Nummer des Belegs. Wir erstatten den Betrag innert 14 Tagen über dieselbe Zahlungsart.`,
          ],
        },
        {
          title: '6. Erstattungen',
          body: [
            `Funktioniert etwas nicht oder fehlt, was angekündigt war, wende dich an den Creator oder an [${email}](mailto:${email}). Der Creator oder wir können einen Kauf ganz oder teilweise erstatten. Nach einer vollen Erstattung endet dein Zugang.`,
          ],
        },
        {
          title: '7. Bezahlte Nachrichten und Trinkgeld',
          body: [
            'Bei einer bezahlten Nachricht siehst du vor dem Kauf, bis wann der Creator antworten muss. Antwortet er nicht rechtzeitig, erhältst du automatisch den ganzen Betrag zurück.',
            'Trinkgeld ist freiwillig und ohne Gegenleistung. Es ist keine Spende im steuerlichen Sinn.',
          ],
        },
        {
          title: '8. Zusätzlich für Creator: deine Seite',
          body: [
            'Jedes Konto kann in der jetzigen Fassung eine Creator-Seite haben. Für bezahlte Angebote richtest du die Auszahlung ein und weist dich bei Stripe aus. Dafür gelten auch die [Bedingungen für verbundene Konten von Stripe](https://stripe.com/legal/connect-account).',
            'Unter 18 brauchst du die Einwilligung deiner gesetzlichen Vertretung. Bezahlte Nachrichten und Anhänge gibt es erst ab 18.',
            'Deine Inhalte bleiben deine. Du erlaubst uns, sie zu speichern, umzuwandeln, anzuzeigen und in deinem Auftrag zu verkaufen, solange sie auf Ovateo stehen oder Käufer darauf Zugang haben.',
            'Verknüpfst du einen Kanal, gelten dort weiterhin die Regeln der Plattform, bei YouTube die [Nutzungsbedingungen von YouTube](https://www.youtube.com/t/terms). Was dein Kanal über den Befehl im Chat antwortet, legst du fest.',
            'Du bestätigst, dass du alle nötigen Rechte hast, und hältst dich an die [Inhaltsrichtlinie](/inhaltsrichtlinie). Verlangen Dritte wegen deiner Inhalte etwas von uns, stehst du dafür ein, sofern du die Verletzung verschuldet hast.',
          ],
        },
        {
          title: '9. Zusätzlich für Creator: Gebühren und Auszahlung',
          body: [
            {
              table: [
                ['Was', 'Gebühr'],
                ['Verkäufe im Tarif Standard', '5 %'],
                ['Verkäufe im Tarif Pro, CHF 39 im Monat', '2 %'],
                ['Verkäufe im Tarif Premium, CHF 99 im Monat', '1 %'],
                ['Verkäufe im Tarif Business, CHF 149 im Monat', '0 %'],
                ['Trinkgeld', '0 %'],
                ['Zahlungsgebühr von Stripe', 'Wie von Stripe verrechnet, ohne Aufschlag'],
              ],
            },
            'Einen bezahlten Tarif verrechnen wir jeden Monat im Voraus. Du kannst ihn jederzeit auf das Ende des bezahlten Monats kündigen. Ein Wechsel nach oben gilt sofort und kostet den Unterschied für den Rest des Monats, ein Wechsel nach unten gilt ab der nächsten Abbuchung.',
            {
              list: [
                'Dein Anteil geht auf dein Konto bei Stripe und von dort nach dem gewählten Rhythmus auf dein Bankkonto.',
                'In den ersten 90 Tagen nach deiner ersten Zahlung überweisen wir mit 7 Tagen Verzögerung. Vor der ersten Auszahlung sehen wir deine Seite an.',
                'Bei bezahlten Nachrichten erhältst du deinen Anteil nach der Antwort.',
                'Bei Erstattungen und Rückbuchungen ziehen wir deinen Anteil wieder ab.',
                'Du erhältst jeden Monat eine Abrechnung. Deine Steuern und Abgaben regelst du selbst.',
              ],
            },
            'Verkaufte Beiträge und Produkte kannst du archivieren, aber nicht löschen, damit Käufer ihren Zugang behalten.',
          ],
        },
        {
          title: '10. Regeln und Sperren',
          body: [
            'Für alle gilt die [Inhaltsrichtlinie](/inhaltsrichtlinie). Verboten ist auch, die Technik zu stören, den Schutz von Inhalten zu umgehen oder Daten anderer automatisiert zu sammeln.',
            'Bei Verstössen können wir Inhalte und Konten sperren und Auszahlungen anhalten, bis der Fall geklärt ist. Du erhältst eine Begründung und kannst Einspruch erheben.',
          ],
        },
        {
          title: '11. Verfügbarkeit und Haftung',
          body: [
            'Wir sorgen dafür, dass Ovateo zuverlässig läuft, können aber keinen Betrieb ohne Unterbruch versprechen.',
            'Wir haften unbeschränkt bei Absicht, grober Fahrlässigkeit und Personenschäden. Im Übrigen ist unsere Haftung auf den vorhersehbaren Schaden beschränkt, soweit das Gesetz es zulässt. Deine gesetzlichen Rechte bei Mängeln bleiben bestehen.',
          ],
        },
        {
          title: '12. Konto beenden',
          body: [
            'Du kannst dein Konto jederzeit unter [Konto, Datenschutz](/konto/datenschutz) löschen. Laufende Mitgliedschaften kündigst du zuerst. Hast du eine Seite, verkauft sie ab dem Antrag nichts mehr, und ihre Mitgliedschaften enden nach der bezahlten Zeit. Einzeln Gekauftes behalten deine Käufer. Belege behalten wir, solange das Gesetz es verlangt.',
            'Wir können den Vertrag mit einer Frist von 30 Tagen kündigen, bei schweren Verstössen sofort. Guthaben, das dir als Creator zusteht, zahlen wir aus, sobald offene Erstattungen und Rückbuchungen geklärt sind.',
          ],
        },
        {
          title: '13. Änderungen',
          body: [
            'Ändern wir diese Bedingungen wesentlich, sagen wir es dir mindestens 30 Tage vorher per E-Mail. Bist du nicht einverstanden, kannst du dein Konto bis dahin beenden.',
          ],
        },
        {
          title: '14. Recht und Gericht',
          body: [
            'Es gilt Schweizer Recht. Wohnst du in der EU, bleiben die zwingenden Schutzrechte deines Wohnlandes bestehen. Zuständig ist das Gericht am Sitz der Betreiberin, für Konsumentinnen und Konsumenten auch das Gericht an ihrem Wohnort.',
          ],
        },
      ],
    },
  },
});
