import type { channelsDe } from '../channels-de';

export const channelsEs: typeof channelsDe = {
  channels: {
    title: 'Canales',
    intro:
      'Enlaza tus canales en Twitch, YouTube o Kick. Cuando estés en vivo, tu página muestra el flujo junto a consejos y membresías.',
    link: (platform) => `Enlace ${platform}`,
    add: 'Enlace a un canal',
    notReady: 'Los canales no pueden estar conectados aquí en este momento.',
    youtube:
      'En YouTube sólo podemos ver si estás en vivo. Los nuevos suscriptores y el chat no están abiertos a otras aplicaciones allí.',
    linked: (name) => `“${name}” está vinculada.`,
    failed: {
      abgelaufen: 'Eso llevó mucho tiempo, intenta de nuevo.',
      abgebrochen: 'Has cancelado vincular el canal.',
      anbieter: 'La plataforma no respondió correctamente. Inténtelo de nuevo en unos minutos.',
      rechte: 'Falta un permiso. Prueba de nuevo y deja cada caja marcada.',
      kein_kanal:
        'Esta cuenta no tiene ningún canal. Crear un primero o iniciar sesión con una cuenta diferente.',
      vergeben: 'Este canal ya está ligado a otra página. Desvincularlo allí primero.',
      zu_viele: 'No se puede conectar más de diez canales. Unlink uno primero.',
    },
    active: 'Enlaces',
    live: 'Vivir',
    disconnected: 'Desconectado',
    disconnectedText: (platform) =>
      `${platform} ya no nos permite entrar. Enlace el canal de nuevo, sus ajustes se quedarán.`,
    checkedAt: (when) => `Última comprobación: ${when}`,
    notChecked: 'No se ha comprobado aún',
    options: (name) => `Opciones para ${name}`,
    check: 'Mira ahora.',
    isLive: 'El canal está en vivo.',
    notLive: 'El canal no está vivo ahora mismo.',
    relink: 'Enlace de nuevo',
    remove: 'Desvincular',
    removeTitle: (name) => `¿Unlink “${name}”?`,
    removeText:
      'Eliminaremos nuestro acceso al canal. La pantalla en vivo, sus alertas y el comando chat se detendrán. Puedes conectarlo de nuevo en cualquier momento.',
    removed: 'Canal sin conexión',
    showLive: 'Mostrar en mi página',
    showLiveHint:
      'El canal aparece debajo de su nombre. Cuando usted está en vivo, su flujo juega allí también.',
    notify: 'Envíe a mis fans',
    notifyHint:
      'Va a los miembros y a los seguidores que quieren correos electrónicos. A la vez cada doce horas.',
    chat: 'Comando de chat',
    chatOn: (command) => `Su canal responde ${command} con el enlace a su página.`,
    chatOff: 'Los fans escriben un comando y tu canal responde con el enlace a tu página.',
    chatEdit: 'Editar texto',
    chatTitle: 'Comando de chat',
    command: 'Comando',
    commandHint: 'Una marca de exclamación y una palabra.',
    commandInvalid: 'Comience con una marca de exclamación, por ejemplo !apoyo.',
    text: 'Respuesta',
    textHint: 'Añadimos el enlace a tu página. Otros enlaces no funcionan aquí.',
    textMissing: 'Escribe una respuesta.',
    textLink: 'Saque la dirección. Agreguemos el enlace a su página nosotros mismos.',
    preview: 'Cómo responde tu canal',
    chatAllowTitle: (platform) => `${platform} te preguntará de nuevo`,
    chatAllowText: (platform) =>
      `Para que su canal responda en chat, necesitamos otro permiso de ${platform}: para leer el chat y escribir en él. Sólo buscamos el comando y no almacenamos ningún mensaje.`,
    chatAllow: (platform) => `Continuar a ${platform}`,
  },
  liveNow: {
    channels: 'Canales',
    on: (platform) => `el ${platform}`,
    title: 'Vive ahora.',
    play: (platform) => `Juega a la corriente de ${platform}`,
    note: 'Sólo cargas cuando pulsas',
    open: (platform) => `Vigila ${platform}`,
    support: '¿Disfrutando de la corriente?',
  },
};
