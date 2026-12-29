# Individuelle Creator-Websites in Ovateo

Unter **Studio → Meine Seite → Website-Editor** (`/studio/website`) können Inhaber ihre Website gestalten. Von der bisherigen Seite unter `/seite` und vom Design unter `/studio/design` führt ebenfalls ein Link dorthin. Die [HTML-Demo](./Ovateo-Studio.html) bleibt eine eigenständige Vorschau mit Beispieldaten.

## Was mit bestehenden Seiten passiert

Die Migration legt eine eigene Tabelle `creator_websites` an. Sie ändert keine vorhandene Seite. Solange kein individuelles Design veröffentlicht wurde, liefert Ovateo den bisherigen Aufbau aus `pages`, `page_sections` und `themes` aus. Auch das Öffnen des Editors erzeugt noch keinen Datenbankeintrag.

Der erste Entwurf übernimmt Profil, verfügbare Bilder, Farben, unterstützte Menüeinträge und die vorhandenen Abschnitte. „Vergleichen“ zeigt die klassische Darstellung. Die beiden Layouts lassen sich getrennt bearbeiten. Profil, Beiträge, Preise, Mitgliedschaften, Domain und Kaufabwicklung bleiben gemeinsam. Ein kopierter Text im neuen Layout lässt sich unabhängig vom Profil ändern.

| Aktion | Wirkung |
| --- | --- |
| Entwurf sichern | Speichert nur die private Fassung. |
| Vorschau | Zeigt den Entwurf als Gast, Follower oder Mitglied einer gewählten Stufe. Die API filtert die Inhalte für diese Ansicht. |
| Veröffentlichen | Prüft Version, Linkziele, Bildzuordnung, Kontraste, zweiten Faktor und bei der ersten Veröffentlichung die bestehende Checkliste. Erst die Bestätigung schaltet um. |
| Versionen → Zur klassischen Seite wechseln | Zeigt sofort wieder den klassischen Aufbau. Der letzte individuelle Stand wird im Verlauf abgelegt. Ein gesicherter Entwurf bleibt erhalten. |
| Frühere Version laden | Öffnet eine frühere individuelle Fassung zur Bearbeitung. „Klassische Seite“ übernimmt den aktuellen klassischen Aufbau. |
| Entwurf verwerfen | Entfernt den privaten Entwurf. Die öffentliche Website bleibt gleich. |

Bei gleichzeitiger Bearbeitung schützt eine Revisionsnummer vor Überschreiben. Beim Wechsel von der klassischen Seite prüft die API zusätzlich den Stand von Profil, Theme und Startseite. Pro Creator bleiben bis zu 20 vorherige Veröffentlichungsstände und 16 eigene Vorlagen erhalten. Der Creator-Export enthält die Website als `website.json`.

## Gestaltung

- **Vorlagen** bietet 16 Designs, eine leere Startseite und eigene Vorlagen. Neue Websites starten mit **Klassisch**. Gesicherte Entwürfe und veröffentlichte Websites behalten ihre Vorlage. Über **Versionen → Klassische Seite als Entwurf übernehmen** kannst du auch das bisherige Profillayout übernehmen. Ein Vorlagenwechsel ordnet die Startseite neu und behält eigene Texte, Links und Unterseiten.
- **Aufbau** bietet 19 Abschnittstypen, darunter **Beitrag**, **Beiträge**, **Q & A**, **Wunschliste** und **Vereinsheft**. Ein Abschnitt kann mehrfach vorkommen, verschoben, kopiert, ausgeblendet oder auf eine andere Seite gesetzt werden. Menülinks und Buttons folgen einem verschobenen Abschnitt.
- **Stil** enthält zwölf Farbstile, eigene Farben, Schriften, Abstände, Buttons, Menü, Logo, Fusszeile und Einstellungen für die Beitragsansicht.
- **Seiten** verwaltet die Startseite und bis zu 31 Unterseiten. Beim Ändern einer Adresse speichert Ovateo die bisherige Adresse als Weiterleitung.
- **Links** verbindet die Website mit Ovateo und externen Zielen. Beim Auge öffnet sich die Ansicht. Das Plus fügt den Bereich an der ausgewählten Stelle ein.

### Geteilte Ansicht, Titel, Menü und Fusszeile

In jeder Vorlage bleibt das Titelbild links bis zum Seitenende stehen, wenn der Titelbereich mit der Anordnung **Geteilt** an erster Stelle steht und die Website mindestens 850 Pixel breit ist. In schmaleren Ansichten steht das Bild über dem Inhalt. Im Studio zählt die Breite der Vorschau.

