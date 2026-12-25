import type { IconName } from '@/components/icons';

type Audience = 'Creator' | 'Mitglieder' | 'Konto';
export interface Article {
  slug: string;
  title: string;
  intro: string;
  steps: string[];
  path: string;
  action: string;
  hint?: string;
}

function topic(slug: string, title: string, icon: IconName, audience: Audience, articles: Article[]) {
  return { slug, title, icon, audience, articles };
}

export const topics = [
  topic('einstieg', 'Erste Schritte', 'discover', 'Creator', [
    {
      slug: 'seite-veroeffentlichen',
      title: 'Wie veröffentliche ich meine Seite?',
      intro:
        'Bevor du deine Adresse teilst, kannst du deine Seite als Entwurf einrichten und aus Sicht deiner Fans prüfen.',
      steps: [
        'Öffne «Meine Seite». Ergänze den Namen und erzähle in einem kurzen Satz, was Fans bei dir finden.',
        'Gehe die offenen Punkte der Checkliste durch. Richte unter «Konto» im Bereich «Sicherheit» eine Authenticator-App oder einen Passkey ein.',
        'Öffne die Vorschau und prüfe den sichtbaren Teil deines ersten Beitrags und deine Angebote.',
        'Wähle «Seite veröffentlichen». Öffne deine öffentliche Adresse in einem privaten Browserfenster, um die Seite ohne Anmeldung zu sehen.',
      ],
      hint: 'Fehlen nur die kostenpflichtigen Angebote? Prüfe den Stand deiner Auszahlung. Die Freigabe der Angebote erfolgt separat.',
      path: '/seite',
      action: 'Meine Seite öffnen',
    },
    {
      slug: 'studio',
      title: 'Wo finde ich die Funktionen im Studio?',
      intro:
        'Auf deiner Seite stellst du zusammen, was Besucher sehen. Im Studio verwaltest du Inhalte, Angebote und deine Community.',
      steps: [
        'Wechsle ins Studio und öffne die Suche in der Seitenleiste. Am Computer geht das auch mit Strg und K oder auf dem Mac mit ⌘ und K.',
        'Suche nach einem Bereich wie «Design» oder «Domain». Auf dem Smartphone findest du weitere Bereiche unter «Mehr».',
        'Fehlt ein Bereich, prüfe die aktivierten Funktionen in den Einstellungen. Arbeitest du im Team, hängt der Zugriff auch von deiner Rolle ab.',
      ],
      path: '/studio',
      action: 'Studio öffnen',
    },
    {
      slug: 'abschnitte',
      title: 'Meine Startseite in Abschnitte aufteilen',
      intro:
        'Mit Abschnitten kannst du zum Beispiel erst deine Arbeit vorstellen und darunter die Mitgliedschaften zeigen.',
      steps: [
        'Öffne «Meine Seite» und gehe zu den Abschnitten.',
        'Wähle «Abschnitt hinzufügen» und die gewünschte Art, etwa eine Liste mit häufigen Fragen.',
        'Ergänze Titel und Inhalte. Prüfe in der Vorschau, ob die Reihenfolge auf dem Smartphone gut lesbar ist.',
      ],
      path: '/seite',
      action: 'Seite bearbeiten',
    },
  ]),
  topic('gestaltung', 'Profil & Design', 'art', 'Creator', [
    {
      slug: 'bilder',
      title: 'Profilbild und Titelbild anpassen',
      intro: 'Du kannst den Ausschnitt nach dem Hochladen jederzeit ändern. Das Original bleibt erhalten.',
      steps: [
        'Öffne «Meine Seite». Wähle am Profilbild oder Titelbild die Option zum Hinzufügen oder Ändern und wähle deine Datei.',
        'Öffne «Profilbild anpassen» oder «Titelbild anpassen». Ziehe das Bild in den gewünschten Ausschnitt und stelle die Grösse über den Zoom ein.',
        'Wähle «Übernehmen». Prüfe die Vorschau auf breiten und schmalen Bildschirmen.',
      ],
      hint: 'Halte Gesichter und Schrift möglichst nahe der Bildmitte. Je nach Bildschirm ist am Rand unterschiedlich viel Platz.',
      path: '/seite',
      action: 'Bilder anpassen',
    },
    {
      slug: 'logo',
      title: 'Logo hochladen und die Farbe ändern',
      intro:
        'Dein Logo erscheint direkt vor dem Namen deiner Seite. Für eine einstellbare Farbe brauchst du eine SVG-Datei.',
      steps: [
        'Öffne im Studio «Design» und scrolle zu «Logo».',
        'Wähle dein Logo. Verwende eine Datei mit transparentem Hintergrund, damit keine Fläche um das Motiv sichtbar ist.',
        'Bei einer SVG-Datei kannst du die einfarbige Darstellung aktivieren und die Farbe auswählen. Schalte sie wieder aus, um die Originalfarben zu sehen.',
      ],
      path: '/studio/design',
      action: 'Zum Design',
    },
    {
      slug: 'farben',
      title: 'Farben, Schrift und Seitenlayout wählen',
      intro: 'Im Designbereich siehst du, wie sich deine Auswahl auf die öffentliche Seite auswirkt.',
      steps: [
        'Wähle eine Akzentfarbe für hervorgehobene Elemente und eine Schrift für deine Seite.',
        'Entscheide dich für einen eigenen Hintergrund oder die helle, dunkle oder automatische Darstellung. Bei einer Warnung erhöhe den Kontrast zwischen Text und Hintergrund.',
        'Vergleiche die geteilte Ansicht und das breite Titelbild. Warte vor dem Verlassen der Seite, bis deine Änderungen gespeichert sind.',
      ],
      path: '/studio/design',
      action: 'Design anpassen',
    },
  ]),
  topic('beitraege', 'Beiträge & Inhalte', 'writing', 'Creator', [
    {
      slug: 'erster-beitrag',
      title: 'Einen Beitrag schreiben und veröffentlichen',
      intro: 'Ein öffentlicher erster Beitrag zeigt neuen Besuchern, welche Inhalte sie erwarten können.',
      steps: [
        'Öffne «Beiträge» und erstelle einen Beitrag. Gib ihm einen Titel und schreibe eine kurze Einleitung.',
        'Füge Bilder oder Dateien hinzu und warte, bis die Uploads abgeschlossen sind.',
        'Wähle bei «Wer sieht den Beitrag?» die Option «Alle». Prüfe die Vorschau und veröffentliche den Beitrag.',
      ],
      path: '/studio/beitraege',
      action: 'Beiträge öffnen',
    },
    {
      slug: 'zugang',
      title: 'Wer darf meinen Beitrag lesen?',
      intro: 'Du kannst den Zugang pro Beitrag festlegen und einzelne Stufen auswählen.',
      steps: [
        'Öffne den Beitrag zur Bearbeitung und suche «Wer sieht den Beitrag?».',
        'Wähle «Alle» für öffentliche Inhalte oder «Follower, kostenlos» für Personen, die deiner Seite folgen.',
        'Wähle für einen exklusiven Beitrag «Mitglieder». Markiere unter «Welche Stufen?» jede Stufe, die Zugang erhalten soll.',
        'Speichere und prüfe die Vorschau als Besucher und als Mitglied der gewählten Stufe.',
      ],
      path: '/studio/beitraege',
      action: 'Zugang prüfen',
    },
    {
      slug: 'sammlung',
      title: 'Eine Serie als Sammlung anbieten',
      intro: 'Mit einer Sammlung finden Fans zusammengehörende Beiträge auch später wieder.',
      steps: [
        'Öffne «Sammlungen» und erstelle eine Sammlung mit einem eindeutigen Titel.',
        'Öffne die zugehörigen Beiträge und wähle unter «Sammlungen» deine Serie aus.',
        'Prüfe bei jedem Beitrag die Sichtbarkeit. Die Zuordnung zur Serie allein schaltet einen geschützten Beitrag nicht frei.',
      ],
      path: '/studio/sammlungen',
      action: 'Sammlungen öffnen',
    },
  ]),
  topic('angebote', 'Stufen & Angebote', 'memberships', 'Creator', [
    {
      slug: 'mitgliedschaft',
      title: 'Eine Mitgliedschaft mit Stufen anbieten',
      intro:
        'Jede Stufe hat einen eigenen Preis und eigene Vorteile. Fans sehen diese Angaben auf deiner Seite.',
      steps: [
        'Öffne «Angebote» im Studio und erstelle eine neue Stufe.',
        'Gib der Stufe einen Namen, lege den Preis fest und beschreibe die Vorteile möglichst konkret. Zum Beispiel «Jeden Freitag eine neue Gitarrenlektion».',
        'Ergänze bei Bedarf ein Bild und eine Probezeit. Wähle «Fertigstellen».',
        'Prüfe den Bereich «Mitgliedschaften» auf deiner Seite. Sind kostenpflichtige Stufen noch verborgen, prüfe die Auszahlung.',
      ],
      path: '/studio/angebote',
      action: 'Angebote verwalten',
    },
    {
      slug: 'probezeit',
      title: 'Probezeit und eigenen Hinweis einstellen',
      intro:
        'Die gewählte Dauer ist für die Probezeit massgebend. Den Text auf der Mitgliedschaftskarte bestimmst du selbst.',
      steps: [
        'Öffne «Neue Stufe» oder «Stufe bearbeiten» und wähle unter «Probezeit» die gewünschte Dauer.',
        'Trage unter «Eigener Text zur Probezeit» deinen Hinweis ein. Achte darauf, dass die genannte Dauer mit der Auswahl übereinstimmt.',
        'Speichere die Stufe und prüfe die Mitgliedschaftskarte. Für den Standardtext lösche den eigenen Hinweis und speichere erneut.',
      ],
      path: '/studio/angebote',
      action: 'Stufen bearbeiten',
    },
    {
      slug: 'kartenbild',
      title: 'Bilder für Mitgliedschaftskarten zuschneiden',
      intro: 'Das Bild kann über dem Text oder hinter dem gesamten Karteninhalt erscheinen.',
      steps: [
        'Öffne eine Stufe und lade ein Kartenbild hoch.',
        'Wähle die Position. Über dem Text erhält das Bild einen breiten Ausschnitt. Beim Hintergrund liegt der Text auf dem Motiv.',
        'Öffne «Kartenbild anpassen». Verschiebe das Motiv und ändere den Zoom im angezeigten Rahmen.',
        'Wähle «Übernehmen», speichere die Stufe und prüfe, ob Preis und Vorteile gut lesbar bleiben.',
      ],
      path: '/studio/angebote',
      action: 'Karten gestalten',
    },
  ]),
  topic('netzwerke', 'Social Media & Streams', 'stream_tools', 'Creator', [
    {
      slug: 'social-media',
      title: 'Instagram, X, Facebook und TikTok verlinken',
      intro:
        'Zeige deine sozialen Profile direkt auf deiner Creator-Seite. Du kannst die Links einzeln ändern oder entfernen.',
      steps: [
        'Öffne «Design» und gehe zu «Links zu sozialen Netzwerken».',
        'Wähle das soziale Netzwerk und gib deinen Benutzernamen oder die vollständige Profiladresse ein. Bei X funktionieren auch Adressen von Twitter.',
        'Falls «Verbinden» angeboten wird, kannst du das Profil direkt beim Anbieter auswählen. Prüfe nach der Rückkehr die Adresse und bestätige sie.',
        'Öffne deine Seite in einem privaten Fenster und folge dem Link. Prüfe, ob Fans ohne deine Anmeldung zum richtigen Profil gelangen.',
      ],
      hint: 'Der Profilimport übernimmt nur deine öffentliche Adresse. Ovateo veröffentlicht keine Beiträge für dich.',
      path: '/studio/design#netzwerke',
      action: 'Soziale Profile bearbeiten',
    },
    {
      slug: 'streaming',
      title: 'Twitch, YouTube oder Kick verbinden',
      intro:
        'Mit einer Kanalverknüpfung können Fans deinen Kanal auch dann auf deiner Seite finden, wenn du gerade offline bist.',
      steps: [
        'Öffne «Kanäle» im Studio. Schalte bei Bedarf die Streaming-Funktionen ein.',
        'Wähle den Anbieter, melde dich dort mit dem Konto deines Kanals an und bestätige den Zugriff.',
        'Prüfe nach der Rückkehr den Kanalnamen und die Einstellungen für die Live-Anzeige.',
        'Zum Entfernen öffne die Optionen des verknüpften Kanals, wähle «Trennen» und bestätige die Auswahl.',
      ],
      path: '/studio/kanaele',
      action: 'Kanäle verwalten',
    },
    {
      slug: 'linkseite',
      title: 'Eine Link-Seite für meine Bio erstellen',
      intro:
        'Auf einer Link-Seite sammelst du mehrere Ziele hinter einer Adresse für deine Social-Media-Bio.',
      steps: [
        'Öffne im Studio den Bereich für Link-Seiten.',
        'Füge einen Baustein für soziale Netzwerke oder einzelne Links hinzu. Gib den Links kurze, verständliche Namen.',
        'Teste jedes Ziel in der Vorschau und kopiere die öffentliche Adresse deiner Link-Seite in deine Bio.',
      ],
      path: '/studio/links',
      action: 'Link-Seite öffnen',
    },
  ]),
  topic('domains', 'Domains & Suche', 'globe', 'Creator', [
    {
      slug: 'eigene-domain',
      title: 'Eigene Domain bei Namecheap verbinden',
      intro:
        'Für deine Hauptdomain brauchst du einen A-Eintrag und einen TXT-Nachweis. Für eine Subdomain wie www zeigt Ovateo stattdessen CNAME und TXT an.',
      steps: [
        'Öffne «Domain» im Studio und bestätige bei Bedarf deinen zweiten Faktor. Gib die gewünschte Adresse ein und wähle «Verbinden».',
        'Aktiviere «Hostnamen für Namecheap anzeigen». Öffne bei Namecheap «Domain List» → «Manage» → «Advanced DNS» → «Host Records». Wenn deine Nameserver bei einem anderen Anbieter liegen, ändere die Einträge dort.',
        'Für beispiel.ch trägst du beim A Record als Host @ und als Wert die IP aus dem Studio ein. Für www.beispiel.ch nimmst du stattdessen einen CNAME mit Host www und dem angezeigten Ziel.',
        'Ergänze einen TXT Record. Der Host ist _ovateo für die Hauptdomain oder _ovateo.www für www. Kopiere den individuellen TXT-Wert unverändert aus dem Studio. Lass Einträge für E-Mail stehen.',
        'Speichere die Änderungen beim Anbieter. Wähle im Studio «Jetzt prüfen». Sobald beide Einträge sichtbar sind, wird das HTTPS-Zertifikat automatisch angefordert.',
      ],
      hint: 'Namecheap hängt die Domain selbst an. Wenn du beispiel.ch ins Host-Feld schreibst, entsteht beispiel.ch.beispiel.ch. Ändere in diesem Fall den Host auf @.',
      path: '/studio/domain',
      action: 'DNS-Einträge anzeigen',
    },
    {
      slug: 'dns-pruefen',
      title: 'Warum steht meine Domain auf «Wartet auf DNS»?',
      intro:
        'Vergleiche die Einträge beim Anbieter mit der Tabelle im Studio. Die Adresse und der Eigentumsnachweis werden getrennt geprüft.',
      steps: [
        'Prüfe zuerst die Schreibweise. Deine Hauptdomain und die Adresse mit www sind zwei verschiedene Namen.',
        'Fehlt der Zieleintrag, kontrolliere das Host-Feld. Bei einem falschen Ziel prüfe alte A-, AAAA- oder CNAME-Einträge für genau diesen Host. Bei Cloudflare wähle für den Eintrag «Nur DNS».',
        'Fehlt der TXT-Nachweis, prüfe den Namen mit dem Unterstrich und kopiere den aktuellen Wert aus dem Studio. Nach dem Entfernen und erneuten Verbinden ändert sich der Wert.',
        'Warte, bis der DNS-Anbieter die Änderung ausliefert. Nutze «Jetzt prüfen». Sobald «Zertifikat in Arbeit» erscheint, stimmen die Einträge.',
      ],
      path: '/studio/domain',
      action: 'Domain prüfen',
    },
    {
      slug: 'suchmaschinen',
      title: 'Titel und Beschreibung für Suchmaschinen bearbeiten',
      intro: 'Der Titel und eine kurze Beschreibung helfen Besuchern, die richtige Seite zu erkennen.',
      steps: [
        'Öffne im Studio die Einstellungen für die Suche.',
        'Gib einen eindeutigen Titel und eine kurze Beschreibung deiner Inhalte ein. Erwähne den Namen, unter dem dich Fans kennen.',
        'Prüfe das Vorschaubild und speichere deine Angaben. Suchmaschinen entscheiden selbst, wann und wie sie die Vorschau aktualisieren.',
      ],
      path: '/studio/suche',
      action: 'Angaben bearbeiten',
    },
  ]),
  topic('verkaufen', 'Shop & Einnahmen', 'shop', 'Creator', [
    {
      slug: 'auszahlung',
      title: 'Warum fehlen meine bezahlten Angebote?',
      intro: 'Deine Seite kann bereits öffentlich sein, während die Einrichtung der Auszahlung noch läuft.',
      steps: [
        'Öffne die Checkliste deiner Seite und prüfe «Auszahlung einrichten».',
        'Bestätige bei Bedarf deinen zweiten Faktor. Folge dem Link zu Stripe und schliesse die dort angezeigten offenen Schritte ab.',
        'Kehre zu Ovateo zurück. Prüfe nach der Bestätigung, ob die Stufe fertiggestellt oder das Produkt veröffentlicht ist und der passende Abschnitt auf deiner Seite steht.',
      ],
      path: '/seite',
      action: 'Checkliste öffnen',
    },
    {
      slug: 'waren',
      title: 'Handgemachte Waren verkaufen und verschicken',
      intro:
        'Du kannst neben einem Tutorial die fertige Arbeit anbieten. Ein Schal lässt sich etwa als Einzelstück oder als Auftragsarbeit mit Wunschstickerei verkaufen.',
      steps: [
        'Speichere zuerst unter «Versand» ein Versandprofil oder eine Abholung. Erst danach kannst du physische Produkte anlegen. Gib die Lieferzeit und die Länder als zweistellige Codes an. Für eine Abholung trägst du Ort und Zeiten ein. Der Grundpreis gilt pro Bestellung. Der Gewichtspreis kommt pro angebrochenem Kilogramm dazu.',
        'Wähle im Studio «Angebote», dann «Produkt anlegen» und «Physisches Produkt». Ergänze Fotos, Beschreibung und Preis. Lege für jede Kombination aus Farbe und Grösse eine Variante an.',
        'Für Lagerware trägst du die gesamte Stückzahl einschliesslich der bereits verkauften Stücke ein. Für Auftragsarbeiten gibst du an, wie viele du gleichzeitig herstellen kannst. Ein Platz wird wieder frei, wenn der Auftrag versandbereit ist.',
        'Füge unter «Personalisierung» bei Bedarf ein Feld für den Wunschtext mit Aufpreis hinzu. Über «Unter Beiträgen und Videos zeigen» kannst du dein Tutorial auswählen.',
        'Veröffentliche das Produkt. Du organisierst den Versand und bezahlst das Porto selbst. Eine bezahlte Bestellung erscheint im Studio unter «Bestellungen». Dort kannst du den Lieferschein drucken, den Status aktualisieren und die Sendungsnummer eintragen.',
        'Käufer können unter «Bestellungen» eine Rückgabe anfragen. Prüfe die Anfrage und bestätige den Wareneingang erst nach der Prüfung der Rücksendung. Die Erstattung löst du separat aus.',
      ],
      path: '/studio/versand',
      action: 'Versand einrichten',
    },
    {
      slug: 'monatspaket',
      title: 'Ein Monatspaket für zahlende Mitglieder anbieten',
      intro:
        'Ein Paket pro Monat ist im Preis der ausgewählten Stufe enthalten. Die Versandkosten übernimmst du.',
      steps: [
        'Speichere zuerst ein Profil für Standardversand. Lege danach ein physisches Produkt ohne Personalisierung an. Einzelstücke, Express und Abholung sind für Monatspakete ausgeschlossen.',
        'Wähle unter «Kollektion, Aktion und Mitgliedervorteile» die veröffentlichte Stufe aus. Achte darauf, dass der Preis deiner Stufe die Waren und das Porto deckt.',
        'Nach der ersten Zahlung können Mitglieder auf der Produktseite die gewünschte Variante auswählen, die Lieferadresse angeben und das Monatspaket aktivieren. Es entsteht keine weitere Abbuchung.',
        'Der erste Auftrag entsteht bei der Anmeldung. Für spätere Lieferungen prüft Ovateo die Mitgliedschaft und den Bestand erneut. Unter «Bestellungen» können Mitglieder künftige Pakete abbestellen, ohne die Mitgliedschaft zu kündigen.',
      ],
      path: '/studio/angebote',
      action: 'Angebote öffnen',
    },
    {
      slug: 'download',
      title: 'Ein digitales Produkt zum Download anbieten',
      intro: 'Biete Dateien wie ein Album, eine Vorlage oder ein E-Book einzeln im Shop an.',
      steps: [
        'Erstelle unter «Angebote» ein neues Produkt und wähle «Dateien zum Herunterladen».',
        'Ergänze Produktname, Beschreibung und Preis. Lade die Dateien hoch und warte, bis die Prüfung beendet ist.',
        'Prüfe die Auswahl vor der Veröffentlichung. Wenn du später Dateien austauschst, erhalten auch bisherige Käufer die aktuelle Fassung.',
      ],
      path: '/studio/angebote',
      action: 'Zum Shop',
    },
  ]),
  topic('community', 'Community & Nachrichten', 'community', 'Creator', [
    {
      slug: 'mitglieder',
      title: 'Ein Mitglied im Studio finden',
      intro: 'Wenn ein Fan keinen Zugang hat, prüfe zuerst Konto und Mitgliedschaft.',
      steps: [
        'Öffne im Studio «Mitglieder» und suche die Person mit den Angaben, die sie bei der Anmeldung verwendet hat.',
        'Prüfe, ob die Mitgliedschaft noch läuft und welche Stufe gewählt wurde.',
        'Vergleiche die Stufe mit der Freigabe des betroffenen Beitrags. Bitte den Fan, die verwendete E-Mail-Adresse im eigenen Konto zu prüfen.',
      ],
      path: '/studio/mitglieder',
      action: 'Mitglieder öffnen',
    },
    {
      slug: 'postfach',
      title: 'Auf eine Nachricht antworten',
      intro: 'Im Postfach findest du deine Gespräche mit Fans.',
      steps: [
        'Öffne das Postfach im Studio und wähle das Gespräch aus.',
        'Prüfe vor dem Senden den Namen der Person und schreibe deine Antwort.',
        'Für eine Nachricht an mehrere Personen öffne stattdessen «Rundnachrichten» und prüfe dort die gewählte Zielgruppe.',
      ],
      path: '/studio/postfach',
      action: 'Postfach öffnen',
    },
  ]),
  topic('mitglied-sein', 'Meine Mitgliedschaften', 'heart', 'Mitglieder', [
    {
      slug: 'folgen',
      title: 'Einem Creator folgen oder Mitglied werden',
      intro: 'Kostenloses Folgen und eine bezahlte Stufe geben dir unterschiedlichen Zugang.',
      steps: [
        'Öffne die öffentliche Creator-Seite. Wähle «Kostenlos folgen», um die für Follower freigegebenen Beiträge zu sehen.',
        'Für zusätzliche Vorteile vergleiche unter «Mitgliedschaften» die Stufen. Prüfe Preis, Zeitraum und eine mögliche Probezeit.',
        'Wähle deine Stufe und folge den Schritten an der Kasse. Verwende die E-Mail-Adresse deines bestehenden Kontos.',
      ],
      path: '/mitgliedschaften',
      action: 'Mitgliedschaften öffnen',
    },
    {
      slug: 'kuendigen',
      title: 'Wie kündige ich eine Mitgliedschaft?',
      intro: 'Verwalte jede Mitgliedschaft in dem Konto, mit dem du sie abgeschlossen hast.',
      steps: [
        'Öffne «Mitgliedschaften» und wähle den betreffenden Creator.',
        'Wähle die Kündigung und gehe bis zur Bestätigung weiter. Falls dir eine Alternative angeboten wird, kannst du trotzdem kündigen.',
        'Kontrolliere anschliessend das angezeigte Enddatum. Bei einer bezahlten Mitgliedschaft bleibt der Zugang bis zum Ende des bezahlten Zeitraums bestehen.',
      ],
      path: '/mitgliedschaften',
      action: 'Mitgliedschaften verwalten',
    },
  ]),
  topic('bibliothek', 'Käufe & Zugang', 'library', 'Mitglieder', [
    {
      slug: 'kauf-finden',
      title: 'Wo finde ich meine gekauften Dateien?',
      intro: 'Ein Einzelkauf gehört zu dem Konto, das du an der Kasse verwendet hast.',
      steps: [
        'Melde dich mit der E-Mail-Adresse an, an die deine Kaufbestätigung ging.',
        'Öffne «Käufe» und suche den passenden Creator und das Produkt.',
        'Öffne den Kauf und wähle die gewünschte Datei. Falls der Kauf fehlt, prüfe, ob du ein zweites Konto verwendest.',
      ],
      path: '/kaeufe',
      action: 'Meine Käufe öffnen',
    },
    {
      slug: 'gesperrt',
      title: 'Ein Beitrag ist trotz Mitgliedschaft gesperrt',
      intro: 'Es kann am gewählten Konto, an der Stufe oder an einem separaten Einzelkauf liegen.',
      steps: [
        'Öffne «Mitgliedschaften» und prüfe, ob der Creator mit einer aktiven Stufe aufgeführt ist.',
        'Vergleiche die Stufe mit dem Zugangshinweis am Beitrag. Manche Inhalte verkauft der Creator separat.',
        'Wenn die Stufe stimmt, melde dich erneut an und öffne den Beitrag. Sende dem Creator bei Rückfragen den Link zum Beitrag und den Namen deiner Stufe.',
      ],
      path: '/mitgliedschaften',
      action: 'Zugang prüfen',
    },
  ]),
  topic('sicherheit', 'Anmeldung & Sicherheit', 'shield', 'Konto', [
    {
      slug: 'zweiter-faktor',
      title: 'Zwei-Faktor-Anmeldung einrichten',
      intro:
        'Ein Passkey oder ein Code aus einer Authenticator-App schützt dein Konto zusätzlich. Als Creator brauchst du einen zweiten Faktor zum Veröffentlichen.',
      steps: [
        'Öffne «Konto» → «Sicherheit». Für einen Passkey wähle «Passkey hinzufügen» und bestätige die Einrichtung auf deinem Gerät.',
        'Für eine Authenticator-App öffne die Einrichtung und scanne den QR-Code mit der App. Gib den aktuellen sechsstelligen Code in Ovateo ein.',
        'Bewahre die Wiederherstellungscodes getrennt vom Telefon an einem sicheren Ort auf. Jeder Code kann nur einmal verwendet werden.',
      ],
      hint: 'Teile weder den QR-Code noch Anmelde- oder Wiederherstellungscodes mit anderen Personen. Auch der Support benötigt diese Angaben nicht.',
      path: '/konto/sicherheit',
      action: 'Sicherheit öffnen',
    },
    {
      slug: 'anmeldung',
      title: 'Ich komme nicht in mein Konto',
      intro: 'Prüfe, ob bereits der Anmeldelink fehlt oder erst der zweite Schritt scheitert.',
      steps: [
        'Fordere auf der Anmeldeseite einen neuen Link an. Prüfe die Schreibweise der E-Mail-Adresse und den Spam-Ordner. Öffne die neueste Nachricht.',
        'Falls der Code aus der Authenticator-App abgelehnt wird, prüfe die automatische Uhrzeit auf dem Telefon und den ausgewählten Ovateo-Eintrag.',
        'Verwende alternativ einen eingerichteten Passkey oder wähle «Wiederherstellungscode verwenden». Hast du keinen verfügbaren Faktor mehr, kontaktiere den Support mit einer Beschreibung des Problems.',
      ],
      path: '/anmelden',
      action: 'Zur Anmeldung',
    },
  ]),
];

export const articles = topics.flatMap((t) =>
  t.articles.map((article) => ({ ...article, topic: t.slug, category: t.title })),
);
export const popular = [
  'seite-veroeffentlichen',
  'mitgliedschaft',
  'social-media',
  'eigene-domain',
  'auszahlung',
  'anmeldung',
].map((slug) => articles.find((a) => a.slug === slug)!);

function normalize(text: string) {
  return text
    .toLowerCase()
    .replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe')
    .replaceAll('ü', 'ue')
    .replaceAll('ß', 'ss')
    .replaceAll('2fa', 'zwei-faktor')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
export function search(query: string) {
  const words = normalize(query).split(' ').filter(Boolean);
  if (!words.length) return [];
  return articles
    .map((article) => {
      const title = normalize(article.title);
      const content = normalize([article.category, article.intro, ...article.steps, article.hint].join(' '));
      const score = words.reduce(
        (sum, word) => sum + (title.includes(word) ? 5 : content.includes(word) ? 1 : 0),
        0,
      );
      return {
        article,
        score,
        matches: words.every((word) => title.includes(word) || content.includes(word)),
      };
    })
    .filter((row) => row.matches)
    .sort((a, b) => b.score - a.score)
    .map((row) => row.article);
}
