import type { LegalTexts, Operator } from './types';

export const legalPt = ({ name, address, email, site }: Operator): LegalTexts => ({
  draft:
    'Este texto é um rascunho, que será revisto por um advogado antes do lançamento e poderá ainda mudar.',
  updated: 'Última atualização: 24 de dezembro de 2026',
  others: 'Mais textos jurídicos',
  names: {
    impressum: 'Aviso legal',
    datenschutz: 'Privacidade',
    inhaltsrichtlinie: 'Política de conteúdo',
    nutzungsbedingungen: 'Termos de utilização',
  },
  pages: {
    impressum: {
      title: 'Aviso legal',
      lead: 'Quem dirige o Ovateo e como chegar até nós.',
      sections: [
        {
          title: 'Operador',
          body: [
            name ?? 'Nome a ser adicionado antes do lançamento',
            address ?? 'Endereço a ser adicionado antes do lançamento',
            `Sítio Web: ${site}`,
          ],
        },
        { title: 'Contacto', body: [`E-mail: [${email}](mailto:${email})`] },
        {
          title: 'Conteúdo dos criadores',
          body: [
            'Os Criadores são responsáveis pelo que publicam em suas páginas. Se algo viola direitos ou quebra nossos [política de conteúdo](/inhaltsrichtlinie), você pode [relatá-lo](/melden). Você não precisa de uma conta.',
          ],
        },
        {
          title: 'Imagens e filmes na página inicial',
          body: [
            'As imagens e filmes na página inicial foram gerados com inteligência artificial. As pessoas e perfis mostrados lá como exemplos não existem.',
          ],
        },
      ],
    },

    datenschutz: {
      title: 'Política de privacidade',
      lead: 'Quais dados processamos, por que, quem recebe e o que você pode decidir.',
      sections: [
        {
          title: 'Quem é o responsável',
          body: [
            `O controlador é ${[name ?? 'o operador de Ovateo', address].filter(Boolean).join(', ')}. Respondemos perguntas de privacidade em [${email}](mailto:${email}).`,
            'Aplica-se a Lei Suíça de Proteção de Dados. Para pessoas na UE, o Regulamento Geral sobre a Proteção de Dados (RGPD) também se aplica.',
          ],
        },
        {
          title: 'Que dados processamos',
          body: [
            {
              list: [
                'Conta: endereço de e- mail, nome de exibição, imagem, idioma, cores, senhas e segundo fator. Não há senha.',
                'Sessões: endereço IP, navegador e hora da última utilização, para que você possa identificar as entradas que não são suas.',
                'Criadores: data de nascimento, nome e conteúdo da página, e para pessoas menores de 18 anos o nome e endereço de e-mail de seu tutor legal.',
                'Compras: o que você comprou, quantidade, moeda, recibos, e a marca e os últimos quatro dígitos do cartão. Nunca vemos o número completo do cartão.',
                'Use com uma conta: quem você segue, comentários, reações, respostas de pesquisa, mensagens, o quão longe você assistiu ou ouviu e, enquanto você é um membro, em que dias você visitou a página do criador. O criador só aprende que você visita menos do que antes. Nós apagamos estes dias após 90 dias.',
                'Canais que os criadores ligam-se em Twitch, YouTube e Kick: ver a secção “Canais ligados” abaixo.',
                'Arquivos que você envia. Nós removemos os dados de localização das imagens.',
                'Relatórios, solicitações de formulário de contato e pedidos de reserva.',
                'Chamadas de vídeo: o tempo, o tópico e quando ambos os lados estavam na sala. Imagem e som viagem criptografada do navegador para o navegador ou através do nosso servidor e não são gravados. Se um criador conecta um calendário, nós só armazenamos quando eles estão ocupados.',
                'Sessões de grupo: a hora, o seu local e quando esteve na sala. Todos no grupo vêem o seu nome e o que quer que partilhe através da sua câmara e microfone. As imagens e os sons viajam encriptados do navegador para o navegador ou através do nosso servidor e não são gravados.',
                'Downloads: quando você baixar um arquivo protegido, ele carrega seu nome e um código. O criador pode usá-lo para ver quem o baixou.',
                'Fontes de podcast: quando seu link pessoal foi usado pela última vez e, por um dia, de quantas conexões.',
                'Registros técnicos: nossos servidores registram solicitações com o endereço IP para detectar erros e ataques.',
              ],
            },
          ],
        },
        {
          title: 'Por que, e em que base jurídica',
          body: [
            {
              table: [
                ['Objecto', 'Base'],
                ['Conta, compras, subscrições, mensagens, pagamentos', 'Contrato com você'],
                ['Receitas, contabilidade, impostos', 'Obrigação jurídica'],
                [
                  'Proteção contra fraude, malware e conteúdo proibido',
                  'Nossos legítimos interesses e obrigações legais',
                ],
                ['E-mails sobre novos posts de um criador', 'O seu consentimento ao seguir'],
                [
                  'E- mails quando um criador vai ao vivo',
                  'Seu consentimento ao seguir, ou sua assinatura; você pode cancelar a assinatura a qualquer momento',
                ],
                ['Canais ligados', 'Contrato com o criador'],
                ['Notificações em seus dispositivos', 'O teu consentimento quando os ligares.'],
                ['Medindo como a configuração é usada', 'O seu consentimento voluntário'],
                ['Contagem de visualizações sem dados pessoais', 'O nosso interesse legítimo'],
              ],
            },
            'Você pode retirar o consentimento a qualquer momento em seu [conta](/konto/datenschutz) ou com o link no e-mail.',
          ],
        },
        {
          title: 'Quem recebe os seus dados',
          body: [
            {
              list: [
                'O criador que você segue, escreve para ou compra de: seu nome de exibição e o que acontece entre você. Eles só veem seu endereço de e-mail se você é um membro ou concordou em receber seus e-mails.',
                'Visualizadores de uma transmissão ao vivo: se um criador transmitir, ele poderá mostrar o seu nome de exibição e a quantidade quando você der a gorjeta, juntar- se ou comprar, incluindo numa tabela de classificação. A sua mensagem com uma gorjeta poderá aparecer e ser lida em voz alta. Uma pessoa que aprove as mensagens para o criador poderá vê- la primeiro.',
                'Stripe para pagamentos, pagamentos, protecção contra a fraude e verificação da identidade dos criadores ([Política de privacidade do Stripe](https://stripe.com/privacy)).',
                'Reenviar para enviar nossos e-mails ([Reenviar a política de privacidade](https://resend.com/legal/privacy-policy)).',
                'Google, Apple, Mozilla ou Microsoft, se você ligar as notificações. A empresa por trás do seu navegador as entrega. Nós criptografamos o conteúdo para que apenas o seu dispositivo possa lê-lo.',
                'OpenAI, se você como um criador procurar um vídeo para destaques. Nós transformamos o som em texto em nosso próprio servidor. Só este texto vai para IA do OpenAI, o que sugere momentos, sem imagem, som ou seu nome. OpenAI geralmente mantém-no por não mais de 30 dias e não treina modelos com ele ([como o OpenAI lida com dados](https://developers.openai.com/api/docs/guides/your-data)).',
                'O provedor do nosso servidor. A base de dados, arquivos e backups são armazenados lá.',
                'Apple ou Google, se você entrar com eles. A próxima seção explica o que acontece então.',
                'Reprodutores de terceiros: se uma página de ligação contém vídeo ou música de YouTube, Vimeo, Spotify, Apple, SoundCloud, TikTok ou Twitch, ou uma página do criador mostra uma transmissão ao vivo de Twitch, YouTube ou Kick, esse fornecedor recebe o seu endereço IP e pode definir os seus próprios cookies. O jogador só carrega quando o toca.',
                'Autoridades, onde a lei o exige.',
              ],
            },
            'Nós não vendemos dados e não mostramos anúncios.',
            'Stripe, Reenviar, OpenAI, Apple, Google e os fornecedores de jogadores de terceiros também processam dados nos EUA. A transferência baseia-se em salvaguardas reconhecidas, como o Data Privacy Framework ou cláusulas contratuais padrão.',
          ],
        },
        {
          title: 'Assinatura com a Apple ou Google',
          body: [
            'Ambos são opcionais. Você também pode entrar com um link por e-mail ou uma chave mestra.',
            'Se você escolher a Apple ou Google, sua página abre. O provedor aprende que você está entrando para Ovateo e vê detalhes técnicos como o seu endereço IP. [Política de privacidade da Apple](https://www.apple.com/legal/privacy/) e [Política de privacidade do Google](https://policies.google.com/privacy) Aplique-se a isto.',
            {
              list: [
                'A partir de Google recebemos o identificador da sua Conta Google, o seu endereço de e-mail, se é verificado e, para uma conta da empresa, o seu domínio.',
                'Na Apple, recebemos o identificador da sua Conta Apple para Ovateo, o seu endereço de e-mail, se está verificado e um token que nos permite terminar a ligação mais tarde. Se esconder o seu endereço, só recebemos o endereço de encaminhamento da Apple.',
                'Nós não solicitamos seu nome, imagem, contatos, calendário ou arquivos. Nós nunca vemos sua senha.',
              ],
            },
            'Utilizamos estes detalhes apenas para criar a sua conta, reconhecê-lo e enviar-lhe e-mails a partir de Ovateo. A base é o nosso contrato consigo. Armazenamos o identificador e a hora da ligação, para uma nova conta também o endereço de e-mail, e para a Apple o token, encriptado. Não armazenamos nenhum token a partir de Google.',
            'Se o provedor não executar sua caixa de correio em si, enviamos-lhe um link de login para ser seguro e não conectar nada.',
            'Nós não vendemos detalhes da sua conta Apple ou Google, não os usamos para publicidade e não treinamos inteligência artificial com eles. Apenas o seu endereço de e-mail é transmitido: para serviços da seção anterior onde Ovateo precisa dele, como Reenviar para envio de e-mails, e para criadores cujo membro você é ou cujos e-mails você concordou. Do nosso lado, alguém olha para esses detalhes apenas para ajudá-lo, para proteger a segurança ou para cumprir com a lei.',
            'Ovateoa utilização das informações recebidas de Google APIs aderem ao [Google API Serviços Política de Dados do Utilizador](https://developers.google.com/terms/api-services-user-data-policy), incluindo os requisitos de uso limitado.',
            {
              list: [
                'Se você excluir sua conta Ovateo, nós apagamos o identificador e o token e revogamos o acesso na Apple. Eles desaparecem de backups após 14 dias.',
                'Você pode terminar a conexão você mesmo em qualquer momento, em [Google em “Conecções”](https://myaccount.google.com/connections) ou [nas configurações da sua Conta Apple](https://support.apple.com/102571).',
                'Se você terminar na Apple, nós assinamos você em todos os lugares e apagamos a conexão. Sua conta Ovateo permanece. Com um endereço oculto, nossos e-mails não mais chegarão até você. Então, se você não quiser mais usar Ovateo, delete [sua conta](/konto/datenschutz) primeiro.',
              ],
            },
          ],
        },
        {
          title: 'Canais ligados em Twitch, YouTube e Kick',
          body: [
            'Os Criadores podem optar por ligar os seus canais. Eles dão permissão diretamente na plataforma.',
            {
              list: [
                'Armazenamos o identificador, nome e endereço do canal, as permissões concedidas e o token de acesso da plataforma, criptografados.',
                'Todos os três nos dizem se o canal está ao vivo, e o título e início do fluxo. Mostramos isso na página do criador.',
                'Twitch e Kick enviam-nos novos seguidores, assinaturas e Bits ou Kicks enviados, com o nome da pessoa na plataforma. O criador pode mostrá-los como um alerta no fluxo. Nós apagamos estes eventos após 14 dias e os alertas após 30 dias.',
                'Se o criador ligar o comando de chat, recebemos as mensagens de chat e verificamos se uma delas é o comando. Não armazenamos mensagens ou nomes ao fazê-lo.',
              ],
            },
            'Para YouTube, Ovateo utiliza os Serviços YouTube API e só lê qual canal pertence à conta e se está ao vivo. [Política de privacidade do Google](https://policies.google.com/privacy) aplica-se. Para estes dados também, seguimos o [Google API Serviços Política de Dados do Utilizador](https://developers.google.com/terms/api-services-user-data-policy), incluindo os requisitos de Uso Limitado. Nós não vendemos, não o usamos para publicidade e não treinamos inteligência artificial com ele.',
            'Se o criador desvincular o canal no estúdio ou apagar a sua conta, apagamos imediatamente o acesso e os detalhes do canal. Eles também podem retirar o acesso na plataforma, em Google sob [“Conexões”](https://myaccount.google.com/connections).',
          ],
        },
        {
          title: 'Discord servidores',
          body: [
            'Os Criadores podem conectar seu servidor Discord. Como um membro, unir-se é voluntário, e você entra para Discord para fazê-lo.',
            {
              list: [
                'Do criador armazenamos o identificador e o nome do servidor e os papéis que eles atribuem aos seus níveis.',
                'De você armazenamos o identificador e o nome da sua conta Discord e quais servidores você entrou através de Ovateo. Retornamos o acesso Discord nos dá para entrar logo depois.',
                'Discord aprende que você entra no servidor e que papel você tem lá. Dependendo de suas configurações, as pessoas no servidor podem ver seu papel e, portanto, sua camada.',
              ],
            },
            'Se você desconectar Discord em “Membros” ou excluir sua conta, nós removemos suas funções e apagamos esses detalhes. Discord também processa dados nos EUA, e [Política de privacidade do Discord](https://discord.com/privacy) se aplica.',
          ],
        },
        {
          title: 'Verificando envios',
          body: [
            'Verificamos automaticamente todos os ficheiros carregados para obter malware no nosso próprio servidor. Se algo for encontrado, bloqueamos o ficheiro e dizemos à pessoa por e- mail. Pode pedir a um humano para olhar para o caso.',
            'Os nossos moderadores olham para o conteúdo reportado e amostras aleatórias. Eles só lêem mensagens privadas se alguém na conversa as relatar.',
          ],
        },
        {
          title: 'Cookies e armazenamento do navegador',
          body: [
            {
              table: [
                ['Nome', 'Para quê?'],
                ['sessão, csrf', 'Mantém-no assinado e protege contra o acesso não autorizado'],
                ['locale', 'Lembra-se da sua língua durante um ano'],
                ['barra lateral', 'Lembra-se de como montou a barra lateral por um ano.'],
                ['Entrada com a Apple, Google ou Discord', 'Protege o sinal durante alguns minutos'],
                ['Identificador da medição', 'Só com o seu consentimento.'],
                [
                  'Aplicativo Web',
                  'Uma página para quando você estiver offline, os posts em sua lista de leitura, e se este dispositivo recebe notificações',
                ],
                [
                  'Armazenamento do navegador',
                  'Lembra-se de rascunhos e para onde você quer ir depois de se inscrever',
                ],
              ],
            },
            'Durante um pagamento, Stripe define seus próprios cookies para detectar fraude. Não há cookies de publicidade.',
          ],
        },
        {
          title: 'Quanto tempo mantemos os dados',
          body: [
            {
              list: [
                'Dados da conta até que você exclua sua conta.',
                'Terminadas as sessões durante 30 dias, os links de entrada para um dia após a sua expiração.',
                'Recibos e registros contábeis por dez anos, conforme a lei suíça exige.',
                'Pedidos de formulário de contacto por um ano.',
                'Exportações de dados durante sete dias.',
                "Cópias com marca d'água por um dia. O registro de quem baixou o arquivo até que você exclua sua conta ou o arquivo seja excluído.",
                'Eventos de canais vinculados por 14 dias, alertas criados a partir deles por 30 dias.',
                'Cópias de segurança para 14 dias. Depois disso, os dados apagados também desapareceram deles.',
              ],
            },
          ],
        },
        {
          title: 'Os seus direitos',
          body: [
            'Você pode ver, corrigir, levar consigo e apagar os seus dados. Você pode iniciar uma exportação ou remover você mesmo sob [Conta, Privacidade](/konto/datenschutz). Você também pode se opor ao processamento ou tê-lo restrito.',
            `Escreva-nos em [${email}](mailto:${email}). Respondemos dentro de 30 dias.`,
            'Pode apresentar uma queixa ao [Comissário federal responsável pela protecção e informação de dados](https://www.edoeb.admin.ch), ou na UE à autoridade de controlo onde reside.',
          ],
        },
        {
          title: 'Idade mínima',
          body: [
            'Ovateo é para pessoas com 16 anos ou mais. Se soubermos que uma conta pertence a uma pessoa mais jovem, apagamo-la.',
          ],
        },
      ],
    },

    inhaltsrichtlinie: {
      title: 'Política de conteúdo',
      lead: 'Aplica-se a tudo em Ovateo: posts, arquivos, mensagens, comentários, perfis e ofertas. Também se aplica ao conteúdo feito com inteligência artificial.',
      sections: [
        {
          title: 'O que é permitido',
          body: [
            'Você pode publicar e vender seu próprio conteúdo se você tiver todos os direitos necessários. Descreva cada oferta para que os fãs saibam o que vão receber antes de comprar.',
          ],
        },
        {
          title: 'O que é proibido',
          body: [
            {
              list: [
                'Pornografia, conteúdo sexualmente explícito, serviços sexuais e nudez',
                'Qualquer representação sexualizada de pessoas menores de 18 anos',
                'Gravações de pessoas sem o seu consentimento',
                'Teor, música, software ou chaves de licença sem os direitos necessários',
                'Requer violência, ódio, assédio e instruções para crimes',
                'Jogos de azar, rifas e competições com uma taxa de inscrição e um prémio',
                'Promessas de investimento, esquemas de pirâmides e ofertas “ficar rico rápido”',
                'Reclamações de cura médica e venda de medicamentos, drogas, tabaco ou armas',
                'Venda de ativos cripto ou moeda no jogo',
                'Serviços de encontros e escoltas',
                'Angariação de fundos e pagamentos não relacionados com o seu conteúdo',
                'Ofertas enganosas e comentários falsos',
                'Malware',
              ],
            },
            '[Lista de empresas proibidas e restritas do Stripe](https://stripe.com/legal/restricted-businesses) também se aplica.',
          ],
        },
        {
          title: 'Idade',
          body: [
            'Criadores e fãs têm pelo menos 16 anos de idade. Criadores menores de 18 anos precisam do consentimento de seu tutor legal e não podem oferecer mensagens pagas ou anexos.',
          ],
        },
        {
          title: 'Como é que verificamos?',
          body: [
            {
              list: [
                'Stripe verifica a identidade de cada criador antes que ofertas pagas se tornem visíveis.',
                'Cada upload é automaticamente verificado para malware. Nós também revisamos amostras aleatórias à mão.',
                'Nós olhamos para a página antes do primeiro pagamento.',
              ],
            },
          ],
        },
        {
          title: 'Conteúdo dos relatórios',
          body: [
            'Você pode relatar qualquer página, post, comentário, produto e qualquer mensagem que você receber. Nós revisamos casos graves dentro de 24 horas e todos os outros dentro de 3 dias úteis.',
            'Se algo infringir seus direitos autorais, escolha “Copyright” no [formulário de relatório](/melden). Depois, pediremos os detalhes de que precisamos.',
          ],
        },
        {
          title: 'O que acontece depois de uma violação',
          body: [
            {
              table: [
                ['Violação', 'Consequência'],
                ['Menor, primeira vez', 'Bloqueamos o conteúdo.'],
                ['Repetido', 'Nós suspendemos a conta temporariamente e colocamos pagamentos em espera.'],
                [
                  'Graves, tais como conteúdo sexual, fraude ou violência',
                  'Suspendemos a conta de imediato e permanentemente.',
                ],
                [
                  'Representação sexual de menores',
                  'Suspendemos de imediato e permanentemente e reportamo-lo à autoridade responsável.',
                ],
              ],
            },
            `A pessoa afetada recebe as razões por e-mail e pode apelar dentro de 14 dias: [${email}](mailto:${email}). Um humano revê todos os apelos. No caso de crimes, podemos deixar de fora as razões.`,
          ],
        },
      ],
    },

    nutzungsbedingungen: {
      title: 'Termos de utilização',
      lead: 'O que se aplica quando você usa Ovateo como um fã ou como um criador.',
      sections: [
        {
          title: '1. Com quem é o contrato',
          body: [
            `Ovateo é executado por ${[name ?? 'a operadora referida no aviso legal', address].filter(Boolean).join(', ')}. Ao criar uma conta ou fazer sua primeira compra, você firma um contrato conosco.`,
            'Quando você compra algo na página de um criador, Ovateo é o vendedor. O criador faz o conteúdo e é responsável por ele.',
          ],
        },
        {
          title: '2. Sua conta',
          body: [
            'Você deve ter pelo menos 16 anos de idade e dar informações corretas. Proteja o acesso à sua caixa de entrada de e-mail, porque você usá-lo para entrar. Não compartilhe sua conta.',
            'Se você comprar como convidado, criamos uma conta para o seu endereço de e-mail para que você possa encontrar suas compras novamente.',
          ],
        },
        {
          title: '3. Compras',
          body: [
            'O contrato é celebrado quando você clicar no botão que mostra o valor no checkout e o pagamento é bem sucedido. Você recebe um recibo por e-mail.',
            'O preço mostrado é o preço final. Dependendo de seu cartão, seu banco pode cobrar suas próprias taxas. Os pagamentos são processados por Stripe.',
            'O conteúdo comprado é para seu uso pessoal. Você não pode passá-lo, revendê-lo ou mostrá-lo publicamente, a menos que o criador o permita.',
            'Se um criador arquiva um post ou produto, você mantém seu acesso. Se tivermos que bloquear algo que você comprou por razões legais, você pode pedir um reembolso.',
          ],
        },
        {
          title: '4. Membros',
          body: [
            {
              list: [
                'A adesão dura um mês ou um ano e renova até que você cancele.',
                'Você pode cancelar a qualquer momento em menos de [Composição](/mitgliedschaften). Você mantém o acesso até o final do período pago.',
                'Pode pausar a assinatura por 1 a 3 meses. Durante a pausa não paga nada nem tem acesso aos conteúdos.',
                'Se um pagamento falhar, avisamos e tentamos novamente. Seu acesso continua por 7 dias e então é suspenso. Após 21 dias sem pagamento, a adesão termina.',
                'Se o criador alterar o preço de uma camada, você mantém o seu preço atual.',
              ],
            },
          ],
        },
        {
          title: '5. Direito de retirada',
          body: [
            'Se vive na UE, pode geralmente retirar-se de uma compra no prazo de 14 dias, sem dar qualquer razão.',
            'Para o conteúdo digital, este direito termina assim que desbloqueamos o conteúdo. É por isso que você concorda expressamente no checkout que deseja acesso imediatamente e, assim, perde o seu direito de retirada. Para uma mensagem paga, termina com a resposta.',
            `Para retirar, envie um e-mail para [${email}](mailto:${email}) com o seu nome e o número de recibo. Nós reembolsamos o valor dentro de 14 dias usando o mesmo método de pagamento.`,
          ],
        },
        {
          title: '6. Reembolsos',
          body: [
            `Se algo não funcionar ou algo que foi anunciado estiver faltando, entre em contato com o criador ou [${email}](mailto:${email}). O criador ou podemos reembolsar uma compra na íntegra ou em parte. Após um reembolso completo, seu acesso termina.`,
          ],
        },
        {
          title: '7. Mensagens pagas e gorjetas',
          body: [
            'Para uma mensagem paga, você vê antes de comprar por quando o criador tem que responder. Se eles não responderem a tempo, você automaticamente obter o montante completo de volta.',
            'Dicas são voluntárias e você não recebe nada em troca. Eles não são doações para fins fiscais.',
          ],
        },
        {
          title: '8. Também para criadores: sua página',
          body: [
            'Na versão atual, cada conta pode ter uma página de criação. Para ofertas pagas, você configura pagamentos e verifica sua identidade com Stripe. O [Stripe termos para contas ligadas](https://stripe.com/legal/connect-account) aplica-se a isso também.',
            'Se você tem menos de 18 anos, você precisa do consentimento do seu responsável legal. Mensagens pagas e anexos só estão disponíveis a partir dos 18 anos.',
            'Seu conteúdo continua sendo seu. Você nos permite armazenar, converter, exibir e vendê-lo em seu nome enquanto estiver em Ovateo ou os compradores têm acesso a ele.',
            'Se você ligar um canal, as regras da plataforma ainda se aplicam lá, para YouTube o [YouTube Termos de serviço](https://www.youtube.com/t/terms). Você decide o que o seu canal responde ao comando de chat.',
            'Você confirma que detém todos os direitos necessários e segue o [política de conteúdo](/inhaltsrichtlinie). Se terceiros fizerem reclamações contra nós por causa do seu conteúdo, você é responsável por eles se a infração foi sua culpa.',
          ],
        },
        {
          title: '9. Também para criadores: taxas e pagamentos',
          body: [
            {
              table: [
                ['O quê?', 'Taxa'],
                ['Vendas no plano Standard', '5%'],
                ['Vendas no plano Pro, CHF 39 por mês', '2%'],
                ['Vendas no plano Premium, CHF 99 por mês', '1%'],
                ['Vendas no plano de negócios, CHF 149 por mês', '0%'],
                ['Gorjetas', '0%'],
                ['Taxa de pagamento de Stripe', 'Como cobrado por Stripe, sem marcação'],
              ],
            },
            'Nós cobramos um plano pago todos os meses com antecedência. Você pode cancelá-lo a qualquer momento, em vigor no final do mês pago. Uma atualização aplica-se imediatamente e custa a diferença para o resto do mês; uma queda aplica-se a partir da próxima taxa.',
            {
              list: [
                'Sua parte vai para sua conta Stripe e de lá para sua conta bancária no horário que você escolher.',
                'Nos primeiros 90 dias após o seu primeiro pagamento, transferimos com um atraso de 7 dias. Nós olhamos para a sua página antes do primeiro pagamento.',
                'Para mensagens pagas, você recebe sua parte após responder.',
                'Para reembolsos e recargas, deduzimos sua parte novamente.',
                'Você recebe uma declaração todos os meses. Você cuida de seus próprios impostos e contribuições sociais.',
              ],
            },
            'Você pode arquivar posts e produtos que foram vendidos, mas não excluí-los, então os compradores manter o seu acesso.',
          ],
        },
        {
          title: '10. Regras e suspensões',
          body: [
            'O [política de conteúdo](/inhaltsrichtlinie) aplica-se a todos. Também é proibido interromper a tecnologia, contornar a proteção de conteúdo ou coletar dados de outras pessoas automaticamente.',
            'Se houver uma violação, podemos bloquear conteúdo e contas e colocar pagamentos em espera até que o caso seja resolvido. Você recebe as razões e pode apelar.',
          ],
        },
        {
          title: '11. Disponibilidade e responsabilidade',
          body: [
            'Certificamo-nos de que o Ovateo funciona de forma fiável, mas não podemos prometer uma operação ininterrupta.',
            'Nossa responsabilidade é ilimitada por intenção, negligência grosseira e danos pessoais. Caso contrário, é limitado a danos previsíveis, tanto quanto a lei permite. Seus direitos estatutários em caso de defeitos permanecem inalterados.',
          ],
        },
        {
          title: '12. Fechando sua conta',
          body: [
            'Você pode excluir sua conta em qualquer momento abaixo de [Conta, Privacidade](/konto/datenschutz). Cancelar as assinaturas ativas primeiro. Se você tem uma página, ele pára de vender uma vez que você pedir exclusão, e suas assinaturas terminam após o tempo já pago. Seus compradores manter o que eles compraram individualmente. Nós mantemos recibos para o tempo que a lei exige.',
            'Podemos terminar o contrato com 30 dias de antecedência, ou imediatamente em caso de graves violações. Nós pagamos qualquer saldo que você é devido como um criador uma vez que os reembolsos abertos e cobranças são liquidados.',
          ],
        },
        {
          title: '13. Alterações',
          body: [
            'Se fizermos alterações significativas nesses termos, nós lhe diremos por e-mail com pelo menos 30 dias de antecedência. Se você não concordar, você pode fechar sua conta antes disso.',
          ],
        },
        {
          title: '14. Direito e jurisdição',
          body: [
            'Aplica-se a lei suíça. Se você mora na UE, as proteções obrigatórias do seu país de residência permanecem em vigor. Os tribunais do local de negócios do operador têm jurisdição, e para os consumidores também os tribunais onde vivem.',
          ],
        },
      ],
    },
  },
});
