import type { streamDe } from '../stream-de';

export const streamEs: typeof streamDe = {
  stream: {
    overlays: 'Superficies',
    overlaysIntro:
      'Mostrar en tu flujo que te apoyó por última vez, que dio el máximo, o lo cerca que estás a tu objetivo de financiación. Cada superposición es una fuente de navegador propia.',
    add: 'Añada superposición',
    kinds: { recent: 'Apoyos recientes', top: 'Clasificación', goal: 'Objetivo de financiación' },
    periods: {
      day: 'Últimas 24 horas',
      week: 'Últimos 7 días',
      month: 'Últimos 30 días',
      all: 'Todo el tiempo',
    },
    recentTitle: 'Apoyos recientes',
    topTitle: {
      day: 'Top hoy',
      week: 'Top esta semana',
      month: 'Top este mes',
      all: 'Principales partidarios',
    },
    nobody: 'Alguien',
    nobodyYet: 'Nadie todavía. ¡Sé el primero!',
    editLabel: (name) => `Personalizar ${name}`,
    editTitle: 'Personalización de los sobrecostos',
    count: 'Número de lugares',
    period: 'Período',
    showAmount: 'Cantidades',
    showAmountRecent: 'La cantidad aparece junto a cada nombre.',
    showAmountTop: 'El total en su moneda aparece junto a cada nombre. Los fans sin un nombre no cuentan.',
    showAmountGoal: 'Sin cantidades, sólo muestra el porcentaje alcanzado.',
    goalExample: 'Nuevo micrófono',
    goalNote:
      'La superposición muestra el objetivo en su página. Si no hay ninguno, permanece vacío en el flujo.',
    toGoal: 'Objetivo de financiación',
    removeText: 'Esta superposición ya no aparecerá en OBS. Esto no se puede deshacer.',
    linkText:
      'Recibido ahora, no lo mostraremos de nuevo. Cualquiera con este enlace puede ver este overlay, así que no lo muestre en el flujo.',
    steps: [
      'En OBS o Streamlabs, agregue una fuente del navegador bajo “Fuentes”.',
      'Pruebe el enlace como el URL, con ancho 400 y altura 600.',
      'Mueve la superposición donde lo deseas.',
    ],

    messages: 'Mensajes en streaming',
    messagesIntro:
      'Esto se aplica a los fans de mensajes escribir con una punta. Ellos aparecen en la alerta si su fuente los muestra.',
    approval: 'Mostrar sólo después de la aprobación',
    approvalHint:
      'La alerta espera hasta que usted o su moderador decida. Si es rechazado, se ejecuta sin el mensaje.',
    readAloud: 'Lea el mensaje en voz alta',
    readAloudHint: 'Después del sonido, una voz de ordenador lee el texto.',
    minimum: 'Mensaje de esta cantidad',
    minimumHint: 'Debajo de ella, la alerta corre sin el mensaje. Dejar vacío para incluirlo siempre.',
    moderatorLink: 'Enlace para su moderador',
    moderatorHint: 'Que alguien apruebe mensajes para usted, sin una cuenta.',
    moderatorOn: 'Hay un enlace válido. No lo mostraremos de nuevo.',
    moderatorCreate: 'Crear enlace',
    moderatorRevoke: 'Revocación',
    moderatorRevoked: 'El enlace ya no funciona.',
    moderatorRenew: 'El enlace actual dejará de funcionar. Envía el nuevo a tu moderador.',
    moderatorText:
      'Copiarlo ahora, no lo mostraremos de nuevo. Cualquier persona con este enlace puede ver mensajes de espera y decidir sobre ellos. Sólo dáselo a la gente en la que confías.',
    pending: 'Esperando aprobación',
    nonePending: 'No hay mensajes esperando, los nuevos aparecen aquí por sí mismos.',
    approve: 'Aprobar',
    approveLabel: (name) => `Aprobar el mensaje de ${name}`,
    reject: 'Rechazo',
    rejectLabel: (name) => `Mensaje de rechazo de ${name}`,

    moderationTitle: (name) => `Mensajes en la secuencia de ${name}`,
    moderationLead: 'Los mensajes aprobados aparecen de inmediato. Nadie ve los rechazados en la corriente.',
    moderationLoading: 'Cargando mensajes ...',
    moderationOffline: 'No hay conexión ahora mismo. Seguiremos intentándolo.',
    moderationInvalid: 'Este enlace ya no funciona.',
    moderationInvalidLead: 'Pregúntele a la persona que está transmitiendo por una nueva.',
  },
};
