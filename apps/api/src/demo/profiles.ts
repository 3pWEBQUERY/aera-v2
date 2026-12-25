import type { DEMO_CREATORS } from '@aera/core/demo';
import type { CreatorType } from '@aera/core/onboarding';

type Entry = [title: string, text: string];

export interface Profile {
  handle: keyof typeof DEMO_CREATORS;
  name: string;
  types: CreatorType[];
  color: string;
  bio: string;
  portrait: string;
  scene: string;
  motif: string;
  audio?: [file: string, title: string];
  tiers: [string, string, string];
  story: Entry;
  comment: string;
  tip: Entry;
  notebook: Entry;
  exercise: Entry;
  poll: [question: string, string, string, string];
  course: string;
  lessons: [Entry, Entry, Entry];
  feedback: string;
  goal: Entry;
}

export const profiles: Profile[] = [
  {
    handle: 'demo-mira',
    name: 'Mira Vale',
    types: ['music'],
    color: '#963855',
    bio: 'Elektronische Musik aus Zürich. Unter meinen Beats hörst du das Tram, das Treppenhaus und manchmal den Regen am Fenster.',
    portrait: 'weg-mitgliedschaft.jpg',
    scene: 'weg-produkt.jpg',
    motif: 'Nachtbus',
    audio: ['mira.mp3', 'Nachtbus · Erste Skizze'],
    tiers: ['Studio-Pass', 'Soundcheck', 'Regieplatz'],
    story: [
      'Wie ein Tram zum Bass wurde',
      'In der Kurve am Bellevue hält die Linie 11 für einen Moment einen Ton. Zu Hause habe ich die Aufnahme zwei Oktaven tiefer gelegt. Erst als ich die Kick stummgeschaltet habe, konnte man die Schienen wieder hören. So bleibt es jetzt.',
    ],
    comment: 'Ich fahre jeden Morgen durch diese Kurve. Morgen höre ich genauer hin!',
    tip: [
      'Eine Minute Raumklang',
      'Lass den Recorder nach dem letzten Ton noch eine Minute laufen. Ich lege diese Minute unter meine Schnitte. Dann bricht der Raum zwischen zwei Takes nicht plötzlich ab.',
    ],
    notebook: [
      'Die zweite Spur läuft rückwärts',
      'Im Refrain zieht ein leises Zischen zum ersten Schlag. Das ist der Schluss der Tramaufnahme, rückwärts abgespielt. Die Lautstärke steigt erst auf den letzten zwei Zählzeiten.',
    ],
    exercise: [
      'Ein Loop aus drei Haltestellen',
      'Such in einer Aufnahme einen kurzen Schlag, eine lange Fläche und einen Ton mit deutlicher Höhe. Setze den Schlag auf eins und drei, zieh die Fläche über zwei Takte und lass den Ton erst im vierten Takt antworten.',
    ],
    poll: [
      'Welches Geräusch soll den nächsten Track eröffnen?',
      'Ein Velofreilauf',
      'Regen auf Blech',
      'Ein öffnendes Garagentor',
    ],
    course: 'Vom Stadtgeräusch zum ersten Beat',
    lessons: [
      [
        'Klangkarte anlegen',
        'Nimm dieselbe Umgebung aus drei Abständen auf. Notiere pro Aufnahme den Klang, den du zuerst hörst, und einen, der erst beim zweiten Hören auffällt.',
      ],
      [
        'Den Puls finden',
        'Klopfe zur gleichmässigsten Bewegung mit. Schneide vier Schläge aus und setze den Anfang kurz vor die erste Spitze der Wellenform.',
      ],
      [
        'Acht Takte arrangieren',
        'Beginne mit dem Puls, schicke nach zwei Takten eine zweite Spur hinein und nimm in Takt sieben beide für einen Schlag weg. Hör den Übergang mit Kopfhörern ab.',
      ],
    ],
    feedback: 'Mix-Feedback zu deinem Track',
    goal: [
      'Ein Mikrofon für die Nachtlinie',
      'Mit einem kleinen Stereomikrofon möchte ich die letzte Fahrt vom See bis zum Depot aufnehmen.',
    ],
  },
  {
    handle: 'demo-yuna',
    name: 'Yuna Park',
    types: ['photography'],
    color: '#24645e',
    bio: 'Analoge Strassenfotografie aus Basel. Ich zeige die ganze Rolle, auch die Bilder zwischen zwei Treffern.',
    portrait: 'yuna-park.jpg',
    scene: 'weg-beitrag.jpg',
    motif: 'Veloschatten',
    tiers: ['Filmrolle', 'Dunkelkammer', 'Edition'],
    story: [
      'Drei Minuten an der Ecke',
      'Erst war da nur eine Wand. Dann fuhr jemand auf dem Velo vorbei und der Schatten des Vorderrads berührte für den Bruchteil einer Sekunde die Fuge im Beton. Auf der Rolle sind noch sieben fast gleiche Bilder. Dieses hier darf bleiben.',
    ],
    comment: 'Die Fuge habe ich erst beim zweiten Blick entdeckt. Jetzt sehe ich nur noch sie.',
    tip: [
      'Eine Brennweite für den ganzen Samstag',
      'Ich lasse das zweite Objektiv zu Hause. So kenne ich schon nach ein paar Strassen den Bildrand, bevor ich die Kamera hebe.',
    ],
    notebook: [
      'Warum Bild 17 aus der Serie fiel',
      'Die Person auf Bild 17 schaut direkt zu mir. Für sich genommen ist es mein Lieblingsbild. Zwischen den leeren Plätzen wirkt der Blick aber wie ein Schluss, darum liegt der Abzug separat.',
    ],
    exercise: [
      'Kontaktbogen für einen Platz',
      'Bleib für zwölf Bilder am selben Ort. Mach je vier Aufnahmen auf Augenhöhe, nahe am Boden und mit dem Rücken zum ursprünglichen Motiv. Markiere erst am nächsten Morgen ein Bild pro Reihe.',
    ],
    poll: ['Wohin geht der nächste Fotospaziergang?', 'Rheinhafen', 'Markthalle', 'Dreispitz'],
    course: 'Eine Stadt in fünf Bildern',
    lessons: [
      [
        'Licht lesen',
        'Geh einmal um einen Häuserblock. Zeichne auf einer kleinen Karte ein, wo Licht und Schatten zusammentreffen. Wähle eine dieser Kanten als roten Faden.',
      ],
      [
        'Abstand wechseln',
        'Fotografiere eine Übersicht, zwei mittlere Einstellungen und zwei Details. Achte darauf, dass die gewählte Kante in jedem Bild wiederkehrt.',
      ],
      [
        'Abzüge ordnen',
        'Lege fünf kleine Abzüge auf den Tisch. Tausche Anfang und Ende und prüfe, in welcher Richtung sich dein Blick von selbst weiterbewegt.',
      ],
    ],
    feedback: 'Bildkritik für deine Fotoserie',
    goal: [
      'Eine offene Dunkelkammer',
      'Für den nächsten freien Labortag fehlen Papier und zwei Wannen. Die ersten Abzüge hängen wir im Hof auf.',
    ],
  },
  {
    handle: 'demo-kobalt',
    name: 'Atelier Kobalt',
    types: ['art'],
    color: '#244dc3',
    bio: 'Siebdruck aus Bern. Wir mischen Farben, drucken kleine Auflagen und sammeln die schönsten Fehldrucke.',
    portrait: 'atelier-kobalt.jpg',
    scene: 'weg-nachricht.jpg',
    motif: 'Blau auf Lachs',
    tiers: ['Farbprobe', 'Werkbank', 'Auflage'],
    story: [
      'Drei Millimeter daneben',
      'Beim zweiten Farbdurchgang hat sich die Papierkante gelöst. Neben dem Blau stand ein weisser Streifen, genau so breit wie die Linie in der Zeichnung. Wir haben die Anschläge versetzt und die übrigen 29 Blätter genauso gedruckt.',
    ],
    comment: 'Den weissen Streifen würde ich auch in die nächste Serie mitnehmen.',
    tip: [
      'Farbreste mit Gedächtnis',
      'Wir streichen einen Rest jeder Mischung auf das Papier der Auflage und schreiben die Gewichte auf die Rückseite. Getrocknet sieht der Ton oft ganz anders aus als im Glas.',
    ],
    notebook: [
      'Kobalt auf warmem Papier',
      'Der erste Abzug auf Creme war fast violett. Wir haben die zweite Fläche durch ein helles Grün ersetzt und die Zwischenräume grösser gemacht. Erst dann wirkte das Blau wieder kühl.',
    ],
    exercise: [
      'Passermarken zum Nachzeichnen',
      'Zeichne ausserhalb deines Motivs oben links und unten rechts ein feines Kreuz. Kopiere beide Markierungen auf jede Farbebene. Prüfe am Fenster, ob sich die Kreuze exakt decken.',
    ],
    poll: ['Welche Farbe soll über das Blau?', 'Aprikose', 'Schwefelgelb', 'Flaschengrün'],
    course: 'Zweifarbiger Druck am Küchentisch',
    lessons: [
      [
        'Form vereinfachen',
        'Zeichne ein Motiv aus einer grossen Fläche und drei kleinen Formen. Schneide die grosse Form aus einer Papierschablone aus.',
      ],
      [
        'Die zweite Ebene',
        'Pause die kleinen Formen auf ein neues Blatt durch. Lass eine davon in die erste Fläche ragen, damit ein dritter Farbton entstehen kann.',
      ],
      [
        'Eine Mini-Auflage',
        'Lege drei Bögen an dieselbe markierte Ecke. Tupfe die erste Farbe sparsam durch die Schablone. Lass sie trocknen und drucke die zweite Ebene darüber.',
      ],
    ],
    feedback: 'Besprechung deines Druckentwurfs',
    goal: [
      'Ein Trockengestell für grosse Formate',
      'Im neuen Gestell hätten vierzig frische A2-Drucke Platz. Dann bleibt der Tisch für die zweite Farbe frei.',
    ],
  },
  {
    handle: 'demo-zimmer',
    name: 'Zimmerlautstärke',
    types: ['podcast'],
    color: '#975025',
    bio: 'Joris und Finn aus Hamburg. Gespräche mit Menschen hinter der Bühne, vom ersten Soundcheck bis zum letzten Bus.',
    portrait: 'zimmerlautstaerke.jpg',
    scene: 'weg-trinkgeld.jpg',
    motif: 'Nach dem Gespräch',
    audio: ['zimmer.mp3', 'Unsere neue Titelmelodie'],
    tiers: ['Abspann', 'Nachgespräch', 'Redaktion'],
    story: [
      'Die Frage nach dem letzten Song',
      'Welcher Song soll laufen, wenn die Halle leer ist? Unsere Gästin dachte so lange nach, dass Finn schon zur nächsten Karte griff. Dann fing sie an, das Lied zu summen, das ihre Schwester ihr früher auf Kassette aufgenommen hatte. Die Pause bleibt in der Folge.',
    ],
    comment: 'Solche Pausen sind der Grund, warum ich euch gern im Zug höre.',
    tip: [
      'Eine Karte bleibt leer',
      'Auf dem Tisch liegen sechs Karten. Auf die letzte schreiben wir während der Aufnahme ein Wort, das unser Gast selbst benutzt hat. Daraus entsteht fast immer die beste Nachfrage.',
    ],
    notebook: [
      'Was wir diesmal herausgeschnitten haben',
      'Im ersten Schnitt haben wir zwölf Minuten über unseren eigenen Proberaum gesprochen. Jetzt hört man davon nur die quietschende Tür. Das reicht als Übergang zum Gespräch mit der Hausmeisterin.',
    ],
    exercise: [
      'Fünf Fragen für ein erstes Interview',
      'Frag nach dem ersten Geräusch des Tages, einem Gegenstand im Raum, einer überraschenden Panne, einem stillen Helfer und dem letzten Handgriff vor Feierabend. Markiere die Frage, die eine konkrete Szene ausgelöst hat.',
    ],
    poll: [
      'Wen sollen wir hinter der Bühne besuchen?',
      'Die Lichttechnikerin',
      'Den Tourkoch',
      'Die Fahrerin des Nachtbusses',
    ],
    course: 'Interviews, die ins Erzählen führen',
    lessons: [
      [
        'Einstieg vorbereiten',
        'Suche vor dem Gespräch einen Gegenstand, den dein Gegenüber jeden Tag benutzt. Bitte darum, dir die letzte Benutzung Schritt für Schritt zu erzählen.',
      ],
      [
        'Nachfragen üben',
        'Höre die erste Minute ohne Stift. Greife dann ein Verb auf und frage, was unmittelbar davor passiert ist.',
      ],
      [
        'Stille schneiden',
        'Exportiere zwei kurze Fassungen derselben Antwort mit verschieden langen Pausen. Spiele sie jemandem vor und frage, in welcher die Person nachdenklich klingt.',
      ],
    ],
    feedback: 'Schnittnotizen zu deiner Podcastfolge',
    goal: [
      'Unterwegs mit zwei Mikrofonen',
      'Wir wollen eine Folge im leeren Konzertsaal aufnehmen. Zwei mobile Stative und lange Kabel fehlen noch.',
    ],
  },
  {
    handle: 'demo-kika',
    name: 'Kika spielt',
    types: ['streamer', 'gaming'],
    color: '#7b39bd',
    bio: 'Indie-Games, chaotische Koop-Abende und ein Chat, der meistens vor mir weiss, wo der Schlüssel liegt.',
    portrait: 'pixel-profil.webp',
    scene: 'pixel-motiv.webp',
    motif: 'Nachtschicht',
    tiers: ['Lobby', 'Koop-Crew', 'Regiepult'],
    story: [
      'Der Chat hat das Licht ausgemacht',
      'Wir steckten seit zwanzig Minuten in einem Zimmer mit vier Lampen fest. Dann schrieb jemand, ich solle einfach alle ausschalten. Im Dunkeln konnte man die Karte an der Decke lesen. Nie wieder spiele ich ein Rätselspiel ohne euch.',
    ],
    comment: 'Ich war fest überzeugt, dass es etwas mit dem Teppich zu tun hat.',
    tip: [
      'Die leiseste Taste im Raum',
      'Bevor ich live gehe, nehme ich zehn Sekunden mit Stimme und Tastatur auf. Heute hat es gereicht, das Mikro eine Handbreit zu drehen. Die Leertaste klingt endlich leiser als ich.',
    ],
    notebook: [
      'Mein Ablauf vor dem ersten Raid',
      'Ich öffne die nächste Übertragung kurz ohne Ton, lese die Kanalregeln und frage im Chat nach einem gemeinsamen Gruss. Heute war es ein dreifaches Miau.',
    ],
    exercise: [
      'Szenenplan für den ersten Stream',
      'Schreibe für Start, Spiel, Pause und Ende je eine Zeile mit sichtbaren Fenstern, Tonquellen und der Taste zum Wechseln. Gehe den Plan in einer lokalen Probeaufnahme durch.',
    ],
    poll: [
      'Was spielen wir am Freitag?',
      'Ein Rätsel im Duo',
      'Ein gemütliches Aufbauspiel',
      'Drei kurze Demos',
    ],
    course: 'Dein erster moderierter Spieleabend',
    lessons: [
      [
        'Drei Szenen bauen',
        'Lege Begrüssung, Spiel und Pause als separate Szenen an. Prüfe in jeder Szene anhand einer Aufnahme, ob private Fenster ausserhalb des Bildes bleiben.',
      ],
      [
        'Eine Entscheidung abgeben',
        'Plane eine Weggabelung ein, an der der Chat abstimmt. Formuliere vorab zwei kurze Optionen und eine Frage für die Wartezeit.',
      ],
      [
        'Den Abend abschliessen',
        'Sichere den überraschendsten Moment als Clip. Frage die Runde nach ihrem Highlight und vergleiche die beiden Zeitpunkte.',
      ],
    ],
    feedback: 'Feedback zu deinem Stream-Layout',
    goal: [
      'Eine zweite Kamera fürs Bastelpult',
      'Damit seht ihr beim Tastaturbau neben dem Spiel auch die Schalter und meine Hände von oben.',
    ],
  },
  {
    handle: 'demo-elias',
    name: 'Elias Kern',
    types: ['writing'],
    color: '#946024',
    bio: 'Kurzgeschichten aus Luzern. Donnerstags öffne ich mein Notizbuch und zeige, wie sich eine Szene beim Überarbeiten verändert.',
    portrait: 'satz-profil.webp',
    scene: 'satz-motiv.webp',
    motif: 'Die gelbe Maschine',
    tiers: ['Randnotiz', 'Lesekreis', 'Schreibzimmer'],
    story: [
      'Der Satz, der auf dem Balkon blieb',
      '«Um halb acht stellte sie einen zweiten Stuhl hinaus.» Das war gestern der letzte Satz einer langen Geschichte. Heute ist es der erste. Plötzlich will ich wissen, wen sie erwartet und warum die Lehne des anderen Stuhls nass ist.',
    ],
    comment: 'Ich habe direkt das Geräusch der Stuhlbeine auf den Platten im Ohr.',
    tip: [
      'Dialoge auf dem Heimweg',
      'Lies deinen Dialog laut und nimm ihn auf. Hör ihn beim Spazieren noch einmal an. Wo du den Satz beim Sprechen umgebaut hast, lohnt sich ein zweiter Blick auf die Seite.',
    ],
    notebook: [
      'Ein Kapitel ohne Namen',
      'In der ersten Fassung hiessen beide Brüder Max. Ich wollte sie später umbenennen. Inzwischen weiss ich an jedem Satz, wer gerade spricht, und die Verwechslung ist Teil der Geschichte geworden.',
    ],
    exercise: [
      'Die Postkarte aus der Zukunft',
      'Schreib acht Zeilen aus dem nächsten Sommer. Erwähne genau zwei Dinge, die heute noch im Zimmer stehen, und verschweige, was mit dem dritten geschehen ist. Lies die Karte einer Person vor und frag, was ihr fehlt.',
    ],
    poll: [
      'Welcher Fund soll die nächste Geschichte auslösen?',
      'Ein fremder Hausschlüssel',
      'Eine leere Kassette',
      'Ein Zettel im Mantel',
    ],
    course: 'Kurzprosa auf einer Seite',
    lessons: [
      [
        'Einen Ort setzen',
        'Beschreibe einen Raum in vier Sätzen. Verwende pro Satz einen anderen Sinn und lass die handelnde Person vorerst vor der Tür.',
      ],
      [
        'Eine Störung einbauen',
        'Lass die Figur hereinkommen und einen Gegenstand an der falschen Stelle entdecken. Zeige die erste Reaktion in einer Handlung.',
      ],
      [
        'Das Ende verschieben',
        'Streiche den letzten erklärenden Satz. Lies die Geschichte laut und ergänze an der Stelle mit der grössten Pause ein einziges konkretes Detail.',
      ],
    ],
    feedback: 'Lektorat für deine erste Seite',
    goal: [
      'Eine Lesung im Waschsalon',
      'Das Geld geht in die Raummiete und den Druck eines kleinen Hefts, das alle mitnehmen können.',
    ],
  },
  {
    handle: 'demo-amina',
    name: 'Amina läuft',
    types: ['fitness', 'coaching', 'community'],
    color: '#b04822',
    bio: 'Laufrunden rund um Thun. Ich sammle stille Wege, zeichne Höhenprofile und organisiere gemeinsame Feierabendläufe.',
    portrait: 'grat-profil.webp',
    scene: 'grat-motiv.webp',
    motif: 'Über dem Nebel',
    tiers: ['Startlinie', 'Laufgruppe', 'Gipfelrunde'],
    story: [
      'Der Moment, als der See verschwand',
      'Unten am Wasser war alles grau. Nach der letzten Kurve sahen wir plötzlich nur noch die Bergspitzen und ein geschlossenes Nebelmeer. Auf dem Rückweg haben wir an jeder Abzweigung geschaut, wann der See wieder auftaucht.',
    ],
    comment: 'An der kleinen Bank oberhalb der Kurve mache ich immer mein erstes Foto.',
    tip: [
      'Der Brunnen als Treffpunkt',
      'Beim Gruppenlauf fotografiere ich den Treffpunkt aus der Richtung, aus der man vom Bahnhof kommt. Das Bild mit dem roten Brunnen hat gestern mehr geholfen als die Adresse.',
    ],
    notebook: [
      'Warum meine Karte drei Farben hat',
      'Grün sind die Abschnitte, auf denen wir nebeneinander reden können. Orange markiert schmale Wege. Blau sind Stellen, an denen sich die ganze Gruppe wieder trifft.',
    ],
    exercise: [
      'Ein Routenblatt für eure nächste Runde',
      'Zeichne vom Bahnhof aus eine Schleife mit zwei möglichen Rückwegen. Ergänze für jede Abzweigung ein sichtbares Merkmal, den Belag und die nächste Haltestelle.',
    ],
    poll: [
      'Welche Feierabendrunde zeichne ich als Nächstes?',
      'Am See entlang',
      'Die Waldschleife',
      'Durch die Altstadt',
    ],
    course: 'Eine eigene Laufrunde kartieren',
    lessons: [
      [
        'Start und Ziel',
        'Wähle einen gut erkennbaren Startpunkt. Notiere den Weg von der nächsten ÖV-Haltestelle in zwei Sätzen.',
      ],
      [
        'Wegmarken sammeln',
        'Gehe deine Runde ab und fotografiere jede unklare Abzweigung aus Laufrichtung. Ordne die Bilder anschliessend der Karte zu.',
      ],
      [
        'Die Karte testen',
        'Gib die Skizze einer zweiten Person und lass dir den Verlauf erklären. Wo sie zögert, ergänze ein Foto oder eine kurze Notiz.',
      ],
    ],
    feedback: 'Kartencheck für deine Gruppenrunde',
    goal: [
      'Eine gedruckte Laufkarte für Thun',
      'Die ersten fünfzig faltbaren Karten mit den Lieblingsrunden der Gruppe sollen in der Quartierbibliothek ausliegen.',
    ],
  },
  {
    handle: 'demo-kruste',
    name: 'Kruste & Zeit',
    types: ['education', 'community'],
    color: '#8f482f',
    bio: 'Ich bin Doro. In meiner kleinen Backstube in Winterthur führe ich Buch über Teige, die sich selten an die Uhr halten.',
    portrait: 'kruste-profil.webp',
    scene: 'kruste-motiv.webp',
    motif: 'Sonntagsbrot',
    tiers: ['Anschnitt', 'Backstube', 'Ofenrunde'],
    story: [
      'Das Brot mit dem Blatt',
      'Das Muster ist aus einem schiefen Schnitt entstanden. Ich habe auf jeder Seite drei kleine Linien ergänzt und den Laib in den Ofen geschoben. Beim Aufgehen hat sich die Mitte zu einer dicken Blattrippe geöffnet.',
    ],
    comment: 'Ich warte schon auf die Bilder von den nächsten Mustern!',
    tip: [
      'Ein Gummiband fürs Glas',
      'Direkt nach dem Auffrischen ziehe ich ein Gummiband auf Höhe des Sauerteigs um das Glas. So sehe ich beim Vorbeigehen, wie weit er gestiegen ist.',
    ],
    notebook: [
      'Zwei Laibe, eine halbe Stunde Abstand',
      'Der erste Laib stand hoch und riss an der Seite. Beim zweiten hatte sich die Oberfläche schon leicht gewölbt und der Schnitt ging gleichmässig auf. Auf dem Backzettel steht jetzt auch die Raumtemperatur.',
    ],
    exercise: [
      'Backprotokoll für zwei Versuche',
      'Notiere Mehl, Wasser, Startzeit und Raumtemperatur für beide Teige. Verändere beim zweiten Versuch nur die Ruhezeit. Vergleiche Höhe, Kruste und Poren auf Fotos vom selben Platz.',
    ],
    poll: ['Welches Brot soll als Nächstes in den Ofen?', 'Dunkles Roggenbrot', 'Olivenfocaccia', 'Nussbrot'],
    course: 'Das eigene Hausbrot dokumentieren',
    lessons: [
      [
        'Die Ausgangslage',
        'Übertrage dein Lieblingsrezept in eine Tabelle. Schreibe alle Mengen in Gramm auf und gib jeder Mehlsorte eine eigene Zeile.',
      ],
      [
        'Den Teig beobachten',
        'Fotografiere den Teig nach dem Mischen und vor dem Formen in derselben Schüssel. Notiere, wo die ersten Luftblasen sichtbar wurden.',
      ],
      [
        'Den Anschnitt lesen',
        'Schneide den ausgekühlten Laib mittig auf. Zeichne die Verteilung der grossen Poren ab und markiere eine Veränderung für den nächsten Versuch.',
      ],
    ],
    feedback: 'Brotbesprechung anhand deiner Fotos',
    goal: [
      'Ein langer Tisch für offene Backtage',
      'An einem gemeinsamen Tisch können sechs Leute gleichzeitig formen und die Teige direkt vergleichen.',
    ],
  },
  {
    handle: 'demo-noel',
    name: 'Noel Senn',
    types: ['video', 'photography'],
    color: '#156478',
    bio: 'Dokumentarfilm aus der Zentralschweiz. Hier teile ich Drehbücher, Standortnotizen und die Geschichten hinter ruhigen Bildern.',
    portrait: 'see-profil.webp',
    scene: 'see-motiv.webp',
    motif: 'Das rote Boot',
    tiers: ['Kinoplatz', 'Rohschnitt', 'Filmteam'],
    story: [
      'Ein Boot und sieben Minuten Nebel',
      'Wir hatten auf die erste Fähre gewartet. Noch bevor sie kam, trieb dieses rote Boot in die Bildmitte. Ich habe die Kamera stehen lassen, bis der Nebel die Berge wieder zugedeckt hat. Davon bleiben im Film elf Sekunden.',
    ],
    comment: 'Die Spiegelung sieht aus wie ein zweites Boot unter Wasser.',
    tip: [
      'Zwei Sekunden nach der Bewegung',
      'Lass die Aufnahme weiterlaufen, nachdem jemand aus dem Bild gegangen ist. Im Schnitt entscheide ich dann, ob wir der Person folgen oder noch kurz am Ort bleiben.',
    ],
    notebook: [
      'Der Schnitt liegt im Geräusch',
      'Beim Übergang vom See in die Werkstatt hört man den Hobel schon über dem Wasser. Das rhythmische Schaben passt genau zu den Ruderschlägen aus der Einstellung davor.',
    ],
    exercise: [
      'Drehplan für einen Ort am Morgen',
      'Plane eine Totale vor Sonnenaufgang, eine Nahaufnahme der ersten Bewegung und ein Schlussbild mit unverändertem Horizont. Halte pro Einstellung Dauer, Ton und einen möglichen Anschluss fest.',
    ],
    poll: [
      'Welchen Teil des Drehs soll ich zeigen?',
      'Die Motivsuche',
      'Den Originalton',
      'Die Farbkorrektur',
    ],
    course: 'Ein Kurzfilm aus drei Einstellungen',
    lessons: [
      [
        'Das erste Bild',
        'Suche einen festen Standpunkt mit sichtbarem Vordergrund. Nimm eine Totale auf und beobachte, aus welcher Richtung Bewegung ins Bild kommt.',
      ],
      [
        'Der Anschluss',
        'Wähle ein Detail aus der Bewegung. Filme es aus der Nähe in derselben Richtung und nimm eine separate Tonspur des Ortes auf.',
      ],
      [
        'Der letzte Blick',
        'Kehre zum ersten Standpunkt zurück. Schneide vom Detail auf die veränderte Totale und lasse den Ton über den Schnitt hinweg laufen.',
      ],
    ],
    feedback: 'Sichtung deines Kurzfilms',
    goal: [
      'Eine Leinwand für das Wanderkino',
      'Die faltbare Leinwand soll in den Zug passen. Die erste Vorführung ist am Seeufer geplant.',
    ],
  },
  {
    handle: 'demo-dachbeet',
    name: 'Dachbeet mit Jule',
    types: ['community', 'education'],
    color: '#39703f',
    bio: 'Ein Dachgarten mitten in Basel. Hier tauschen wir Saatgut, vergleichen Tomatensorten und planen die nächste Ernte.',
    portrait: 'beet-profil.webp',
    scene: 'beet-motiv.webp',
    motif: 'Ernte in sechs Farben',
    tiers: ['Keimling', 'Gartenrunde', 'Dachkollektiv'],
    story: [
      'Die gestreifte Tomate war zuerst reif',
      'Alle haben auf die roten gewartet. Dabei war die grün gestreifte längst weich und duftete schon beim Pflücken. Beim Blindtest hat sie drei von fünf Stimmen bekommen. Nächstes Jahr bekommt sie den grossen Topf.',
    ],
    comment: 'Ich bringe zum nächsten Tausch die kleinen gelben Birnentomaten mit.',
    tip: [
      'Etiketten für die zweite Saison',
      'Ich fotografiere jeden Topf mit seinem Schild direkt nach dem Einsetzen. Wenn die Schrift im August verblasst, finde ich die Sorte über die Position auf dem Foto wieder.',
    ],
    notebook: [
      'Schatten um vier',
      'Auf der Westseite wandert der Schatten des Kamins genau über die Mitte des Beets. Die beiden Töpfe am Rand hatten fast doppelt so viele Früchte. Im nächsten Plan rückt die Tomatenreihe einen Platz weiter.',
    ],
    exercise: [
      'Sortenkarte für den Saatguttausch',
      'Schreib Sorte, Herkunft, Farbe bei Reife und Datum der ersten Ernte auf eine Karte. Lass Platz für eine Geschmacksnotiz und klebe ein Foto der aufgeschnittenen Frucht dazu.',
    ],
    poll: ['Was soll ins freie Hochbeet?', 'Bunte Randen', 'Buschbohnen', 'Eine Reihe essbare Blüten'],
    course: 'Dein Beet auf einem Quadratmeter',
    lessons: [
      [
        'Sonnenstunden kartieren',
        'Zeichne ein Raster mit neun Feldern. Markiere morgens, mittags und abends, welche Felder direkte Sonne bekommen.',
      ],
      [
        'Pflanzen verteilen',
        'Übertrage die Abstände von den Saatguttüten auf dein Raster. Plane hohe Pflanzen so, dass die kleinen daneben noch Licht bekommen.',
      ],
      [
        'Ein Erntetagebuch führen',
        'Trage wöchentlich ein Foto und die geerntete Menge pro Feld ein. Vergleiche zum Saisonende die ertragreichsten Felder mit deiner Sonnenkarte.',
      ],
    ],
    feedback: 'Rückmeldung zu deinem Beetplan',
    goal: [
      'Eine Saatgutbibliothek im Quartier',
      'Wir sammeln für ein Schubladenregal und Papiertütchen, damit die Sorten vom Dach im ganzen Viertel wachsen können.',
    ],
  },
];
