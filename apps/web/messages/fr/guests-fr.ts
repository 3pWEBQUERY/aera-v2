import { GUEST_POST_LIMIT, SPLIT_MAX_BPS } from '@aera/core/splits';
import type { guestErrorsDe, guestsDe } from '../guests-de';

const most = SPLIT_MAX_BPS / 100;

export const guestsFr: typeof guestsDe = {
  guests: {
    title: 'Articles invités',
    intro: 'Invitez quelqu’un à écrire pour votre page. Relisez son brouillon avant de le publier.',
    invite: 'Inviter un auteur',
    to: 'Qui souhaitez-vous inviter ?',
    toHint: "L'adresse de leur page ou juste le nom de celle-ci, par exemple lea.",
    percent: 'Part de l’invité en pourcentage',
    percentHint: `0 à ${most}. L'action s'applique lorsque quelqu'un achète ou donne ce seul billet.`,
    topic: 'Thème (facultatif)',
    topicHint: "Qu'est-ce que ça devrait être ?",
    send: 'Envoyer une invitation',
    sent: "L'invitation est en route",
    wrong: {
      required: "Saisissez l'adresse d'une page.",
      not_found: "Cette page n'existe pas. Vérifiez l'adresse.",
      own_page: "C'est ta propre page.",
      percent: `Saisissez un nombre de 0 à ${most}.`,
    },

    hosting: 'Invité sur votre page',
    writing: 'Vous écrivez en tant qu’invité',
    share: (percent) => `${percent} % de part`,
    noShare: 'Pas de part',
    topicIs: (topic) => `Thème: ${topic}`,
    noteIs: (note) => `Note: ${note}`,
    host: {
      invited: 'En attente de l’article',
      submitted: 'Article reçu. Le brouillon se trouve dans vos publications.',
      published: 'Publié',
      removed: 'Supprimé',
      declined: 'Refusé',
      ended: 'Terminé',
    },
    returned: 'Article renvoyé, en attente d’une nouvelle version',
    guest: {
      invited: 'En attente de votre article',
      submitted: 'Article envoyé, pas encore publié',
      published: 'Publié',
      removed: 'Retiré de la page',
      declined: 'Refusé',
      ended: 'Terminé',
    },
    needsChange: 'Modifiez l’article et renvoyez-le',

    withdraw: 'Retirer l’invitation',
    inviteWithdrawn: 'Invitation retirée',
    open: 'Ouvrir le brouillon',
    view: 'Voir',
    giveBack: 'Renvoyer',
    giveBackTitle: (name) => `Retourner la publication à ${name}`,
    giveBackText: 'Le projet disparaît de vos publications, y compris tout ce que vous avez changé.',
    note: "Qu'est-ce qui manque ?",
    noteMissing: 'Dites brièvement ce qui devrait changer.',
    givenBack: 'Renvoyé',

    decline: 'Refuser',
    declined: 'Décliné',
    submit: 'Envoyer',
    submitTitle: (name) => `Soumettre une publication pour ${name}`,
    pickPost: 'Quel poste ?',
    pick: 'Sélectionner',
    pickHint: "Ecrivez-le comme n'importe quel autre message et enregistrez-le comme un brouillon.",
    noPosts: "Vous n'avez pas encore un post. Ecrivez-en un d'abord et enregistrez-le comme un brouillon.",
    terms: (name) =>
      `${name} obtient une copie en tant que brouillon et décide du prix, de l'accès et de la publication. Une fois publié, le post reste là, avec votre nom. Rien ne change à votre propre.`,
    termsShare: (percent) => `Vous obtenez ${percent} % de chaque achat, après tous les frais.`,
    submitted: 'Présenté',
    postWrong: {
      required: 'Sélectionnez un message.',
      not_found: "Ce post n'existe plus. Rechargez la page.",
      incomplete: 'Quelque chose manque encore dans ce post, comme un titre, un texte ou un fichier.',
      processing: 'Un dossier est en cours de préparation. Réessayez dans quelques minutes.',
    },
    takeBack: 'Retirer',
    takeBackTitle: 'Retirez-vous cette publication ?',
    takeBackText: (name) =>
      `Le projet disparaît pour ${name}. Votre propre post reste. Pour soumettre à nouveau vous avez besoin d'une nouvelle invitation.`,
    takenBack: 'Poste retiré',

    by: 'Poste invité par',
    editorHint: (name) =>
      `Poste invité par ${name}. Vous pouvez changer n'importe quoi. Une fois publié, le nom apparaît avec la publication.`,
  },
};

export const guestErrorsFr: typeof guestErrorsDe = {
  already_published: 'Le billet a déjà été publié.',
  host_storage_full: "L'autre page n'a plus de place pour cette vidéo.",
  too_many_guests: `Vous ne pouvez pas avoir plus de ${GUEST_POST_LIMIT} invitations ouvertes.`,
};
