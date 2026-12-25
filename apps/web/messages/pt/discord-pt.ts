import type { discordDe } from '../discord-de';

export const discordPt: typeof discordDe = {
  discord: {
    title: 'Discord',
    connect: 'Ligar o servidor',
    intro:
      'Conecte seu servidor Discord. Novos membros recebem o papel para sua camada automaticamente e perdem-na quando terminam seus membros.',
    permissions:
      'Discord pedirá duas permissões para o nosso bot: gerenciar papéis e criar convites. Ele não lê mensagens. Discord também nos mostra seu nome de usuário, que não armazenamos.',
    notReady: 'Discord não pode ser conectado aqui agora.',
    connected: 'Seu servidor está conectado. Agora escolha um papel para cada nível.',
    failed: {
      abgelaufen: 'Demorou muito tempo.',
      abgebrochen: 'Cancelaste a ligação.',
      anbieter: 'Discord não respondeu corretamente. Tente novamente em alguns minutos.',
      vergeben: 'Este servidor já está ligado a outra página. Desconecte- a primeiro.',
    },
    active: 'Ligado',
    disconnected: 'Desligado',
    disconnectedText:
      'Nosso bot não está mais em seu servidor. Conecte-o novamente, seus papéis por nível são mantidos.',
    reconnect: 'Religar',
    members: (count: number) =>
      count === 0
        ? 'Nenhum membro se juntou ainda'
        : count === 1
          ? 'Um membro aderiu'
          : `${count} membros aderiram`,
    options: (name: string) => `Opções para ${name}`,
    remove: 'Desligar',
    removeTitle: (name: string) => `Desconectar “${name}”?`,
    removeText: 'O bot deixa o seu servidor. As funções já dadas ficam lá até que você mesmo os remova.',
    removed: 'Servidor desconectado',
    roles: 'Papel por nível',
    rolesText:
      'Seus membros participam de “Membros” em sua conta. Dentro de alguns minutos, as alterações aqui também se aplicam a todos que já aderiram.',
    noTiers: 'Você ainda não tem uma camada.',
    toOffers: 'Criar um nível',
    noRole: 'Sem papel',
    tooHigh: (role: string) => `${role} (acima do nosso bot)`,
    order:
      'Está faltando um papel ou não pode ser selecionado? Em Discord, abra "Settings Servidor", "Roles", arraste o papel do nosso bot acima dele e reload esta página.',
    gone: (role: string) => `O papel “${role}” já não existe em Discord. Escolha outro.`,
    refused: (role: string) =>
      `Discord não nos deixa dar o papel “${role}”. Arraste o papel do nosso bot acima dele lá e salve novamente.`,
    noAnswer:
      'Discord não está respondendo agora. Recarregue a página em poucos minutos para mudar de papéis.',
  },
  myDiscord: {
    title: 'Discord',
    text: 'Sua assinatura inclui um lugar nesses servidores. Para se juntar, você se inscreverá no Discord. Nós só armazenamos seu nome e ID lá.',
    join: 'Entrar',
    joinOf: (server: string) => `Junte-se ao ${server}`,
    joined: 'Associado',
    account: (name: string) => `Sua conta Discord: ${name}`,
    unlink: 'Desligar',
    unlinkOf: 'Desligar o Discord',
    unlinkTitle: 'Desligar o Discord?',
    unlinkText: 'Em todos os servidores, você perde os papéis que recebeu através de seus membros.',
    unlinked: 'Discord desligados',
    welcome: 'Você está no servidor. Você pode ver seu papel em Discord.',
    failed: {
      abgelaufen: 'Demorou muito tempo.',
      abgebrochen: 'Cancelaste a adesão.',
      anbieter: 'Discord não respondeu corretamente. Tente novamente em alguns minutos.',
      kein_zugang: 'Você precisa de uma associação ativa com o nível certo para este servidor.',
      konto_vergeben: 'Esta conta Discord já está ligada a outra conta aqui. Desconecte-a lá primeiro.',
      gesperrt: 'Você está banido deste servidor. Entre em contato com o criador.',
      zu_viele: 'Você ligou para o número de servidores Discord permite. Deixe um primeiro.',
      beitritt: 'Juntar-se não funcionou. Tente novamente em alguns minutos.',
    },
  },
};
