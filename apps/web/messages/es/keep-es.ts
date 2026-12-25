import type { keepDe } from '../keep-de';

export const keepEs: typeof keepDe = {
  keep: {
    welcome: {
      title: 'Bienvenido.',
      text: 'Los nuevos miembros obtienen automáticamente estos mensajes de usted en su buzón de entrada.',
      on: 'Enviar automáticamente',
      onText: 'Se aplica a todos los que se convierten en miembros de ahora en adelante.',
      suggestion:
        'Hola {name}, genial tenerte aquí! Echa un vistazo. Si tienes una pregunta, sólo tienes que responder a este mensaje.',
      when: (n: number) => `Cuándo enviar el mensaje ${n}`,
      delay: (hours: number) =>
        hours === 0
          ? 'Justo después de unirse'
          : hours % 24
            ? `Después de ${hours} horas`
            : hours === 24
              ? 'Después de un día'
              : `Después de ${hours / 24} días`,
      message: (n: number) => `Mensaje ${n}`,
      remove: (n: number) => `Quitar mensaje ${n}`,
      add: 'Agregar mensaje',
      hint: '{name} es reemplazado por el nombre del miembro. Los miembros que regresan no reciben estos mensajes de nuevo.',
      missing: 'Escribe al menos un mensaje primero.',
      empty: 'Un mensaje sigue vacío. Escribe algo o retíralo.',
      save: 'Guardar la bienvenida',
      saved: 'Los nuevos miembros recibirán estos mensajes de ahora en adelante.',
      savedOff: 'Nada se envía hasta que lo enciendas.',
    },
    loyalty: {
      title: 'Fidelidad de recompensa',
      text: 'Cualquiera que haya sido miembro lo suficiente automáticamente obtiene algo de ti. Las pausas no cuentan.',
      none: 'Aún no hay recompensas.',
      add: 'Añadir recompensa',
      after: (n: number) => (n === 1 ? 'Después de un mes' : `Después de ${n} meses`),
      change: (name: string) => `${name}: premio de edición`,
      remove: (name: string) => `${name}: recompensa final`,
      types: { badge: 'Insignia', post: 'Publicación', product: 'Producto', discount: 'Descuento' },
      discount: (percent: number, months: number) =>
        months === 1 ? `${percent}% por un mes` : `${percent}% para ${months} meses`,
      granted: (n: number) => `${n} dado`,
      months: 'Meses como miembro',
      monthsWrong: 'Introduzca un número de 1 a 120.',
      reach: (n: number) =>
        n === 0
          ? 'Nadie ha estado aquí tanto tiempo.'
          : n === 1
            ? 'Un miembro ya ha estado aquí tanto tiempo y será recompensado también.'
            : `${n} miembros ya han estado aquí tanto tiempo y serán recompensados también.`,
      reward: 'Reconocimiento',
      badge: 'Texto sobre la placa',
      badgeHint:
        'Por ejemplo “Aquí por un año”. Se muestra al lado del miembro mientras la membresía está funcionando.',
      badgeWrong: 'Dale un mensaje a la placa.',
      which: { post: '¿Qué puesto?', product: '¿Qué producto?' },
      whichHint: 'Se mantiene accesible incluso después de una cancelación.',
      fields: {
        percent: 'Descuento',
        months: 'Duración',
        month: (n: number) => (n === 1 ? 'Un mes' : `${n} meses`),
      },
      discountHint:
        'Se aplica desde el próximo pago y sólo a los pagos mensuales. Si un descuento ya se está ejecutando, éste sigue.',
      message: 'Mensaje con él, opcional',
      messageHint: '{name} es reemplazado por el nombre del miembro.',
      messageOff: 'Los mensajes sólo se envían una vez que enciendes tu buzón de entrada.',
      suggestion: 'Gracias por su lealtad, {name}!',
      save: 'Ahorra recompensa',
      saved: 'Las recompensas se dan automáticamente.',
      end: '¿Parar esta recompensa?',
      endText: 'Lo que se ha dado se queda, sólo las insignias desaparecen.',
      endNow: 'Final',
      ended: 'Recompensa terminada',
    },
    annual: {
      title: 'Oferta facturación anual',
      text: 'Después de dos meses pagados, los miembros ven cuánto ahorra el precio anual en su página de membresías y consiguen un correo electrónico al respecto.',
      on: 'Oferta automática',
      onText: 'Se aplica a los niveles cuyo precio anual es inferior a doce precios mensuales.',
      saved: 'Se ofrece facturación anual.',
      savedOff: 'La facturación anual ya no se ofrece.',
    },
    winBack: {
      title: 'Ganar a antiguos miembros',
      text: 'Las personas que ya no son miembros reciben un email con un descuento personal en estos momentos.',
      after: (days) => `${days} días después del final`,
      fields: {
        percent: 'Descuento',
        none: 'No hay oferta',
        months: 'Duración',
        month: (n) => (n === 1 ? 'Un mes' : `${n} meses`),
      },
      hint: 'Una oferta es válida durante 14 días y se aplica a los precios mensuales. Sólo va a las personas que llegan a ese tiempo de ahora en adelante o lo hicieron en los últimos días, y se puede utilizar a la mayoría de una vez en doce meses.',
      save: 'Guardar ofertas',
      saved: 'Las ofertas salen automáticamente.',
      savedOff: 'No hay ofertas.',
    },
  },
};
