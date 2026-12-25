import { GUEST_POST_LIMIT, SPLIT_MAX_BPS } from '@aera/core/splits';
import type { guestErrorsDe, guestsDe } from '../guests-de';

const most = SPLIT_MAX_BPS / 100;

export const guestsPt: typeof guestsDe = {
  guests: {
    title: 'Postos de hóspedes',
    none: 'Convidar alguém para escrever um post para a sua página. Convites para você aparecer aqui também.',
    invite: 'Convide um convidado',
    to: 'A quem estás a convidar?',
    toHint: 'O endereço de sua página ou apenas o nome nela, por exemplo lea.',
    percent: 'A participação dos hóspedes em percentagem',
    percentHint: `0 a ${most}. A ação se aplica quando alguém compra ou presenteia este único post.`,
    topic: 'Tópico (opcional)',
    topicHint: 'Sobre o que deveria ser?',
    send: 'Enviar convite',
    sent: 'O convite está a caminho.',
    wrong: {
      required: 'Digite o endereço de uma página.',
      not_found: 'Esta página não existe. Verifique o endereço.',
      own_page: 'Essa é a sua própria página.',
      percent: `Digite um número de 0 a ${most}.`,
    },

    hosting: 'Convidado em sua página',
    writing: 'Você está escrevendo como um convidado',
    share: (percent) => `${percent} % de participação`,
    noShare: 'nenhuma participação',
    topicIs: (topic) => `Assunto: ${topic}`,
    noteIs: (note) => `Nota: ${note}`,
    host: {
      invited: 'À espera do correio',
      submitted: 'Apresentado. O rascunho está entre seus posts.',
      published: 'Publicado',
      removed: 'Removido',
      declined: 'Recusado',
      ended: 'Terminado',
    },
    returned: 'Retornado, esperando por uma nova versão',
    guest: {
      invited: 'À espera do seu post',
      submitted: 'Enviado, ainda não publicado',
      published: 'Publicado',
      removed: 'Tirado da página',
      declined: 'Recusado',
      ended: 'Terminado',
    },
    needsChange: 'Por favor, reveja-o e envie-o novamente',

    withdraw: 'Retirar',
    inviteWithdrawn: 'Convite retirado',
    open: 'Abrir rascunho',
    view: 'Ver',
    giveBack: 'Voltar',
    giveBackTitle: (name) => `Devolver o post para ${name}`,
    giveBackText: 'O rascunho desaparece de seus postos, incluindo qualquer coisa que você mudou.',
    note: 'O que está faltando?',
    noteMissing: 'Resumidamente, diga o que deve mudar.',
    givenBack: 'Retornado',

    decline: 'Recusar',
    declined: 'Recusado',
    submit: 'Enviar',
    submitTitle: (name) => `Enviar um post para ${name}`,
    pickPost: 'Que posto?',
    pick: 'Seleccionar',
    pickHint: 'Escreva-o como qualquer outro post e salve-o como um rascunho.',
    noPosts: 'Você não tem um post ainda. Escreva um primeiro e salve-o como um rascunho.',
    terms: (name) =>
      `${name} recebe uma cópia como um rascunho e decide sobre preço, acesso e publicação. Uma vez publicado, o post fica lá, com seu nome. Nada muda sobre o seu próprio.`,
    termsShare: (percent) => `Você recebe ${percent} % de cada compra, depois de todas as taxas.`,
    submitted: 'Apresentado',
    postWrong: {
      required: 'Selecione uma publicação.',
      not_found: 'Esta publicação já não existe. Recarregue a página.',
      incomplete: 'Algo ainda está faltando neste post, como um título, texto ou um arquivo.',
      processing: 'Um arquivo ainda está sendo preparado. Tente novamente em alguns minutos.',
    },
    takeBack: 'Retirar',
    takeBackTitle: 'Retirar este posto?',
    takeBackText: (name) =>
      `O rascunho desaparece para ${name}. Seu próprio post fica. Para enviar novamente você precisa de um novo convite.`,
    takenBack: 'Retirada do posto',

    by: 'Visitante post by',
    editorHint: (name) =>
      `Visitante por ${name}. Você pode mudar qualquer coisa. Uma vez publicado, o nome aparece com o post.`,
  },
};

export const guestErrorsPt: typeof guestErrorsDe = {
  already_published: 'O post já foi publicado.',
  host_storage_full: 'A outra página não tem espaço para este vídeo.',
  too_many_guests: `Você não pode ter mais de ${GUEST_POST_LIMIT} convites abertos. Retire um primeiro.`,
};
