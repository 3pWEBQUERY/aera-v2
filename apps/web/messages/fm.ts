import { programmeLabels } from './fm-programme';
import { analysisLabels } from './fm-analysis';
import { magazineLabels } from './fm-labels';
import { portraitLabels } from './fm-portraits';
import type { PageLocale } from '@aera/core/translation';
const strings = {
  ...magazineLabels,
  ...analysisLabels,
  ...programmeLabels,
  ...portraitLabels,
  publishedScores:
    'Freigegebene Wertungen und deine eigenen Ergebnisse|Approved standings and your own results|Clasificaciones aprobadas y tus resultados|Classements publiés et tes résultats|Classifiche pubblicate e i tuoi risultati|Gepubliceerde scores en je eigen resultaten|Classificações aprovadas e os teus resultados',
  affectedAccess:
    'Aktive Kauf- und Mitgliedsrechte für diese Ausgabe|Active purchase and membership rights for this issue|Compras y membresías activas para esta edición|Achats et abonnements actifs pour cette édition|Acquisti e abbonamenti attivi per questa edizione|Actieve aankopen en lidmaatschappen voor deze editie|Compras e adesões em vigor para esta edição',
  founding:
    'Gründungsmitglied|Founding member|Miembro fundador|Membre fondateur|Socio fondatore|Lid van het eerste uur|Membro fundador',
  membershipBadge:
    'Bei den ersten Mitgliedern mein Gründungsabzeichen zeigen|Show my founding badge if I joined early|Mostrar mi insignia si fui de los primeros miembros|Afficher mon badge si je fais partie des premiers membres|Mostra il distintivo se sono tra i primi soci|Toon mijn badge als ik een van de eerste leden ben|Mostrar distintivo se fui dos primeiros membros',
  classYear:
    'Nach Geburtsjahr markieren|Select by birth year|Seleccionar por año de nacimiento|Sélectionner par année de naissance|Seleziona per anno di nascita|Selecteren op geboortejaar|Selecionar por ano de nascimento',
  trimPaper:
    'Der Entwurf ist länger als 32 000 Zeichen. Kürze ihn vor dem Speichern.|The draft exceeds 32,000 characters. Shorten it before saving.|El borrador supera 32 000 caracteres. Acórtalo antes de guardar.|Le brouillon dépasse 32 000 caractères. Raccourcis-le avant de sauvegarder.|La bozza supera 32 000 caratteri. Riducila prima di salvare.|De tekst is langer dan 32.000 tekens. Kort hem in voor het opslaan.|O texto tem mais de 32 000 caracteres. Reduz antes de guardar.',
  thumbnail:
    'Öffentliches Vorschaubild zum Video|Public video thumbnail|Miniatura pública del vídeo|Vignette publique de la vidéo|Miniatura pubblica del video|Openbare videoafbeelding|Miniatura pública do vídeo',
  streamLook:
    'Private Vorschau der Einblendung|Private overlay preview|Vista privada del rótulo|Aperçu privé de l’incrustation|Anteprima privata della grafica|Privévoorbeeld van de overlay|Pré-visualização privada da sobreposição',
  more: 'Ältere Beiträge|Earlier posts|Aportes anteriores|Anciens messages|Contributi precedenti|Eerdere bijdragen|Contribuições anteriores',
  intervals:
    'Zuwachs zwischen belegten Ligaständen derselben Trainerstation|League gains between records under the same manager|Incrementos de liga con el mismo entrenador|Progression en championnat sous le même entraîneur|Incrementi in campionato con lo stesso allenatore|Toename in de competitie onder dezelfde trainer|Variação na liga com o mesmo treinador',
  shapes:
    'Häufigste belegte Formationen|Most recorded formations|Formaciones más registradas|Formations les plus fréquentes|Moduli più frequenti|Meest genoteerde formaties|Formações mais frequentes',
  mergeTarget:
    'Bündeln mit freigegebenem Beitrag|Merge with approved post|Agrupar con publicación aprobada|Regrouper avec une publication validée|Unisci a un contributo approvato|Bundelen met goedgekeurde bijdrage|Agrupar com uma publicação aprovada',

  pressConsent:
    'Mein Zitat für Zeitung und PDF freigeben. Widerruf gilt für neue Abrufe.|Allow my quote in the paper and PDF. Withdrawal applies to future requests.|Permitir mi cita en el periódico y PDF. Retirada válida para nuevas consultas.|Autoriser ma citation dans le journal et le PDF. Retrait pour les accès futurs.|Consenti la mia citazione nel giornale e nel PDF. Revoca per gli accessi futuri.|Mijn citaat in de krant en pdf toestaan. Intrekking geldt voor nieuwe aanvragen.|Permitir a minha citação no jornal e no PDF. Revogação para acessos futuros.',
  fanVoices:
    'Stimmen von Fans|Fan voices|Voces de la afición|Paroles de supporters|Voci dei tifosi|Reacties van fans|Vozes dos adeptos',
  issueCover:
    'Cover dieser Ausgabe|Issue cover|Portada de la edición|Couverture du numéro|Copertina del numero|Omslag van dit nummer|Capa da edição',
  videoTime:
    'Video oder Clip mit Zeitmarke|Video or clip with timestamp|Vídeo o clip con marca de tiempo|Vidéo ou extrait horodaté|Video o clip con riferimento temporale|Video of clip met tijdstip|Vídeo ou clipe com marca de tempo',

  intl: 'de-CH|en-GB|es-ES|fr-CH|it-CH|nl-NL|pt-PT',
  skippedTime:
    'Diese Ortszeit entfällt bei der Zeitumstellung. Wähle eine andere Uhrzeit.|This time is skipped by the clock change. Choose another time.|Esta hora no existe por el cambio horario. Elige otra.|Cette heure est supprimée par le changement d’heure. Choisis une autre heure.|L’ora non esiste a causa del cambio orario. Scegli un’altra ora.|Dit tijdstip vervalt bij de klokverzetting. Kies een andere tijd.|Esta hora é omitida pela mudança de horário. Escolhe outra hora.',
  twiceTime:
    'Diese Ortszeit kommt zweimal vor. Wähle den UTC-Zeitpunkt.|This local time occurs twice. Choose a UTC time.|Esta hora se repite. Elige la hora UTC.|Cette heure se répète. Choisis l’heure UTC.|Questa ora si ripete. Scegli l’orario UTC.|Dit tijdstip komt twee keer voor. Kies de UTC-tijd.|Esta hora repete-se. Escolhe a hora UTC.',
  yearly: 'Jahr|Year|Año|An|Anno|Jaar|Ano',
  invited: 'Eingeladen|Invited|Invitado|Invité|Invitato|Uitgenodigd|Convidado',
  accepted: 'Angenommen|Accepted|Aceptada|Acceptée|Accettata|Geaccepteerd|Aceite',
  left: 'Beendet|Ended|Finalizado|Terminé|Terminato|Beëindigd|Terminado',

  fmPush:
    'Neutrale Push-Hinweise für gewählte Themen auf angemeldeten Geräten|Neutral push alerts for selected topics on signed-in devices|Avisos push neutros para temas elegidos en dispositivos conectados|Notifications push neutres pour les thèmes choisis sur les appareils connectés|Notifiche push neutre per i temi scelti sui dispositivi connessi|Neutrale pushmeldingen voor gekozen onderwerpen op aangemelde apparaten|Notificações push neutras dos temas escolhidos em dispositivos ligados',
  earlyLimit:
    'Anzahl der ersten Fans|Number of early fans|Número de primeros fans|Nombre de premiers fans|Numero dei primi tifosi|Aantal eerste fans|Número de primeiros fãs',
  cancelPlan:
    'Planung aufheben|Cancel schedule|Cancelar programación|Annuler la programmation|Annulla programmazione|Planning annuleren|Cancelar agendamento',
  planBlocked:
    'Freigabe angehalten. Prüfe Rechte, Belegstand und vorherige Version.|Release paused. Check permissions, evidence and the previous version.|Publicación pausada. Revisa permisos, pruebas y versión anterior.|Publication suspendue. Vérifie les droits, les preuves et la version précédente.|Pubblicazione sospesa. Controlla diritti, prove e versione precedente.|Publicatie gepauzeerd. Controleer rechten, bewijs en vorige versie.|Publicação em pausa. Verifica direitos, provas e versão anterior.',
  fmViews:
    'Heftaufrufe|Magazine views|Visitas a la revista|Vues du magazine|Visualizzazioni rivista|Weergaven clubblad|Visitas à revista',

  shareTeamAfter:
    'Nach der Auswertung das Team mit meinem freigegebenen Namen zeigen.|Show my team with my approved name after scoring.|Mostrar mi equipo con mi nombre aprobado tras el resultado.|Afficher mon équipe avec mon nom approuvé après le résultat.|Mostra la squadra con il mio nome approvato dopo i risultati.|Toon mijn team met mijn goedgekeurde naam na de uitslag.|Mostrar a equipa com o meu nome aprovado após a classificação.',
  guaranteeOption:
    'Platz vor dem Beitritt reservieren. Nur Direktvergabe mit Stufe ohne Probezeit.|Reserve a place before joining. Direct allocation with a tier without a trial only.|Reserva antes del alta. Solo asignación directa y nivel sin prueba.|Réserver avant adhésion. Attribution directe et niveau sans essai uniquement.|Prenota prima di iscriverti. Solo assegnazione diretta senza prova.|Plaats vooraf reserveren. Alleen directe toewijzing zonder proefperiode.|Reservar antes de aderir. Só atribuição direta sem período experimental.',
  guaranteeTerms:
    'Nur ein hier reservierter Platz gehört zum neuen Abo. Er gilt einmalig für die angegebene Dauer, auch bei Kündigung oder Stufenwechsel. Eine volle Erstattung beendet die Patenschaft. Nur das Abo verlängert sich.|Only a place reserved here comes with the new subscription. The fixed term survives cancellation or a tier change. A full refund ends sponsorship. Only the subscription renews.|Solo se incluye la plaza reservada aquí. Dura el plazo indicado incluso tras cancelar o cambiar de nivel. El reembolso total la anula. Solo se renueva la suscripción.|Seule une place réservée ici est incluse. Elle reste acquise pour la durée prévue même après résiliation ou changement de niveau. Un remboursement total y met fin. Seul l’abonnement se renouvelle.|Solo il posto prenotato qui è incluso. Vale per la durata prevista anche dopo disdetta o cambio di livello. Il rimborso totale lo annulla. Si rinnova solo l’abbonamento.|Alleen de hier gereserveerde plek is inbegrepen. De looptijd blijft bij opzegging of wissel gelden. Bij volledige terugbetaling vervalt de plek. Alleen het abonnement wordt verlengd.|Só inclui a vaga reservada aqui. O prazo mantém-se após cancelar ou mudar de nível. O reembolso total termina o apadrinhamento. Só a subscrição renova.',
  applicationTerms:
    'Die Mitgliedschaft ermöglicht die Teilnahme. Sie garantiert keinen Platz.|Membership provides access without a guaranteed place.|La membresía permite participar sin garantizar plaza.|L’adhésion permet de participer sans garantir de place.|L’iscrizione permette di partecipare senza garantire il posto.|Leden kunnen deelnemen zonder gegarandeerde plek.|A adesão permite participar sem garantir vaga.',
  historyLimited:
    'Ältere Daten über die Folgenauswahl laden.|Load older records using the episode selector.|Carga datos anteriores en el selector de episodios.|Sélectionnez un épisode pour consulter les données plus anciennes.|Seleziona un episodio per i dati precedenti.|Kies een aflevering voor oudere gegevens.|Escolhe o episódio para ver dados anteriores.',
  earlierRounds:
    'Frühere Runden|Earlier rounds|Rondas anteriores|Tours précédents|Turni precedenti|Eerdere rondes|Rondas anteriores',
  laterRounds:
    'Spätere Runden|Later rounds|Rondas posteriores|Tours suivants|Turni successivi|Latere rondes|Rondas seguintes',
  cupTree:
    'Pokalbaum|Cup bracket|Cuadro de copa|Tableau de coupe|Tabellone di coppa|Bekerschema|Quadro da taça',
  advancesTo:
    'Der Sieger kommt in diese Partie|Winner advances to this match|El ganador pasa a este partido|Le vainqueur accède à ce match|Chi vince passa a questa partita|De winnaar gaat door naar deze wedstrijd|O vencedor passa a este jogo',
  shortlist:
    'Beobachtungsliste|Shortlist|Lista de seguimiento|Liste de suivi|Osservati|Volglijst|Lista de observação',
  transferLimit:
    'Mein Budgetrahmen|My transfer budget|Mi presupuesto|Mon budget|Il mio budget|Mijn budget|O meu orçamento',
  remainingBudget:
    'Verbleibendes Budget|Remaining budget|Presupuesto restante|Budget restant|Budget residuo|Resterend budget|Orçamento restante',
  unpriced:
    'Ohne Schätzung|No estimate|Sin estimación|Sans estimation|Senza stima|Zonder schatting|Sem estimativa',
  tooExpensive:
    'Budget überschritten|Over budget|Presupuesto superado|Budget dépassé|Budget superato|Boven budget|Acima do orçamento',
  supporterAward:
    'Fan-Auszeichnungen|Fan awards|Premios de la afición|Distinctions des fans|Premi dei tifosi|Supportersprijzen|Prémios dos adeptos',
  practiceNext:
    'Nächste Frage|Next question|Siguiente pregunta|Question suivante|Prossima domanda|Volgende vraag|Próxima pergunta',
  quizTemplate:
    'Frage aus dem Stand übernehmen|Use a question from the save|Usar pregunta de la partida|Utiliser une question de la sauvegarde|Usa domanda del salvataggio|Vraag uit het spel gebruiken|Usar uma pergunta do jogo',
  quizGoals:
    'Wie viele Ligatore hat dieser Spieler erzielt?|How many league goals did this player score?|¿Cuántos goles de liga marcó este jugador?|Combien de buts ce joueur a-t-il inscrits en championnat ?|Quanti gol in campionato ha segnato questo giocatore?|Hoeveel competitiedoelpunten maakte deze speler?|Quantos golos marcou este jogador na liga?',
  quizMinute:
    'In welcher Minute fiel dieses Tor?|In which minute was this goal scored?|¿En qué minuto se marcó este gol?|À quelle minute ce but a-t-il été marqué ?|In quale minuto è stato segnato questo gol?|In welke minuut viel dit doelpunt?|Em que minuto foi marcado este golo?',
  quizRecord:
    'Wie viele Tore fielen im torreichsten erfassten Spiel?|How many goals were scored in the highest-scoring recorded match?|¿Cuántos goles hubo en el partido registrado con más goles?|Combien de buts dans le match enregistré le plus prolifique ?|Quanti gol nella partita registrata con più reti?|Hoeveel goals vielen er in de geregistreerde wedstrijd met de meeste goals?|Quantos golos houve no jogo registado com mais golos?',
  memoryCard:
    'Erinnerungskarte speichern|Save keepsake card|Guardar tarjeta de recuerdo|Enregistrer la carte souvenir|Salva il ricordo|Bewaar herinneringskaart|Guardar cartão de recordação',
  renewSponsor:
    'Patenschaft erneut wählen|Sponsor again|Volver a apadrinar|Parrainer à nouveau|Sponsorizza di nuovo|Opnieuw sponsoren|Apadrinhar novamente',
  lastSeen:
    'Zuletzt belegt|Last recorded|Último registro|Dernière observation|Ultimo riscontro|Laatst geregistreerd|Último registo',
  saveDraft:
    'Entwurf speichern|Save draft|Guardar borrador|Enregistrer le brouillon|Salva bozza|Concept opslaan|Guardar rascunho',
  corrected: 'Berichtigt|Corrected|Corregido|Corrigé|Corretto|Gecorrigeerd|Corrigido',
  invalidPacket:
    'JSON prüfen. Die letzte gültige Fassung bleibt erhalten.|Check the JSON. The last valid draft is safe.|Revisa el JSON. Se conserva el último borrador válido.|Vérifiez le JSON. La dernière version valide est conservée.|Controlla il JSON. L’ultima versione valida è salva.|Controleer de JSON. De vorige versie blijft bewaard.|Verifica o JSON. A última versão válida é mantida.',
  readSource: 'Gelesen|Read|Leído|Lu|Letto|Gelezen|Lido',
  partialSource:
    'Teilweise erfasst|Partial coverage|Datos parciales|Couverture partielle|Dati parziali|Gedeeltelijk|Dados parciais',
  excludedSource: 'Abgewählt|Excluded|Excluido|Exclu|Escluso|Uitgesloten|Excluído',
  editedSource: 'Redaktionell ergänzt|Edited|Editado|Modifié|Modificato|Bewerkt|Editado',
  assignId:
    'Kennungen manuell zuordnen|Match IDs manually|Asociar identificadores|Associer les identifiants|Associa gli ID|Identificaties koppelen|Associar identificadores',
  sourceId: 'Quell-ID|Source ID|ID de origen|ID source|ID di origine|Bron-ID|ID de origem',
  targetId: 'Bestätigte ID|Confirmed ID|ID confirmado|ID confirmé|ID confermato|Bevestigde ID|ID confirmado',
  typeId: 'Datenart|Record type|Tipo de dato|Type de donnée|Tipo di dato|Gegevenstype|Tipo de dados',
  noResults:
    'Keine passenden Ausgaben gefunden.|No matching issues found.|No hay ediciones coincidentes.|Aucun numéro trouvé.|Nessun numero trovato.|Geen edities gevonden.|Nenhuma edição encontrada.',
  matchReport: 'Zum Spielbericht|Match report|Crónica|Compte rendu|Cronaca|Wedstrijdverslag|Crónica',
  allMatches:
    'Alle Partien|All fixtures|Todos los partidos|Tous les matchs|Tutte le partite|Alle wedstrijden|Todos os jogos',
  resume:
    'Weiterlesen|Continue reading|Seguir leyendo|Continuer la lecture|Continua a leggere|Verder lezen|Continuar a ler',
  progress:
    'Ich bin bei Folge|I am on episode|Voy por el episodio|Je suis à l’épisode|Sono all’episodio|Ik ben bij aflevering|Estou no episódio',
  favorite: 'Favorit|Favourite|Favorito|Favori|Preferito|Favoriet|Favorito',
  newIssues:
    'Neue Ausgaben|New issues|Nuevas ediciones|Nouveaux numéros|Nuovi numeri|Nieuwe uitgaven|Novas edições',
  results: 'Auflösungen|Results|Resultados|Résultats|Risultati|Uitslagen|Resultados',
  digest:
    'Wochenrückblick|Weekly summary|Resumen semanal|Résumé hebdomadaire|Riepilogo settimanale|Weekoverzicht|Resumo semanal',
  bookmark:
    'Lesezeichen setzen|Bookmark|Guardar marcador|Ajouter un signet|Aggiungi segnalibro|Bladwijzer toevoegen|Adicionar marcador',
  unmark:
    'Lesezeichen entfernen|Remove bookmark|Quitar marcador|Retirer le signet|Rimuovi segnalibro|Bladwijzer verwijderen|Remover marcador',
  compare: 'Vergleich|Comparison|Comparación|Comparaison|Confronto|Vergelijking|Comparação',
  contract: 'Vertrag|Contract|Contrato|Contrat|Contratto|Contract|Contrato',
  marketValue:
    'Marktwert|Market value|Valor de mercado|Valeur marchande|Valore di mercato|Marktwaarde|Valor de mercado',
  rating: 'Note|Rating|Nota|Note|Voto|Beoordeling|Nota',
  shots: 'Schüsse|Shots|Tiros|Tirs|Tiri|Schoten|Remates',
  lineupStats:
    'Aufstellung und Leistungen|Line-up and performance|Alineación y rendimiento|Composition et performances|Formazione e prestazioni|Opstelling en prestaties|Equipa e desempenho',
  competition: 'Wettbewerb|Competition|Competición|Compétition|Competizione|Competitie|Competição',
  evolution: 'Entwicklung|Development|Evolución|Évolution|Sviluppo|Ontwikkeling|Evolução',
  trainer: 'Trainer|Manager|Entrenador|Entraîneur|Allenatore|Trainer|Treinador',
  yearAge: 'Jahre|years old|años|ans|anni|jaar|anos',
  firstSeen:
    'Erstmals beobachtet|First observed|Primera observación|Première observation|Prima osservazione|Eerst waargenomen|Primeira observação',
  tactic: 'Formation|Formation|Formación|Formation|Modulo|Formatie|Formação',
  stadium: 'Stadion|Stadium|Estadio|Stade|Stadio|Stadion|Estádio',
  staff: 'Trainerstab|Coaching staff|Cuerpo técnico|Encadrement|Staff tecnico|Technische staf|Equipa técnica',
  facilities: 'Infrastruktur|Facilities|Instalaciones|Infrastructures|Strutture|Faciliteiten|Infraestruturas',
  youth: 'Nachwuchs|Academy|Cantera|Formation des jeunes|Vivaio|Jeugd|Formação',
  seasonTargets:
    'Saisonziele|Season goals|Objetivos|Objectifs de la saison|Obiettivi stagionali|Seizoensdoelen|Objetivos da época',
  allTime:
    'Ewige Tabelle|All-time table|Clasificación histórica|Classement historique|Classifica storica|Eeuwige ranglijst|Classificação histórica',
  intermediate:
    'Zwischenstand|Intermediate save|Partida intermedia|Sauvegarde intermédiaire|Salvataggio intermedio|Tussenstand|Jogo intermédio',
  story: 'Titelgeschichte|Cover story|Portada|À la une|Storia di copertina|Hoofdartikel|Artigo de capa',
  editorData:
    'Quellen und Ergänzungen|Sources and additions|Fuentes y añadidos|Sources et compléments|Fonti e aggiunte|Bronnen en aanvullingen|Fontes e complementos',
  changeNote:
    'Änderungsvermerk|Revision note|Nota de cambios|Note de révision|Nota di revisione|Wijzigingsnotitie|Nota de revisão',
  heading: 'Titel|Title|Título|Titre|Titolo|Titel|Título',
  summary:
    'Öffentlicher Anriss|Public preview|Avance público|Extrait public|Anteprima pubblica|Openbaar voorproefje|Prévia pública',
  slug: 'Adresse|Address|Dirección|Adresse|Indirizzo|Adres|Endereço',
  theme:
    'Heftfarbe|Magazine colour|Color de la revista|Couleur du magazine|Colore rivista|Kleur tijdschrift|Cor da revista',
  coverImage:
    'Öffentliches Cover|Public cover|Portada pública|Couverture publique|Copertina pubblica|Openbare omslag|Capa pública',
  fields: 'Rubriken|Sections|Secciones|Rubriques|Sezioni|Rubrieken|Secções',
  month: 'Monat|Month|Mes|Mois|Mese|Maand|Mês',
  previous:
    'Früherer Stand|Earlier save|Partida anterior|Sauvegarde antérieure|Salvataggio precedente|Eerdere versie|Jogo anterior',
  metric: 'Kennzahl|Metric|Estadística|Indicateur|Valore|Statistiek|Indicador',
  from: 'Von|From|De|De|Da|Van|De',
  to: 'Zu|To|A|Vers|A|Naar|Para',
  reason:
    'Grund der Korrektur|Reason for correction|Motivo de la corrección|Motif de la correction|Motivo della correzione|Reden voor correctie|Motivo da correção',
  role: 'Rolle|Role|Rol|Rôle|Ruolo|Rol|Função',
  loan: 'Leihe|Loan|Cesión|Prêt|Prestito|Huur|Empréstimo',
  priceIdea:
    'Preisidee|Estimated price|Precio estimado|Prix indicatif|Prezzo stimato|Prijsindicatie|Preço estimado',
  transferFee: 'Ablöse|Transfer fee|Importe|Indemnité|Costo|Transfersom|Valor',
  options: 'Auswahl|Selection|Selección|Sélection|Selezione|Selectie|Seleção',
  selectFolder:
    'Ordner auswählen|Choose folder|Elegir carpeta|Choisir un dossier|Seleziona cartella|Map kiezen|Escolher pasta',
  stopFolder:
    'Ordner nicht mehr beobachten|Stop watching folder|Dejar de observar|Arrêter la surveillance|Interrompi monitoraggio|Map niet meer volgen|Parar monitorização',
  packet:
    'Felder und Werte prüfen|Review fields and values|Revisar campos y valores|Vérifier les champs et valeurs|Controlla campi e valori|Velden en waarden controleren|Verificar campos e valores',
  attributes:
    'Öffentliche Attribute|Public attributes|Atributos públicos|Attributs publics|Attributi pubblici|Openbare kenmerken|Atributos públicos',
  shortView:
    'Privater Kurzblick|Private preview|Vista privada|Aperçu privé|Anteprima privata|Privéoverzicht|Prévia privada',
  notices: 'Mitteilungen|Notifications|Avisos|Notifications|Notifiche|Meldingen|Notificações',
  readAll:
    'Als gelesen markieren|Mark as read|Marcar como leído|Marquer comme lu|Segna come letto|Markeren als gelezen|Marcar como lido',
  myPlayer: 'Mein Spieler|My player|Mi jugador|Mon joueur|Il mio giocatore|Mijn speler|O meu jogador',
  myEntries:
    'Meine Beiträge und Tipps|My posts and predictions|Mis aportaciones y pronósticos|Mes messages et pronostics|I miei contributi e pronostici|Mijn bijdragen en voorspellingen|As minhas publicações e previsões',
  orders:
    'Käufe und Belege|Orders and receipts|Compras y recibos|Achats et reçus|Acquisti e ricevute|Aankopen en bonnen|Compras e recibos',
  manage:
    'Mitgliedschaften verwalten|Manage memberships|Gestionar membresías|Gérer les abonnements|Gestisci abbonamenti|Lidmaatschappen beheren|Gerir subscrições',
  newRound: 'Runde eröffnen|Open a round|Abrir ronda|Ouvrir un tour|Apri turno|Ronde openen|Abrir ronda',
  begin:
    'Startstand|Starting save|Partida inicial|Sauvegarde de départ|Salvataggio iniziale|Beginstand|Jogo inicial',
  deadline: 'Frist|Deadline|Plazo|Échéance|Scadenza|Deadline|Prazo',
  target:
    'Stichtag im Spiel|In-game cutoff|Fecha en el juego|Échéance en jeu|Scadenza in gioco|Peildatum in het spel|Data no jogo',
  rules:
    'Zugangsregeln|Access rules|Reglas de acceso|Règles d’accès|Regole di accesso|Toegangsregels|Regras de acesso',
  template: 'Vorlage|Template|Plantilla|Modèle|Modello|Sjabloon|Modelo',
  membership: 'Mitgliedschaft|Membership|Membresía|Abonnement|Abbonamento|Lidmaatschap|Subscrição',
  result: 'Ergebnis|Result|Resultado|Résultat|Risultato|Uitslag|Resultado',
  tip: 'Trinkgeld|Tip|Propina|Pourboire|Mancia|Fooi|Gorjeta',
  report: 'Melden|Report|Denunciar|Signaler|Segnala|Melden|Denunciar',
  submitComment: 'Kommentieren|Comment|Comentar|Commenter|Commenta|Reageren|Comentar',
  support: 'Unterstützen|Support|Apoyar|Soutenir|Sostieni|Steunen|Apoiar',
  reserve:
    'Platz reservieren|Reserve a place|Reservar plaza|Réserver une place|Prenota un posto|Plaats reserveren|Reservar lugar',
  apply: 'Bewerben|Apply|Solicitar|Postuler|Candidati|Aanmelden|Candidatar',
  waiting:
    'Auf Warteliste|Join waiting list|Lista de espera|Liste d’attente|Lista d’attesa|Wachtlijst|Lista de espera',
  active: 'Aktiv|Active|Activo|Actif|Attivo|Actief|Ativo',
  ended: 'Beendet|Ended|Finalizado|Terminé|Concluso|Afgelopen|Terminado',
  reserved: 'Reserviert|Reserved|Reservado|Réservé|Prenotato|Gereserveerd|Reservado',
  wait: 'Warteliste|Waiting list|Lista de espera|Liste d’attente|Lista d’attesa|Wachtlijst|Lista de espera',
  application: 'Bewerbung|Application|Solicitud|Candidature|Candidatura|Aanvraag|Candidatura',
  cancelled: 'Storniert|Cancelled|Cancelado|Annulé|Annullato|Geannuleerd|Cancelado',
  refund: 'Erstattung|Refund|Reembolso|Remboursement|Rimborso|Terugbetaling|Reembolso',
  pending: 'In Prüfung|Pending|En revisión|En attente|In esame|In behandeling|Em análise',
  approved: 'Freigegeben|Approved|Aprobado|Approuvé|Approvato|Goedgekeurd|Aprovado',
  hidden: 'Ausgeblendet|Hidden|Oculto|Masqué|Nascosto|Verborgen|Oculto',
  private: 'Privat|Private|Privado|Privé|Privato|Privé|Privado',
  watch: 'Beobachtung|Shortlist|Seguimiento|Suivi|Osservazione|Volgen|Observação',
  signed: 'Verpflichtet|Signed|Fichado|Recruté|Ingaggiato|Gecontracteerd|Contratado',
  declined: 'Abgelehnt|Declined|Rechazado|Refusé|Rifiutato|Afgewezen|Recusado',
  implemented: 'Umgesetzt|Implemented|Aplicado|Appliqué|Attuato|Uitgevoerd|Implementado',
  deferred: 'Vertagt|Deferred|Aplazado|Reporté|Rinviato|Uitgesteld|Adiado',
  merged: 'Gebündelt|Merged|Agrupado|Regroupé|Raggruppato|Samengevoegd|Agrupado',

  title:
    'Vereinsheft|Club magazine|Revista del club|Magazine du club|Rivista del club|Clubblad|Revista do clube',
  directory: 'Vereinshefte|Club magazines|Revistas|Magazines|Riviste|Clubbladen|Revistas',
  publicAfterRelease:
    'Der öffentliche Link erscheint, sobald deine Seite und die erste Ausgabe veröffentlicht sind.|The public link appears once your page and first issue are published.|El enlace público aparecerá cuando publiques tu página y el primer número.|Le lien public apparaît une fois ta page et le premier numéro publiés.|Il link pubblico appare dopo la pubblicazione della pagina e del primo numero.|De openbare link verschijnt zodra je pagina en het eerste nummer zijn gepubliceerd.|A ligação pública aparece quando a tua página e a primeira edição estiverem publicadas.',
  issueUnavailable:
    'Unter dieser Adresse ist keine Ausgabe verfügbar.|No issue is available at this address.|No hay ningún número disponible en esta dirección.|Aucun numéro n’est disponible à cette adresse.|Nessun numero è disponibile a questo indirizzo.|Op dit adres is geen nummer beschikbaar.|Não há nenhuma edição disponível neste endereço.',
  mine: 'Mein Vereinsheft|My magazine|Mi revista|Mon magazine|La mia rivista|Mijn clubblad|Minha revista',
  cover: 'Titelseite|Cover|Portada|Une|Copertina|Voorpagina|Capa',
  journey:
    'Chronik & Karte|Timeline & map|Historia y mapa|Chronologie et carte|Storia e mappa|Tijdlijn en kaart|História e mapa',
  season: 'Saison|Season|Temporada|Saison|Stagione|Seizoen|Temporada',
  matches: 'Matchcenter|Match centre|Partidos|Matchs|Partite|Wedstrijden|Jogos',
  squad:
    'Kader & Taktik|Squad & tactics|Plantilla y táctica|Effectif et tactique|Rosa e tattica|Selectie en tactiek|Plantel e tática',
  profiles: 'Spielerakten|Player profiles|Jugadores|Fiches joueurs|Profili dei giocatori|Spelers|Jogadores',
  club: 'Verein|Club|Club|Club|Club|Club|Clube',
  transfers: 'Transfers|Transfers|Fichajes|Transferts|Trasferimenti|Transfers|Transferências',
  world: 'Spielwelt|Game world|Mundo del juego|Monde du jeu|Mondo di gioco|Spelwereld|Mundo do jogo',
  honours: 'Hall of Fame|Hall of Fame|Salón de la fama|Palmarès|Albo d’oro|Eregalerij|Galeria da fama',
  archive:
    'Archiv & Medien|Archive & media|Archivo y medios|Archives et médias|Archivio e media|Archief en media|Arquivo e média',
  paper: 'Vereinszeitung|Club newspaper|Periódico|Journal du club|Giornale|Clubkrant|Jornal do clube',
  lineup: 'Traumelf|Dream team|Once ideal|Équipe de rêve|Undici ideale|Droomelftal|Equipa ideal',
  board: 'Vorstand|Board|Directiva|Conseil|Consiglio|Bestuur|Direção',
  market: 'Transfermarkt|Shortlist|Mercado|Mercato|Mercato|Transfermarkt|Mercado',
  sponsors: 'Patenschaften|Sponsorships|Padrinazgos|Parrainages|Patrocini|Sponsoring|Apadrinhamentos',
  fees: 'Geldbeträge|Amounts|Importes|Montants|Importi|Bedragen|Valores',
  wages: 'Gehälter|Wages|Salarios|Salaires|Stipendi|Salarissen|Salários',
  budget: 'Interne Finanzen|Finances|Finanzas|Finances|Finanze|Financiën|Finanças',
  pdf: 'PDF|PDF|PDF|PDF|PDF|PDF|PDF',
  community: 'Mitmachen|Take part|Participar|Participer|Partecipa|Doe mee|Participar',
  scouts: 'Scouts|Scouts|Ojeadores|Recruteurs|Osservatori|Scouts|Observadores',
  manager:
    'Managerspiel|Fantasy team|Equipo de mánager|Jeu de gestion|Fantasquadra|Managerspel|Jogo de gestão',
  quiz: 'Quiz|Quiz|Quiz|Quiz|Quiz|Quiz|Quiz',
  sponsor: 'Patenschaft|Sponsorship|Padrinazgo|Parrainage|Patrocinio|Sponsoring|Apadrinhamento',
  player: 'Spieler|Player|Jugador|Joueur|Giocatore|Speler|Jogador',
  minutes: 'Minuten|Minutes|Minutos|Minutes|Minuti|Minuten|Minutos',
  goals: 'Tore|Goals|Goles|Buts|Gol|Doelpunten|Golos',
  assists: 'Vorlagen|Assists|Asistencias|Passes décisives|Assist|Assists|Assistências',
  appearances: 'Einsätze|Appearances|Partidos|Matchs|Presenze|Wedstrijden|Jogos',
  points: 'Punkte|Points|Puntos|Points|Punti|Punten|Pontos',
  missing:
    'Nicht verfügbar|Unavailable|No disponible|Indisponible|Non disponibile|Niet beschikbaar|Indisponível',
  episode: 'Folge|Episode|Episodio|Épisode|Episodio|Aflevering|Episódio',
  search: 'Im Heft suchen|Search magazine|Buscar|Rechercher|Cerca|Zoeken|Pesquisar',
  select: 'Auswählen|Select|Elegir|Choisir|Scegli|Kiezen|Escolher',
  save: 'Speichern|Save|Guardar|Enregistrer|Salva|Opslaan|Guardar',
  cancel: 'Abbrechen|Cancel|Cancelar|Annuler|Annulla|Annuleren|Cancelar',
  remove: 'Löschen|Delete|Eliminar|Supprimer|Elimina|Verwijderen|Eliminar',
  share: 'Teilen|Share|Compartir|Partager|Condividi|Delen|Partilhar',
  revoke: 'Widerrufen|Revoke|Revocar|Révoquer|Revoca|Intrekken|Revogar',
  submit: 'Absenden|Submit|Enviar|Envoyer|Invia|Versturen|Enviar',
  login: 'Anmelden|Sign in|Iniciar sesión|Connexion|Accedi|Inloggen|Iniciar sessão',
  setup: 'Einrichtung|Setup|Configuración|Configuration|Impostazioni|Instellingen|Configuração',
  import: 'Spielstände|Saved games|Partidas|Sauvegardes|Salvataggi|Opgeslagen spellen|Jogos guardados',
  edit: 'Redaktion|Editor|Edición|Rédaction|Redazione|Redactie|Edição',
  sales:
    'Angebote & Erlöse|Offers & income|Ofertas e ingresos|Offres et revenus|Offerte e ricavi|Aanbod en inkomsten|Ofertas e receitas',
  moderation: 'Moderation|Moderation|Moderación|Modération|Moderazione|Moderatie|Moderação',
  stream: 'Livestream|Livestream|Directo|Direct|Diretta|Livestream|Direto',
  preview: 'Vorschau|Preview|Vista previa|Aperçu|Anteprima|Voorbeeld|Pré-visualização',
  publish: 'Veröffentlichen|Publish|Publicar|Publier|Pubblica|Publiceren|Publicar',
  draft: 'Entwurf|Draft|Borrador|Brouillon|Bozza|Concept|Rascunho',
  enable:
    'Vereinsheft aktivieren|Enable club magazine|Activar la revista del club|Activer le magazine du club|Attiva la rivista del club|Clubblad inschakelen|Ativar a revista do clube',
  disable:
    'Modul deaktivieren|Disable module|Desactivar módulo|Désactiver le module|Disattiva modulo|Module uitschakelen|Desativar módulo',
  plan: 'Planen|Schedule|Programar|Planifier|Programma|Plannen|Agendar',
  new: 'Neue Karriere|New career|Nueva carrera|Nouvelle carrière|Nuova carriera|Nieuwe carrière|Nova carreira',
  headline: 'Schlagzeile|Headline|Titular|Titre|Titolo|Kop|Manchete',
  back: 'Zurück|Back|Volver|Retour|Indietro|Terug|Voltar',
  captain: 'Kapitän|Captain|Capitán|Capitaine|Capitano|Aanvoerder|Capitão',
  all: 'Alle|All|Todos|Tous|Tutti|Alle|Todos',
  choose:
    'Dateien auswählen|Choose files|Elegir archivos|Choisir les fichiers|Scegli file|Bestanden kiezen|Escolher ficheiros',
  local:
    'Dein Spielstand bleibt auf diesem Gerät.|Your save stays on this device.|La partida se queda en tu dispositivo.|La sauvegarde reste sur cet appareil.|Il salvataggio resta sul dispositivo.|Je spel blijft op dit apparaat.|O jogo fica neste dispositivo.',
  empty:
    'Noch keine Ausgabe veröffentlicht.|No issues published yet.|Todavía no hay ediciones.|Aucun numéro publié.|Nessun numero pubblicato.|Nog geen uitgaven.|Ainda sem edições.',
  saved: 'Gespeichert|Saved|Guardado|Enregistré|Salvato|Opgeslagen|Guardado',
  follow:
    'Kostenlos folgen|Follow for free|Seguir gratis|Suivre gratuitement|Segui gratis|Gratis volgen|Seguir gratuitamente',
  date: 'Spieldatum|Game date|Fecha|Date du jeu|Data di gioco|Speldatum|Data do jogo',
  team: 'Mannschaft|Team|Equipo|Équipe|Squadra|Team|Equipa',
};
export function football(locale: PageLocale) {
  const n = { de: 0, en: 1, es: 2, fr: 3, it: 4, nl: 5, pt: 6 }[locale];
  return Object.fromEntries(Object.entries(strings).map(([k, v]) => [k, v.split('|')[n]])) as Record<
    keyof typeof strings,
    string
  >;
}