Unter **Aufbau → Titelbereich → Kanäle** kannst du in jeder Vorlage festlegen, welche öffentlichen Netzwerke unter dem Titel, dem Text oder den Buttons erscheinen. Wähle Symbole, Namen oder beides und passe die Symbolgrösse an. Die Kanäle können der Ausrichtung des Titelbereichs folgen oder unabhängig davon links, zentriert oder rechts stehen.

Auf der Startseite erscheinen die Kanäle automatisch im ersten sichtbaren Titelbereich. Du kannst sie dort ausblenden und in weiteren Titelbereichen oder auf Unterseiten einzeln aktivieren. Ohne sichtbaren Titelbereich bleiben die Links am Ende der Startseite erreichbar.

- Unter **Aufbau** steht die **Titelgrösse (px)** direkt bei der Überschrift jedes Abschnitts. Gib einen Wert von 12 bis 140 ein oder nutze den Schieberegler unter **Titel gestalten**. Dort kannst du auch die Titelfarbe ändern. Ein leeres Feld übernimmt die Vorgabe der Vorlage. Auf kleinen Geräten werden sehr grosse Überschriften verkleinert.
- Unter **Aufbau → Titelbereich → Bildausschnitt** kannst du das Bild horizontal und vertikal verschieben und bis auf 300 % vergrössern. Hat das Bild auf einer Achse keinen Überstand, vergrössere es zuerst. **Bildausschnitt zurücksetzen** zentriert es bei 100 %. Das Original bleibt erhalten.
- **Stil → Automatische Abschnitte** erscheint für vorhandene Serien, Live-Kanäle, Empfehlungen und Finanzierungsziele. Hier lassen sich die Titelgrössen und, bei Karten, die Hintergrundflächen getrennt einstellen.
- **Stil → Navigation → Menü → Kompakt** bietet eine vertikale oder horizontale Anordnung. Horizontale Menüs umbrechen bei wenig Platz. Bisherige Kompaktmenüs bleiben vertikal.
- **Stil → Fusszeile** bietet einen eigenen Titel, Text, Schriftgrössen, Farben, Ausrichtung, Innenabstand und eine Trennlinie. Unter **Links → Fuss** lassen sich zusätzlich die Links bearbeiten. Die Ovateo-Leiste mit Sprachauswahl und rechtlichen Links bleibt erhalten.

### Logo und Farbe

Unter **Stil → Logo** lässt sich eine SVG-, PNG-, JPG- oder WebP-Datei auswählen. Für SVGs erzeugt der Browser eine transparente Bilddatei mit bis zu 1600 Pixeln an der längsten Seite. Das SVG selbst bleibt auf dem Gerät.

**Logofarbe anpassen** färbt alle sichtbaren Flächen einfarbig. Am besten eignen sich Logos mit transparentem Hintergrund. **Originalfarben wiederherstellen** entfernt die Färbung ohne erneuten Upload. Beim Übernehmen der klassischen Seite bleibt eine bereits gewählte SVG-Farbe erhalten.

### Einen Beitrag hervorheben oder mehrere Beiträge zeigen

Öffne **Aufbau → Hinzufügen** und suche nach „Beitrag“. Mit **Beitrag** hebst du einen einzelnen Beitrag hervor. Stelle unter **Inhalte auswählen** ein, ob automatisch der neueste, beliebteste, meistkommentierte oder älteste Beitrag erscheinen soll. Mit **Beitrag fest auswählen** bleibt deine Auswahl auch nach der nächsten Veröffentlichung erhalten. Unter **Beitrag gestalten** legst du fest, ob das Bild links oder rechts steht. Bei wenig Platz erscheint es über dem Text.

Mit **Beiträge** zeigst du mehrere Karten. Du kannst die gleiche Sortierung verwenden, eine Sammlung eingrenzen oder über **Eigene Auswahl** Beiträge selbst zusammenstellen und verschieben. Für **Beliebteste zuerst** zählen alle Reaktionen, bei Gleichstand die Kommentare. Für **Meistkommentierte zuerst** ist es umgekehrt. Bei gleichem Ergebnis steht der neuere Beitrag zuerst.

Unter **Karten gestalten** kannst du zwischen **Magazin** und **Klassisch** wechseln. Im Magazin bestimmst du Bildformat, Eckenradius, Kartenhintergrund, Titelgrösse und die Länge des Textauszugs. Datum, Reaktionen und Kommentarlink lassen sich einzeln ausblenden. Die Freigaben des Beitrags gelten weiterhin. Besucher sehen keine Bilder, Auszüge oder Zähler von gesperrten Beiträgen.

