import type { keepDe } from '../keep-de';

export const keepPt: typeof keepDe = {
  keep: {
    welcome: {
      title: 'Boas-vindas',
      text: 'Novos membros recebem automaticamente essas mensagens de você em sua caixa de entrada.',
      on: 'Enviar automaticamente',
      onText: 'Aplica-se a todos os que se tornam membros a partir de agora.',
      suggestion:
        'Oi {name}, ótimo ter você aqui! Dê uma olhada ao redor. Se você tem uma pergunta, basta responder a esta mensagem.',
      when: (n: number) => `Quando enviar mensagem ${n}`,
      delay: (hours: number) =>
        hours === 0
          ? 'Logo após a entrada'
          : hours % 24
            ? `Após ${hours} horas`
            : hours === 24
              ? 'Depois de um dia'
              : `Após ${hours / 24} dias`,
      message: (n: number) => `Mensagem ${n}`,
      remove: (n: number) => `Remover mensagem ${n}`,
      add: 'Adicionar uma mensagem',
      hint: '{name} é substituído pelo nome do membro. Os membros que retornam não recebem estas mensagens novamente.',
      missing: 'Escreva pelo menos uma mensagem primeiro.',
      empty: 'Uma mensagem ainda está vazia. Escreva algo ou remova-o.',
      save: 'Gravar as boas- vindas',
      saved: 'Os novos membros receberão estas mensagens a partir de agora.',
      savedOff: 'Nada é enviado até o ligares.',
    },
    loyalty: {
      title: 'Fidelização da recompensa',
      text: 'Qualquer um que tenha sido um membro tempo suficiente automaticamente recebe algo de você. Pausas não contam.',
      none: 'Ainda não há recompensas.',
      add: 'Adicionar recompensa',
      after: (n: number) => (n === 1 ? 'Após um mês' : `Após ${n} meses`),
      change: (name: string) => `${name}: recompensa de edição`,
      remove: (name: string) => `${name}: recompensa final`,
      types: { badge: 'Cargo', post: 'Publicação', product: 'Produto', discount: 'Desconto' },
      discount: (percent: number, months: number) =>
        months === 1 ? `${percent}% durante um mês` : `${percent}% durante ${months} meses`,
      granted: (n: number) => `${n} administrado`,
      months: 'Meses como membro',
      monthsWrong: 'Digite um número de 1 a 120.',
      reach: (n: number) =>
        n === 0
          ? 'Ninguém está aqui há tanto tempo.'
          : n === 1
            ? 'Um membro já está aqui há tanto tempo e também será recompensado.'
            : `${n} membros já estão aqui há tanto tempo e também serão recompensados.`,
      reward: 'Recompensa',
      badge: 'Texto no crachá',
      badgeHint:
        'Por exemplo, “Aqui por um ano”. Ele mostra ao lado do membro enquanto a associação está em execução.',
      badgeWrong: 'Dê uma mensagem ao distintivo.',
      which: { post: 'Que posto?', product: 'Que produto?' },
      whichHint: 'Permanece acessível mesmo após um cancelamento.',
      fields: {
        percent: 'Desconto',
        months: 'Duração',
        month: (n: number) => (n === 1 ? 'Um mês' : `${n} meses`),
      },
      discountHint:
        'Aplica-se a partir do próximo pagamento e apenas a pagamentos mensais. Se um desconto já está em execução, este segue.',
      message: 'Mensagem com ele, opcional',
      messageHint: '{name} é substituído pelo nome do membro.',
      messageOff: 'As mensagens só são enviadas depois de ligar a sua caixa de entrada.',
      suggestion: 'Obrigado pela sua lealdade, {name}!',
      save: 'Salvar recompensa',
      saved: 'Salvo. Recompensas são dadas automaticamente.',
      end: 'Acabar com esta recompensa?',
      endText: 'O que foi dado fica. Só os distintivos desaparecem.',
      endNow: 'Fim',
      ended: 'Recompensa terminada',
    },
    annual: {
      title: 'Oferta de faturamento anual',
      text: 'Depois de dois meses pagos, os membros vêem quanto o preço anual economiza em sua página de afiliações e recebem um e-mail sobre isso.',
      on: 'Oferecer automaticamente',
      onText: 'Aplica-se aos níveis cujo preço anual é inferior a doze preços mensais.',
      saved: 'O faturamento anual é oferecido.',
      savedOff: 'O faturamento anual já não é oferecido.',
    },
    winBack: {
      title: 'Reconquistar antigos membros',
      text: 'Pessoas que não são mais membros recebem um e-mail com um desconto pessoal neste momento.',
      after: (days) => `${days} dias após o fim`,
      fields: {
        percent: 'Desconto',
        none: 'Nenhuma oferta',
        months: 'Duração',
        month: (n) => (n === 1 ? 'Um mês' : `${n} meses`),
      },
      hint: 'Uma oferta é válida por 14 dias e aplica-se a preços mensais. Ela só vai para as pessoas que chegam a esse tempo a partir de agora ou fez isso nos últimos dias, e pode ser usado no máximo uma vez em doze meses.',
      save: 'Salvar ofertas',
      saved: 'Salvo. As ofertas saem automaticamente.',
      savedOff: 'Salvo, não há ofertas.',
    },
  },
};
