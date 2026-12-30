import { legalTexts } from './types';

export const legalNl = legalTexts(({ operator, imprint, contact }) => ({
  updated: 'Bijgewerkt op',
  others: 'Meer wetteksten',
  names: {
    impressum: 'Colofon',
    datenschutz: 'Privacy',
    inhaltsrichtlinie: 'Inhoudsbeleid',
    nutzungsbedingungen: 'Gebruiksvoorwaarden',
  },
  pages: {
    impressum: {
      title: 'Colofon',
      lead: 'Gegevens van de aanbieder die Ovateo beheert en de verkopen via de kassa van Ovateo afhandelt.',
      sections: [
        {
          title: 'Aanbieder en contractspartij',
          body: imprint,
        },
        {
          title: 'Contactpersoon',
          body: [`E-mail: ${contact}`],
        },
        {
          title: 'Inhoud door makers',
          body: [
            'Makers zijn verantwoordelijk voor hun publicaties. U kunt inbreuken op uw rechten of ons [inhoudsbeleid](/inhaltsrichtlinie) zonder account [melden](/melden).',
          ],
        },
        {
          title: 'Afbeeldingen en films op de homepage',
          body: [
            'De startpagina bevat met AI gemaakte beelden en films en fictieve profielen. Bereik en inkomsten zijn niet gegarandeerd.',
          ],
        },
      ],
    },
    datenschutz: {
      title: 'Privacybeleid',
      lead: 'Welke data we verwerken, waarom, wie het ontvangt en wat je kunt beslissen.',
      sections: [
        {
          title: 'Wie is verantwoordelijk?',
          body: [
            `De verwerkingsverantwoordelijke is ${operator}. Voor privacyvragen kunt u terecht bij ${contact}.`,
            'De Zwitserse federale wet op de gegevensbescherming geldt. Wij volgen ook de Europese Algemene verordening gegevensbescherming (AVG) voor zover de verwerking binnen het toepassingsgebied valt.',
          ],
        },
        {
          title: 'Welke gegevens wij verwerken',
          body: [
            {
              list: [
                'Uw account bevat uw e-mailadres, schermnaam, afbeelding, taal, weergavevoorkeuren, passkeys en tweede factor. Ovateo bewaart geen inlogwachtwoord.',
                'Sessions: IP-adres, browser en tijd van het laatste gebruik, zodat u zich kunt inschrijven die niet van u zijn.',
                'Makers: geboortedatum, naam en inhoud van de pagina, en voor mensen onder de 18 jaar de naam en het e-mailadres van hun wettelijke voogd.',
                'Aankopen: wat u kocht, bedrag, valuta, ontvangstbewijzen, en het merk en de laatste vier cijfers van de kaart. We zien nooit het volledige kaartnummer.',
                'Gebruik met een account: wie je volgt, opmerkingen, reacties, peilingen, berichten, hoe ver je hebt gekeken of geluisterd en, terwijl je lid bent, op welke dagen je de pagina van de maker bezocht. De maker leert alleen dat je minder dan voorheen bezoekt. We verwijderen deze dagen na 90 dagen.',
                'Kanalen die makers linken op Twitch, YouTube en Kick: zie de sectie',
                'Wij bewaren uploads. In de afbeeldingen die we voor weergave maken, laten we cameragegevens zoals de locatie weg. Makers kunnen interne notities over leden bijhouden.',
                'Rapporten, contactformulierverzoeken en boekingsverzoeken.',
                'Videogesprekken: de tijd, het onderwerp en wanneer beide zijden in de kamer waren. Foto en geluid reizen gecodeerd van browser naar browser of via onze server en worden niet opgenomen. Als een maker een agenda verbindt, slaan we alleen op als ze bezet zijn.',
                'Groepssessies: de tijd, je plek en toen je in de kamer was. Iedereen in de groep ziet je naam en wat je ook deelt via je camera en microfoon. Foto en geluid reizen versleuteld van browser naar browser of via onze server en worden niet opgenomen.',
                'Downloads: wanneer u een beveiligd bestand downloadt, draagt het uw naam en een code. De maker kan het gebruiken om te zien wie het gedownload heeft.',
                'Podcast feeds: wanneer uw persoonlijke link voor het laatst werd gebruikt en, voor een dag, van hoeveel verbindingen.',
                'Technische logs: onze servers registreren verzoeken met het IP-adres om fouten en aanvallen op te sporen.',
                'Bevoegde teamleden kunnen berichten en bijlagen lezen en namens de pagina antwoorden. Betaalde vragen zijn zichtbaar in het betreffende forum. Bij directe videogesprekken kunnen anderen uw IP-adres zien.',
                'We bewaren cursusvoortgang en quizresultaten. We tellen bezoeken en klikken per dag en kunnen campagnegegevens en verwijscodes aan bestellingen koppelen. Aankopen, lidmaatschap en activiteit kunnen leiden tot gerichte berichten of beloningen. Beheer uw [meldingen](/konto/benachrichtigungen).',
                'We krijgen contactgegevens van wie een cadeau of uitnodiging stuurt en van makers die leden van Patreon importeren. Voor Instagram, Facebook, TikTok en X gebruiken we een tijdelijk token en bewaren we het linkvoorstel tien minuten. Alleen opgeslagen links worden gepubliceerd.',
              ],
            },
          ],
        },
        {
          title: 'Waarom, en op welke rechtsgrondslag',
          body: [
            {
              table: [
                ['Betreft', 'Grondslag'],
                ['Account, aankopen, lidmaatschappen, berichten, uitbetalingen', 'Contract met u'],
                ['Ontvangsten, boekhouding, belastingen', 'Wettelijke verplichting'],
                [
                  'Bescherming tegen fraude, malware en verboden inhoud',
                  'Ons gerechtvaardigd belang en wettelijke verplichtingen',
                ],
                ['E-mails over een makers nieuwe berichten', 'Uw toestemming bij het volgen'],
                [
                  'E-mails wanneer een maker live gaat',
                  'Uw toestemming bij het volgen, of uw lidmaatschap; u kunt zich op elk moment afmelden',
                ],
                ['Gekoppelde kanalen', 'Contract met de maker'],
                ['Meldingen op uw apparaten', 'Uw toestemming wanneer u ze aanzet'],
                ['Meten hoe setup wordt gebruikt', 'Uw vrijwillige toestemming'],
                ['Standpunten tellen zonder persoonsgegevens', 'Ons gerechtvaardigd belang'],
              ],
            },
            'U kunt de toestemming te allen tijde intrekken in uw [rekening](/konto/datenschutz) of met de link in de e-mail.',
          ],
        },
        {
          title: 'Wie ontvangt uw gegevens',
          body: [
            {
              list: [
                'Makers zien uw interacties en aankopen. Ledenlijsten vermelden het e-mailadres van leden en volgers die zich voor e-mail hebben aangemeld. Voor bestellingen krijgt de maker contactgegevens, adres, maatwerkkeuzes, verzendstatus en retourgegevens. De vervoerder krijgt de noodzakelijke bezorggegevens.',
                'Viewers van een livestream: als een maker streamt, kunnen ze uw naam en het bedrag tonen wanneer u tip, join of buy, inclusief in een leaderboard. Uw bericht met een tip kan verschijnen en voorlezen. Een persoon die berichten goedkeurt voor de maker kan het eerst zien.',
                '[Stripe](https://stripe.com/privacy) verzorgt betalingen, uitbetalingen, fraudepreventie en identiteitscontroles van makers en wettelijke vertegenwoordigers.',
                '[Resend](https://resend.com/legal/privacy-policy) krijgt het adres, onderwerp en bericht voor de verzending van e-mail en meldt bezorgproblemen en klachten.',
                'Google, Apple, Mozilla of Microsoft, als u meldingen aan te zetten. Het bedrijf achter uw browser levert hen. Wij versleutelen de inhoud zodat alleen uw apparaat kan lezen.',
                'Als een maker videohoogtepunten zoekt, zet onze server het geluid om in tekst. [OpenAI](https://developers.openai.com/api/docs/guides/your-data) krijgt de tekst met tijdcodes, mogelijk inclusief uitgesproken persoonsgegevens, zonder beeld of geluid.',
                'Als je Astra inschakelt, ontvangt OpenAI je opdracht, maximaal acht eerdere uitwisselingen en relevante inhoud van je pagina. Je browser kan eigen spraakdiensten gebruiken. Ovateo bewaart de laatste 100 opdrachten met antwoorden en status als tekst, zonder geluidsopnamen. Je kunt de geschiedenis verwijderen in de instellingen van Astra.',
                '[netcup GmbH](https://www.netcup.com/de/kontakt/datenschutzerklaerung) host onze servers, bestanden, database en back-ups in Duitsland.',
                'Vanaf activering verwerkt [Cloudflare](https://www.cloudflare.com/privacypolicy/) IP-adressen, verzoeken, browsergegevens en beveiligingslogboeken op zijn netwerk voor de levering van inhoud en bescherming tegen aanvallen. Daarbij kan het beveiligingscookies plaatsen.',
                'Apple of Google, als je je bij hen inschrijft. In het volgende gedeelte wordt uitgelegd wat er dan gebeurt.',
                'Spelers van derden: als een link pagina video of muziek bevat van YouTube, Vimeo, Spotify, Apple, SoundCloud, TikTok of Twitch, of een maker pagina toont een live stream van Twitch, YouTube of Kick, die provider ontvangt uw IP-adres en kan zijn eigen cookies instellen. De speler laadt alleen wanneer u erop tikt.',
                'Autoriteiten, waar de wet het vereist.',
              ],
            },
            'We verkopen geen gegevens en we tonen geen advertenties.',
            `Naast Zwitserland en Duitsland gaat het onder meer om Ierland, de VS en voor Shield om Canada. Zonder passend beschermingsniveau zijn waarborgen vereist zoals voor Zwitserland aangepaste standaardbepalingen of een wettelijke uitzondering. Het Swiss-U.S. Data Privacy Framework geldt uitsluitend binnen de certificering van de ontvanger. Informatie via ${contact}.`,
          ],
        },
        {
          title: 'Aanmelden met Apple of Google',
          body: [
            'Beide zijn optioneel. U kunt zich net zo goed aanmelden met een link per e-mail of via een wachtwoord.',
            'Als u kiest voor Apple of Google, opent hun pagina. De provider leert dat u zich aanmeldt bij Ovateo en ziet technische details zoals uw IP-adres. [Het privacybeleid van Apple](https://www.apple.com/legal/privacy/) en [Google ... privacybeleid](https://policies.google.com/privacy) zijn hierop van toepassing.',
            {
              list: [
                'Vanaf Google ontvangen wij de identificatiecode van uw Google Account, uw e-mailadres, of het is geverifieerd en, voor een bedrijfsaccount, zijn domein.',
                'Van Apple ontvangen we de identificatie van uw Apple-account voor Ovateo, uw e-mailadres, of het is geverifieerd, en een token waarmee we de verbinding later kunnen beëindigen. Als u uw adres verbergt, ontvangen we alleen het adres van Apple.',
                'Wij vragen uw naam, foto, contactpersonen, agenda of bestanden niet op. Wij zien nooit uw wachtwoord.',
              ],
            },
            'We gebruiken deze gegevens alleen om uw account aan te maken, u te herkennen en u e-mails te sturen van Ovateo. De basis is ons contract met u. We bewaren de identificatiecode en het tijdstip van de verbinding, voor een nieuw account ook het e-mailadres, en voor Apple de token, versleuteld. We slaan geen token op van Google.',
            'Als de provider uw mailbox zelf niet draait, sturen wij u een inloglink om veilig te zijn en niets aan te sluiten.',
            'We gebruiken inloggegevens van Apple en Google voor uw account en de bijbehorende communicatie. We verkopen deze niet en gebruiken ze niet voor reclame of AI-training. Voor het delen van het e-mailadres gelden de bovengenoemde regels.',
            "OvateoGebruik van de van de Commissie ontvangen informatie Google API's houden zich aan de [Google API Diensten Gebruikersgegevensbeleid](https://developers.google.com/terms/api-services-user-data-policy), met inbegrip van de vereisten inzake beperkt gebruik.",
            {
              list: [
                'Als u uw Ovateo account verwijdert, verwijderen we de identificatiecode en het token en trekken we de toegang bij Apple in.',
                'U kunt de verbinding zelf op elk moment beëindigen, op [Google in het kader van de overeenkomst](https://myaccount.google.com/connections) of [in de instellingen van uw Apple-account](https://support.apple.com/102571).',
                'Als je het bij Apple afsluit, tekenen we je overal uit en verwijderen we de verbinding. Je Ovateo account blijft. Met een verborgen adres bereiken onze e-mails je niet meer. Dus als je geen Ovateo meer wilt gebruiken, verwijder dan eerst [uw account](/konto/datenschutz).',
              ],
            },
          ],
        },
        {
          title: 'Gekoppelde kanalen op Twitch, YouTube en Kick',
          body: [
            'Makers kunnen ervoor kiezen om hun kanalen te koppelen. Ze geven direct toestemming op het platform.',
            {
              list: [
                'We slaan het kanaal ipd, naam en adres, de verleende machtigingen en het platform toegang token, versleuteld.',
                'Alle drie vertellen we of het kanaal live is, en de titel en start van de stream. We laten dit zien op de pagina van de maker.',
                'Twitch en Kick sturen ons nieuwe volgelingen, abonnementen en Bits of Kicks verzonden, met de persoonsnaam op het platform. De maker kan ze tonen als een waarschuwing in de stroom. We verwijderen deze gebeurtenissen na 14 dagen en de waarschuwingen na 30 dagen.',
                'Als de maker het chatcommando aanzet, ontvangen we de chatberichten en controleren we of één van hen het commando is. We slaan geen berichten of namen op.',
              ],
            },
            'Voor YouTube, Ovateo maakt gebruik van de YouTube API Services en leest alleen welk kanaal tot de account behoort en of het live is. [Google ... privacybeleid](https://policies.google.com/privacy) is van toepassing. Ook voor deze gegevens volgen we de [Google API Diensten Gebruikersgegevensbeleid](https://developers.google.com/terms/api-services-user-data-policy), inclusief de Limited Use vereisten. We verkopen het niet, gebruiken het niet voor reclame en trainen er geen kunstmatige intelligentie mee.',
            'Als de maker het kanaal in de studio losmaakt of hun account verwijdert, verwijderen we onmiddellijk de toegang en de details van het kanaal. Ze kunnen ook de toegang op het platform intrekken, bij Google onder [Overtredingen](https://myaccount.google.com/connections).',
          ],
        },
        {
          title: 'Discord servers',
          body: [
            'Creators kunnen hun Discord server verbinden. Als lid is het lidmaatschap vrijwillig, en je meld je aan bij Discord om dat te doen.',
            {
              list: [
                'Van de maker slaan we de naam en naam van de server op en de rollen die ze toekennen aan hun lagen.',
                'Van u slaan we de identificatie en naam van uw Discord account op en welke servers u hebt aangesloten via Ovateo. We retourneren de toegang Discord geeft ons voor het aansluiten direct daarna.',
                'Discord leert dat je je bij de server aansluit en welke rol je daar hebt. Afhankelijk van de instellingen kunnen mensen op de server je rol zien en dus je tier.',
              ],
            },
            'Als u Discord onder .Leden verbreekt of uw account verwijdert, verwijderen wij uw rollen en verwijderen deze gegevens. Discord verwerkt ook gegevens in de VS, en [Discord ... privacybeleid](https://discord.com/privacy) is van toepassing.',
          ],
        },
        {
          title: 'Uploaden controleren',
          body: [
            `Onze server controleert bestanden op malware. Na activering ontvangt [Shield van Project Arachnid](https://projectarachnid.com/en/) in Canada beelden en video’s om bekend materiaal van seksueel kindermisbruik te herkennen. Bijlagen van privéberichten zijn uitgesloten. Bij automatische blokkering kunt u uw standpunt toelichten en menselijke beoordeling vragen via ${contact}.`,
            'Onze moderatoren kijken naar de gerapporteerde inhoud en willekeurige samples. Ze lezen alleen privéberichten als iemand in het gesprek ze rapporteert.',
          ],
        },
        {
          title: 'Cookies en browseropslag',
          body: [
            {
              table: [
                ['Naam', 'Waarvoor?'],
                [
                  'session, csrf',
                  'Aanmelding en beveiliging tot 400 dagen. Sessies verlopen na 30 dagen inactiviteit.',
                ],
                ['locale', 'Herinnert zich uw taal voor een jaar'],
                ['sidebar', 'Herinnert zich hoe je de zijbalk voor een jaar opzet.'],
                ['oauth_state, channel_state, discord_state, profile_state', '10 min'],
                ['visitor', 'Onthoudt uw keuze over metingen 24 uur.'],
                [
                  'Webapp',
                  'Een pagina voor wanneer u offline bent, de berichten op uw leeslijst, en of dit apparaat meldingen krijgt',
                ],
                ['Browseropslag', 'Onthoudt ontwerpen en waar je heen wilt na het aanmelden'],
              ],
            },
            'Tijdens een betaling stelt Stripe zijn eigen cookies in om fraude op te sporen. Er zijn geen reclamecookies.',
            'U kunt cookies weigeren en de websitegegevens, inclusief het winkelmandje, in uw browser wissen. Sommige functies kunnen dan wegvallen. Schakel optionele meting uit onder [Privacy](/konto/datenschutz).',
          ],
        },
        {
          title: 'Hoe lang bewaren we gegevens?',
          body: [
            {
              list: [
                'Accountgegevens totdat u uw account verwijdert.',
                'Einde sessies gedurende 30 dagen, inlog links voor een dag nadat ze verlopen.',
                'Ontvangsten en boekhoudingen voor tien jaar, zoals de Zwitserse wet voorschrijft.',
                'Contactformulier aanvragen voor een jaar.',
                'Data export voor zeven dagen.',
                'Watermarked kopieën voor een dag. Het record van wie welk bestand gedownload is totdat u uw account verwijdert of het bestand wordt verwijderd.',
                'Gebeurtenissen van verbonden kanalen gedurende 14 dagen, waarschuwingen gemaakt van hen gedurende 30 dagen.',
                'Uw account wordt na minstens 14 dagen verwijderd. Lopende lidmaatschappen, uitbetalingen of geschillen kunnen dit vertragen. Verplichte documenten en gekochte toegang kunnen behouden blijven. Back-ups worden periodiek overschreven.',
              ],
            },
          ],
        },
        {
          title: 'Uw rechten',
          body: [
            'U kunt uw gegevens bekijken, corrigeren, meenemen en verwijderen. U kunt zelf een export starten of verwijderen onder [Account, Privacy](/konto/datenschutz). U kunt ook bezwaar maken tegen verwerking of beperking ervan.',
            `Om uw rechten uit te oefenen of toestemming in te trekken, schrijft u naar ${contact}. Inzage is doorgaans gratis en wordt binnen 30 dagen verleend.`,
            'U kunt een klacht indienen bij de [Federaal commissaris voor gegevensbescherming en informatie](https://www.edoeb.admin.ch), of in de EU bij de toezichthoudende autoriteit waar u woont.',
          ],
        },
        {
          title: 'Minimumleeftijd',
          body: [
            'Ovateo is voor mensen van 16 jaar en ouder. Als we ontdekken dat een account behoort aan een jongere persoon, verwijderen we het.',
          ],
        },
      ],
    },
    inhaltsrichtlinie: {
      title: 'Inhoudsbeleid',
      lead: 'Het geldt voor alles op Ovateo: berichten, bestanden, berichten, opmerkingen, profielen en aanbiedingen. Het geldt ook voor inhoud gemaakt met kunstmatige intelligentie.',
      sections: [
        {
          title: 'Wat is toegestaan?',
          body: [
            'U mag uw eigen inhoud publiceren en verkopen als u alle nodige rechten bezit. Beschrijf elk aanbod zodat fans weten wat ze krijgen voordat ze kopen. Label betaalde reclame.',
            'Vraag toestemming voor het opnemen van gesprekken. Markeer realistische kunstmatig gemaakte beelden die kunnen misleiden. Identiteitsmisbruik, grooming, bedreiging, verspreiding van privégegevens en phishing zijn verboden.',
          ],
        },
        {
          title: 'Wat is verboden?',
          body: [
            {
              list: [
                'Pornografie, seksueel expliciete inhoud, seksuele diensten en naaktheid',
                'Elke seksuele weergave van mensen onder de 18 jaar',
                'Opnames van mensen zonder hun toestemming',
                'Inhoud, muziek, software of licentiesleutels zonder de nodige rechten',
                'roept op tot geweld, haat, intimidatie en instructies voor misdrijven',
                'Gokken, loterijen en wedstrijden met een toegangsprijs en een prijs',
                'Investeringsbeloftes, piramideschemes en snel rijke aanbiedingen',
                'Medische claims inzake genezing en de verkoop van geneesmiddelen, drugs, tabak of wapens',
                'Verkoop van crypto activa of in-game valuta',
                'Dating- en escortdiensten',
                'Fondsenwerving en betalingen die niets met uw inhoud te maken hebben',
                'Misleidende aanbiedingen en nep reviews',
                'Malware',
              ],
            },
            '[Stripe een lijst van verboden en verboden bedrijven](https://stripe.com/legal/restricted-businesses) geldt ook.',
          ],
        },
        {
          title: 'Leeftijd',
          body: [
            'Makers onder 18 hebben toestemming van hun wettelijke vertegenwoordiger nodig. Ze mogen geen betaalde berichten, bijlagen, opdrachten op verzoek, vragenrondes, videogesprekken of groepssessies aanbieden.',
          ],
        },
        {
          title: 'Hoe controleren we dat?',
          body: [
            {
              list: [
                'Stripe controleert de identiteit van elke maker voordat betaalde aanbiedingen zichtbaar worden.',
                'We voeren steekproeven uit. Bij automatische blokkering kunt u een menselijke beoordeling vragen.',
                'We kijken naar de pagina voor de eerste uitbetaling.',
              ],
            },
          ],
        },
        {
          title: 'Rapportage-inhoud',
          body: [
            'Meld openbare inhoud zonder account met uw e-mailadres en privéberichten vanuit het gesprek. We streven naar 24 uur voor minderjarigen en illegale inhoud, 72 uur voor auteursrecht, intimidatie, fraude en seksuele inhoud en 7 dagen voor overige meldingen.',
            'Als iets uw copyright schendt, kies dan voor Copyright in de [rapportageformulier](/melden). We zullen dan vragen om de details die we nodig hebben.',
          ],
        },
        {
          title: 'Wat gebeurt er na een overtreding?',
          body: [
            {
              table: [
                ['Schending', 'Gevolgen'],
                ['Klein, eerste keer', 'We blokkeren de inhoud.'],
                ['Herhaald', 'We schorsen de account tijdelijk en zetten uitbetalingen in de wacht.'],
                [
                  'Ernstig, zoals seksuele inhoud, fraude of geweld',
                  'We schorsen de rekening onmiddellijk en permanent.',
                ],
                [
                  'Seksuele weergave van minderjarigen',
                  'We schorsen onmiddellijk en permanent en melden het aan de verantwoordelijke instantie.',
                ],
              ],
            },
            `De betrokken persoon ontvangt de redenen per e-mail en kan beroep aantekenen binnen 14 dagen: ${contact}. Een mens beoordeelt elk beroep. In het geval van misdrijven, kunnen we de redenen weg te laten.`,
          ],
        },
      ],
    },
    nutzungsbedingungen: {
      title: 'Gebruiksvoorwaarden',
      lead: 'Wat geldt er als je Ovateo gebruikt als fan of als maker.',
      sections: [
        {
          title: '1. Met wie het contract is',
          body: [
            `Ovateo wordt beheerd door ${operator}. Door het maken van een account of het maken van uw eerste aankoop, sluit u een contract met ons.`,
            `De verkoper bij bestellingen via de kassa van Ovateo is ${operator}. Makers leveren de inhoud, goederen of diensten. Neem bij problemen met bezorging, toegang of gebreken contact met ons op.`,
          ],
        },
        {
          title: '2. Uw account',
          body: [
            'U moet minstens 16 jaar oud zijn en correcte informatie geven. Bescherm de toegang tot uw e-mail inbox, omdat u deze gebruikt om u aan te melden.',
            'Als u koopt als gast, maken we een account aan voor uw e-mailadres zodat u uw aankopen weer kunt vinden.',
            'Makers onder 18 hebben toestemming van hun wettelijke vertegenwoordiger nodig. Ze mogen geen betaalde berichten, bijlagen, opdrachten op verzoek, vragenrondes, videogesprekken of groepssessies aanbieden.',
          ],
        },
        {
          title: '3. Kopen',
          body: [
            'Controleer en corrigeer uw bestelling voor de bindende bevestiging. We aanvaarden de bestelling door de betaling te bevestigen of toegang te verlenen en sturen een elektronische bevestiging.',
            'De getoonde prijs is de uiteindelijke prijs. Afhankelijk van uw kaart, kan uw bank zijn eigen kosten in rekening brengen. Betalingen worden verwerkt door Stripe.',
            'Gekochte inhoud is voor persoonlijk gebruik. U mag het niet doorgeven, doorverkopen of openbaar laten zien tenzij de maker het toestaat.',
            'Als een maker een post of product archiveert, houdt u uw toegang. Als we iets moeten blokkeren wat u om juridische redenen hebt gekocht, kunt u een terugbetaling vragen.',
            'Voor goederen en maatwerk gelden de gekozen variant, termijn en bezorg- of afhaalvoorwaarden. Invoerkosten zijn mogelijk. Onder [Bestellingen](/bestellungen) kunt u zendingen volgen, retouren aanvragen en maandpakketten stopzetten. Deze vereisen een actief betaald lidmaatschap en voorraad en zijn inclusief verzending.',
          ],
        },
        {
          title: '4. Leden',
          body: [
            {
              list: [
                'Een lidmaatschap loopt voor een maand of een jaar en verlengd tot u annuleert.',
                'U kunt annuleren op elk moment onder [Leden](/mitgliedschaften). U houdt toegang tot het einde van de betaalde periode.',
                'Je kunt 1 tot 3 maanden pauzeren. In die tijd betaal je niets en heb je geen toegang.',
                'Als een betaling mislukt, laten we het u weten en proberen het opnieuw. Uw toegang duurt 7 dagen en wordt dan opgeschort. Na 21 dagen zonder betaling eindigt het lidmaatschap.',
                'Als de maker de prijs van een tier verandert, houdt u uw huidige prijs.',
                'Zonder opzegging voor het einde van de proefperiode gaat het betaalde lidmaatschap in voor de getoonde prijs. Cadeaus, huur en tijdelijke passen worden niet automatisch verlengd.',
              ],
            },
          ],
        },
        {
          title: '5. Herroepingsrecht',
          body: [
            'Het Zwitserse recht kent in het algemeen geen herroepingsrecht voor onlineaankopen. Rechten bij gebreken en overeengekomen annuleringen blijven gelden. Onder toepasselijk EU-consumentenrecht bedraagt de termijn doorgaans 14 dagen vanaf ontvangst van de goederen of de sluiting van de overeenkomst voor diensten of digitale inhoud.',
            'Maatwerk kan uitgesloten zijn. Bij betaalde digitale inhoud kan het recht vervallen bij aanvang van de levering met uitdrukkelijke toestemming, erkenning van het verlies en de vereiste bevestiging. Voor diensten is doorgaans volledige uitvoering met die toestemming en erkenning vereist.',
            `Stuur een duidelijke verklaring naar ${contact} of ons postadres. Retourneer goederen zo nodig binnen 14 dagen. We betalen doorgaans binnen 14 dagen terug via de oorspronkelijke betaalwijze, onder voorbehoud van ontvangst van de goederen of het verzendbewijs.`,
          ],
        },
        {
          title: '6. Bedrag van de restitutie',
          body: [
            `Als iets niet werkt of iets dat werd aangekondigd ontbreekt, neem dan contact op met de maker of ${contact}. De maker of wij kunnen een aankoop volledig of gedeeltelijk terugbetalen. Na een volledige terugbetaling eindigt uw toegang.`,
          ],
        },
        {
          title: '7. Betaalde berichten en tips',
          body: [
            'Voor een betaald bericht, zie je voordat het kopen door wanneer de maker moet antwoorden. Als ze niet antwoord op tijd, krijg je automatisch het volledige bedrag terug.',
            'Tips zijn vrijwillig en je krijgt er niets voor terug. Het zijn geen donaties voor belastingdoeleinden.',
            'We vergoeden onbeantwoorde betaalde vragen drie dagen na sluiting en verzoeken die vóór aanvaarding zijn ingetrokken, geweigerd of te laat geleverd.',
            'Annuleer kosteloos binnen de aangegeven termijn. We betalen terug als de maker annuleert of halverwege nog niet is verschenen. Uw eigen afwezigheid alleen geeft geen recht op terugbetaling.',
          ],
        },
        {
          title: '8. Ook voor makers: uw pagina',
          body: [
            'Voor betaalde aanbiedingen zijn een goedgekeurde uitbetalingsrekening en identiteitscontrole nodig. De [Stripe-overeenkomst voor gekoppelde accounts](https://stripe.com/legal/connect-account) geldt.',
            'Uw inhoud blijft van u. U laat ons toe om het op te slaan, te converteren, te tonen en te verkopen namens u zolang het op Ovateo is of kopers hebben toegang tot het.',
            'Als u een kanaal linkt, gelden de regels van het platform nog steeds daar, voor YouTube de [YouTube Servicevoorwaarden](https://www.youtube.com/t/terms). U bepaalt wat uw kanaal antwoordt op het chatcommando.',
            'U bevestigt dat u alle nodige rechten hebt en u volgt de [inhoudsbeleid](/inhaltsrichtlinie). Als derden vorderingen tegen ons maken vanwege uw inhoud, bent u voor hen aansprakelijk als de inbreuk uw schuld was.',
          ],
        },
        {
          title: '9. Commissies en uitbetalingen aan makers',
          body: [
            {
              table: [
                ['Wat?', 'Kosten'],
                ['Verkoop op het standaardplan', '5%'],
                ['Verkoop op het Pro-plan, CHF 39 per maand', '2%'],
                ['Verkoop op het Premium plan, CHF 99 per maand', '1%'],
                ['Verkoop op het bedrijfsplan, CHF 149 per maand', '0%'],
                ['Fooien', '0%'],
                ['Betaalkosten van Stripe', 'Werkelijke kosten zonder opslag'],
              ],
            },
            'We rekenen elke maand van tevoren een betaald plan. U kunt het op elk moment annuleren, effectief aan het einde van de betaalde maand. Een upgrade geldt meteen en kost het verschil voor de rest van de maand; een downgrade geldt vanaf de volgende kosten.',
            {
              list: [
                'Uw aandeel gaat naar uw Stripe account en van daar naar uw bankrekening op het schema dat u kiest.',
                'In de eerste 90 dagen na uw eerste betaling, transfereren we met een vertraging van 7 dagen. We kijken op uw pagina voor de eerste uitbetaling.',
                'Voor betaalde berichten, ontvangt u uw aandeel nadat u antwoord.',
                'Voor terugbetalingen en terugbetalingen, trekken we uw aandeel weer af.',
                'U ontvangt elke maand een verklaring. U zorgt voor uw eigen belastingen en sociale premies.',
              ],
            },
            'U kunt posts en producten die zijn verkocht maar niet verwijderen, dus kopers houden hun toegang.',
            'Belasting en nettoverzendkosten tellen niet mee voor de commissie. Beheer het tarief in de [studio](/studio/tarif). De afgesproken verdeling geldt bij betaling. Makers moeten de nodige rechten hebben, bestellingen uitvoeren en klantgegevens beschermen.',
          ],
        },
        {
          title: '10. Regels en schorsingen',
          body: [
            'De [inhoudsbeleid](/inhaltsrichtlinie) is van toepassing op iedereen. Het is ook verboden om de technologie te verstoren, de bescherming van inhoud te omzeilen of andere mensen automatisch gegevens te verzamelen.',
            'Als er sprake is van een overtreding, kunnen we inhoud en accounts blokkeren en uitbetalingen in wacht zetten totdat de zaak is opgelost. U ontvangt de redenen en kunt beroep aantekenen.',
          ],
        },
        {
          title: '11. Beschikbaarheid en aansprakelijkheid',
          body: [
            'We zorgen ervoor dat Ovateo betrouwbaar loopt maar niet ononderbroken operatie kan beloven.',
            'Onze aansprakelijkheid is onbeperkt voor opzet, grove nalatigheid en persoonlijk letsel. Anders is het beperkt tot te verwachten schade, voor zover de wet toestaat. Uw wettelijke rechten in geval van gebreken blijven onaangetast.',
          ],
        },
        {
          title: '12. Uw account wordt gesloten',
          body: [
            'U kunt uw account te allen tijde verwijderen onder [Account, Privacy](/konto/datenschutz). Annuleer actieve lidmaatschappen eerst. Als u een pagina, het stopt met verkopen zodra u vraagt om verwijdering, en de lidmaatschappen eindigen na de tijd al betaald voor. Uw kopers houden wat ze individueel gekocht. We houden ontvangsten voor zolang als de wet vereist.',
            'We kunnen het contract te beëindigen met 30 dagen opzegtermijn, of onmiddellijk in het geval van ernstige schendingen. Wij betalen elk saldo dat u verschuldigd bent als een maker zodra open restitutie en terug betaling zijn geregeld.',
          ],
        },
        {
          title: '13. Wijzigingen',
          body: [
            'Als we belangrijke wijzigingen aanbrengen in deze voorwaarden, melden we u dat per e-mail ten minste 30 dagen van tevoren. Als u het niet eens bent, kunt u uw account vóór die tijd sluiten.',
          ],
        },
        {
          title: '14. Recht en bevoegdheid',
          body: [
            'Voor zover rechtskeuze mogelijk is, geldt Zwitsers materieel recht. Dwingende consumentenbescherming blijft gelden. De wettelijke bevoegdheidsregels zijn van toepassing, met inbegrip van de dwingende regels voor consumenten.',
          ],
        },
      ],
    },
  },
  contents: 'Inhoud',
}));
