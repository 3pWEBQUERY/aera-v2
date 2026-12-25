import type { discordDe } from '../discord-de';

export const discordEs: typeof discordDe = {
  discord: {
    title: 'Discord',
    connect: 'Servidor de conexión',
    intro:
      'Conecte su servidor Discord. Los nuevos miembros obtienen el papel para su nivel automáticamente y lo pierden cuando su membresía termina.',
    permissions:
      'Discord le pedirá dos permisos para nuestro bot: administrar roles y crear invitaciones. No lee mensajes. Discord también nos muestra su nombre de usuario, que no almacenamos.',
    notReady: 'Discord no se puede conectar aquí ahora mismo.',
    connected: 'Su servidor está conectado. Ahora elija un papel para cada nivel.',
    failed: {
      abgelaufen: 'Eso llevó mucho tiempo, intenta de nuevo.',
      abgebrochen: 'Cancelaste la conexión.',
      anbieter: 'Discord no respondió correctamente. Inténtelo de nuevo en unos minutos.',
      vergeben: 'Este servidor ya está conectado a otra página. Desconéctalo primero.',
    },
    active: 'Conectado',
    disconnected: 'Desconectado',
    disconnectedText: 'Nuestro bot ya no está en su servidor. Reconectarlo, sus roles por tier se mantienen.',
    reconnect: 'Reconectar',
    members: (count: number) =>
      count === 0
        ? 'Ningún miembro se ha unido aún'
        : count === 1
          ? 'Un miembro se ha unido'
          : `${count} miembros se han unido`,
    options: (name: string) => `Opciones para ${name}`,
    remove: 'Desconexión',
    removeTitle: (name: string) => `¿Desconectar “${name}”?`,
    removeText:
      'El bot deja su servidor. Los roles ya dados permanecer allí hasta que usted mismo los quite.',
    removed: 'Servidor desconectado',
    roles: 'Papel por tijera',
    rolesText:
      'Sus miembros se unen de “Memberships” en su cuenta. Dentro de unos minutos, los cambios aquí también se aplican a todos los que ya se han unido.',
    noTiers: 'Aún no tienes un tierno.',
    toOffers: 'Crear un tierno',
    noRole: 'No hay papel',
    tooHigh: (role: string) => `${role} (arriba nuestro bot)`,
    order:
      '¿Un papel que falta o no se puede seleccionar? En Discord, abra “Server Settings”, “Roles”, arrastre el papel de nuestro bot sobre él y vuelva a cargar esta página.',
    gone: (role: string) => `El papel "${role}" ya no existe en el Discord. Elija otro.`,
    refused: (role: string) =>
      `Discord no nos permitirá dar el papel “${role}”. Arrastre el papel de nuestro bot por encima de él y ahorre de nuevo.`,
    noAnswer:
      'Discord no está respondiendo ahora mismo. Recarga la página en unos minutos para cambiar roles.',
  },
  myDiscord: {
    title: 'Discord',
    text: 'Su membresía incluye un lugar en estos servidores. Para unirse, ingrese a Discord. Sólo almacenamos su nombre e identificación allí.',
    join: 'Únete',
    joinOf: (server: string) => `Únase a ${server}`,
    joined: 'Únete',
    account: (name: string) => `Su cuenta Discord: ${name}`,
    unlink: 'Desconexión',
    unlinkOf: 'Desconexión Discord',
    unlinkTitle: '¿Desconectar Discord?',
    unlinkText: 'En todos los servidores, usted pierde los papeles que recibió a través de sus membresías.',
    unlinked: 'Discord desconectado',
    welcome: 'Usted está en el servidor. Usted puede ver su papel en Discord.',
    failed: {
      abgelaufen: 'Eso llevó mucho tiempo, intenta de nuevo.',
      abgebrochen: 'Has cancelado unirte.',
      anbieter: 'Discord no respondió correctamente. Inténtelo de nuevo en unos minutos.',
      kein_zugang: 'Usted necesita una membresía activa con el nivel adecuado para este servidor.',
      konto_vergeben: 'Esta cuenta Discord ya está vinculada a otra cuenta aquí. Desconéctala allí primero.',
      gesperrt: 'Usted está prohibido de este servidor. Contacte con el creador.',
      zu_viele: 'Usted ha alcanzado el número de servidores Discord permite. Deja uno primero.',
      beitritt: 'Unirse no funcionó. Inténtelo de nuevo en unos minutos.',
    },
  },
};
