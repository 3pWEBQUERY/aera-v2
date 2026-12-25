import type { LegalTexts, Operator } from './types';

export const legalIt = ({ name, address, email, site }: Operator): LegalTexts => ({
  draft: 'Questo testo è un progetto. Sarà esaminato da un avvocato prima del lancio e può ancora cambiare.',
  updated: 'Ultimo aggiornamento: 24 Dicembre 2026',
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
      lead: 'Chi corre Ovateo e come raggiungerci.',
      sections: [
        {
          title: 'Operatore',
          body: [
            name ?? 'Nome da aggiungere prima del lancio',
            address ?? 'Indirizzo da aggiungere prima del lancio',
            `Sito web: ${site}`,
          ],
        },
        { title: 'Contatto', body: [`Email: [${email}](mailto:${email})`] },
        {
          title: 'Contenuto dei creatori',
          body: [
            'Se qualcosa viola i diritti o rompe il nostro [Politica dei contenuti](/inhaltsrichtlinie), è possibile [segnalalo](/melden). Non hai bisogno di un account.',
          ],
        },
        {
          title: 'Immagini e film sulla home page',
          body: [
            'Le immagini e i film sulla home page sono stati generati con intelligenza artificiale. Le persone e i profili mostrati lì come esempi non esistono.',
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
            `Il responsabile del trattamento è ${[name ?? "l'operatore del Ovateo", address].filter(Boolean).join(', ')}. Rispondiamo a domande sulla privacy al [${email}](mailto:${email}).`,
            "Si applica la legge sulla protezione dei dati svizzera per le persone nell'UE, si applica anche il regolamento generale sulla protezione dei dati (GDPR).",
          ],
        },
        {
          title: 'Quali dati trattiamo',
          body: [
            {
              list: [
                'Account: indirizzo e-mail, nome del display, immagine, lingua, colori, password e secondo fattore.',
                "Sessioni: indirizzo IP, browser e ora dell'ultimo utilizzo, in modo da poter individuare i segni che non sono tuoi.",
                "Creatori: data di nascita, nome e contenuto della pagina, e per le persone di età inferiore ai 18 anni il nome e l'indirizzo email del loro tutore legale.",
                'Acquisti: quello che hai acquistato, importo, valuta, ricevute, e il marchio e le ultime quattro cifre della carta.',
                'Uso con un account: chi segui, commenti, reazioni, risposte ai sondaggi, messaggi, avanzamento della riproduzione e, durante l’abbonamento, i giorni in cui hai visitato la pagina del creator. Il creator viene informato solo se la visiti meno di prima. Cancelliamo questi dati sulle visite dopo 90 giorni.',
                'Canali che i creatori collegano su Twitch, YouTube e Kick: vedi la sezione “Canali collegati” qui sotto.',
                'File caricati. Rimuovemo i dati di posizione dalle immagini.',
                'Report, richieste di modulo di contatto e richieste di prenotazione.',
                "Videochiamate: il tempo, l'argomento e quando entrambi i lati erano nella stanza. Immagine e suono viaggio crittografato dal browser al browser o attraverso il nostro server e non sono registrati. Se un creatore collega un calendario, ci memorizziamo solo quando sono occupati.",
                "Sessioni di gruppo: l'ora, il tuo posto e quando eri nella stanza. Tutti nel gruppo vedono il tuo nome e tutto ciò che condividi attraverso la tua fotocamera e microfono. Immagine e viaggio sonoro crittografato dal browser al browser o tramite il nostro server e non sono registrati.",
                "Downloads: quando si scarica un file protetto, porta il nome e un codice. Il creatore può usarlo per vedere chi l'ha scaricato.",
                "Feed Podcast: quando il tuo link personale è stato utilizzato per l'ultima volta e, per un giorno, da quante connessioni.",
                "log tecnici: i nostri server registrano richieste con l'indirizzo IP per rilevare errori e attacchi.",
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
                'Il creatore che si segue, scrivere o acquistare da: il tuo nome di visualizzazione e ciò che accade tra di voi. Essi vedono solo il tuo indirizzo email se sei un membro o hanno accettato di ricevere le loro email.',
                "Gli spettatori di un flusso live: se un creatore stream, possono mostrare il tuo nome del display e l'importo quando si punta, unisciti o acquista, incluso in una classifica. Il tuo messaggio con una punta può apparire e essere letto ad alta voce. Una persona che approva i messaggi per il creatore può vederlo prima.",
                "Stripe per pagamenti, pagamenti, protezione contro le frodi e verifica dell'identità dei creatori ([Stripe politica sulla privacy](https://stripe.com/privacy)).",
                "Rispondere per l'invio delle nostre email ([Politica sulla privacy di Resend](https://resend.com/legal/privacy-policy)).",
                "Google, Apple, Mozilla o Microsoft, se si attivano le notifiche. L'azienda dietro il browser li consegna. Crittografiamo il contenuto in modo che solo il dispositivo può leggerlo.",
                "OpenAI, se sei un creatore di ricerca di un video per i momenti salienti. trasformiamo il suono in testo sul nostro server. Solo questo testo va all'intelligenza artificiale di OpenAI, che suggerisce momenti, senza immagine, suono o il tuo nome. OpenAI solitamente lo mantiene per non più di 30 giorni e non forma modelli con esso ([come OpenAI gestisce i dati](https://developers.openai.com/api/docs/guides/your-data)).",
                'Il fornitore del nostro server. Il database, i file e i backup sono memorizzati lì.',
                'Apple o Google, se si firma con loro. La sezione successiva spiega cosa succede allora.',
                'Giocatori di terze parti: se una pagina di link contiene video o musica da YouTube, Vimeo, Spotify, Apple, SoundCloud, TikTok o Twitch, o una pagina del creatore mostra un flusso live da Twitch, YouTube o Kick, che il provider riceve il tuo indirizzo IP e può impostare i propri cookie.',
                'Autorità, dove la legge lo richiede.',
              ],
            },
            'Non vendiamo dati e non mostriamo annunci.',
            'Stripe, Resend, OpenAI, Apple, Google e i fornitori di soggetti terzi elaborano anche i dati negli Stati Uniti. Il trasferimento si basa su garanzie riconosciute come il Data Privacy Framework o clausole contrattuali standard.',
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
            "Non vendiamo i dettagli dal tuo account Apple o Google, non li usiamo per la pubblicità e non formiamo l'intelligenza artificiale con loro. Solo il tuo indirizzo email è passato su: ai servizi della sezione precedente dove Ovateo ha bisogno di esso, come Resend per l'invio di e-mail, e ai creatori il cui membro sei o le cui email hai accettato.",
            "Ovateo uso di informazioni ricevute da Google API aderisce al [Google API Servizi Politica dei dati dell'utente](https://developers.google.com/terms/api-services-user-data-policy), compresi i requisiti di utilizzo limitato.",
            {
              list: [
                'Se elimini il tuo account Ovateo, cancelliamo l’identificativo e il token e revochiamo l’accesso presso Apple. I dati scompaiono dai backup dopo 14 giorni.',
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
            'Controlliamo automaticamente ogni file caricato per malware sul nostro server. Se qualcosa viene trovato, blocchiamo il file e diciamo alla persona via e-mail.',
            'I nostri moderatori guardano i contenuti segnalati e i campioni casuali, leggono solo messaggi privati se qualcuno nella conversazione li segnala.',
          ],
        },
        {
          title: 'Cookie e memorizzazione del browser',
          body: [
            {
              table: [
                ['Nome', 'Per cosa'],
                ['sessione, csrf', "Mantiene l'accesso e protegge dall'accesso non autorizzato"],
                ['locale locale', 'Ricorda la tua lingua per un anno'],
                ['barra laterale', 'Ricorda come hai impostato la barra laterale per un anno'],
                ['Accedi con Apple, Google o Discord', 'Protegge il sign-in per pochi minuti'],
                ['Identificatore di misura', 'Solo con il tuo consenso'],
                [
                  'Web app',
                  'Una pagina per quando sei offline, i messaggi nella tua lista di lettura, e se questo dispositivo riceve notifiche',
                ],
                ['Memorizzazione del browser', 'Ricorda bozze e dove vuoi andare dopo la firma'],
              ],
            },
            'Nel corso di un pagamento, Stripe imposta i propri cookie per rilevare le frodi.',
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
                'Backup per 14 giorni. Dopo di che, i dati cancellati è andato da loro troppo.',
              ],
            },
          ],
        },
        {
          title: 'I tuoi diritti',
          body: [
            "È possibile visualizzare, correggere, prendere con voi ed eliminare i vostri dati. È possibile avviare un'esportazione o la cancellazione sotto [Conto, Privacy](/konto/datenschutz). È inoltre possibile opporsi al trattamento o avere limitato.",
            `Scrivici al [${email}](mailto:${email}). Rispondiamo entro 30 giorni.`,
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
            'Creatori e fan hanno almeno 16 anni. I creatori di età inferiore ai 18 anni hanno bisogno del consenso del loro tutore legale e non possono offrire messaggi o allegati pagati.',
          ],
        },
        {
          title: 'Come controlliamo',
          body: [
            {
              list: [
                "Stripe verifica l'identità di ogni creatore prima che le offerte pagate diventino visibili.",
                'Ogni upload viene automaticamente controllato per il malware.',
                'Guardiamo la pagina prima della prima vincita.',
              ],
            },
          ],
        },
        {
          title: 'Reporting dei contenuti',
          body: [
            'Puoi segnalare qualsiasi pagina, post, commento, prodotto o messaggio ricevuto. Esaminiamo i casi gravi entro 24 ore e gli altri entro 3 giorni lavorativi.',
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
            `La persona interessata riceve le ragioni per e-mail e può fare appello entro 14 giorni: [${email}](mailto:${email}). Un umano esamina ogni appello. In caso di reati, possiamo lasciare fuori i motivi.`,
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
            `Ovateo è gestito da ${[name ?? "l'operatore nominato nell'avviso legale", address].filter(Boolean).join(', ')}. Creando un account o facendo il tuo primo acquisto, entri in un contratto con noi.`,
            'Quando si acquista qualcosa sulla pagina di un creatore, Ovateo è il venditore. Il creatore rende il contenuto ed è responsabile per esso.',
          ],
        },
        {
          title: '2. Il tuo account',
          body: [
            "Devi avere almeno 16 anni e dare informazioni corrette. Proteggi l'accesso alla tua casella di posta elettronica, perché lo usi per accedere.",
            'Se acquisti come ospite, creiamo un account per il tuo indirizzo e-mail in modo da poter trovare nuovamente i tuoi acquisti.',
          ],
        },
        {
          title: '3.',
          body: [
            "Il contratto è concluso quando si fa clic sul pulsante che mostra l'importo al momento del checkout e il pagamento ha successo.",
            'Il prezzo indicato è il prezzo finale. A seconda della carta, la banca può addebitare le proprie spese. I pagamenti sono elaborati dal Stripe.',
            'Il contenuto acquistato è per il vostro uso personale. Non potete passarlo, rivenderlo o mostrarlo pubblicamente a meno che il creato non lo permette.',
            'Se un creatore archivia un post o un prodotto, mantieni il tuo accesso. Se dobbiamo bloccare qualcosa che hai acquistato per motivi legali, puoi chiedere un rimborso.',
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
              ],
            },
          ],
        },
        {
          title: '5. Diritto di recesso',
          body: [
            "Se vivi nell'UE, puoi generalmente ritirarti da un acquisto entro 14 giorni senza dare una ragione.",
            'Per i contenuti digitali, questo diritto si conclude non appena sbloccamo il contenuto. Ecco perché accetti espressamente al checkout che si desidera accedere subito e quindi perdere il diritto di recesso. Per un messaggio pagato, termina con la risposta.',
            `Per prelevare, inviare un'e-mail a [${email}](mailto:${email}) con il tuo nome e il numero di ricevuta.Rimbiamo l'importo entro 14 giorni utilizzando lo stesso metodo di pagamento.`,
          ],
        },
        {
          title: '6. Rimborsi',
          body: [
            `Se qualcosa non funziona o qualcosa che è stato annunciato manca, contattare il creatore o [${email}](mailto:${email}). Il creatore o possiamo rimborsare un acquisto in tutto o in parte. Dopo un rimborso completo, l'accesso termina.`,
          ],
        },
        {
          title: '7. Messaggi e suggerimenti a pagamento',
          body: [
            "Per un messaggio pagato, si vede prima di acquistare da quando il creatore deve rispondere. Se non risponde in tempo, si ottiene automaticamente l'intero importo indietro.",
            'Suggerimenti sono volontari e non ricevi nulla in cambio, non sono donazioni per scopi fiscali.',
          ],
        },
        {
          title: '8. Anche per i creatori: la tua pagina',
          body: [
            'Nella versione attuale, ogni account può avere una pagina creatore. Per le offerte a pagamento, hai impostato i pagamenti e verificare la tua identità con Stripe. [Stripe termini per account collegati](https://stripe.com/legal/connect-account) applicare anche a questo.',
            'Se hai meno di 18 anni, hai bisogno del consenso del tuo tutore legale. I messaggi e gli allegati a pagamento sono disponibili solo a partire dai 18 anni.',
            'Il tuo contenuto rimane tuo. Ci permette di memorizzare, convertire, visualizzare e venderlo a tuo nome per tutto il tempo che è su Ovateo o gli acquirenti hanno accesso ad esso.',
            'Se si collega un canale, le regole della piattaforma si applicano ancora lì, per YouTube il [YouTube Termini di servizio](https://www.youtube.com/t/terms).',
            "Lei conferma di possedere tutti i diritti necessari e di seguire il [Politica dei contenuti](/inhaltsrichtlinie). Se terzi fanno richieste contro di noi a causa dei suoi contenuti, lei è responsabile per loro se l'infrazione è stata colpa sua.",
          ],
        },
        {
          title: '9. Anche per i creatori: tasse e vincite',
          body: [
            {
              table: [
                ['Cosa?', 'Commissione'],
                ['Vendite sul Piano Standard', '5%'],
                ['Vendite sul piano Pro, CHF 39 al mese', '2%'],
                ['Vendite sul piano Premium, CHF 99 al mese', '1%'],
                ['Vendite sul Piano Business, CHF 149 al mese', '0%'],
                ['Mance', '0%'],
                ['Tassa di pagamento Stripe', 'A carico del Stripe, senza marcatura'],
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
            'Se vivete nell’UE, le protezioni obbligatorie del vostro paese di residenza rimangono in vigore. I tribunali al posto dell’operatore hanno giurisdizione e per i consumatori anche i tribunali dove vivono.',
          ],
        },
      ],
    },
  },
});
