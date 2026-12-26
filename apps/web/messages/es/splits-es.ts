import { SPLIT_INVITE_DAYS, SPLIT_MAX_BPS } from '@aera/core/splits';
import type { splitErrorsDe, splitsDe } from '../splits-de';

const most = SPLIT_MAX_BPS / 100;

export const splitsEs: typeof splitsDe = {
  splits: {
    headline: { start: 'Ganar', end: 'en equipo.' },
    reply: 'Esperando tu respuesta',
    lead: 'Elige quién recibe una parte y cuánto le corresponde. Ovateo reparte los ingresos automáticamente con cada pago.',
    share: 'Compartir ingresos',
    given: 'Participaciones que ofreces',
    received: 'Participaciones para ti',
    income: 'Participaciones cobradas',
    incomeNone: 'Aún no hay pagos. Aquí verás cuánto has recibido y por qué.',
    incomeFrom: (name) => `de ${name}`,
    incomeReturned: (amount) => `${amount} reembolsado`,
    locked: 'Requiere autenticación en dos pasos',
    secure: 'Necesitas la autenticación en dos pasos para enviar invitaciones y compartir ingresos.',

    to: '¿Con quién?',
    toHint: `Dirección de correo electrónico o dirección de página. Tienen ${SPLIT_INVITE_DAYS} días para aceptar.`,
    what: '¿De qué?',
    scope: { post: 'Un puesto', product: 'Un producto', course: 'Un curso', page: 'Toda la página' },
    post: 'Publicación',
    product: 'Producto',
    course: 'Curso',
    pick: 'Seleccione',
    noPosts: 'Aún no tienes ningún poste.',
    noProducts: 'Aún no tienes ningún producto.',
    noCourses: 'Aún no tienes ningún curso.',
    kinds: '¿Qué ganancias?',
    kind: {
      memberships: 'Membresías',
      posts: 'Puestos y pases',
      products: 'Productos, cursos y paquetes',
      contact: 'Mensajes, peticiones y llamadas',
      tips: 'Propinas',
    },
    kindShort: {
      memberships: 'Miembros',
      posts: 'puestos',
      products: 'productos y cursos',
      contact: 'mensajes',
      tips: 'extremidades',
    },
    percent: 'Porcentaje de los ingresos',
    percentHint: `1 a ${most}. Calculado de lo que queda para usted después de todas las tarifas.`,
    example: (given, all) => `Si te quedas con ${all} después de los honorarios, ${given} de él se pasa.`,
    role: '¿Para qué?',
    roleHint: 'Por ejemplo, edición, moderación o música. Sólo ustedes dos ven esto.',
    postNote:
      'Cuenta cuando alguien compra o obsequia este post por su cuenta. Los miembros no pertenecen a ningún poste.',
    send: 'Enviar invitación',
    sent: 'La invitación está en camino.',
    wrong: {
      required: 'Introduzca una dirección de correo electrónico o la dirección de una página.',
      not_found:
        'Esta página no existe. Compruebe la dirección o utilice su dirección de correo electrónico.',
      own_page: 'Eres tú.',
      taken: 'Esta persona ya tiene una parte aquí.',
      target: 'Elija a qué se aplica la parte.',
      kinds: 'Elige al menos una clase de ingresos.',
      percent: `Introduzca un número de 1 a ${most}.`,
      too_much: `Puedes pasar el ${most}% al máximo en total. Bajar esta parte o terminar otra.`,
    },

    of: (percent, about) => `${percent}% de ${about}`,
    gives: (percent, about) => `Tienes ${percent}% de ${about}`,
    quoted: (title) => `“${title}”`,
    status: {
      invited: 'Pendiente de respuesta',
      expired: 'Caducada',
      active: 'Activa',
      declined: 'Rechazada',
      ended: 'Finalizada',
    },
    since: (date) => `desde ${date}`,
    until: (date) => `válido hasta ${date}`,
    withdraw: 'Retirar invitación',
    withdrawn: 'Invitación retirada',
    remove: 'Quitar',
    end: 'Finalizar',
    ended: 'Compartida finalizada',
    endTitle: (name) => `Fin ${name}'s share?`,
    endText: 'Ya no se aplica a nuevos pagos. Lo que ya ha sido compartido estancias compartidas.',
    leaveTitle: (name) => `¿Renunciar tu parte de ${name}?`,
    leaveText: 'No obtendrás nada de nuevos pagos. Lo que ya has recibido es tuyo.',
    accept: 'Aceptar',
    accepted: 'Aceptado. A partir de ahora usted consigue su parte de cada pago.',
    decline: 'Rechazar',
    declined: 'Invitación rechazada',
    needsPage: [
      'Necesitas una página para aceptar',
      'Su parte llega a través de su cuenta de pago, que pertenece a una página de creador. Es gratis y no tiene que publicar nada.',
    ],
    needsPageAction: 'Configurar la página',
    needsPayout: [
      'Establecer los pagos primero',
      'Necesitas una cuenta de pago para que tu parte te alcance.',
    ],
    needsPayoutAction: 'Configurar pagos',

    title: 'Compartidas',
    empty: 'Nadie te ha ofrecido una parte todavía.',
    emptyText: (email) =>
      `Usted está firmado como ${email}. Si la invitación fue a una dirección diferente, ingrese con esa.`,
  },
};

export const splitErrorsEs: typeof splitErrorsDe = {
  payout_required: 'Arregla los pagos primero, entonces puedes aceptar.',
  creator_required: 'Necesitas una página propia para esto.',
  offer_changed: 'La oferta acaba de cambiar. Recargar la página y tener otra mirada.',
  too_many_partners: 'Ese es el número máximo de socios para un paquete.',
  too_many_splits: 'Ése es el número máximo de acciones.',
};
