import { legalTexts } from './types';

export const legalIt = legalTexts(({ operator, imprint, contact }) => ({
  updated: 'Aggiornato il',
  others: 'Altri testi giuridici',
  names: {
    impressum: 'Note legali',
    datenschutz: 'Privacy',
    inhaltsrichtlinie: 'Regole sui contenuti',
    nutzungsbedingungen: 'Termini di utilizzo',
  },
  pages: {
    impressum: {
      title: 'Note legali',
      lead: 'Recapiti di chi gestisce Ovateo e vende attraverso la cassa della piattaforma.',
      sections: [
        {
          title: 'Gestore e parte contraente',
          body: imprint,
        },
        {
          title: 'Contatto',
          body: [`Email: ${contact}`],
        },
        {
          title: 'Contenuto dei creatori',
          body: [
            'I creator rispondono delle loro pubblicazioni. Puoi [segnalare](/melden) violazioni dei tuoi diritti o delle [regole sui contenuti](/inhaltsrichtlinie) anche senza account.',
          ],
        },
        {
          title: 'Immagini e film sulla home page',
          body: [
            'La pagina iniziale include immagini e filmati generati con intelligenza artificiale e profili fittizi. Non vi è alcuna garanzia di visibilità o guadagno.',
          ],
        },
      ],
    },
    datenschutz: {
      title: 'Informativa sulla privacy',
      lead: 'Quali dati trattiamo, perché, chi lo riceve e cosa si può decidere.',
      sections: [
        {
          title: 'Chi è responsabile',
          body: [
            `Il titolare del trattamento è ${operator}. Per le richieste relative ai tuoi dati scrivi a ${contact}.`,
            'Si applica la legge federale svizzera sulla protezione dei dati (LPD). Osserviamo anche il regolamento generale dell’UE sulla protezione dei dati (RGPD) quando il trattamento rientra nel suo ambito di applicazione.',
          ],
        },
        {
          title: 'Quali dati trattiamo',
          body: [
            {
              list: [
                'Il profilo comprende indirizzo e-mail, nome visualizzato, immagine, lingua, preferenze grafiche, passkey e secondo fattore. Ovateo non conserva una password di accesso.',
                "Sessioni: indirizzo IP, browser e ora dell'ultimo utilizzo, in modo da poter individuare i segni che non sono tuoi.",
                "Creatori: data di nascita, nome e contenuto della pagina, e per le persone di età inferiore ai 18 anni il nome e l'indirizzo email del loro tutore legale.",
                'Acquisti: quello che hai acquistato, importo, valuta, ricevute, e il marchio e le ultime quattro cifre della carta.',
                'Uso con un account: chi segui, commenti, reazioni, risposte ai sondaggi, messaggi, avanzamento della riproduzione e, durante l’abbonamento, i giorni in cui hai visitato la pagina del creator. Il creator viene informato solo se la visiti meno di prima. Cancelliamo questi dati sulle visite dopo 90 giorni.',
                'Canali che i creatori collegano su Twitch, YouTube e Kick: vedi la sezione “Canali collegati” qui sotto.',
                'Archiviamo i file caricati. Le immagini elaborate per la visualizzazione non contengono i metadati della fotocamera, inclusa la posizione. I creator possono conservare note interne sui membri.',
                'Report, richieste di modulo di contatto e richieste di prenotazione.',
                "Videochiamate: il tempo, l'argomento e quando entrambi i lati erano nella stanza. Immagine e suono viaggio crittografato dal browser al browser o attraverso il nostro server e non sono registrati. Se un creatore collega un calendario, ci memorizziamo solo quando sono occupati.",
                "Sessioni di gruppo: l'ora, il tuo posto e quando eri nella stanza. Tutti nel gruppo vedono il tuo nome e tutto ciò che condividi attraverso la tua fotocamera e microfono. Immagine e viaggio sonoro crittografato dal browser al browser o tramite il nostro server e non sono registrati.",
                "Downloads: quando si scarica un file protetto, porta il nome e un codice. Il creatore può usarlo per vedere chi l'ha scaricato.",
                "Feed Podcast: quando il tuo link personale è stato utilizzato per l'ultima volta e, per un giorno, da quante connessioni.",
                "log tecnici: i nostri server registrano richieste con l'indirizzo IP per rilevare errori e attacchi.",
                'I collaboratori autorizzati possono leggere messaggi e allegati e rispondere per conto della pagina. Le domande a pagamento sono visibili nel relativo forum. In una videochiamata diretta gli altri partecipanti possono vedere il tuo indirizzo IP.',
                'Salviamo progressi nei corsi e risultati dei quiz. Contiamo visite e clic giornalieri e possiamo associare campagne e segnalazioni agli ordini. Acquisti, abbonamento e attività possono attivare messaggi o vantaggi personalizzati. Gestisci le [notifiche](/konto/benachrichtigungen).',
                'Riceviamo recapiti da chi invia regali o inviti e dai creator che importano iscritti da Patreon. Per Instagram, Facebook, TikTok e X usiamo un token temporaneo e conserviamo il link proposto per dieci minuti. Pubblichiamo solo i link salvati.',
              ],
            },
          ],
        },
        {
          title: 'Perché, e su quale base giuridica',
          body: [
            {
              table: [
                ['Oggetto', 'Baside'],
                ['Conto, acquisti, adesioni, messaggi, pagamenti', 'Contratto con te'],
                ['Ricevimenti, contabilità, imposte', 'Obbligo legale'],
                [
                  'Protezione contro frodi, malware e contenuti vietati',
                  'Il nostro legittimo interesse e gli obblighi legali',
                ],
                ['E-mail sui nuovi post di un creatore', 'Il Suo consenso quando segue'],
                [
                  'E-mail quando un creatore va dal vivo',
                  "Il tuo consenso al seguito, o il tuo abbonamento; puoi annullare l'iscrizione in qualsiasi momento",
                ],
                ['Canali collegati', 'Contratto con il creatore'],
                ['Notifiche sui dispositivi', 'Il tuo consenso al momento della loro attivazione'],
                ['Misurare come viene utilizzata la configurazione', 'Il tuo consenso volontario'],
                ['Contare le visualizzazioni senza dati personali', 'Il nostro legittimo interesse'],
              ],
            },
            "È possibile revocare il consenso in qualsiasi momento nel [conto](/konto/datenschutz) o con il link nell'e-mail.",
          ],
        },
        {
          title: 'Chi riceve i tuoi dati',
          body: [
            {
              list: [
                'I creator vedono le interazioni e gli acquisti. Negli elenchi compare l’e-mail dei membri e di chi ha acconsentito a ricevere e-mail. Per evadere gli ordini il creator riceve recapiti, indirizzo, personalizzazioni, tracciamento e resi. Il vettore riceve i dati necessari alla consegna.',
                "Gli spettatori di un flusso live: se un creatore stream, possono mostrare il tuo nome del display e l'importo quando si punta, unisciti o acquista, incluso in una classifica. Il tuo messaggio con una punta può apparire e essere letto ad alta voce. Una persona che approva i messaggi per il creatore può vederlo prima.",
                '[Stripe](https://stripe.com/privacy) gestisce pagamenti, versamenti, prevenzione delle frodi e verifica dell’identità dei creator e dei rappresentanti legali.',
                '[Resend](https://resend.com/legal/privacy-policy) riceve indirizzo, oggetto e testo per l’invio delle e-mail e segnala errori di recapito e reclami.',
                "Google, Apple, Mozilla o Microsoft, se si attivano le notifiche. L'azienda dietro il browser li consegna. Crittografiamo il contenuto in modo che solo il dispositivo può leggerlo.",
                'Su richiesta del creator il nostro server trascrive l’audio del video. Per selezionare gli estratti [OpenAI](https://developers.openai.com/api/docs/guides/your-data) riceve il testo con riferimenti temporali, inclusi eventuali dati personali pronunciati, senza audio né immagini.',
                'Se attivi Astra, OpenAI riceve la tua richiesta, fino a otto scambi recenti e i contenuti pertinenti della tua pagina. Il browser può usare i propri servizi vocali. Ovateo conserva le ultime 100 richieste con risposte e stato come testo, senza registrazioni audio. Puoi cancellare la cronologia dalle impostazioni di Astra.',
                '[netcup GmbH](https://www.netcup.com/de/kontakt/datenschutzerklaerung) ospita server, file, banca dati e copie di sicurezza in Germania.',
                'Dall’attivazione [Cloudflare](https://www.cloudflare.com/privacypolicy/) tratta sulla propria rete indirizzi IP, richieste, dati del browser e registri di sicurezza per distribuire contenuti e prevenire attacchi. Può utilizzare cookie di sicurezza.',
                'Apple o Google, se si firma con loro. La sezione successiva spiega cosa succede allora.',
                'Giocatori di terze parti: se una pagina di link contiene video o musica da YouTube, Vimeo, Spotify, Apple, SoundCloud, TikTok o Twitch, o una pagina del creatore mostra un flusso live da Twitch, YouTube o Kick, che il provider riceve il tuo indirizzo IP e può impostare i propri cookie.',
                'Autorità, dove la legge lo richiede.',
              ],
            },
            'Non vendiamo dati e non mostriamo annunci.',
            `Oltre a Svizzera e Germania sono interessati in particolare Irlanda, Stati Uniti e, per Shield, Canada. In assenza di protezione adeguata sono necessarie garanzie quali clausole tipo adattate alla Svizzera o un’eccezione di legge. Lo Swiss-U.S. Data Privacy Framework vale solo per destinatari certificati nei limiti della certificazione. Informazioni presso ${contact}.`,
          ],
        },
        {
          title: 'Accedi con Apple o Google',
          body: [
            'Entrambi sono facoltativi. È possibile anche accedere con un link per e-mail o un passkey.',
            'Se si sceglie Apple o Google, la loro pagina si apre. Il fornitore impara che si sta firmando a Ovateo e vede dettagli tecnici come il vostro indirizzo IP. [Politica sulla privacy di Apple](https://www.apple.com/legal/privacy/) e [Google politica sulla privacy](https://policies.google.com/privacy) si applicano a questo.',
            {
              list: [
                "Dal Google riceviamo l'identificatore del tuo account Google, il tuo indirizzo email, che sia verificato e, per un account aziendale, il suo dominio.",
                "Da Apple riceviamo l'identificatore del tuo account Apple per Ovateo, il tuo indirizzo email, se è verificato, e un token che ci permette di terminare la connessione più tardi. Se nascondi il tuo indirizzo, riceviamo solo l'indirizzo di invio di Apple.",
                'Non chiediamo il tuo nome, immagine, contatti, calendario o file. Non vediamo mai la tua password.',
              ],
            },
            "Utilizziamo questi dettagli solo per creare il tuo account, riconoscerti e inviarti email da Ovateo. La base è il nostro contratto con voi. Memorizziamo l'identificatore e l'ora della connessione, per un nuovo account anche l'indirizzo e-mail, e per Apple il token, crittografato. Google.",
            'Se il fornitore non esegue la tua casella di posta stessa, ti invieremo un link di accesso per essere sicuro e non collegare nulla.',
            'Usiamo i dati di accesso Apple e Google per gestire il tuo account e le relative comunicazioni. Non li vendiamo e non li usiamo per pubblicità o addestramento di modelli di IA. Per l’indirizzo e-mail valgono le regole di comunicazione sopra indicate.',
            "Ovateo uso di informazioni ricevute da Google API aderisce al [Google API Servizi Politica dei dati dell'utente](https://developers.google.com/terms/api-services-user-data-policy), compresi i requisiti di utilizzo limitato.",
            {
              list: [
                'Se elimini il tuo account Ovateo, cancelliamo l’identificativo e il token e revochiamo l’accesso presso Apple.',
                'È possibile porre fine alla connessione in qualsiasi momento, a [Google sotto “Connessioni”](https://myaccount.google.com/connections) o [nelle impostazioni del tuo account Apple](https://support.apple.com/102571).',
                'Se la finisci su Apple, ti firmiamo ovunque e cancelliamo la connessione. Il tuo account Ovateo rimane. Con un indirizzo nascosto, le nostre email non ti raggiungono più. Quindi se non vuoi più usare Ovateo, cancella prima [il tuo account](/konto/datenschutz).',
              ],
            },
          ],
        },
        {
          title: 'Canali collegati su Twitch, YouTube e Kick',
          body: [
            'I creatori possono scegliere di collegare i loro canali, dando il permesso direttamente sulla piattaforma.',
            {
              list: [
                "Memorizziamo l'identificatore, il nome e l'indirizzo del canale, le autorizzazioni concesse e l'accesso della piattaforma token, crittografato.",
                'Tutti e tre i servizi ci comunicano se il canale è in diretta, il titolo e l’ora di inizio. Mostriamo questi dati sulla pagina del creator.',
                'Twitch e Kick ci comunicano nuovi follower, abbonamenti e invii di Bit o Kick con il nome della persona sulla piattaforma. Il creator può mostrarli in diretta. Eliminiamo questi eventi dopo 14 giorni e gli avvisi dopo 30 giorni.',
                'Se il creatore si accende il comando chat, riceviamo i messaggi di chat e controlliamo se uno di loro è il comando.',
              ],
            },
            "Per YouTube, Ovateo utilizza i YouTube API Servizi e legge solo quale canale appartiene al conto e se è live. [Google politica sulla privacy](https://policies.google.com/privacy) si applica. Anche per questi dati, seguiamo il [Google API Servizi Politica dei dati dell'utente](https://developers.google.com/terms/api-services-user-data-policy), compresi i requisiti di utilizzo limitato.",
            "Se il creatore sblocca il canale in studio o cancella il proprio account, cancelliamo immediatamente l'accesso e i dettagli del canale, che possono anche ritirare l'accesso sulla piattaforma, a Google under [“Connessioni”](https://myaccount.google.com/connections).",
          ],
        },
        {
          title: 'Discord server',
          body: [
            "I creatori possono collegare il loro server Discord. Come membro, l'unione è volontaria, e si firma a Discord per farlo.",
            {
              list: [
                "Dal creatore memorizzamo l'identificatore e il nome del server e i ruoli che assegnano ai loro livelli.",
                "Da voi memorizzate l'identificatore e il nome del vostro account Discord e quali server si sono uniti attraverso Ovateo. Ritorniamo l'accesso Discord ci dà per unirsi subito dopo.",
                'Discord impara che unisciti al server e quale ruolo hai lì. A seconda delle sue impostazioni, le persone sul server possono vedere il tuo ruolo e quindi il tuo livello.',
              ],
            },
            'Se disconnettete Discord sotto “Memberships” o cancellate il vostro account, togliamo i vostri ruoli ed elimineremo questi dettagli. Discord tratta anche i dati negli Stati Uniti e [Discord politica sulla privacy](https://discord.com/privacy) si applica.',
          ],
        },
        {
          title: 'Controllare gli upload',
          body: [
            `La scansione antimalware avviene sul nostro server. Una volta attivato, [Shield di Project Arachnid](https://projectarachnid.com/en/) riceve in Canada immagini e video per individuare materiale noto di abusi sessuali su minori. Sono esclusi gli allegati dei messaggi privati. In caso di blocco automatico puoi esporre le tue ragioni e chiedere una verifica umana a ${contact}.`,
            'I nostri moderatori guardano i contenuti segnalati e i campioni casuali, leggono solo messaggi privati se qualcuno nella conversazione li segnala.',
          ],
        },
        {
          title: 'Cookie e memorizzazione del browser',
          body: [
            {
              table: [
                ['Nome', 'Per cosa'],
                [
                  'session, csrf',
                  'Accesso e protezione delle richieste fino a 400 giorni. La sessione scade dopo 30 giorni di inattività.',
                ],
                ['locale', 'Ricorda la tua lingua per un anno'],
                ['sidebar', 'Ricorda come hai impostato la barra laterale per un anno'],
                ['oauth_state, channel_state, discord_state, profile_state', '10 min'],
                ['visitor', 'Conserva la scelta sulla misurazione per 24 ore.'],
                [
                  'Web app',
                  'Una pagina per quando sei offline, i messaggi nella tua lista di lettura, e se questo dispositivo riceve notifiche',
                ],
                ['Memorizzazione del browser', 'Ricorda bozze e dove vuoi andare dopo la firma'],
              ],
            },
            'Nel corso di un pagamento, Stripe imposta i propri cookie per rilevare le frodi.',
            'Puoi rifiutare i cookie e cancellare i dati del sito, incluso il carrello, nel browser. Alcune funzioni potrebbero non essere disponibili. Puoi disattivare la misurazione facoltativa nella sezione [Privacy](/konto/datenschutz).',
          ],
        },
        {
          title: 'Quanto tempo teniamo i dati',
          body: [
            {
              list: [
                "Dati dell'account fino all'eliminazione del tuo account.",
                'Sessioni finali per 30 giorni, link di accesso per un giorno dopo la loro scadenza.',
                'Ricevimenti e registri contabili per dieci anni, come richiede la legge svizzera.',
                'Richiesta modulo di contatto per un anno.',
                'Esportazioni di dati per sette giorni.',
                'Il record di chi ha scaricato il file fino a quando non si elimina il tuo account o il file viene cancellato.',
                'Eventi da canali collegati per 14 giorni, avvisi creati da loro per 30 giorni.',
                'La cancellazione avviene dopo almeno 14 giorni. Abbonamenti, versamenti o controversie pendenti possono ritardarla. Restano salvi i documenti obbligatori e gli accessi acquistati. Le copie di sicurezza sono sostituite periodicamente.',
              ],
            },
          ],
        },
        {
          title: 'I tuoi diritti',
          body: [
            "È possibile visualizzare, correggere, prendere con voi ed eliminare i vostri dati. È possibile avviare un'esportazione o la cancellazione sotto [Conto, Privacy](/konto/datenschutz). È inoltre possibile opporsi al trattamento o avere limitato.",
            `Per esercitare i tuoi diritti o revocare il consenso scrivi a ${contact}. L’accesso è di norma gratuito ed è concesso entro 30 giorni.`,
            "È possibile presentare un reclamo al [Commissario federale per la protezione dei dati e l'informazione](https://www.edoeb.admin.ch), o nell'UE con l'autorità di vigilanza dove vive.",
          ],
        },
        {
          title: 'Età minima',
          body: [
            'Ovateo è per le persone di età superiore ai 16 anni. Se impariamo che un account appartiene a una persona più giovane, lo cancelliamo.',
          ],
        },
      ],
    },
    inhaltsrichtlinie: {
      title: 'Regole sui contenuti',
      lead: 'Si applica a tutto il Ovateo: messaggi, file, messaggi, commenti, profili e offerte, vale anche per i contenuti realizzati con intelligenza artificiale.',
      sections: [
        {
          title: 'Che cosa è permesso',
          body: [
            'Puoi pubblicare e vendere i tuoi contenuti se hai tutti i diritti necessari. Descrivi ogni offerta in modo che i fan sappiano cosa otterranno prima di acquistare.',
            'Ottieni il consenso prima di registrare le chiamate. Segnala le rappresentazioni artificiali realistiche che possono trarre in inganno. Sono vietati furto d’identità, adescamento di minori, minacce, diffusione di dati privati e phishing.',
          ],
        },
        {
          title: 'Che cosa è proibito',
          body: [
            {
              list: [
                'Pornografia, contenuti sessualmente espliciti, servizi sessuali e nudità',
                'Qualsiasi rappresentazione sessuale di persone sotto i 18 anni',
                'Registrazioni di persone senza il loro consenso',
                'Contenuto, musica, software o chiavi di licenza senza i diritti necessari',
                'Chiamate per violenza, odio, molestie e istruzioni per i crimini',
                "Gioco d'azzardo, lotti e concorsi con una quota di entrata e un premio",
                'Promesse di investimento, schemi piramidali e offerte “diventare ricchi e veloci”',
                'Reclami di cure mediche e la vendita di farmaci, farmaci, tabacco o armi',
                'Vendita di attività crittografiche o di valuta in gioco',
                'Servizi di dating e escort',
                'Finanziamenti e pagamenti non correlati al tuo contenuto',
                'Offerte fuorvianti e recensioni false',
                'Malware',
              ],
            },
            '[Stripe elenco delle imprese vietate e ristrette](https://stripe.com/legal/restricted-businesses) vale anche.',
          ],
        },
        {
          title: 'Età',
          body: [
            'I creator minorenni devono avere il consenso del rappresentante legale. Prima dei 18 anni non possono offrire a pagamento messaggi, allegati, richieste personalizzate, sessioni di domande, videochiamate o incontri di gruppo.',
          ],
        },
        {
          title: 'Come controlliamo',
          body: [
            {
              list: [
                "Stripe verifica l'identità di ogni creatore prima che le offerte pagate diventino visibili.",
                'Effettuiamo controlli a campione. In caso di blocco automatico puoi chiedere la verifica da parte di una persona.',
                'Guardiamo la pagina prima della prima vincita.',
              ],
            },
          ],
        },
        {
          title: 'Reporting dei contenuti',
          body: [
            'Puoi segnalare contenuti pubblici senza account indicando l’e-mail e messaggi privati dalla conversazione. Miriamo a trattare i casi di tutela dei minori e contenuti illegali entro 24 ore, diritto d’autore, molestie, frodi e contenuti sessuali entro 72 ore e gli altri casi entro 7 giorni.',
            'Se qualcosa viola il tuo copyright, scegli “Copyright” nel [modulo di relazione](/melden). Chiediamo quindi i dettagli di cui abbiamo bisogno.',
          ],
        },
        {
          title: 'Cosa succede dopo una violazione',
          body: [
            {
              table: [
                ['Violazione', 'Conseguenza'],
                ['Minore, prima volta', 'Blocchiamo il contenuto.'],
                ['Ripeto', 'Sospendiamo temporaneamente il conto e mettiamo i pagamenti in attesa.'],
                [
                  'Serious, come il contenuto sessuale, la frode o la violenza',
                  'Sospendiamo il conto immediatamente e in modo permanente.',
                ],
                [
                  'Rappresentazione sessualizzata dei minori',
                  "Sospendiamo immediatamente e in modo permanente e lo riferiamo all'autorità responsabile.",
                ],
              ],
            },
            `La persona interessata riceve le ragioni per e-mail e può fare appello entro 14 giorni: ${contact}. Un umano esamina ogni appello. In caso di reati, possiamo lasciare fuori i motivi.`,
          ],
        },
      ],
    },
    nutzungsbedingungen: {
      title: 'Termini di utilizzo',
      lead: 'Che cosa si applica quando si utilizza Ovateo come un fan o come un creatore.',
      sections: [
        {
          title: '1. Con chi è il contratto',
          body: [
            `Ovateo è gestito da ${operator}. Creando un account o facendo il tuo primo acquisto, entri in un contratto con noi.`,
            `Per gli acquisti effettuati alla cassa di Ovateo il venditore è ${operator}. I creator forniscono contenuti, beni o servizi. Rivolgiti a noi per problemi di consegna, accesso o difetti.`,
          ],
        },
        {
          title: '2. Il tuo account',
          body: [
            "Devi avere almeno 16 anni e dare informazioni corrette. Proteggi l'accesso alla tua casella di posta elettronica, perché lo usi per accedere.",
            'Se acquisti come ospite, creiamo un account per il tuo indirizzo e-mail in modo da poter trovare nuovamente i tuoi acquisti.',
            'I creator minorenni devono avere il consenso del rappresentante legale. Prima dei 18 anni non possono offrire a pagamento messaggi, allegati, richieste personalizzate, sessioni di domande, videochiamate o incontri di gruppo.',
          ],
        },
        {
          title: '3.',
          body: [
            'Controlla e correggi l’ordine prima di confermarlo. La conferma è vincolante. Accettiamo l’ordine confermando il pagamento o attivando l’accesso e inviamo una conferma elettronica.',
            'Il prezzo indicato è il prezzo finale. A seconda della carta, la banca può addebitare le proprie spese. I pagamenti sono elaborati dal Stripe.',
            'Il contenuto acquistato è per il vostro uso personale. Non potete passarlo, rivenderlo o mostrarlo pubblicamente a meno che il creato non lo permette.',
            'Se un creatore archivia un post o un prodotto, mantieni il tuo accesso. Se dobbiamo bloccare qualcosa che hai acquistato per motivi legali, puoi chiedere un rimborso.',
            'Per merci e lavori su ordinazione valgono variante, tempi e condizioni di consegna o ritiro scelti. Possono aggiungersi oneri di importazione. In [Ordini](/bestellungen) puoi seguire le spedizioni, chiedere un reso e interrompere i pacchi mensili. Questi richiedono disponibilità e un abbonamento a pagamento attivo, con spedizione inclusa.',
          ],
        },
        {
          title: '4. Abbonamenti',
          body: [
            {
              list: [
                "Un'iscrizione viene eseguita per un mese o un anno e si rinnova fino a quando non si annulla.",
                "È possibile annullare in qualsiasi momento al di sotto del [Associazioni](/mitgliedschaften). Si mantiene l'accesso fino alla fine del periodo pagato.",
                'Puoi sospendere l’abbonamento da 1 a 3 mesi. Durante la pausa non paghi e non hai accesso ai contenuti.',
                "Se un pagamento fallisce, vi facciamo sapere e riprovare. Il vostro accesso continua per 7 giorni ed è poi sospeso. Dopo 21 giorni senza pagamento, l'iscrizione termina.",
                'Se il creatore cambia il prezzo di un livello, mantieni il tuo prezzo attuale.',
                'Senza disdetta prima della fine della prova l’abbonamento diventa a pagamento al prezzo indicato. Regali, noleggi e pass temporanei non si rinnovano automaticamente.',
              ],
            },
          ],
        },
        {
          title: '5. Diritto di recesso',
          body: [
            'Il diritto svizzero non prevede di regola un diritto generale di recesso per acquisti online. Restano salvi i diritti in caso di difetti e gli annullamenti concordati. Se si applica la normativa UE, il termine è di norma di 14 giorni dalla ricezione della merce o dalla conclusione del contratto di servizi o contenuti digitali.',
            'I beni personalizzati possono essere esclusi. Per contenuti digitali a pagamento il diritto può decadere con l’inizio della fornitura previo consenso espresso, riconoscimento della perdita del diritto e conferma richiesta. Per i servizi occorre di norma l’esecuzione integrale con tale consenso e riconoscimento.',
            `Invia una dichiarazione chiara a ${contact} o per posta. Se necessario restituisci la merce entro 14 giorni. Rimborsiamo di norma entro 14 giorni sul mezzo di pagamento originario, fatta salva la ricezione dei beni o della prova di spedizione.`,
          ],
        },
        {
          title: '6. Rimborsi',
          body: [
            `Se qualcosa non funziona o qualcosa che è stato annunciato manca, contattare il creatore o ${contact}. Il creatore o possiamo rimborsare un acquisto in tutto o in parte. Dopo un rimborso completo, l'accesso termina.`,
          ],
        },
        {
          title: '7. Messaggi e suggerimenti a pagamento',
          body: [
            "Per un messaggio pagato, si vede prima di acquistare da quando il creatore deve rispondere. Se non risponde in tempo, si ottiene automaticamente l'intero importo indietro.",
            'Suggerimenti sono volontari e non ricevi nulla in cambio, non sono donazioni per scopi fiscali.',
            'Rimborsiamo le domande a pagamento rimaste senza risposta tre giorni dopo la chiusura e le richieste ritirate prima dell’accettazione, rifiutate o non consegnate in tempo.',
            'Puoi annullare gratuitamente entro il termine indicato. Rimborsiamo se il creator annulla o non partecipa entro metà della sessione. La tua sola assenza non dà diritto al rimborso.',
          ],
        },
        {
          title: '8. Anche per i creatori: la tua pagina',
          body: [
            'Per le offerte a pagamento occorrono un conto di accredito attivo e la verifica dell’identità. Si applica il [contratto per gli account connessi di Stripe](https://stripe.com/legal/connect-account).',
            'Il tuo contenuto rimane tuo. Ci permette di memorizzare, convertire, visualizzare e venderlo a tuo nome per tutto il tempo che è su Ovateo o gli acquirenti hanno accesso ad esso.',
            'Se si collega un canale, le regole della piattaforma si applicano ancora lì, per YouTube il [YouTube Termini di servizio](https://www.youtube.com/t/terms).',
            "Lei conferma di possedere tutti i diritti necessari e di seguire il [Politica dei contenuti](/inhaltsrichtlinie). Se terzi fanno richieste contro di noi a causa dei suoi contenuti, lei è responsabile per loro se l'infrazione è stata colpa sua.",
          ],
        },
        {
          title: '9. Commissioni e versamenti ai creator',
          body: [
            {
              table: [
                ['Cosa?', 'Commissione'],
                ['Vendite sul Piano Standard', '5%'],
                ['Vendite sul piano Pro, CHF 39 al mese', '2%'],
                ['Vendite sul piano Premium, CHF 99 al mese', '1%'],
                ['Vendite sul Piano Business, CHF 149 al mese', '0%'],
                ['Mance', '0%'],
                ['Commissioni di pagamento Stripe', 'Costo effettivo senza maggiorazione'],
              ],
            },
            'Si può cancellare in qualsiasi momento, efficace alla fine del mese pagato. Un aggiornamento si applica subito e costa la differenza per il resto del mese; un downgrade si applica dal prossimo addebito.',
            {
              list: [
                'La tua parte va al tuo account Stripe e da lì al tuo conto in banca sulla pianificazione che scegli.',
                'Nei primi 90 giorni dopo il tuo primo pagamento, trasferiamo con un ritardo di 7 giorni. Guardiamo la tua pagina prima della prima vincita.',
                'Per i messaggi pagati, riceverai la tua parte dopo aver risposto.',
                'Per i rimborsi e i chargeback, deduciamo di nuovo la tua parte.',
                'Riceverai una dichiarazione ogni mese, ti occupi delle tue tasse e dei tuoi contributi sociali.',
              ],
            },
            'È possibile archiviare post e prodotti che sono stati venduti ma non eliminarli, così gli acquirenti mantenere il loro accesso.',
            'Le commissioni escludono imposte e spese di spedizione nette. Gestisci il piano nello [studio](/studio/tarif). Contano le quote concordate al pagamento. I creator devono disporre dei diritti, evadere gli ordini e proteggere i dati dei clienti.',
          ],
        },
        {
          title: '10. Regole e sospensioni',
          body: [
            "Il [Politica dei contenuti](/inhaltsrichtlinie) si applica a tutti. E 'anche vietato interrompere la tecnologia, bypassare la protezione dei contenuti o raccogliere i dati di altre persone automaticamente.",
            "Se c'è una violazione, possiamo bloccare i contenuti e i conti e mettere i pagamenti in sospeso fino a quando il caso non è risolto.",
          ],
        },
        {
          title: '11. Disponibilità e responsabilità',
          body: [
            'Ci assicuriamo che il Ovateo funzioni in modo affidabile ma non può promettere un funzionamento ininterrotto.',
            'La nostra responsabilità è illimitata per intenti, negligenza grave e lesioni personali. Altrimenti è limitata a danni prevedibili, per quanto la legge permette. I vostri diritti legali in caso di difetti rimangono inalterati.',
          ],
        },
        {
          title: '12. Chiusura del tuo account',
          body: [
            'Puoi cancellare il tuo account in qualsiasi momento [Conto, Privacy](/konto/datenschutz)Se avete una pagina, smette di vendere una volta che chiedete la cancellazione, e i suoi membri finiscono dopo il tempo già pagato. I vostri acquirenti mantenere ciò che hanno acquistato individualmente.',
            'Possiamo concludere il contratto con 30 giorni di preavviso, o immediatamente in caso di gravi violazioni. Paghiamo qualsiasi saldo che si è dovuto come un creatore una volta che i rimborsi aperti e i chargeback sono risolti.',
          ],
        },
        {
          title: '13. Cambiamenti',
          body: [
            "Se facciamo cambiamenti significativi a questi termini, vi diciamo via e-mail almeno 30 giorni di anticipo. Se non siete d'accordo, potete chiudere il vostro account prima di allora.",
          ],
        },
        {
          title: '14. Diritto e giurisdizione',
          body: [
            'Si applica il diritto materiale svizzero nei limiti in cui è ammessa la scelta del diritto. Sono fatte salve le tutele imperative dei consumatori. Valgono i fori previsti dalla legge, compresi i fori imperativi per i consumatori.',
          ],
        },
      ],
    },
  },
  contents: 'Indice',
}));
