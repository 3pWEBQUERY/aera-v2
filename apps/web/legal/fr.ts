import type { LegalTexts, Operator } from './types';

export const legalFr = ({ name, address, email, site }: Operator): LegalTexts => ({
  draft:
    'Ce texte est un avant-projet, qui sera examiné par un avocat avant son lancement et pourrait encore changer.',
  updated: 'Dernière mise à jour: 24 décembre 2026',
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
      lead: 'Qui dirige Ovateo et comment nous joindre.',
      sections: [
        {
          title: 'Opérateur',
          body: [
            name ?? 'Nom à ajouter avant le lancement',
            address ?? 'Adresse à ajouter avant le lancement',
            `Site Web: ${site}`,
          ],
        },
        { title: 'Personne à contacter', body: [`Courriel: [${email}](mailto:${email})`] },
        {
          title: 'Contenu des créateurs',
          body: [
            "Les créateurs sont responsables de ce qu'ils publient sur leurs pages. Si quelque chose viole des droits ou brise notre [politique de contenu](/inhaltsrichtlinie), vous pouvez [le rapporter](/melden). Vous n'avez pas besoin d'un compte.",
          ],
        },
        {
          title: "Images et films sur la page d'accueil",
          body: [
            "Les images et les films sur la page d'accueil ont été générés avec l'intelligence artificielle. Les gens et les profils qui y sont montrés comme exemples n'existent pas.",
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
            `Le contrôleur est ${[name ?? "l'exploitant du Ovateo", address].filter(Boolean).join(', ')}. Nous répondons aux questions de confidentialité au [${email}](mailto:${email}).`,
            "La loi suisse sur la protection des données s'applique. Pour les citoyens de l'UE, le règlement général sur la protection des données (RGPD) s'applique également.",
          ],
        },
        {
          title: 'Quelles données traitons-nous',
          body: [
            {
              list: [
                "Compte : adresse e-mail, nom d'affichage, image, langue, couleurs, mots de passe et deuxième facteur. Il n'y a pas de mot de passe.",
                'Sessions: adresse IP, navigateur et heure de la dernière utilisation, de sorte que vous pouvez repérer des connexions qui sont à vous.',
                "Créateurs : date de naissance, nom et contenu de la page, et pour les personnes de moins de 18 ans le nom et l'adresse électronique de leur tuteur légal.",
                'Achats : ce que vous avez acheté, montant, devise, reçus, et la marque et les quatre derniers chiffres de la carte. Nous ne voyons jamais le numéro de carte complet.',
                "Utilisez avec un compte: qui vous suivez, commentaires, réactions, réponses aux sondages, messages, la distance que vous avez regardée ou écoutée et, pendant que vous êtes membre, quels jours vous avez visité la page du créateur. Le créateur apprend seulement que vous visitez moins qu'avant. Nous supprimons ces jours après 90 jours.",
                'Les canaux que les créateurs relient sur Twitch, YouTube et Kick: voir la section - -Chansons liés ci-dessous.',
                'Fichiers que vous téléchargez. Nous supprimons les données de localisation des images.',
                'Rapports, demandes de formulaire de contact et demandes de réservation.',
                "Appels vidéo: l'heure, le sujet et quand les deux côtés étaient dans la pièce. Image et son voyage crypté du navigateur au navigateur ou à travers notre serveur et ne sont pas enregistrés. Si un créateur connecte un calendrier, nous ne stockons quand ils sont occupés.",
                "Sessions de groupe: l'heure, votre place et quand vous étiez dans la pièce. Tout le monde dans le groupe voit votre nom et tout ce que vous partagez à travers votre caméra et microphone. Photo et son voyage chiffré du navigateur au navigateur ou à travers notre serveur et ne sont pas enregistrés.",
                "Téléchargements: lorsque vous téléchargez un fichier protégé, il porte votre nom et un code. Le créateur peut l'utiliser pour voir qui l'a téléchargé.",
                'Podcast flux: quand votre lien personnel a été utilisé pour la dernière fois et, pour une journée, à partir du nombre de connexions.',
                "Registres techniques : nos serveurs enregistrent les requêtes avec l'adresse IP pour détecter les erreurs et les attaques.",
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
                "Le créateur que vous suivez, écrivez à ou achetez de: votre nom d'affichage et ce qui se passe entre vous. Ils ne voient votre adresse e-mail que si vous êtes membre ou avez accepté de recevoir leurs emails.",
                "Affichages d'un flux en direct : si un flux de créateur, ils peuvent afficher votre nom d'affichage et le montant lorsque vous Pourboire, rejoignez ou achetez, y compris dans un tableau de bord. Votre message avec un bout peut apparaître et être lu à haute voix. Une personne qui approuve les messages pour le créateur peut le voir en premier.",
                "Stripe pour les paiements, les paiements, la protection contre la fraude et la vérification de l'identité des créateurs ([StripeS politique de confidentialité](https://stripe.com/privacy)).",
                'Renvoyez nos courriels ([Politique de confidentialité de Resend.](https://resend.com/legal/privacy-policy)).',
                'Google, Apple, Mozilla ou Microsoft, si vous allumez des notifications. La société derrière votre navigateur les livre. Nous cryptons le contenu de sorte que seul votre appareil peut le lire.',
                'OpenAI, si vous en tant que créateur recherchez une vidéo pour les faits saillants. Nous transformons le son en texte sur notre propre serveur. Seul ce texte va à OpenAI, qui suggère des moments, sans image, son ou votre nom. OpenAI le garde généralement pendant 30 jours et ne forme pas de modèles avec lui ([comment OpenAI gère les données](https://developers.openai.com/api/docs/guides/your-data)).',
                'Le fournisseur de notre serveur. La base de données, les fichiers et les sauvegardes y sont stockés.',
                'Apple ou Google, si vous vous connectez avec eux. La section suivante explique ce qui se passe alors.',
                'Lecteurs tiers : si une page de lien contient de la vidéo ou de la musique de YouTube, Vimeo, Spotify, Apple, SoundCloud, TikTok ou Twitch, ou une page de création montre un flux en direct de Twitch, YouTube ou Kick, que le fournisseur reçoit votre adresse IP et peut définir ses propres cookies.',
                "Les autorités, là où la loi l'exige.",
              ],
            },
            'Nous ne vendons pas les données et nous ne montrons pas les annonces.',
            'Stripe, Resend, OpenAI, Apple, Google et les fournisseurs de tiers traitent également les données aux États-Unis. Le transfert repose sur des garanties reconnues telles que le Cadre de confidentialité des données ou des clauses contractuelles standard.',
          ],
        },
        {
          title: 'Connexion avec Apple ou Google',
          body: [
            'Les deux sont optionnels. Vous pouvez tout aussi bien vous connecter avec un lien par email ou une clé de passe.',
            "Si vous choisissez Apple ou Google, leur page s'ouvre. Le fournisseur apprend que vous êtes connecté à Ovateo et voit des détails techniques tels que votre adresse IP. [Politique de confidentialité d'Apple](https://www.apple.com/legal/privacy/) et [GoogleS politique de confidentialité](https://policies.google.com/privacy) s'appliquent à cela.",
            {
              list: [
                "A partir de Google, nous recevons l'identifiant de votre Compte Google, votre adresse e-mail, s'il est vérifié et, pour un compte d'entreprise, son domaine.",
                "De Apple, nous recevons l'identifiant de votre compte Apple pour Ovateo, votre adresse e-mail, si elle est vérifiée, et un jeton qui nous permet de terminer la connexion plus tard. Si vous cachez votre adresse, nous ne recevons que l'adresse de transfert Apple.",
                'Nous ne demandons pas votre nom, image, contacts, calendrier ou fichiers. Nous ne voyons jamais votre mot de passe.',
              ],
            },
            "Nous utilisons ces informations uniquement pour créer votre compte, vous reconnaître et vous envoyer des emails à partir de Ovateo. La base est notre contrat avec vous. Nous stockons l'identifiant et le moment de la connexion, pour un nouveau compte également l'adresse e-mail, et pour Apple le jeton, crypté. Nous ne stockons aucun jeton à partir de Google.",
            "Si le fournisseur n'exécute pas votre boîte aux lettres lui-même, nous vous envoyons un lien de connexion pour être sûr et ne rien connecter.",
            "Nous ne vendons pas les détails de votre compte Apple ou Google, ne les utilisons pas pour la publicité et ne formons pas l'intelligence artificielle avec eux. Seule votre adresse e-mail est transmise: aux services de la section précédente où Ovateo en a besoin, comme Resend pour envoyer des courriels, et aux créateurs dont vous êtes membre ou dont vous avez accepté les courriels. De notre côté, quelqu'un regarde ces détails uniquement pour vous aider, protéger la sécurité ou respecter la loi.",
            "Ovateo L'utilisation des renseignements reçus de Google API est conforme aux [Google API Services Politique sur les données utilisateur](https://developers.google.com/terms/api-services-user-data-policy), y compris les exigences relatives à l'utilisation limitée.",
            {
              list: [
                "Si vous supprimez votre compte Ovateo, nous supprimons l'identifiant et le jeton et révoquons l'accès à Apple. Ils disparaissent des sauvegardes après 14 jours.",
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
            "Pour YouTube, Ovateo utilise les services YouTube API et lit seulement quel canal appartient au compte et s'il est en direct. [GoogleS politique de confidentialité](https://policies.google.com/privacy) s'applique. Pour ces données également, nous suivons les [Google API Services Politique sur les données utilisateur](https://developers.google.com/terms/api-services-user-data-policy), y compris les exigences d'utilisation limitée. Nous ne le vendons pas, ne l'utilisons pas pour la publicité et ne formons pas l'intelligence artificielle avec elle.",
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
            "Nous vérifions automatiquement chaque fichier téléchargé pour les logiciels malveillants sur notre propre serveur. Si quelque chose est trouvé, nous bloque le fichier et le signalons à la personne par e-mail. Vous pouvez demander à un humain de regarder l'affaire.",
            "Nos modérateurs regardent le contenu rapporté et des échantillons aléatoires. Ils ne lisent des messages privés que si quelqu'un dans la conversation les rapporte.",
          ],
        },
        {
          title: 'Cookies et stockage dans le navigateur',
          body: [
            {
              table: [
                ['Nom', 'Pourquoi'],
                ['session, csrf', "Conserve votre signature et protège contre l'accès non autorisé"],
                ['local', 'Se souvient de votre langue pendant un an'],
                ['sidebar', 'Rappelle-toi comment tu as installé la barre latérale pendant un an.'],
                [
                  'Sign-in avec Apple, Google ou Discord',
                  "Protège l'ouverture de session pendant quelques minutes",
                ],
                ['identificateur de mesure', 'Seulement avec votre consentement'],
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
                "Les sauvegardes pendant 14 jours. Après cela, les données supprimées sont parties d'eux aussi.",
              ],
            },
          ],
        },
        {
          title: 'Vos droits',
          body: [
            'Vous pouvez voir, corriger, prendre avec vous et supprimer vos données. Vous pouvez commencer une exportation ou une suppression vous-même sous [Compte, vie privée](/konto/datenschutz). Vous pouvez également vous opposer au traitement ou la faire restreindre.',
            `Écrivez-nous au [${email}](mailto:${email}). Nous répondons dans les 30 jours.`,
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
            'Créateurs et fans ont au moins 16 ans. Créateurs de moins de 18 ans ont besoin du consentement de leur tuteur légal et ne peuvent pas offrir des messages payés ou des pièces jointes.',
          ],
        },
        {
          title: 'Comment vérifier',
          body: [
            {
              list: [
                "Stripe vérifie l'identité de chaque créateur avant que les offres payées deviennent visibles.",
                'Chaque téléchargement est automatiquement vérifié pour les logiciels malveillants. Nous examinons également des échantillons aléatoires à la main.',
                'Nous regardons la page avant le premier paiement.',
              ],
            },
          ],
        },
        {
          title: 'Contenu des rapports',
          body: [
            "Vous pouvez signaler n'importe quelle page, publication, commentaire, produit et tout message que vous recevez. Nous examinons les cas graves dans les 24 heures et tous les autres dans les 3 jours ouvrables.",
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
            `La personne touchée reçoit les motifs par courriel et peut interjeter appel dans les 14 jours : [${email}](mailto:${email}). Une personne examine chaque appel.`,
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
            `Ovateo est géré par ${[name ?? "l'opérateur désigné dans l'avis juridique", address].filter(Boolean).join(', ')}. En créant un compte ou en effectuant votre premier achat, vous concluez un contrat avec nous.`,
            'Lorsque vous achetez quelque chose sur une page de créateur, Ovateo est le vendeur. Le créateur fait le contenu et en est responsable.',
          ],
        },
        {
          title: '2. Votre compte',
          body: [
            "Vous devez avoir au moins 16 ans et donner des informations correctes. Protégez l'accès à votre boîte de réception, car vous l'utilisez pour vous connecter.",
            "Si vous achetez en tant qu'invité, nous créons un compte pour votre adresse e-mail afin que vous puissiez retrouver vos achats.",
          ],
        },
        {
          title: '3. Achats',
          body: [
            'Le contrat est conclu lorsque vous cliquez sur le bouton indiquant le montant à la caisse et le paiement réussit. Vous recevez un reçu par email.',
            'Le prix indiqué est le prix final. Selon votre carte, votre banque peut facturer ses propres frais. Les paiements sont traités par Stripe.',
            "Le contenu acheté est pour votre usage personnel. Vous ne pouvez pas le transmettre, le revendre ou le montrer publiquement à moins que le créateur ne l'autorise.",
            'Si un créateur archive un article ou un produit, vous gardez votre accès. Si nous devons bloquer quelque chose que vous avez acheté pour des raisons légales, vous pouvez demander un remboursement.',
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
              ],
            },
          ],
        },
        {
          title: '5. Droit de rétractation',
          body: [
            "Si vous habitez dans l'UE, vous pouvez généralement vous retirer d'un achat dans les 14 jours sans donner de raison.",
            "Pour le contenu numérique, ce droit se termine dès que nous débloquons le contenu. C'est pourquoi vous acceptez expressément à la caisse que vous voulez accéder immédiatement et ainsi perdre votre droit de rétractation.",
            `Pour vous retirer, envoyez un e-mail à [${email}](mailto:${email}) avec votre nom et le numéro de reçu. Nous remboursons le montant dans les 14 jours en utilisant le même mode de paiement.`,
          ],
        },
        {
          title: '6. Remboursements',
          body: [
            `Si quelque chose ne fonctionne pas ou quelque chose qui a été annoncé est manquant, contactez le créateur ou [${email}](mailto:${email}). Le créateur ou nous pouvons rembourser un achat en totalité ou en partie. Après un remboursement complet, votre accès se termine.`,
          ],
        },
        {
          title: '7. Messages et pourboires payants',
          body: [
            "Pour un message payé, vous voyez avant d'acheter par quand le créateur doit répondre. S'ils ne répondent pas à temps, vous obtenez automatiquement le plein montant de retour.",
            'Les pourboires sont volontaires et vous ne recevez rien en retour. Ce ne sont pas des dons à des fins fiscales.',
          ],
        },
        {
          title: '8. Aussi pour les créateurs : votre page',
          body: [
            "Dans la version actuelle, chaque compte peut avoir une page de créateur. Pour les offres payées, vous définissez des paiements et vérifiez votre identité avec Stripe. Les [Stripe termes pour comptes connectés](https://stripe.com/legal/connect-account) s'appliquent également à cela.",
            "Si vous avez moins de 18 ans, vous avez besoin du consentement de votre tuteur légal. Les messages payés et les pièces jointes ne sont disponibles qu'à partir de l'âge de 18 ans.",
            "Votre contenu reste le vôtre. Vous nous autorisez à stocker, convertir, afficher et vendre en votre nom aussi longtemps qu'il est sur Ovateo ou que les acheteurs y ont accès.",
            "Si vous liez un canal, les règles de la plate-forme s'appliquent toujours là, pour YouTube le [YouTube Modalités de service](https://www.youtube.com/t/terms). Vous décidez de ce que votre canal répond à la commande chat.",
            "Vous confirmez que vous détenez tous les droits nécessaires et que vous suivez le [politique de contenu](/inhaltsrichtlinie). Si des tiers se plaignent contre nous en raison de votre contenu, vous êtes responsable de ces droits si l'infraction était de votre faute.",
          ],
        },
        {
          title: '9. Également pour les créateurs: honoraires et paiements',
          body: [
            {
              table: [
                ['Quoi ?', 'Frais'],
                ['Ventes sur le plan standard', '5%'],
                ['Ventes sur le plan Pro, CHF 39 par mois', '2%'],
                ['Ventes sur le plan Premium, CHF 99 par mois', '1%'],
                ['Ventes sur le Business plan, CHF 149 par mois', '0%'],
                ['Pourboires', '0%'],
                ['StripeFrais de paiement', "Tel qu'il a été accusé par Stripe, sans majoration"],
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
            'Le droit suisse s’applique. Si vous résidez dans l’UE, les protections impératives de votre pays de résidence restent applicables. Les tribunaux du siège de l’exploitant sont compétents, ainsi que ceux du domicile des consommateurs pour ces derniers.',
          ],
        },
      ],
    },
  },
});
