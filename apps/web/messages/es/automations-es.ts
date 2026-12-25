import type { automationsDe } from '../automations-de';

const delay = (hours: number) =>
  hours === 0
    ? 'Ahora mismo.'
    : hours === 1
      ? 'después de una hora'
      : hours % 24
        ? `después de ${hours} horas`
        : hours === 24
          ? 'después de un día'
          : `después de ${hours / 24} días`;
const upper = (text: string) => text[0]!.toUpperCase() + text.slice(1);

export const automationsEs: typeof automationsDe = {
  automations: {
    title: 'Automatizaciones',
    lead: 'Usted decide lo que sucede en qué ocasión. Ovateo hace el resto, incluso cuando usted está lejos.',
    inboxOff:
      'Su bandeja de entrada está apagada, por lo que no se envían mensajes. Usted puede encenderlo en su configuración.',
    add: 'Nueva automatización',
    edit: 'Editar la automatización',
    ideas: '¿Dónde quieres empezar?',
    ideasText: 'Tomar una sugerencia y hacerlo propio, o empezar con una automatización vacía.',
    use: 'Uso',
    useIdea: (name) => `Usar «${name}»`,
    templates: [
      {
        name: 'Di gracias por una propina',
        trigger: 'tipped',
        delay_hours: 0,
        text: 'Hola {name}, muchas gracias por tu propina! Realmente ayuda.',
      },
      {
        name: 'Ingrese después de una compra',
        trigger: 'purchased',
        delay_hours: 72,
        text: 'Hola {name}, ¿te gusta lo que compraste? Si algo no funciona, sólo tienes que contestar aquí.',
      },
      {
        name: 'Pregunta por qué alguien cancela',
        trigger: 'member_canceling',
        delay_hours: 24,
        text: 'Hola {name}, siento verte ir. ¿Me dirías qué faltaba?',
      },
    ],
    triggers: {
      member_started: 'Alguien se convierte en miembro',
      member_canceling: 'Un miembro cancela',
      member_ended: 'Finales de la membresía',
      followed: 'Alguien te sigue',
      purchased: 'Alguien compra algo',
      tipped: 'Alguien deja una propina',
    },
    names: {
      member_started: 'Nuevo miembro',
      member_canceling: 'Cancelación',
      member_ended: 'Fin de la membresía',
      followed: 'Nuevo seguidor',
      purchased: 'Compra',
      tipped: 'Propina',
    },
    hints: {
      member_started:
        'Su bienvenida a los nuevos miembros vive bajo “Asociados del ojo”. Ambos corren de lado a lado.',
      member_canceling:
        'Cuenta tan pronto como alguien cancela, su tiempo de pago sigue funcionando entonces.',
      member_ended:
        'Cuenta cuando el acceso termina realmente. Cualquier persona que se regocija antes de que se deje fuera.',
      followed: 'Cuenta una vez por persona. Después de una compra no cuenta.',
      purchased:
        'Cubre las publicaciones vendidos individualmente y los productos. Las compras financiadas no cuentan.',
      tipped: 'Cuenta tan pronto como el pago ha llegado.',
    },
    when: (trigger, only) => (only.length ? `${trigger} (${only.join(', ')})` : trigger),
    then: (hours, what) => `${delay(hours)} ${what}`,
    messageStep: 'un mensaje',
    accessStep: (name) => `acceso a “${name}”`,
    gone: 'Ya no está disponible',
    runs: ({ done, waiting, failed }) =>
      [
        done === 1 ? '1 paso hecho' : `${done} medidas adoptadas`,
        ...(waiting ? [`${waiting} programado`] : []),
        ...(failed ? [`${failed} falló`] : []),
      ].join(' · '),
    toggle: (name) => `Gire en ${name}`,
    turnedOn: 'Automatización encendida',
    turnedOff: 'Automatización apagada. Los pasos programados no funcionarán.',
    change: (name) => `Edición ${name}`,
    remove: (name) => `Suprímase ${name}`,
    removeTitle: (name) => `Eliminar “${name}”?`,
    removeText: (waiting) =>
      waiting
        ? `${waiting === 1 ? 'Un paso programado' : `${waiting} pasos programados`} no funcionará. Lo que ya ha pasado se queda.`
        : 'Lo que ya ha pasado se queda.',
    removeAction: 'Eliminar',
    removed: 'Automatización eliminada',
    full: (limit) => `Usted no puede tener más de ${limit} automatizaciones. Eliminar uno primero.`,

    name: 'Nombre',
    nameHint: 'Para ti, nadie más lo ve.',
    nameMissing: 'Dale un nombre a la automatización.',
    ifTitle: 'Cuándo',
    trigger: 'Ocasión',
    tiers: 'Sólo para estos tigres',
    tiersHint: 'Si no eliges ninguno, se aplica a todos los niveles.',
    item: 'Lo que compran',
    anyItem: 'Cualquier cosa',
    once: 'Sólo la primera vez',
    onceText: 'Sucede una vez por persona, incluso si la ocasión aparece de nuevo.',
    thenTitle: 'Entonces...',
    step: (n) => `Paso ${n}`,
    removeStep: (n) => `Quitar paso ${n}`,
    addStep: 'Otro paso',
    types: { message: 'Mensaje a su buzón de entrada', access: 'Dar acceso' },
    delayOf: (n) => `Duración del paso ${n}`,
    delay: (hours) => upper(delay(hours)),
    text: (n) => `Mensaje en el paso ${n}`,
    textHint: '{name} es reemplazado por el nombre de la persona.',
    textMissing: 'Escribe un mensaje primero.',
    accessTo: (n) => `Acceso en la etapa ${n}`,
    accessHint: 'Sólo se enteran si usted también les envía un mensaje.',
    accessMissing: 'Elija a lo que tienen acceso. Tiene que ser publicado.',
    daysOf: (n) => `Duración del acceso en el paso ${n}`,
    forever: 'No hay fecha final',
    days: (n) => (n === 365 ? 'Un año' : `${n} días`),
    on: 'Encendido',
    onText: 'Se aplica a todo lo que sucede a partir de ahora.',
    saved: 'Automatización guardada',
    savedOff: 'No pasa nada hasta que lo enciendas.',
  },
};