### Raster, Liste und Slider

Mit **Kartenhintergrund anzeigen** kannst du die Fläche hinter den Karten für jeden Abschnitt einzeln abschalten. Bilder, Konturen und die Farbe des Abschnitts bleiben erhalten.

Für **Beiträge**, **Mitgliedschaft**, **Forum**, **Chat**, **Shop** und **Kurse** kannst du den Link zur Übersicht links oder rechts unter den Karten oder **gegenüber dem Titel** platzieren. Die Slider-Navigation hat eine eigene Einstellung. Bei wenig Platz bricht die Titelzeile um. Fehlt der Titel, steht der Link rechts unter dem Inhalt. Für selbst angelegte Buttons findest du dieselbe Auswahl unter **Buttons & Links → Position der Buttons**.

Der **Forum**-Abschnitt zeigt aktuelle Themen. Für ein Forum ohne sichtbares Thema erscheint eine Karte mit dem Link zum Forum. Unter **Inhalte auswählen** kannst du nach Forum filtern und mit **Eigene Auswahl** einzelne Foren und Themen kombinieren. Zugriffsrechte gelten weiterhin.

Das Datum der Beitragskarten richtet sich nach der Zeitzone des Creator-Kontos und der Sprache der Seite. Neue Magazinkarten zeigen zum Beispiel **22. Dezember**. Bereits angelegte Abschnitte behalten das Zahlenformat **22.12.2026**, bis du es änderst.

Unter **Aufbau** einen Abschnitt öffnen oder in der Vorschau auf „Bearbeiten“ klicken. Bei Beiträgen, Mitgliedschaften, Shop, Kursen, Diskussionen, Chat-Räumen, Galerien, Linklisten, Terminen, Q & A, Wunschlisten und Vereinsheften lässt sich die **Darstellung** für jeden Abschnitt getrennt wählen. Ein Creator kann zum Beispiel die drei neuesten Beiträge als Slider zeigen und darunter einen zweiten Abschnitt mit ausgewählten Beiträgen als Raster anlegen.

| Darstellung | Einstellung |
| --- | --- |
| Raster (Grid) | Eine bis vier Spalten, auf kleinen Bildschirmen entsprechend weniger |
| Slider | Eine bis vier Karten gleichzeitig, bedienbar durch Ziehen mit Maus oder Stift, Wischen, Schaltflächen oder Pfeiltasten |
| Liste | Ein Eintrag pro Zeile |
| Grosse Karten | Ein breites Bild mit dem zugehörigen Text |

Unter **Mitgliedschaft → Angebote anzeigen** lassen sich alle Angebote, nur Mitgliedschaften, weitere Angebote oder einzeln ausgewählte Stufen anzeigen. Bei automatischer Auswahl lässt sich die Gesamtzahl im Slider begrenzen. Standardmässig bleiben alle Angebote enthalten. Ein Klick auf einen Stufenlink zeigt die Stufe im Editor. Die Kaufaktionen bleiben in der Vorschau gesperrt.

Unter **Stil → Beitragsseiten → Übersicht** lässt sich die separate Beitragsübersicht gestalten. „Wie im Studio“ übernimmt die bisherige Ansicht. Im Slider erscheinen die Pfeile nur, wenn weitere Karten ausserhalb des sichtbaren Bereichs liegen.

Unter **Stil → Bereichsseiten** stellst du die Übersichten für Mitgliedschaft, Shop, Kurse, Forum und Chat ein. Die Einstellung fürs Forum gilt auch für Themenlisten. Chatnachrichten und Kommentarverläufe behalten ihre Reihenfolge. Für Empfehlungen, Serien und Live-Kanäle gelten die Layouts direkt auf der Startseite.

Wunschliste und Vereinshefte, die bisher automatisch auf der Startseite erschienen, stehen beim Öffnen des Editors direkt unter **Aufbau**. Öffne den Abschnitt in der Liste oder klicke in der Vorschau auf **Bearbeiten**. Das bisherige Raster oder der Slider wird übernommen. Deine öffentliche Seite bleibt bis zur Veröffentlichung unverändert. Ausgeblendete, verschobene oder gelöschte Abschnitte werden nicht erneut hinzugefügt. Beim Löschen eines Abschnitts bleiben deine Wünsche und Vereinshefte im Studio erhalten.

