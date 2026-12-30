import { legalTexts } from './types';

export const legalPt = legalTexts(({ operator, imprint, contact }) => ({
  updated: 'Atualizado em',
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
      lead: 'Contactos de quem gere a Ovateo e vende os produtos e serviços pagos na plataforma.',
      sections: [
        {
          title: 'Prestador e parte contratante',
          body: imprint,
        },
        {
          title: 'Contacto',
          body: [`E-mail: ${contact}`],
        },
        {
          title: 'Conteúdo dos criadores',
          body: [
            'Os criadores são responsáveis pelas suas publicações. Pode [denunciar](/melden) violações dos seus direitos ou das nossas [regras de conteúdo](/inhaltsrichtlinie) sem criar uma conta.',
          ],
        },
        {
          title: 'Imagens e filmes na página inicial',
          body: [
            'A página inicial inclui imagens e filmes gerados por inteligência artificial e perfis fictícios. Não há garantia de audiência ou receitas.',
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
            `O responsável pelo tratamento é ${operator}. Para questões de proteção de dados, escreva para ${contact}.`,
            'Aplica-se a Lei Federal Suíça de Proteção de Dados. Respeitamos igualmente o Regulamento Geral sobre a Proteção de Dados da UE (RGPD) quando o tratamento está abrangido pelo seu âmbito de aplicação.',
          ],
        },
        {
          title: 'Que dados processamos',
          body: [
            {
              list: [
                'A conta inclui e-mail, nome público, imagem, idioma, preferências de apresentação, chaves de acesso e segundo fator. A Ovateo não guarda palavras-passe de acesso.',
                'Sessões: endereço IP, navegador e hora da última utilização, para que você possa identificar as entradas que não são suas.',
                'Criadores: data de nascimento, nome e conteúdo da página, e para pessoas menores de 18 anos o nome e endereço de e-mail de seu tutor legal.',
                'Compras: o que você comprou, quantidade, moeda, recibos, e a marca e os últimos quatro dígitos do cartão. Nunca vemos o número completo do cartão.',
                'Use com uma conta: quem você segue, comentários, reações, respostas de pesquisa, mensagens, o quão longe você assistiu ou ouviu e, enquanto você é um membro, em que dias você visitou a página do criador. O criador só aprende que você visita menos do que antes. Nós apagamos estes dias após 90 dias.',
                'Canais que os criadores ligam-se em Twitch, YouTube e Kick: ver a secção “Canais ligados” abaixo.',
                'Guardamos os ficheiros enviados. As imagens preparadas para apresentação não incluem os metadados da câmara nem a localização. Os criadores podem guardar notas internas sobre os membros.',
                'Relatórios, solicitações de formulário de contato e pedidos de reserva.',
                'Chamadas de vídeo: o tempo, o tópico e quando ambos os lados estavam na sala. Imagem e som viagem criptografada do navegador para o navegador ou através do nosso servidor e não são gravados. Se um criador conecta um calendário, nós só armazenamos quando eles estão ocupados.',
                'Sessões de grupo: a hora, o seu local e quando esteve na sala. Todos no grupo vêem o seu nome e o que quer que partilhe através da sua câmara e microfone. As imagens e os sons viajam encriptados do navegador para o navegador ou através do nosso servidor e não são gravados.',
                'Downloads: quando você baixar um arquivo protegido, ele carrega seu nome e um código. O criador pode usá-lo para ver quem o baixou.',
                'Fontes de podcast: quando seu link pessoal foi usado pela última vez e, por um dia, de quantas conexões.',
                'Registros técnicos: nossos servidores registram solicitações com o endereço IP para detectar erros e ataques.',
                'Os membros autorizados da equipa podem ler mensagens e anexos e responder em nome da página. As perguntas pagas são visíveis no respetivo fórum. Uma videochamada direta pode revelar o endereço IP aos outros participantes.',
                'Guardamos o progresso nos cursos e os resultados dos questionários. Contamos visitas e cliques diários e podemos associar campanhas e recomendações às encomendas. Compras, subscrição e atividade podem gerar mensagens ou benefícios personalizados. Configure as [notificações](/konto/benachrichtigungen).',
                'Recebemos contactos de quem envia presentes ou convites e de criadores que importam membros do Patreon. Para Instagram, Facebook, TikTok e X usamos um token temporário e conservamos o endereço sugerido durante dez minutos. Só publicamos a ligação guardada.',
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
                'Os criadores veem interações e compras. As listas apresentam o e-mail dos membros e dos seguidores que aceitaram receber mensagens. Para executar encomendas, o criador recebe contactos, morada, personalização, acompanhamento e devoluções. A transportadora recebe os dados necessários à entrega.',
                'Visualizadores de uma transmissão ao vivo: se um criador transmitir, ele poderá mostrar o seu nome de exibição e a quantidade quando você der a gorjeta, juntar- se ou comprar, incluindo numa tabela de classificação. A sua mensagem com uma gorjeta poderá aparecer e ser lida em voz alta. Uma pessoa que aprove as mensagens para o criador poderá vê- la primeiro.',
                'A [Stripe](https://stripe.com/privacy) trata dos pagamentos, transferências, prevenção de fraude e verificação de identidade dos criadores e representantes legais.',
                'O [Resend](https://resend.com/legal/privacy-policy) recebe endereço, assunto e conteúdo para enviar e-mails e comunica falhas de entrega e reclamações.',
                'Google, Apple, Mozilla ou Microsoft, se você ligar as notificações. A empresa por trás do seu navegador as entrega. Nós criptografamos o conteúdo para que apenas o seu dispositivo possa lê-lo.',
                'A pedido do criador, o nosso servidor transcreve o áudio do vídeo. Para selecionar excertos, a [OpenAI](https://developers.openai.com/api/docs/guides/your-data) recebe o texto com referências temporais, incluindo eventuais dados pessoais mencionados, sem áudio nem vídeo.',
                'Se ativares a Astra, a OpenAI recebe o teu pedido, até oito trocas anteriores e conteúdos relevantes da tua página. O navegador pode recorrer aos seus serviços de voz. A Ovateo guarda os últimos 100 pedidos com as respostas e os estados em texto, sem gravações de áudio. Podes apagar o histórico nas definições da Astra.',
                'A [netcup GmbH](https://www.netcup.com/de/kontakt/datenschutzerklaerung) aloja os servidores, ficheiros, bases de dados e cópias de segurança na Alemanha.',
                'A partir da ativação, a [Cloudflare](https://www.cloudflare.com/privacypolicy/) trata na sua rede endereços IP, pedidos, dados do navegador e registos de segurança para distribuir conteúdos e prevenir ataques. Pode utilizar cookies de segurança.',
                'Apple ou Google, se você entrar com eles. A próxima seção explica o que acontece então.',
                'Reprodutores de terceiros: se uma página de ligação contém vídeo ou música de YouTube, Vimeo, Spotify, Apple, SoundCloud, TikTok ou Twitch, ou uma página do criador mostra uma transmissão ao vivo de Twitch, YouTube ou Kick, esse fornecedor recebe o seu endereço IP e pode definir os seus próprios cookies. O jogador só carrega quando o toca.',
                'Autoridades, onde a lei o exige.',
              ],
            },
            'Nós não vendemos dados e não mostramos anúncios.',
            `Além da Suíça e da Alemanha, os destinos incluem a Irlanda, os EUA e, para o Shield, o Canadá. Sem proteção adequada, são necessárias garantias como cláusulas-tipo adaptadas à Suíça ou uma exceção legal. O Swiss-U.S. Data Privacy Framework aplica-se apenas aos destinatários certificados no âmbito da certificação. Informações em ${contact}.`,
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
            'Utilizamos os dados de acesso da Apple e da Google para gerir a conta e as comunicações associadas. Não os vendemos nem utilizamos para publicidade ou treino de modelos de IA. Ao e-mail aplicam-se as regras de comunicação acima descritas.',
            'Ovateoa utilização das informações recebidas de Google APIs aderem ao [Google API Serviços Política de Dados do Utilizador](https://developers.google.com/terms/api-services-user-data-policy), incluindo os requisitos de uso limitado.',
            {
              list: [
                'Se você excluir sua conta Ovateo, nós apagamos o identificador e o token e revogamos o acesso na Apple.',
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
            `A deteção de software malicioso ocorre no nosso servidor. Após a ativação, o [Shield do Project Arachnid](https://projectarachnid.com/en/) recebe imagens e vídeos no Canadá para detetar material conhecido de abuso sexual de menores. Excluem-se os anexos de mensagens privadas. Em caso de bloqueio automático, pode apresentar observações e solicitar revisão humana em ${contact}.`,
            'Os nossos moderadores olham para o conteúdo reportado e amostras aleatórias. Eles só lêem mensagens privadas se alguém na conversa as relatar.',
          ],
        },
        {
          title: 'Cookies e armazenamento do navegador',
          body: [
            {
              table: [
                ['Nome', 'Para quê?'],
                [
                  'session, csrf',
                  'Autenticação e segurança dos pedidos até 400 dias. A sessão expira após 30 dias de inatividade.',
                ],
                ['locale', 'Lembra-se da sua língua durante um ano'],
                ['sidebar', 'Lembra-se de como montou a barra lateral por um ano.'],
                ['oauth_state, channel_state, discord_state, profile_state', '10 min'],
                ['visitor', 'Guarda a escolha relativa à medição durante 24 horas.'],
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
            'Pode recusar cookies e apagar os dados do site, incluindo o carrinho, no navegador. Algumas funcionalidades podem ficar indisponíveis. Desative a medição opcional em [Privacidade](/konto/datenschutz).',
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
                'A conta é eliminada após pelo menos 14 dias. Subscrições, pagamentos ou litígios pendentes podem atrasar a eliminação. Podem subsistir documentos obrigatórios e acessos adquiridos. As cópias de segurança são substituídas periodicamente.',
              ],
            },
          ],
        },
        {
          title: 'Os seus direitos',
          body: [
            'Você pode ver, corrigir, levar consigo e apagar os seus dados. Você pode iniciar uma exportação ou remover você mesmo sob [Conta, Privacidade](/konto/datenschutz). Você também pode se opor ao processamento ou tê-lo restrito.',
            `Para exercer os seus direitos ou retirar o consentimento, escreva para ${contact}. O acesso é geralmente gratuito e concedido em 30 dias.`,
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
            'Obtenha autorização antes de gravar chamadas. Identifique conteúdos sintéticos realistas suscetíveis de induzir em erro. São proibidas a usurpação de identidade, o aliciamento de menores, ameaças, divulgação de dados privados e phishing.',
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
            'Os criadores menores de 18 anos precisam da autorização do representante legal. Não podem cobrar por mensagens, anexos, pedidos personalizados, rondas de perguntas, videochamadas ou sessões de grupo.',
          ],
        },
        {
          title: 'Como é que verificamos?',
          body: [
            {
              list: [
                'Stripe verifica a identidade de cada criador antes que ofertas pagas se tornem visíveis.',
                'Fazemos verificações por amostragem. Pode pedir revisão humana de bloqueios automáticos.',
                'Nós olhamos para a página antes do primeiro pagamento.',
              ],
            },
          ],
        },
        {
          title: 'Conteúdo dos relatórios',
          body: [
            'Pode denunciar conteúdos públicos sem conta indicando o e-mail e mensagens privadas na conversa. Procuramos analisar casos de proteção de menores e conteúdo ilegal em 24 horas, direitos de autor, assédio, fraude e conteúdos sexuais em 72 horas e os restantes em 7 dias.',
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
            `A pessoa afetada recebe as razões por e-mail e pode apelar dentro de 14 dias: ${contact}. Um humano revê todos os apelos. No caso de crimes, podemos deixar de fora as razões.`,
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
            `Ovateo é executado por ${operator}. Ao criar uma conta ou fazer sua primeira compra, você firma um contrato conosco.`,
            `O vendedor das encomendas pagas na Ovateo é ${operator}. Os criadores fornecem conteúdos, bens ou serviços. Contacte-nos em caso de problemas de entrega, acesso ou defeitos.`,
          ],
        },
        {
          title: '2. Sua conta',
          body: [
            'Você deve ter pelo menos 16 anos de idade e dar informações corretas. Proteja o acesso à sua caixa de entrada de e-mail, porque você usá-lo para entrar. Não compartilhe sua conta.',
            'Se você comprar como convidado, criamos uma conta para o seu endereço de e-mail para que você possa encontrar suas compras novamente.',
            'Os criadores menores de 18 anos precisam da autorização do representante legal. Não podem cobrar por mensagens, anexos, pedidos personalizados, rondas de perguntas, videochamadas ou sessões de grupo.',
          ],
        },
        {
          title: '3. Compras',
          body: [
            'Verifique e corrija a encomenda antes da confirmação vinculativa. Aceitamos a encomenda ao confirmar o pagamento ou conceder o acesso e enviamos uma confirmação eletrónica.',
            'O preço mostrado é o preço final. Dependendo de seu cartão, seu banco pode cobrar suas próprias taxas. Os pagamentos são processados por Stripe.',
            'O conteúdo comprado é para seu uso pessoal. Você não pode passá-lo, revendê-lo ou mostrá-lo publicamente, a menos que o criador o permita.',
            'Se um criador arquiva um post ou produto, você mantém seu acesso. Se tivermos que bloquear algo que você comprou por razões legais, você pode pedir um reembolso.',
            'Para bens e trabalhos por encomenda aplicam-se a variante, o prazo e as condições de entrega ou recolha escolhidos. Podem acrescer encargos de importação. Em [Encomendas](/bestellungen) pode acompanhar envios, pedir devoluções e cancelar pacotes mensais. Estes incluem portes e dependem de subscrição paga ativa e de stock.',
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
                'Se não cancelar antes do fim do período experimental, a subscrição passa a ser paga pelo preço indicado. Presentes, alugueres e passes temporários não se renovam automaticamente.',
              ],
            },
          ],
        },
        {
          title: '5. Direito de retirada',
          body: [
            'O direito suíço não prevê em regra um direito geral de livre resolução nas compras online. Mantêm-se os direitos por defeitos e cancelamentos acordados. Quando se aplica a legislação da UE, o prazo é geralmente de 14 dias a partir da receção do bem ou da celebração do contrato de serviços ou conteúdo digital.',
            'Bens personalizados podem estar excluídos. Para conteúdos digitais pagos, a perda antecipada exige o início do fornecimento com consentimento expresso, reconhecimento da perda e confirmação exigida. Os serviços exigem em regra execução integral com esse consentimento e reconhecimento.',
            `Envie uma declaração inequívoca para ${contact} ou por correio. Se aplicável, devolva os bens em 14 dias. Reembolsamos em regra em 14 dias pelo meio original, sob reserva da receção dos bens ou da prova de envio.`,
          ],
        },
        {
          title: '6. Reembolsos',
          body: [
            `Se algo não funcionar ou algo que foi anunciado estiver faltando, entre em contato com o criador ou ${contact}. O criador ou podemos reembolsar uma compra na íntegra ou em parte. Após um reembolso completo, seu acesso termina.`,
          ],
        },
        {
          title: '7. Mensagens pagas e gorjetas',
          body: [
            'Para uma mensagem paga, você vê antes de comprar por quando o criador tem que responder. Se eles não responderem a tempo, você automaticamente obter o montante completo de volta.',
            'Dicas são voluntárias e você não recebe nada em troca. Eles não são doações para fins fiscais.',
            'Reembolsamos perguntas pagas sem resposta três dias após o fecho e pedidos retirados antes da aceitação, recusados ou não entregues a tempo.',
            'Pode cancelar gratuitamente dentro do prazo indicado. Reembolsamos se o criador cancelar ou não comparecer até metade da sessão. A sua ausência por si só não dá direito a reembolso.',
          ],
        },
        {
          title: '8. Também para criadores: sua página',
          body: [
            'As ofertas pagas exigem uma conta de recebimento ativa e verificação de identidade. Aplica-se o [contrato de contas associadas da Stripe](https://stripe.com/legal/connect-account).',
            'Seu conteúdo continua sendo seu. Você nos permite armazenar, converter, exibir e vendê-lo em seu nome enquanto estiver em Ovateo ou os compradores têm acesso a ele.',
            'Se você ligar um canal, as regras da plataforma ainda se aplicam lá, para YouTube o [YouTube Termos de serviço](https://www.youtube.com/t/terms). Você decide o que o seu canal responde ao comando de chat.',
            'Você confirma que detém todos os direitos necessários e segue o [política de conteúdo](/inhaltsrichtlinie). Se terceiros fizerem reclamações contra nós por causa do seu conteúdo, você é responsável por eles se a infração foi sua culpa.',
          ],
        },
        {
          title: '9. Comissões e pagamentos aos criadores',
          body: [
            {
              table: [
                ['O quê?', 'Taxa'],
                ['Vendas no plano Standard', '5%'],
                ['Vendas no plano Pro, CHF 39 por mês', '2%'],
                ['Vendas no plano Premium, CHF 99 por mês', '1%'],
                ['Vendas no plano de negócios, CHF 149 por mês', '0%'],
                ['Gorjetas', '0%'],
                ['Comissões de pagamento da Stripe', 'Custo efetivo sem acréscimo'],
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
            'As comissões excluem impostos e portes líquidos. Gira o plano no [estúdio](/studio/tarif). Aplicam-se as participações acordadas na data do pagamento. Os criadores devem ter os direitos necessários, cumprir encomendas e proteger os dados dos clientes.',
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
            'Aplica-se o direito material suíço quando a escolha da lei for admissível. Mantêm-se as proteções imperativas dos consumidores. Aplicam-se os foros legais, incluindo os obrigatórios em matéria de consumo.',
          ],
        },
      ],
    },
  },
  contents: 'Índice',
}));
