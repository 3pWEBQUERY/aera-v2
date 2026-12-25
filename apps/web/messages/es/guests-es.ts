import { GUEST_POST_LIMIT, SPLIT_MAX_BPS } from '@aera/core/splits';
import type { guestErrorsDe, guestsDe } from '../guests-de';

const most = SPLIT_MAX_BPS / 100;

export const guestsEs: typeof guestsDe = {
  guests: {
    title: 'Puestos de visita',
    none: 'Invitar a alguien a escribir un post para su página. Invitaciones a usted aparecen aquí también.',
    invite: 'Invitar a un invitado',
    to: '¿A quién invitas?',
    toHint: 'La dirección de su página o simplemente el nombre en ella, por ejemplo lea.',
    percent: 'La cuota de los clientes en porcentaje',
    percentHint: `0 a ${most}. La cuota se aplica cuando alguien compra o obsequia este solo post.`,
    topic: 'Tema (opcional)',
    topicHint: '¿De qué debería ser?',
    send: 'Enviar invitación',
    sent: 'La invitación está en camino.',
    wrong: {
      required: 'Introduzca la dirección de una página.',
      not_found: 'Esta página no existe. Compruebe la dirección.',
      own_page: 'Esa es tu propia página.',
      percent: `Introduzca un número de 0 a ${most}.`,
    },

    hosting: 'Invitado en su página',
    writing: 'Estás escribiendo como invitado',
    share: (percent) => `Participación del ${percent} %`,
    noShare: 'no compartimiento',
    topicIs: (topic) => `Tema: ${topic}`,
    noteIs: (note) => `Nota: ${note}`,
    host: {
      invited: 'Esperando la publicación',
      submitted: 'El borrador está entre tus publicaciones.',
      published: 'Publicado',
      removed: 'Suprimido',
      declined: 'Declind',
      ended: 'Finalizado',
    },
    returned: 'Regresado, esperando una nueva versión',
    guest: {
      invited: 'Esperando tu puesto',
      submitted: 'Enviado, pendiente de publicación',
      published: 'Publicado',
      removed: 'Quitado de la página',
      declined: 'Declind',
      ended: 'Finalizado',
    },
    needsChange: 'Por favor, revisenlo y envíenlo de nuevo',

    withdraw: 'Retirada',
    inviteWithdrawn: 'Invitación retirada',
    open: 'Proyecto abierto',
    view: 'Ver',
    giveBack: 'Regreso',
    giveBackTitle: (name) => `Regresar la publicación a ${name}`,
    giveBackText:
      'El borrador desaparece de tus publicaciones, incluyendo cualquier cosa que hayas cambiado.',
    note: '¿Qué falta?',
    noteMissing: 'Brevemente diga lo que debe cambiar.',
    givenBack: 'Regresados',

    decline: 'Declin',
    declined: 'Declind',
    submit: 'Enviar',
    submitTitle: (name) => `Presentar una publicación para ${name}`,
    pickPost: '¿Qué puesto?',
    pick: 'Seleccione',
    pickHint: 'Escríbelo como cualquier otro post y sálvalo como un borrador.',
    noPosts: 'Usted no tiene un post todavía. Escribe uno primero y guardarlo como un borrador.',
    terms: (name) =>
      `${name} obtiene una copia como un borrador y decide sobre el precio, acceso y publicación. Una vez publicado, el post se queda allí, con su nombre. Nada cambia por su propio.`,
    termsShare: (percent) => `Usted obtiene ${percent} % de cada compra, después de todas las tarifas.`,
    submitted: 'Presentado',
    postWrong: {
      required: 'Seleccione una publicación.',
      not_found: 'Este post ya no existe. Recarga la página.',
      incomplete: 'Algo sigue faltando de este post, como un título, texto o un archivo.',
      processing: 'Un archivo todavía está siendo preparado. Inténtelo de nuevo en unos minutos.',
    },
    takeBack: 'Retirada',
    takeBackTitle: '¿Retirar esta publicación?',
    takeBackText: (name) =>
      `El borrador desaparece para ${name}. Su propio post se queda. Para enviar de nuevo necesita una nueva invitación.`,
    takenBack: 'Puesto retirado',

    by: 'Publicación de invitado de',
    editorHint: (name) =>
      `Invitado por ${name}. Puede cambiar cualquier cosa. Una vez publicado, el nombre aparece con el post.`,
  },
};

export const guestErrorsEs: typeof guestErrorsDe = {
  already_published: 'El puesto ya ha sido publicado.',
  host_storage_full: 'La otra página no tiene espacio para este vídeo.',
  too_many_guests: `No puedes tener más de ${GUEST_POST_LIMIT} invitaciones abiertas. Retirar una primera.`,
};