- **Wunschliste** zeigt deine öffentlichen Wünsche. Wähle unter **Darstellung** den Slider, lege die Anzahl der Einträge und der gleichzeitig sichtbaren Karten fest und stelle bei Bedarf Navigation und automatischen Wechsel ein.
- **Vereinsheft** zeigt alle veröffentlichten Hefte oder ein einzelnes Heft. Solange kein Heft verfügbar ist, siehst du beim Bearbeiten eine Beispielkarte. Unter **Vereinsheft gestalten** wählst du Kartenstil, Bildformat, Buttontext und ein Hintergrundbild mit Bildausschnitt und Farbüberlagerung. Du kannst die Beschreibung ein- und ausblenden. Unter **Gestaltung → Fläche → Eigene Farben** legst du Hintergrund und Schriftfarbe fest.

Für einen Test mit vier Beiträgen **Einträge insgesamt** auf **4** und **Gleichzeitig sichtbar** auf **2** setzen. Bei voller Breite zeigt der Slider zunächst die Beiträge 1 und 2. Mit **Weiter** erscheinen 2 und 3, danach 3 und 4. Auf schmalen Bildschirmen sinkt die Zahl der gleichzeitig sichtbaren Karten automatisch.

Unter **Position der Slider-Navigation** stehen die Pfeile und der Zähler wahlweise links, zentriert oder rechts unter den Karten. **Gegenüber dem Titel** setzt sie in die Titelzeile. Bei wenig Platz rücken sie unter den Titel, bei einem leeren Titel rechts über die Karten. Bestehende Slider bleiben standardmässig zentriert. Die höchste Karte bestimmt die Höhe der übrigen Karten im Slider. Bei Mitgliedschaften stehen die Aktionen unten auf einer Linie.

Mit **Automatisch abspielen** wechselt der Slider nach jeweils 2 bis 30 Sekunden um eine Karte und beginnt am Ende wieder von vorn. Der voreingestellte Abstand beträgt 5 Sekunden. Du kannst ihn für jeden Abschnitt und jede Übersicht getrennt ändern. Ohne Aktivierung bleiben die Karten stehen. Besucher können den Wechsel pausieren und fortsetzen. Bei reduzierter Bewegung in den Systemeinstellungen startet der Slider erst mit **Abspielen**.

Unter **Grösse der Slider-Buttons** wählst du für jeden Slider zwischen 28 und 56 Pixeln. Die Voreinstellung ist 34 Pixel. Auf Touchscreens bleibt die Tippfläche mindestens 44 Pixel gross. Mit **Eckenradius der Slider-Buttons** bestimmst du die Rundung der Pfeile und der Pausentaste von 0 bis 28 Pixeln. Das gilt auch für die Beitragsübersicht und die Bereichsseiten. Der Rückgängig-Pfeil neben dem jeweiligen Regler setzt den Wert zurück.

### Rahmen und Trennlinien

Unter **Stil → Rahmen & Trennlinien** kannst du die Kartenrahmen auf der ganzen Website abschalten. Die Trennlinien zwischen den Abschnitten sind standardmässig aus. Die Einstellungen für den Kartenhintergrund bleiben davon unabhängig.

Unter **Aufbau → Abschnitt auswählen → Gestaltung** kannst du für einzelne Abschnitte von diesen Vorgaben abweichen. Mit **Stilvorgabe übernehmen** entfernst du die Ausnahme. Automatisch ergänzte Inhalte findest du unter **Stil → Automatische Abschnitte**. Die Fusszeile kann eine eigene Trennlinie behalten.

### Kommentare und Antworten

Unter **Stil → Beitragsseiten → Kommentare unter Beiträgen** bestimmst du die Anzeige für die Website. Die individuellen Kommentarfreigaben der Beiträge bleiben erhalten. Bei freigegebenen Beiträgen öffnet **Kommentieren** oder die Kommentarzahl direkt die Diskussion. Gäste gelangen nach der Anmeldung zu den Kommentaren zurück. Mit **Als Creator kommentieren** wechselst du im Editor zur echten Diskussion. Kommentare, Antworten und Moderationsaktionen gelten sofort, auch wenn der Website-Entwurf noch nicht veröffentlicht ist.

Die simulierten Ansichten als Gast, Follower oder Mitglied sind schreibgeschützt. Sie zeigen nur freigegebene Kommentare zu lesbaren Beiträgen. In der Beitragsübersicht kannst du nach Titeln und Schlagwörtern suchen.

### Inhalte im Editor ansehen

