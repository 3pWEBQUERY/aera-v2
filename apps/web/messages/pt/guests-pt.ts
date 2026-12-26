import { GUEST_POST_LIMIT, SPLIT_MAX_BPS } from '@aera/core/splits';
import type { guestErrorsDe, guestsDe } from '../guests-de';

const most = SPLIT_MAX_BPS / 100;

export const guestsPt: typeof guestsDe = {
  guests: {
    title: 'Posts de convidados',
    intro: 'Convide alguém para escrever na sua página. Revise o rascunho antes de publicar.',
    invite: 'Convidar alguém',
    to: 'Quem você quer convidar?',
    toHint: 'O endereço de sua página ou apenas o nome nela, por exemplo lea.',
    percent: 'Porcentagem do convidado',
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

    hosting: 'Convidado na sua página',
    writing: 'Você escreve como convidado',
    share: (percent) => `${percent} % de participação`,
    noShare: 'nenhuma participação',
    topicIs: (topic) => `Assunto: ${topic}`,
    noteIs: (note) => `Nota: ${note}`,
    host: {
      invited: 'Aguardando o post',
      submitted: 'Recebido. O rascunho está entre seus posts.',
      published: 'Publicado',
      removed: 'Removido',
      declined: 'Recusado',
      ended: 'Terminado',
    },
    returned: 'Devolvido, aguardando nova versão',
    guest: {
      invited: 'Aguardando seu post',
      submitted: 'Enviado, ainda não publicado',
      published: 'Publicado',
      removed: 'Removido da página',
      declined: 'Recusado',
      ended: 'Terminado',
    },
    needsChange: 'Revise o post e envie novamente',

    withdraw: 'Retirar convite',
    inviteWithdrawn: 'Convite retirado',
    open: 'Abrir rascunho',
    view: 'Ver',
    giveBack: 'Devolver',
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
