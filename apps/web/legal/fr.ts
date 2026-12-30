import { legalTexts } from './types';

export const legalFr = legalTexts(({ operator, imprint, contact }) => ({
  updated: 'Mise à jour du',
  others: 'Autres textes juridiques',
  names: {
    impressum: 'Mentions légales',
    datenschutz: 'Confidentialité',
    inhaltsrichtlinie: 'Règles de contenu',
    nutzungsbedingungen: 'Conditions d’utilisation',
  },
  pages: {
    impressum: {
      title: 'Mentions légales',
      lead: 'Coordonnées du prestataire qui exploite Ovateo et assure la vente lors des achats réglés sur la plateforme.',
      sections: [
        {
          title: 'Prestataire et partenaire contractuel',
          body: imprint,
        },
        {
          title: 'Personne à contacter',
          body: [`Courriel: ${contact}`],
        },
        {
          title: 'Contenu des créateurs',
          body: [
            'Les créateurs répondent de leurs publications. Vous pouvez [signaler](/melden) une atteinte à vos droits ou à nos [règles de contenu](/inhaltsrichtlinie) sans créer de compte.',
          ],
        },
        {
          title: "Images et films sur la page d'accueil",
          body: [
            'La page d’accueil comporte des images et vidéos générées par intelligence artificielle ainsi que des profils fictifs. Aucune audience ni aucun revenu ne sont garantis.',
          ],
        },
      ],
    },
    datenschutz: {
      title: 'Politique de confidentialité',
      lead: 'Quelles données nous traitons, pourquoi, qui les reçoit et ce que vous pouvez décider.',
      sections: [
        {
          title: 'Qui est responsable',
          body: [
            `Le responsable du traitement est ${operator}. Pour toute demande relative à vos données, écrivez à ${contact}.`,
            'La loi fédérale suisse sur la protection des données (LPD) s’applique. Nous respectons aussi le règlement général de l’UE sur la protection des données (RGPD) lorsque le traitement entre dans son champ d’application.',
          ],
        },
        {
          title: 'Quelles données traitons-nous',
          body: [
            {
              list: [
                'Votre compte comprend votre adresse e-mail, votre nom public, votre image, la langue, les préférences d’affichage, les clés d’accès et le second facteur. Ovateo ne conserve pas de mot de passe de connexion.',
                'Sessions: adresse IP, navigateur et heure de la dernière utilisation, de sorte que vous pouvez repérer des connexions qui sont à vous.',
                "Créateurs : date de naissance, nom et contenu de la page, et pour les personnes de moins de 18 ans le nom et l'adresse électronique de leur tuteur légal.",
                'Achats : ce que vous avez acheté, montant, devise, reçus, et la marque et les quatre derniers chiffres de la carte. Nous ne voyons jamais le numéro de carte complet.',
                "Utilisez avec un compte: qui vous suivez, commentaires, réactions, réponses aux sondages, messages, la distance que vous avez regardée ou écoutée et, pendant que vous êtes membre, quels jours vous avez visité la page du créateur. Le créateur apprend seulement que vous visitez moins qu'avant. Nous supprimons ces jours après 90 jours.",
                'Les canaux que les créateurs relient sur Twitch, YouTube et Kick: voir la section - -Chansons liés ci-dessous.',
                'Nous stockons les fichiers importés. Les images préparées pour l’affichage excluent les métadonnées de l’appareil, dont la localisation. Les créateurs peuvent conserver des notes internes sur les membres.',
                'Rapports, demandes de formulaire de contact et demandes de réservation.',
                "Appels vidéo: l'heure, le sujet et quand les deux côtés étaient dans la pièce. Image et son voyage crypté du navigateur au navigateur ou à travers notre serveur et ne sont pas enregistrés. Si un créateur connecte un calendrier, nous ne stockons quand ils sont occupés.",
                "Sessions de groupe: l'heure, votre place et quand vous étiez dans la pièce. Tout le monde dans le groupe voit votre nom et tout ce que vous partagez à travers votre caméra et microphone. Photo et son voyage chiffré du navigateur au navigateur ou à travers notre serveur et ne sont pas enregistrés.",
                "Téléchargements: lorsque vous téléchargez un fichier protégé, il porte votre nom et un code. Le créateur peut l'utiliser pour voir qui l'a téléchargé.",
                'Podcast flux: quand votre lien personnel a été utilisé pour la dernière fois et, pour une journée, à partir du nombre de connexions.',
                "Registres techniques : nos serveurs enregistrent les requêtes avec l'adresse IP pour détecter les erreurs et les attaques.",
                'Les membres habilités de l’équipe peuvent lire les messages et pièces jointes et répondre au nom de la page. Les questions payantes sont visibles dans le forum concerné. Une liaison vidéo directe peut révéler votre adresse IP aux participants.',
                'Nous enregistrons la progression dans les cours et les résultats des quiz. Nous comptons les visites et clics par jour et pouvons associer les campagnes et parrainages aux commandes. Achats, abonnement et activité peuvent déclencher des messages ou avantages personnalisés. Gérez vos [notifications](/konto/benachrichtigungen).',
                'Les expéditeurs de cadeaux, d’invitations et les créateurs qui importent des membres Patreon nous communiquent des coordonnées. Pour Instagram, Facebook, TikTok et X, un jeton temporaire permet de proposer un lien pendant dix minutes. Seul le lien enregistré est publié.',
              ],
            },
          ],
        },
        {
          title: 'Pourquoi, et sur quelle base juridique',
          body: [
            {
              table: [
                ['Objet', 'Base'],
                ['Compte, achats, abonnements, messages, paiements', 'Contrat avec vous'],
                ['Recettes, comptabilité, impôts', 'Obligation juridique'],
                [
                  'Protection contre la fraude, les logiciels malveillants et les contenus interdits',
                  'Notre intérêt légitime et nos obligations juridiques',
                ],
                [
                  "E-mails à propos d'un créateur de nouveaux messages",
                  'Votre consentement lorsque vous suivez',
                ],
                [
                  'Emails quand un créateur va en direct',
                  'Votre consentement lorsque vous suivez, ou votre adhésion; vous pouvez vous désabonner à tout moment',
                ],
                ['Chaînes liées', 'Contrat avec le créateur'],
                ['Notifications sur vos appareils', 'Votre consentement quand vous les allumez'],
                ["Mesurer l'utilisation de la configuration", 'Votre consentement volontaire'],
                ['Comptage des vues sans données personnelles', 'Notre intérêt légitime'],
              ],
            },
            'Vous pouvez retirer votre consentement à tout moment dans votre [compte](/konto/datenschutz) ou avec le lien dans le courriel.',
          ],
        },
        {
          title: 'Qui reçoit vos données',
          body: [
            {
              list: [
                'Le créateur voit vos interactions et vos achats. Les listes affichent l’adresse électronique des membres et des abonnés ayant accepté les e-mails. Pour les commandes, le créateur reçoit vos coordonnées, l’adresse, les choix de personnalisation, le suivi et les retours. Le transporteur reçoit les données nécessaires à la livraison.',
                "Affichages d'un flux en direct : si un flux de créateur, ils peuvent afficher votre nom d'affichage et le montant lorsque vous Pourboire, rejoignez ou achetez, y compris dans un tableau de bord. Votre message avec un bout peut apparaître et être lu à haute voix. Une personne qui approuve les messages pour le créateur peut le voir en premier.",
                '[Stripe](https://stripe.com/privacy) gère les paiements, les versements, la prévention de la fraude et la vérification de l’identité des créateurs et de leurs représentants légaux.',
                '[Resend](https://resend.com/legal/privacy-policy) reçoit l’adresse, l’objet et le contenu des e-mails et signale les échecs de livraison et les plaintes.',
                'Google, Apple, Mozilla ou Microsoft, si vous allumez des notifications. La société derrière votre navigateur les livre. Nous cryptons le contenu de sorte que seul votre appareil peut le lire.',
                'Pour la sélection d’extraits vidéo demandée par un créateur, notre serveur transcrit le son. [OpenAI](https://developers.openai.com/api/docs/guides/your-data) reçoit le texte horodaté, qui peut contenir des données personnelles prononcées, sans le son ni la vidéo.',
                'Si tu actives Astra, OpenAI reçoit ta demande, les huit derniers échanges au maximum et les contenus pertinents de ta page. Ton navigateur peut utiliser ses propres services vocaux. Ovateo conserve les 100 dernières demandes, réponses et étapes de traitement sous forme de texte, sans enregistrement audio. Tu peux effacer cet historique dans les réglages d’Astra.',
                '[netcup GmbH](https://www.netcup.com/de/kontakt/datenschutzerklaerung) héberge nos serveurs, fichiers, bases de données et sauvegardes en Allemagne.',
                'Dès son activation, [Cloudflare](https://www.cloudflare.com/privacypolicy/) traite les adresses IP, requêtes, données du navigateur et journaux de sécurité sur son réseau pour distribuer les contenus et prévenir les attaques. Des cookies de sécurité peuvent être utilisés.',
                'Apple ou Google, si vous vous connectez avec eux. La section suivante explique ce qui se passe alors.',
                'Lecteurs tiers : si une page de lien contient de la vidéo ou de la musique de YouTube, Vimeo, Spotify, Apple, SoundCloud, TikTok ou Twitch, ou une page de création montre un flux en direct de Twitch, YouTube ou Kick, que le fournisseur reçoit votre adresse IP et peut définir ses propres cookies.',
                "Les autorités, là où la loi l'exige.",
              ],
            },
            'Nous ne vendons pas les données et nous ne montrons pas les annonces.',
            `Outre la Suisse et l’Allemagne, les pays concernés incluent l’Irlande, les États-Unis et, pour Shield, le Canada. En l’absence de protection adéquate, le transfert exige des garanties telles que des clauses types adaptées à la Suisse ou une exception légale. Le Swiss-U.S. Data Privacy Framework ne couvre que les destinataires certifiés dans son champ d’application. Renseignements auprès de ${contact}.`,
          ],
        },
        {
          title: 'Connexion avec Apple ou Google',
          body: [
            'Les deux sont optionnels. Vous pouvez tout aussi bien vous connecter avec un lien par email ou une clé de passe.',
            "Si vous choisissez Apple ou Google, leur page s'ouvre. Le fournisseur apprend que vous êtes connecté à Ovateo et voit des détails techniques tels que votre adresse IP. [Politique de confidentialité d'Apple](https://www.apple.com/legal/privacy/) et [Politique de confidentialité de Google](https://policies.google.com/privacy) s'appliquent à cela.",
            {
              list: [
                "A partir de Google, nous recevons l'identifiant de votre Compte Google, votre adresse e-mail, s'il est vérifié et, pour un compte d'entreprise, son domaine.",
                "De Apple, nous recevons l'identifiant de votre compte Apple pour Ovateo, votre adresse e-mail, si elle est vérifiée, et un jeton qui nous permet de terminer la connexion plus tard. Si vous cachez votre adresse, nous ne recevons que l'adresse de transfert Apple.",
                'Nous ne demandons pas votre nom, image, contacts, calendrier ou fichiers. Nous ne voyons jamais votre mot de passe.',
              ],
            },
            "Nous utilisons ces informations uniquement pour créer votre compte, vous reconnaître et vous envoyer des emails à partir de Ovateo. La base est notre contrat avec vous. Nous stockons l'identifiant et le moment de la connexion, pour un nouveau compte également l'adresse e-mail, et pour Apple le jeton, crypté. Nous ne stockons aucun jeton à partir de Google.",
            "Si le fournisseur n'exécute pas votre boîte aux lettres lui-même, nous vous envoyons un lien de connexion pour être sûr et ne rien connecter.",
            'Nous utilisons les données de connexion Apple et Google pour gérer votre compte et les communications associées. Nous ne les vendons pas et ne les utilisons ni pour la publicité ni pour entraîner des modèles d’IA. Les règles de communication de l’adresse e-mail ci-dessus s’appliquent.',
            "Ovateo L'utilisation des renseignements reçus de Google API est conforme aux [Google API Services Politique sur les données utilisateur](https://developers.google.com/terms/api-services-user-data-policy), y compris les exigences relatives à l'utilisation limitée.",
            {
              list: [
                "Si vous supprimez votre compte Ovateo, nous supprimons l'identifiant et le jeton et révoquons l'accès à Apple.",
                'Vous pouvez mettre fin à la connexion vous-même à tout moment, au [Google sous Connexions](https://myaccount.google.com/connections) ou [dans les paramètres de votre compte Apple](https://support.apple.com/102571).',
                "Si vous le terminez chez Apple, nous vous déconnectons partout et supprimons la connexion. Votre compte Ovateo reste. Avec une adresse cachée, nos e-mails ne vous atteignent plus. Donc, si vous ne voulez plus utiliser Ovateo, supprimer [votre compte](/konto/datenschutz) d'abord.",
              ],
            },
          ],
        },
        {
          title: 'Chaînes reliées sur Twitch, YouTube et Kick',
          body: [
            'Les créateurs peuvent choisir de lier leurs canaux. Ils donnent la permission directement sur la plateforme.',
            {
              list: [
                "Nous stockons l'identificateur, le nom et l'adresse du canal, les autorisations accordées et la plateforme d'accès crypté.",
                'Tous les trois nous disent si le canal est en direct, et le titre et le début du flux. Nous montrons cela sur la page du créateur.',
                'Twitch et Kick nous envoient de nouveaux followers, abonnements et Bits ou Kicks envoyés, avec le nom de la personne sur la plateforme. Le créateur peut les montrer comme une alerte dans le flux. Nous supprimons ces événements après 14 jours et les alertes après 30 jours.',
                "Si le créateur allume la commande chat, nous recevons les messages chat et vérifions si l'un d'entre eux est la commande. Nous ne stockons pas les messages ou les noms en faisant cela.",
              ],
            },
            "Pour YouTube, Ovateo utilise les services YouTube API et lit seulement quel canal appartient au compte et s'il est en direct. [Politique de confidentialité de Google](https://policies.google.com/privacy) s'applique. Pour ces données également, nous suivons les [Google API Services Politique sur les données utilisateur](https://developers.google.com/terms/api-services-user-data-policy), y compris les exigences d'utilisation limitée. Nous ne le vendons pas, ne l'utilisons pas pour la publicité et ne formons pas l'intelligence artificielle avec elle.",
            "Si le créateur déconnecte le canal dans le studio ou supprime son compte, nous supprimons immédiatement l'accès et les détails du canal. Ils peuvent également retirer l'accès sur la plate-forme, au Google sous [Connexions](https://myaccount.google.com/connections).",
          ],
        },
        {
          title: 'Discord serveurs',
          body: [
            'Les créateurs peuvent connecter leur serveur Discord. En tant que membre, se joindre est volontaire, et vous vous connectez à Discord pour le faire.',
            {
              list: [
                "À partir du créateur, nous stockons l'identifiant et le nom du serveur et les rôles qu'ils attribuent à leurs niveaux.",
                "Nous enregistrons l'identifiant et le nom de votre compte Discord et les serveurs que vous avez rejoints jusqu'à Ovateo. Nous retournons l'accès Discord nous donne pour rejoindre immédiatement après.",
                'Discord apprend que vous rejoignez le serveur et quel rôle vous y avez. Selon ses paramètres, les personnes sur le serveur peuvent voir votre rôle et donc votre niveau.',
              ],
            },
            "Si vous déconnectez le Discord sous la rubrique «Membres» ou supprimez votre compte, nous supprimons vos rôles et supprimons ces détails. Discord traite également les données aux États-Unis et [DiscordS politique de confidentialité](https://discord.com/privacy) s'applique.",
          ],
        },
        {
          title: 'Vérification des téléchargements',
          body: [
            `La recherche de logiciels malveillants a lieu sur notre serveur. Dès son activation, [Shield de Project Arachnid](https://projectarachnid.com/en/) reçoit au Canada des images et vidéos pour détecter des contenus connus d’abus sexuels sur mineurs, à l’exclusion des pièces jointes des messages privés. En cas de blocage automatique, vous pouvez présenter vos observations et demander un examen humain à ${contact}.`,
            "Nos modérateurs regardent le contenu rapporté et des échantillons aléatoires. Ils ne lisent des messages privés que si quelqu'un dans la conversation les rapporte.",
          ],
        },
        {
          title: 'Cookies et stockage dans le navigateur',
          body: [
            {
              table: [
                ['Nom', 'Pourquoi'],
                [
                  'session, csrf',
                  'Connexion et sécurité des requêtes pendant 400 jours au maximum. La session expire après 30 jours d’inactivité.',
                ],
                ['locale', 'Se souvient de votre langue pendant un an'],
                ['sidebar', 'Rappelle-toi comment tu as installé la barre latérale pendant un an.'],
                ['oauth_state, channel_state, discord_state, profile_state', '10 min'],
                ['visitor', 'Conserve le choix relatif à la mesure pendant 24 heures.'],
                [
                  'Application Web',
                  'Une page pour quand vous êtes hors ligne, les messages sur votre liste de lecture, et si ce périphérique reçoit des notifications',
                ],
                [
                  'Stockage du navigateur',
                  "Souviens-toi des brouillons et de l'endroit où tu veux aller après la signature",
                ],
              ],
            },
            "Lors d'un paiement, Stripe établit ses propres cookies pour détecter la fraude. Il n'y a pas de cookies publicitaires.",
            'Vous pouvez refuser les cookies et effacer le stockage du site, panier compris, dans le navigateur. Certaines fonctions peuvent alors être indisponibles. La mesure facultative se désactive dans les [paramètres de confidentialité](/konto/datenschutz).',
          ],
        },
        {
          title: 'Combien de temps nous conservons les données',
          body: [
            {
              list: [
                "Données de compte jusqu'à ce que vous supprimez votre compte.",
                'Fin des séances pendant 30 jours, connexion pendant un jour après leur expiration.',
                "Reçus et documents comptables pendant dix ans, comme l'exige la loi suisse.",
                'Demande de formulaire de contact pour un an.',
                'Exportations de données pendant sept jours.',
                "Copies filigranes pendant une journée. L'enregistrement de qui a téléchargé le fichier jusqu'à ce que vous supprimez votre compte ou le fichier est supprimé.",
                "Événements des canaux liés pendant 14 jours, alertes créées à partir d'eux pendant 30 jours.",
                'Suppression du compte au plus tôt après 14 jours, sous réserve des abonnements, versements et litiges en cours. Les pièces obligatoires et accès achetés peuvent subsister. Les sauvegardes sont renouvelées périodiquement.',
              ],
            },
          ],
        },
        {
          title: 'Vos droits',
          body: [
            'Vous pouvez voir, corriger, prendre avec vous et supprimer vos données. Vous pouvez commencer une exportation ou une suppression vous-même sous [Compte, vie privée](/konto/datenschutz). Vous pouvez également vous opposer au traitement ou la faire restreindre.',
            `Pour exercer vos droits ou retirer votre consentement, écrivez à ${contact}. L’accès est en principe gratuit et accordé sous 30 jours.`,
            "Vous pouvez déposer une plainte auprès du [Commissaire fédéral à la protection des données et à l'information](https://www.edoeb.admin.ch), ou dans l'UE, auprès de l'autorité de contrôle où vous habitez.",
          ],
        },
        {
          title: 'Âge minimum',
          body: [
            "Ovateo est pour les personnes âgées de 16 ans et plus. Si nous apprenons qu'un compte appartient à une personne plus jeune, nous le supprimons.",
          ],
        },
      ],
    },
    inhaltsrichtlinie: {
      title: 'Règles de contenu',
      lead: "Il s'applique à tout sur Ovateo: messages, fichiers, messages, commentaires, profils et offres. Il s'applique également au contenu fait avec l'intelligence artificielle.",
      sections: [
        {
          title: 'Ce qui est permis',
          body: [
            "Vous pouvez publier et vendre votre propre contenu si vous détenez tous les droits nécessaires. Décrivez chaque offre afin que les fans sachent ce qu'ils obtiendront avant d'acheter.",
            'Obtenez l’accord des participants avant tout enregistrement. Identifiez les contenus synthétiques réalistes susceptibles d’induire en erreur. Usurpation d’identité, sollicitation sexuelle de mineurs, menaces, divulgation de données privées et hameçonnage sont interdits.',
          ],
        },
        {
          title: 'Ce qui est interdit',
          body: [
            {
              list: [
                'Pornographie, contenu sexuellement explicite, services sexuels et nudité',
                'Toute représentation sexualisée de personnes de moins de 18 ans',
                'Enregistrements de personnes sans leur consentement',
                'Clés de contenu, musique, logiciel ou licence sans les droits nécessaires',
                'Appels à la violence, à la haine, au harcèlement et aux instructions pour les crimes',
                "Jeu, tombola et concours avec un droit d'entrée et un prix",
                "Les promesses d'investissement, les schémas pyramidales et les offres de riche rapide",
                "Allégations de guérison médicale et vente de médicaments, de drogues, de tabac ou d'armes",
                "Vente d'actifs cryptographiques ou de devises en jeu",
                "Services de rencontres et d ' escorte",
                'Collecte de fonds et paiements sans rapport avec votre contenu',
                'Des offres trompeuses et des fausses critiques',
                'Malwares',
              ],
            },
            "[StripeListe des entreprises interdites et réglementées](https://stripe.com/legal/restricted-businesses) s'applique également.",
          ],
        },
        {
          title: 'Âge',
          body: [
            'Les créateurs de moins de 18 ans doivent obtenir l’accord de leur représentant légal. Ils ne peuvent proposer de messages, pièces jointes, commandes personnalisées, séances de questions, appels vidéo ou séances de groupe payants.',
          ],
        },
        {
          title: 'Comment vérifier',
          body: [
            {
              list: [
                "Stripe vérifie l'identité de chaque créateur avant que les offres payées deviennent visibles.",
                'Nous procédons à des contrôles par sondage. Un blocage automatique peut faire l’objet d’un examen humain sur demande.',
                'Nous regardons la page avant le premier paiement.',
              ],
            },
          ],
        },
        {
          title: 'Contenu des rapports',
          body: [
            'Signalez un contenu public sans compte en indiquant votre e-mail, ou un message privé dans la conversation. Nos délais cibles sont de 24 heures pour la protection des mineurs et les contenus illicites, 72 heures pour le droit d’auteur, le harcèlement, la fraude et les contenus sexuels, et 7 jours pour les autres cas.',
            "Si quelque chose porte atteinte à votre droit d'auteur, choisissez « Droit d'auteur » dans le [formulaire de rapport](/melden). Nous vous demanderons alors les détails dont nous avons besoin.",
          ],
        },
        {
          title: 'Ce qui se passe après une violation',
          body: [
            {
              table: [
                ['Violation', 'Conséquences'],
                ['Mineur, première fois', 'On bloque le contenu.'],
                ['Répété', 'Nous suspendons temporairement le compte et mettons les paiements en attente.'],
                [
                  'Grave, comme le contenu sexuel, la fraude ou la violence',
                  'Nous suspendons le compte immédiatement et définitivement.',
                ],
                [
                  'Représentation sexuelle des mineurs',
                  "Nous suspendons immédiatement et de façon permanente et le rapportons à l'autorité responsable.",
                ],
              ],
            },
            `La personne touchée reçoit les motifs par courriel et peut interjeter appel dans les 14 jours : ${contact}. Une personne examine chaque appel.`,
          ],
        },
      ],
    },
    nutzungsbedingungen: {
      title: 'Conditions d’utilisation',
      lead: "Ce qui s'applique lorsque vous utilisez Ovateo comme fan ou comme créateur.",
      sections: [
        {
          title: '1. Avec qui le contrat est passé',
          body: [
            `Ovateo est géré par ${operator}. En créant un compte ou en effectuant votre premier achat, vous concluez un contrat avec nous.`,
            `Le vendeur pour les commandes réglées sur Ovateo est ${operator}. Les créateurs fournissent les contenus, biens ou services. Adressez-nous toute question concernant la livraison, l’accès ou les défauts.`,
          ],
        },
        {
          title: '2. Votre compte',
          body: [
            "Vous devez avoir au moins 16 ans et donner des informations correctes. Protégez l'accès à votre boîte de réception, car vous l'utilisez pour vous connecter.",
            "Si vous achetez en tant qu'invité, nous créons un compte pour votre adresse e-mail afin que vous puissiez retrouver vos achats.",
            'Les créateurs de moins de 18 ans doivent obtenir l’accord de leur représentant légal. Ils ne peuvent proposer de messages, pièces jointes, commandes personnalisées, séances de questions, appels vidéo ou séances de groupe payants.',
          ],
        },
        {
          title: '3. Achats',
          body: [
            'Vérifiez et corrigez votre commande avant de la valider. La validation vous engage. Nous acceptons par confirmation du paiement ou ouverture de l’accès et envoyons une confirmation électronique.',
            'Le prix indiqué est le prix final. Selon votre carte, votre banque peut facturer ses propres frais. Les paiements sont traités par Stripe.',
            "Le contenu acheté est pour votre usage personnel. Vous ne pouvez pas le transmettre, le revendre ou le montrer publiquement à moins que le créateur ne l'autorise.",
            'Si un créateur archive un article ou un produit, vous gardez votre accès. Si nous devons bloquer quelque chose que vous avez acheté pour des raisons légales, vous pouvez demander un remboursement.',
            'Pour les biens et travaux sur commande, les variantes, délais et modalités de livraison ou retrait choisis s’appliquent. Des frais d’importation peuvent s’ajouter. Suivi, retours et désinscription des colis mensuels figurent sous [Commandes](/bestellungen). Les colis dépendent d’un abonnement payant actif et des stocks, port inclus.',
          ],
        },
        {
          title: '4. Membres',
          body: [
            {
              list: [
                "Un abonnement dure un mois ou un an et se renouvelle jusqu'à votre annulation.",
                "Vous pouvez annuler à tout moment sous [Membres](/mitgliedschaften). Vous gardez l'accès jusqu'à la fin de la période de paiement.",
                'Vous pouvez suspendre votre abonnement de 1 à 3 mois. Pendant ce temps, vous ne payez rien et n’avez pas accès aux contenus.',
                "Si un paiement échoue, nous vous le faisons savoir et essayons à nouveau. Votre accès se poursuit pendant 7 jours et est alors suspendu. Après 21 jours sans paiement, l'adhésion se termine.",
                "Si le créateur change le prix d'un niveau, vous gardez votre prix actuel.",
                'Sans résiliation avant la fin de l’essai, l’abonnement devient payant au prix indiqué. Cadeaux, locations et pass à durée limitée ne se renouvellent pas automatiquement.',
              ],
            },
          ],
        },
        {
          title: '5. Droit de rétractation',
          body: [
            'Le droit suisse ne prévoit en principe aucun droit général de rétractation en ligne. Les droits en cas de défaut et les annulations convenues restent réservés. Si le droit de l’UE s’applique, le délai est en principe de 14 jours à compter de la réception du bien ou de la conclusion du contrat de service ou de contenu numérique.',
            'Les biens confectionnés sur mesure peuvent être exclus. Pour un contenu numérique payant, la perte anticipée du droit suppose le début de la fourniture avec accord exprès, reconnaissance de la perte du droit et confirmation requise. Une prestation de services doit en principe avoir été entièrement exécutée avec cet accord et cette reconnaissance.',
            `Adressez une déclaration claire à ${contact} ou par courrier. Le cas échéant, renvoyez les biens sous 14 jours. Le remboursement intervient en principe sous 14 jours par le moyen de paiement initial, sous réserve de la réception ou de la preuve d’envoi.`,
          ],
        },
        {
          title: '6. Remboursements',
          body: [
            `Si quelque chose ne fonctionne pas ou quelque chose qui a été annoncé est manquant, contactez le créateur ou ${contact}. Le créateur ou nous pouvons rembourser un achat en totalité ou en partie. Après un remboursement complet, votre accès se termine.`,
          ],
        },
        {
          title: '7. Messages et pourboires payants',
          body: [
            "Pour un message payé, vous voyez avant d'acheter par quand le créateur doit répondre. S'ils ne répondent pas à temps, vous obtenez automatiquement le plein montant de retour.",
            'Les pourboires sont volontaires et vous ne recevez rien en retour. Ce ne sont pas des dons à des fins fiscales.',
            'Nous remboursons les questions payantes sans réponse trois jours après la clôture ainsi que les demandes retirées avant acceptation, refusées ou non livrées à temps.',
            'Annulez sans frais avant la limite indiquée. Si le créateur annule ou n’a pas rejoint la séance à mi-parcours, le montant est remboursé. Votre seule absence ne donne pas droit au remboursement.',
          ],
        },
        {
          title: '8. Aussi pour les créateurs : votre page',
          body: [
            'Les offres payantes nécessitent un compte de versement actif et une vérification d’identité. Le [contrat relatif aux comptes connectés Stripe](https://stripe.com/legal/connect-account) s’applique.',
            "Votre contenu reste le vôtre. Vous nous autorisez à stocker, convertir, afficher et vendre en votre nom aussi longtemps qu'il est sur Ovateo ou que les acheteurs y ont accès.",
            "Si vous liez un canal, les règles de la plate-forme s'appliquent toujours là, pour YouTube le [YouTube Modalités de service](https://www.youtube.com/t/terms). Vous décidez de ce que votre canal répond à la commande chat.",
            "Vous confirmez que vous détenez tous les droits nécessaires et que vous suivez le [politique de contenu](/inhaltsrichtlinie). Si des tiers se plaignent contre nous en raison de votre contenu, vous êtes responsable de ces droits si l'infraction était de votre faute.",
          ],
        },
        {
          title: '9. Commissions et versements aux créateurs',
          body: [
            {
              table: [
                ['Quoi ?', 'Frais'],
                ['Ventes sur le plan standard', '5%'],
                ['Ventes sur le plan Pro, CHF 39 par mois', '2%'],
                ['Ventes sur le plan Premium, CHF 99 par mois', '1%'],
                ['Ventes sur le Business plan, CHF 149 par mois', '0%'],
                ['Pourboires', '0%'],
                ['Frais de paiement Stripe', 'Frais effectifs sans majoration'],
              ],
            },
            "Nous facturons un régime payé tous les mois à l'avance. Vous pouvez l'annuler à tout moment, en vigueur à la fin du mois payé. Une mise à niveau s'applique immédiatement et coûte la différence pour le reste du mois; une rétrogradation s'applique à partir de la charge suivante.",
            {
              list: [
                "Votre part va à votre compte Stripe et de là à votre compte bancaire dans l'horaire que vous choisissez.",
                'Dans les 90 premiers jours après votre premier paiement, nous transférons avec un délai de 7 jours. Nous regardons votre page avant le premier paiement.',
                'Pour les messages payants, vous recevez votre part après avoir répondu.',
                'Pour les remboursements et les remises, nous déduisons à nouveau votre action.',
                'Vous recevez chaque mois un relevé, vous prenez soin de vos propres impôts et cotisations sociales.',
              ],
            },
            'Vous pouvez archiver des messages et des produits qui ont été vendus mais ne les suppriment pas, de sorte que les acheteurs gardent leur accès.',
            'Les commissions excluent les taxes et le port net. Gérez le forfait au [studio](/studio/tarif). Les parts convenues s’appliquent au paiement. Les créateurs doivent détenir les droits, honorer les commandes et protéger les données de la clientèle.',
          ],
        },
        {
          title: '10. Règles et suspensions',
          body: [
            "Le [politique de contenu](/inhaltsrichtlinie) s'applique à tous. Il est également interdit de perturber la technologie, de contourner la protection du contenu ou de collecter automatiquement les données d'autres personnes.",
            "S'il y a violation, nous pouvons bloquer le contenu et les comptes et mettre les paiements en attente jusqu'à ce que l'affaire soit réglée. Vous recevez les raisons et pouvez faire appel.",
          ],
        },
        {
          title: '11. Disponibilité et responsabilité',
          body: [
            'Nous nous assurons que Ovateo fonctionne de manière fiable mais ne peut pas promettre une opération ininterrompue.',
            "Notre responsabilité est illimitée en cas d'intention, de négligence grave et de préjudice corporel. Sinon, elle est limitée aux dommages prévisibles, dans la mesure où la loi le permet. Vos droits statutaires en cas de défauts restent inchangés.",
          ],
        },
        {
          title: '12. Fermeture de votre compte',
          body: [
            "Vous pouvez supprimer votre compte à tout moment sous [Compte, vie privée](/konto/datenschutz). Annuler les adhésions actives d'abord. Si vous avez une page, il cesse de vendre une fois que vous demandez la suppression, et ses adhésions se terminent après le temps déjà payé. Vos acheteurs gardent ce qu'ils ont acheté individuellement. Nous conservons les reçus aussi longtemps que la loi l'exige.",
            'Nous pouvons mettre fin au contrat avec un préavis de 30 jours, ou immédiatement en cas de violations graves. Nous payons tout solde que vous êtes redevable en tant que créateur une fois que les remboursements ouverts et les remboursements sont réglés.',
          ],
        },
        {
          title: '13. Changements',
          body: [
            "Si nous apportons des modifications importantes à ces termes, nous vous le disons par email au moins 30 jours à l'avance. Si vous n'êtes pas d'accord, vous pouvez fermer votre compte avant.",
          ],
        },
        {
          title: '14. Droit et juridiction',
          body: [
            'Le droit matériel suisse s’applique dans la mesure où l’élection de droit est admise. Les protections impératives des consommateurs sont réservées. Les fors légaux s’appliquent, notamment les fors impératifs en matière de consommation.',
          ],
        },
      ],
    },
  },
  contents: 'Sommaire',
}));
