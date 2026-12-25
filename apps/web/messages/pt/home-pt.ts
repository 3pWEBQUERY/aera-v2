export const homePt = {
  home: {
    metaTitle: 'Ovateo – Viva do seu trabalho em seu próprio nome',
    metaDescription:
      'Membros, posts individuais, gorjetas, mensagens pagas, downloads e bens físicos em sua própria página. Para fãs: apoiar criadores independentes diretamente.',
    example: 'Exemplo',
    close: 'Fechar',
    menuTitle: 'Menu',
    nav: {
      label: 'Navegação principal',
      home: 'Página inicial da Ovateo',
      menu: 'Abrir menu',
      forCreators: 'Para criadores',
      membership: 'Assinatura',
      forFans: 'Para fãs',
      prices: 'Preços',
      studio: 'Studio',
      discover: 'Descobrir',
      signIn: 'Entrar',
      account: 'A minha área',
      page: 'A minha página',
      create: 'Abrir um estúdio',
    },
    hero: {
      label: 'Para criadores independentes',
      pricing: 'Comece sem mensalidade',
      title1: 'Viva do',
      title2: 'seu trabalho.',
      title3: 'Em seu próprio nome.',
      lede: 'Venda assinaturas, publicações, downloads e produtos físicos diretamente aos seus fãs. Na sua página, com os seus preços.',
      start: 'Abrir um estúdio',
      fans: 'Ovateo para fãs',
      films: 'Quatro perfis de exemplo',
      filmsHint: 'Escolha um filme para ver um perfil',
      open: (name: string, place: string, example: string) => `${name}, ${place}, ${example}. Ver perfil`,
    },
    films: {
      pause: 'Pausar vídeos',
      play: 'Reproduzir vídeos',
    },
    manifest: {
      title: 'O que é a Ovateo?',
      text: 'Reúna sua comunidade na sua página. Seus fãs podem seguir você de graça, comprar obras avulsas ou apoiar seu trabalho todos os meses com uma assinatura.',
    },
    ways: {
      title: 'Cinco formas',
      titleSecond: 'de ganhar dinheiro.',
      lede: 'Nem todo fã quer fazer uma assinatura. Você decide quanto custa cada publicação e quem pode vê-la.',
      items: {
        membership: {
          name: 'Assinatura',
          text: 'Ofereça níveis com benefícios próprios e pagamentos mensais ou anuais. Os membros podem pausar, mudar ou cancelar o plano.',
        },
        post: {
          name: 'Publicação avulsa',
          text: 'Uma publicação, um preço. Para comprar sem assinar, basta um endereço de e-mail.',
        },
        tip: {
          name: 'Gorjeta',
          text: 'Um agradecimento com uma mensagem que aparece na tela durante suas transmissões ao vivo.',
        },
        message: {
          name: 'Mensagem paga',
          text: 'Seus fãs escrevem diretamente para você. Se você não responder no prazo, eles recebem um reembolso.',
        },
        product: {
          name: 'Produto digital',
          text: 'Samples, predefinições, modelos ou arquivos para imprimir. Pague uma vez e baixe o arquivo.',
        },
      },
      note: 'Os preços são exemplos. Você define os seus. Em breve será possível transmitir ao vivo na Ovateo.',
    },
    glass: {
      title: 'Mostre que',
      titleSecond: 'há mais.',
      lede: 'As publicações bloqueadas aparecem desfocadas. Os fãs veem uma prévia. O original fica no servidor até que tenham acesso.',
      before: 'Sem acesso',
      beforeText: 'Só aparecem o título, a prévia e o preço. O conteúdo continua oculto.',
      after: 'Com acesso',
      afterText: 'Após a compra ou com a assinatura adequada, o conteúdo aparece sem recarregar a página.',
      figure: (name: string) => `Publicação de ${name}, desfocada antes do acesso e visível depois.`,
      locked: (price: string) => `Para membros ou por ${price} na compra avulsa`,
      unlock: 'Desbloquear',
      open: 'Desbloqueado',
    },
    fans: {
      title: 'Visite',
      titleSecond: 'os estúdios.',
      lede: 'Acompanhe a primeira gravação. Faça perguntas antes do lançamento do episódio. Na Ovateo, os criadores compartilham seu trabalho com quem torna tudo isso possível.',
      create: 'Criar uma conta',
      account: 'A minha área',
      discover: 'Descobrir criadores',
      facts: [
        {
          name: 'Comprar sem uma conta',
          text: 'Para comprar uma publicação avulsa, basta seu e-mail.',
        },
        {
          name: 'Pague como preferir',
          text: 'Por cartão, Apple Pay, Google Pay, TWINT ou débito automático.',
        },
        {
          name: 'Pausar ou cancelar',
          text: 'A qualquer momento em “Assinaturas” na sua conta.',
        },
      ],
    },
    calc: {
      title: 'Quanto',
      titleSecond: 'recebe.',
      lede: (standard: string, pro: string, proPrice: string) =>
        `A Ovateo retém ${standard} da sua receita, ou ${pro} no plano Pro de ${proPrice} por mês. Ajuste os valores para ver o resultado anual.`,
      plan: 'Plano',
      monthly: 'Mensal',
      platform: 'Taxa da plataforma',
      tips: 'Ovateo não cobra nenhuma taxa de plataforma em gorjetas.',
      members: 'Membros pagadores',
      price: 'Preço por mês',
      more: (rate: string) => `a mais por ano em comparação com uma taxa de ${rate}`,
      atOvateo: (rate: string) => `Com Ovateo, ${rate}`,
      atOther: (rate: string) => `Com uma taxa de ${rate}`,
      perMonth: (amount: string) => `${amount} por mês`,
      note: (rate: string) =>
        `Exemplo do plano Standard com taxa de ${rate}, antes das taxas de pagamento e dos impostos.`,
    },
    studio: {
      title: 'Por dentro',
      titleSecond: 'do seu estúdio.',
      lede: 'Publique seu trabalho, converse com seus fãs e veja quanto ganha com cada pagamento.',
      rows: [
        {
          name: 'A sua página',
          text: 'Adicione seu logotipo, escolha suas cores e conecte seu próprio domínio.',
        },
        {
          name: 'Importar do Patreon',
          text: 'Importe membros de um CSV, associe os níveis e convide os membros a assinar novamente na Ovateo.',
        },
        {
          name: 'Destaques',
          text: 'Transforme vídeos longos em clipes verticais curtos e ajuste o enquadramento em planos Pro e superiores.',
        },
        {
          name: 'Equipa',
          text: 'Em Pro e planos superiores, atribuir papéis para o trabalho editorial, a caixa de entrada e finanças.',
        },
        {
          name: 'Receitas',
          text: 'Cada pagamento com taxa bruta, de pagamento, taxa de plataforma e líquido.',
        },
        {
          name: 'Repasse',
          text: 'Diariamente, semanalmente ou mensalmente para a sua conta.',
        },
        {
          name: 'Recuperação de pagamentos',
          text: 'Se uma cobrança falhar, tentamos novamente e pedimos ao membro um novo método de pagamento.',
        },
        {
          name: 'Caixa de entrada',
          text: 'Mensagens e perguntas pagas em um lugar, com um prazo.',
        },
        {
          name: 'Alertas de transmissão',
          text: 'Novos membros, compras e gorjetas como uma sobreposição em OBS ou Streamlabs.',
        },
        {
          name: 'Exportar',
          text: 'Exporte membros e pagamentos em CSV e seu conteúdo em um arquivo.',
        },
      ],
    },
    start: {
      title: 'Configure o seu estúdio',
      titleSecond: 'em cinco passos.',
      steps: [
        'O nome e o endereço da sua página.',
        'Música, arte, escrita, transmissões ao vivo ou outra atividade.',
        'Publicações, assinaturas, gorjetas, mensagens e loja.',
        'Imagem do perfil, foto da capa e sua cor.',
        'Um primeiro nível ou uma gorjeta.',
      ],
      action: 'Abrir um estúdio',
      note: 'Sua página permanece um rascunho até que você publique.',
    },
    profile: {
      publicPost: (title: string) => `Publicação pública «${title}»`,
      members: 'Para membros',
    },
    footer: {
      studio: 'O seu estúdio',
      fans: 'Para você como fã',
      about: 'Sobre a Ovateo',
      imprint: 'Aviso legal',
      privacy: 'Privacidade',
      terms: 'Termos de utilização',
      content: 'Política de conteúdo',
      language: 'Idioma',
      examples:
        'Os perfis com a indicação “Exemplo” são fictícios. Eles mostram o que você pode fazer na Ovateo.',
    },
  },
};
