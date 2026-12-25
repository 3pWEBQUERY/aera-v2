import type { streamDe } from '../stream-de';

export const streamPt: typeof streamDe = {
  stream: {
    overlays: 'Sobreposições',
    overlaysIntro:
      'Mostre no seu fluxo quem o apoiou por último, quem mais deu, ou quão perto você está do seu objetivo de financiamento. Cada sobreposição é uma fonte de navegador própria.',
    add: 'Adicionar sobreposição',
    kinds: { recent: 'Apoiantes recentes', top: 'Classificação', goal: 'Objectivo de financiamento' },
    periods: {
      day: 'Últimas 24 horas',
      week: 'Últimos 7 dias',
      month: 'Últimos 30 dias',
      all: 'O tempo todo',
    },
    recentTitle: 'Apoiantes recentes',
    topTitle: {
      day: 'Topo hoje',
      week: 'Topo esta semana',
      month: 'Topo este mês',
      all: 'Apoiantes de topo',
    },
    nobody: 'Alguém.',
    nobodyYet: 'Ninguém ainda, seja o primeiro!',
    editLabel: (name) => `Personalizar ${name}`,
    editTitle: 'Personalizar a sobreposição',
    count: 'Número de casas',
    period: 'Período',
    showAmount: 'Mostrar as quantidades',
    showAmountRecent: 'A quantidade aparece ao lado de cada nome.',
    showAmountTop: 'O total em sua moeda aparece ao lado de cada nome. Os fãs sem um nome não contam.',
    showAmountGoal: 'Sem montantes, só mostra a percentagem alcançada.',
    goalExample: 'Novo microfone',
    goalNote:
      'A sobreposição mostra o objetivo na sua página. Se não houver nenhum, ele permanece vazio no fluxo.',
    toGoal: 'Ir para o objectivo de financiamento',
    removeText: 'Esta sobreposição não aparecerá mais em OBS. Isso não pode ser desfeito.',
    linkText:
      'Copie-o agora, não vamos mostrá-lo novamente. Qualquer um com este link pode ver esta sobreposição, então não mostrá-lo no fluxo.',
    steps: [
      'Em OBS ou Streamlabs, adicione uma fonte do navegador em "Fontes".',
      'Colar o link como o URL, com largura 400 e altura 600.',
      'Mova a sobreposição para onde quiser. Ela atualiza por si só.',
    ],

    messages: 'Mensagens no fluxo',
    messagesIntro:
      'Isto aplica- se aos fãs de mensagens que escrevem com uma gorjeta. Aparecem no alerta se a sua fonte os mostrar.',
    approval: 'Mostrar apenas após a aprovação',
    approvalHint:
      'O alerta espera até que você ou seu moderador decidam. Se rejeitado, ele será executado sem a mensagem.',
    readAloud: 'Ler a mensagem em voz alta',
    readAloudHint: 'Após o som, uma voz de computador lê o texto.',
    minimum: 'Mensagem deste valor',
    minimumHint: 'Abaixo dela, o alerta é executado sem a mensagem. Deixe em branco para sempre incluí-la.',
    moderatorLink: 'Ligação para o seu moderador',
    moderatorHint: 'Permite que alguém aprove mensagens para você, sem uma conta.',
    moderatorOn: 'Existe um link válido. Não o mostraremos novamente.',
    moderatorCreate: 'Criar um link',
    moderatorRevoke: 'Revogar',
    moderatorRevoked: 'O link já não funciona.',
    moderatorRenew: 'A ligação actual irá parar de funcionar. Envie a nova para o seu moderador.',
    moderatorText:
      'Copie-o agora, não vamos mostrá-lo novamente. Qualquer um com este link pode ver mensagens de espera e decidir sobre eles. Só dá-lo para as pessoas em quem você confia.',
    pending: 'À espera da aprovação',
    nonePending: 'Não há mensagens à espera. As novas aparecem aqui sozinhas.',
    approve: 'Aprovar',
    approveLabel: (name) => `Aprovar a mensagem de ${name}`,
    reject: 'Rejeitar',
    rejectLabel: (name) => `Rejeitar a mensagem de ${name}`,

    moderationTitle: (name) => `Mensagens no fluxo de ${name}`,
    moderationLead: 'As mensagens aprovadas aparecem imediatamente. Ninguém vê as rejeitadas no fluxo.',
    moderationLoading: 'A carregar as mensagens...',
    moderationOffline: 'Nenhuma conexão agora. Vamos continuar tentando.',
    moderationInvalid: 'Este link não funciona mais',
    moderationInvalidLead: 'Pergunte à pessoa que está em streaming por um novo.',
  },
};
