import type { automationsDe } from '../automations-de';

const delay = (hours: number) =>
  hours === 0
    ? 'Imediatamente.'
    : hours === 1
      ? 'depois de uma hora'
      : hours % 24
        ? `após ${hours} horas`
        : hours === 24
          ? 'após um dia'
          : `após ${hours / 24} dias`;
const upper = (text: string) => text[0]!.toUpperCase() + text.slice(1);

export const automationsPt: typeof automationsDe = {
  automations: {
    title: 'Automações',
    lead: 'Você decide o que acontece em que ocasião. Ovateo faz o resto, mesmo quando você está fora.',
    inboxOff:
      'A sua caixa de entrada está desligada, pelo que não estão a ser enviadas mensagens. Você pode ligá- la nas suas configurações.',
    add: 'Nova automação',
    edit: 'Editar a automação',
    ideas: 'Por onde gostaria de começar?',
    ideasText: 'Tome uma sugestão e faça-a sua, ou comece com uma automação vazia.',
    use: 'Utilização',
    useIdea: (name) => `Utilizar “${name}”`,
    templates: [
      {
        name: 'Diz obrigado por uma gorjeta.',
        trigger: 'tipped',
        delay_hours: 0,
        text: 'Oi {name}, muito obrigado pela sua gorjeta! Realmente ajuda.',
      },
      {
        name: 'Check-in após uma compra',
        trigger: 'purchased',
        delay_hours: 72,
        text: 'Oi {name}, você gosta do que você comprou? Se algo não está funcionando, basta responder aqui.',
      },
      {
        name: 'Perguntar por que alguém cancela',
        trigger: 'member_canceling',
        delay_hours: 24,
        text: 'Oi {name}, eu sinto muito em vê-lo ir. Você me diria o que estava faltando?',
      },
    ],
    triggers: {
      member_started: 'Alguém se torna um membro',
      member_canceling: 'Um membro cancela',
      member_ended: 'Fim da adesão',
      followed: 'Alguém te segue.',
      purchased: 'Alguém compra alguma coisa.',
      tipped: 'Alguém deixa uma gorjeta.',
    },
    names: {
      member_started: 'Novo membro',
      member_canceling: 'Cancelamento',
      member_ended: 'Fim da adesão',
      followed: 'Novo seguidor',
      purchased: 'Compra',
      tipped: 'Gorjeta',
    },
    hints: {
      member_started:
        'As suas boas-vindas aos novos membros vivem sob “Mantenha os membros”. Ambos correm lado a lado.',
      member_canceling: 'Conta assim que alguém cancelar.',
      member_ended:
        'Conta quando o acesso realmente termina. Qualquer um que se junta antes disso é deixado de fora.',
      followed: 'Conta uma vez por pessoa. Seguir através de uma compra não conta.',
      purchased: 'Cobre posts vendidos individualmente e produtos. Compras refinanciadas não contam.',
      tipped: 'Conta assim que o pagamento chegar.',
    },
    when: (trigger, only) => (only.length ? `${trigger} (${only.join(', ')})` : trigger),
    then: (hours, what) => `${delay(hours)} ${what}`,
    messageStep: 'uma mensagem',
    accessStep: (name) => `acesso ao “${name}”`,
    gone: 'Não está mais disponível',
    runs: ({ done, waiting, failed }) =>
      [
        done === 1 ? '1 passo feito' : `${done} passos realizados`,
        ...(waiting ? [`${waiting} programado`] : []),
        ...(failed ? [`${failed} falhou`] : []),
      ].join(' · '),
    toggle: (name) => `Ligue em ${name}`,
    turnedOn: 'A automação foi ativada',
    turnedOff: 'Automação desligada. Passos agendados não serão executados.',
    change: (name) => `Editar ${name}`,
    remove: (name) => `Apagar ${name}`,
    removeTitle: (name) => `Excluir “${name}”?`,
    removeText: (waiting) =>
      waiting
        ? `${waiting === 1 ? 'Uma etapa programada' : `${waiting} passos programados`} não vai correr. O que já aconteceu fica.`
        : 'O que já aconteceu fica.',
    removeAction: 'Eliminar',
    removed: 'Automação apagada',
    full: (limit) => `Você não pode ter mais de ${limit} automações. Excluir um primeiro.`,

    name: 'Nome',
    nameHint: 'Só para ti, mais ninguém o vê.',
    nameMissing: 'Dê um nome à automatização.',
    ifTitle: 'Quando',
    trigger: 'Ocasião',
    tiers: 'Apenas para estes níveis',
    tiersHint: 'Se você não escolher nenhuma, ela se aplica a todos os níveis.',
    item: 'O que eles compram',
    anyItem: 'Qualquer coisa.',
    once: 'Apenas a primeira vez',
    onceText: 'Acontece uma vez por pessoa, mesmo que a ocasião volte a acontecer.',
    thenTitle: 'Então...',
    step: (n) => `Passo ${n}`,
    removeStep: (n) => `Remover o passo ${n}`,
    addStep: 'Outro passo',
    types: { message: 'Mensagem para a sua caixa de entrada', access: 'Dar acesso' },
    delayOf: (n) => `Calendário da etapa ${n}`,
    delay: (hours) => upper(delay(hours)),
    text: (n) => `Mensagem no passo ${n}`,
    textHint: '{name} é substituído pelo nome da pessoa.',
    textMissing: 'Escreva uma mensagem primeiro.',
    accessTo: (n) => `Acesso na etapa ${n}`,
    accessHint: 'Eles só descobrem se você também lhes enviar uma mensagem.',
    accessMissing: 'Escolha o que eles têm acesso. Tem que ser publicado.',
    daysOf: (n) => `Comprimento de acesso na etapa ${n}`,
    forever: 'Sem data limite',
    days: (n) => (n === 365 ? 'Um ano' : `${n} dias`),
    on: 'Ligado',
    onText: 'Aplica-se a tudo o que acontece a partir de agora.',
    saved: 'Automação salva',
    savedOff: 'Nada acontece até o ligares.',
  },
};