Ein Klick auf einen Beitrag, eine Sammlung, einen Forumsbereich, eine Diskussion, einen Chat-Raum, ein Produkt oder einen Kurs öffnet die Detailansicht im selben Vorschaufenster. Über „Zurück“ geht es wieder zur vorherigen Ansicht und zur zuletzt betrachteten Karte. Der Entwurf bleibt erhalten. Externe Websites öffnen sich weiterhin separat.

Die Vorschau von Diskussionen und Chats zeigt bis zu 50 der neuesten sichtbaren Antworten oder Nachrichten. Sie setzt keine Lesebestätigung. Zum Testen der Zugriffsrechte unter **Vorschau** zwischen Gast, Follower und Mitgliedsstufe wechseln. Käufe und das Schreiben von Nachrichten sind in der Vorschau deaktiviert.

## Beitragsübersicht und Empfehlungen

Unter **Stil → Beitragsseiten → Mitgliedschaft verschenken** kannst du die Karte ein- und ausblenden, einen kurzen Text schreiben, ein öffentliches Bild hochladen sowie Stufe und vorausgewählte Dauer festlegen. Zur Wahl stehen veröffentlichte Stufen mit Monatspreis, freigeschalteten Geschenken und ohne Platzlimit. Ist die gewählte Stufe nicht mehr verfügbar, bleibt die Karte verborgen. Fans können die Dauer an der Kasse ändern.

Auf `/beitraege` stehen die Suche und die beliebtesten Beiträge neben der Liste. Auf schmalen Geräten steht die Suche über den Beiträgen. Sortierung, Suche und Filter lassen sich kombinieren und über die Adresse teilen. Die Auswahl umfasst Beitragsarten, Zugang, Mitgliedsstufen, Veröffentlichungsjahr und bei abspielbaren Medien den Wiedergabestand. Es gelten immer die Rechte der Person, die den Link öffnet.

Nach der Diskussion eines Beitrags zeigen zwei getrennte Slider weitere Beiträge. Für **Ähnliche Posts** zählen gemeinsame Sammlungen, Schlagwörter und Wörter im Titel. Für **Beliebte Posts** zählen Reaktionen, bei Gleichstand Kommentare und Aktualität. Der geöffnete Beitrag und verborgene Beiträge sind ausgeschlossen.

## Beiträge, Diskussionen und Angebote verlinken

Für ein einzelnes Ziel unter **Links → Bereiche** den Platz wählen, dann „Einzelnes Ziel auswählen“ öffnen und nach Titel suchen. Ein Button im Titelbereich lässt sich auch unter **Aufbau → Titelbereich → Buttons & Links** verbinden. Für eine automatische Übersicht einen Abschnitt hinzufügen und die Auswahl nach Sammlung oder Forum begrenzen. Alternativ lässt sich die Reihenfolge einzelner Inhalte von Hand festlegen.

| Ziel | Adresse auf der Creator-Domain |
| --- | --- |
| Beiträge, einzelner Beitrag, Sammlung | `/beitraege`, `/beitrag/<slug>`, `/?sammlung=<slug>` |
| Forum, Bereich, Diskussion | `/forum`, `/forum/<bereich>`, `/forum/<bereich>/<thema>` |
| Chat und Raum | `/chat`, `/chat/<raum>` |
| Shop, Produkt und Kurse | `/shop`, `/produkt/<slug>`, `/kurse`, `/kurs/<slug>` |
| Angebote und einzelne Stufen | `/mitgliedschaft`, `/mitgliedschaft#stufe-<id>` |
| Separate Linkseite | `/links`, `/links/<slug>` |
| Eigene Unterseite | `/<slug>` |

Die neuen Übersichten und eigenen Unterseiten stehen nach dem Veröffentlichen des individuellen Designs bereit. Bestehende Plattformpfade sind reserviert. Ziele werden anhand des Typs und einer stabilen Kennung auf der aktuellen Domain aufgelöst. Alte Sprungziele wie `#abschnitt-posts` zeigen auf den entsprechenden Abschnitt oder bieten einen Link zum neuen Ziel.

Ein Link gibt keine Rechte frei. Die Website fragt die Zugriffsregeln der jeweiligen Inhalte ab. Entfernte oder nicht sichtbare Ziele verschwinden für die betroffenen Besucher. Beim erneuten Veröffentlichen weist der Editor auf fehlende Ziele hin. Bilder aus der öffentlichen Mediathek sind über ihre Bildadresse öffentlich. Geschützte Dateien gehören in zugriffsbeschränkte Beiträge oder Kurse.
