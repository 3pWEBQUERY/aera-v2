import { legalTexts } from './types';

export const legalEs = legalTexts(({ operator, imprint, contact }) => ({
  updated: 'Actualizado el',
  others: 'Más textos jurídicos',
  names: {
    impressum: 'Aviso legal',
    datenschutz: 'Privacidad',
    inhaltsrichtlinie: 'Política de contenido',
    nutzungsbedingungen: 'Términos de uso',
  },
  pages: {
    impressum: {
      title: 'Aviso legal',
      lead: 'Datos de quien gestiona Ovateo y vende los productos y servicios que se pagan en la plataforma.',
      sections: [
        {
          title: 'Prestador y parte contratante',
          body: imprint,
        },
        {
          title: 'Contacto',
          body: [`Correo electrónico: ${contact}`],
        },
        {
          title: 'Contenido de los creadores',
          body: [
            'Los creadores responden de sus publicaciones. Puede [denunciar](/melden) infracciones de sus derechos o de nuestra [política de contenidos](/inhaltsrichtlinie) sin una cuenta.',
          ],
        },
        {
          title: 'Imágenes y películas en la página de inicio',
          body: [
            'La página de inicio incluye imágenes y vídeos generados con inteligencia artificial y perfiles ficticios. No se garantizan ingresos ni audiencia.',
          ],
        },
      ],
    },
    datenschutz: {
      title: 'Política de privacidad',
      lead: 'Qué datos procesamos, por qué, quién lo recibe y qué usted puede decidir.',
      sections: [
        {
          title: '¿Quién es responsable?',
          body: [
            `El responsable del tratamiento es ${operator}. Para cuestiones de protección de datos, escriba a ${contact}.`,
            'Se aplica la Ley Federal Suiza de Protección de Datos. También respetamos el Reglamento General de Protección de Datos de la UE (RGPD) cuando el tratamiento entra en su ámbito de aplicación.',
          ],
        },
        {
          title: 'Que datos procesamos',
          body: [
            {
              list: [
                'La cuenta incluye correo, nombre visible, imagen, idioma, preferencias de visualización, claves de acceso y segundo factor. Ovateo no almacena contraseñas de acceso.',
                'Sesiones: dirección IP, navegador y tiempo de último uso, para que pueda detectar los registros que no son suyos.',
                'Creadores: fecha de nacimiento, nombre y contenido de la página, y para personas menores de 18 años el nombre y dirección de correo electrónico de su tutor legal.',
                'Compras: lo que usted compró, cantidad, moneda, recibos, y la marca y los últimos cuatro dígitos de la tarjeta. Nunca vemos el número completo de la tarjeta.',
                'Usar con una cuenta: a quién sigues, comentarios, reacciones, respuestas de encuestas, mensajes, hasta dónde has visto o escuchado y, mientras eres miembro, en qué días has visitado la página del creador. El creador sólo aprende que visitas menos que antes. Eliminamos estos días después de 90 días.',
                'Canales que los creadores vinculan en Twitch, YouTube y Kick: ver la sección “Canales enlazados” a continuación.',
                'Almacenamos los archivos que se suben. Las imágenes preparadas para su visualización no incluyen los metadatos de la cámara ni la ubicación. Los creadores pueden guardar notas internas sobre los miembros.',
                'Informes, solicitudes de formulario de contacto y solicitudes de reserva.',
                'Llamadas de vídeo: el tiempo, el tema y cuando ambos lados estaban en la habitación. Imágenes y sonido viaje cifrado de navegador a navegador o a través de nuestro servidor y no se registran. Si un creador conecta un calendario, sólo almacenamos cuando están ocupados.',
                'Sesiones de grupo: el tiempo, tu lugar y cuando estabas en la habitación. Todo el grupo ve tu nombre y lo que compartas a través de tu cámara y micrófono. Viajes de imagen y sonido encriptados de navegador a navegador o a través de nuestro servidor y no se registran.',
                'Descargas: cuando descargas un archivo protegido, lleva tu nombre y un código. El creador puede utilizarlo para ver quién lo ha descargado.',
                'Alimentación de podcast: cuando su enlace personal fue usado por última vez y, por un día, de cuántas conexiones.',
                'Registros técnicos: nuestros servidores registran solicitudes con la dirección IP para detectar errores y ataques.',
                'Las personas autorizadas del equipo pueden leer mensajes y adjuntos y contestar en nombre de la página. Las preguntas de pago son visibles en el foro correspondiente. Las conexiones directas de vídeo pueden revelar la IP a otros participantes.',
                'Guardamos el progreso y los resultados de los cursos. Contamos visitas y clics diarios y podemos asociar campañas y recomendaciones a pedidos. Las compras, la suscripción y la actividad pueden activar mensajes o ventajas personalizadas. Gestione sus [notificaciones](/konto/benachrichtigungen).',
                'Recibimos datos de contacto de quienes envían regalos o invitaciones e importan miembros de Patreon. Para importar perfiles de Instagram, Facebook, TikTok o X utilizamos un token temporal y conservamos el enlace propuesto diez minutos. Solo se publica al guardarlo.',
              ],
            },
          ],
        },
        {
          title: '¿Por qué, y sobre qué base legal',
          body: [
            {
              table: [
                ['Propósito', 'Fundamento'],
                ['Cuenta, compras, membresías, mensajes, pagos', 'Contrato con usted'],
                ['Recibos, contabilidad, impuestos', 'Obligación jurídica'],
                [
                  'Protección contra fraude, malware y contenido prohibido',
                  'Nuestro interés legítimo y nuestras obligaciones legales',
                ],
                ['Correos electrónicos sobre los nuevos posts de un creador', 'Su consentimiento al seguir'],
                [
                  'Correos electrónicos cuando un creador va en vivo',
                  'Su consentimiento cuando sigue, o su membresía; puede darse de baja en cualquier momento',
                ],
                ['Canales conectados', 'Contrato con el creador'],
                ['Notificaciones en sus dispositivos', 'Su consentimiento cuando usted los enciende'],
                ['Medición de cómo se utiliza la configuración', 'Su consentimiento voluntario'],
                ['Contando opiniones sin datos personales', 'Nuestro legítimo interés'],
              ],
            },
            'Puede retirar el consentimiento en cualquier momento en su [cuenta](/konto/datenschutz) o con el enlace en el correo electrónico.',
          ],
        },
        {
          title: '¿Quién recibe sus datos?',
          body: [
            {
              list: [
                'Los creadores ven las interacciones y compras. Las listas muestran el correo de los miembros y seguidores que aceptaron los envíos. Para tramitar pedidos, el creador recibe los datos de contacto, dirección, personalización, seguimiento y devoluciones. El transportista recibe los datos necesarios para la entrega.',
                'Los espectadores de un flujo en vivo: si un creador se transmite, pueden mostrar su nombre de pantalla y la cantidad cuando usted propina, se une o compra, incluso en una tabla de clasificación. Su mensaje con una punta puede aparecer y ser leído en voz alta. Una persona que aprueba los mensajes para el creador puede verlo primero.',
                '[Stripe](https://stripe.com/privacy) gestiona pagos, transferencias, prevención del fraude y verificación de identidad de creadores y representantes legales.',
                '[Resend](https://resend.com/legal/privacy-policy) recibe la dirección, el asunto y el mensaje para enviar correos y comunica devoluciones y quejas.',
                'Google, Apple, Mozilla o Microsoft, si se activan las notificaciones. La empresa detrás de su navegador las entrega. Encriptamos el contenido para que sólo su dispositivo pueda leerlo.',
                'Si el creador solicita fragmentos destacados, nuestro servidor transcribe el audio. [OpenAI](https://developers.openai.com/api/docs/guides/your-data) recibe el texto con marcas de tiempo, incluidos posibles datos personales mencionados, sin audio ni vídeo.',
                'Si activas Astra, OpenAI recibe tu solicitud, hasta ocho intercambios anteriores y contenido relevante de tu página. Tu navegador puede usar sus propios servicios de voz. Ovateo guarda las últimas 100 solicitudes con sus respuestas y estados en texto, sin grabaciones de audio. Puedes borrar el historial en los ajustes de Astra.',
                '[netcup GmbH](https://www.netcup.com/de/kontakt/datenschutzerklaerung) aloja nuestros servidores, archivos, bases de datos y copias de seguridad en Alemania.',
                'Desde su activación, [Cloudflare](https://www.cloudflare.com/privacypolicy/) procesa en su red direcciones IP, solicitudes, datos del navegador y registros de seguridad para distribuir contenidos y evitar ataques. Puede utilizar cookies de seguridad.',
                'Apple o Google, si firmas con ellos. La siguiente sección explica lo que sucede entonces.',
                'Jugadores de terceros: si una página de enlace contiene vídeo o música de YouTube, Vimeo, Spotify, Apple, SoundCloud, TikTok o Twitch, o una página del creador muestra un flujo en vivo de Twitch, YouTube o Kick, que el proveedor recibe su dirección IP y puede establecer sus propias cookies. El jugador sólo carga cuando la toca.',
                'Autoridades, donde la ley lo requiera.',
              ],
            },
            'No vendemos datos y no mostramos anuncios.',
            `Además de Suiza y Alemania, los destinos incluyen Irlanda, Estados Unidos y, para Shield, Canadá. Sin protección adecuada se precisan garantías como cláusulas tipo adaptadas a Suiza o una excepción legal. El Swiss-U.S. Data Privacy Framework solo cubre a destinatarios certificados dentro de su ámbito. Solicite detalles a ${contact}.`,
          ],
        },
        {
          title: 'Iniciar sesión con Apple o Google',
          body: [
            'Ambos son opcionales. También puede iniciar sesión con un enlace por correo electrónico o un passkey.',
            'Si usted elige Apple o Google, su página abre. El proveedor aprende que está firmando en Ovateo y ve detalles técnicos como su dirección IP. [Política de privacidad de Apple](https://www.apple.com/legal/privacy/) y [Política de privacidad de Google](https://policies.google.com/privacy) se aplican a esto.',
            {
              list: [
                'Desde Google recibimos el identificador de su cuenta Google, su dirección de correo electrónico, ya sea verificada y, para una cuenta de empresa, su dominio.',
                'Desde Apple recibimos el identificador de tu cuenta de Apple para Ovateo, tu dirección de correo electrónico, ya sea verificada, y un token que nos permite terminar la conexión más adelante. Si escondes tu dirección, solo recibimos la dirección de reenvío de Apple.',
                'No solicitamos su nombre, imagen, contactos, calendario o archivos. Nunca vemos su contraseña.',
              ],
            },
            'Utilizamos estos detalles solo para crear tu cuenta, reconocerte y enviarte correos electrónicos del Ovateo. La base es nuestro contrato contigo. Almacenamos el identificador y el tiempo de la conexión, para una nueva cuenta también la dirección de correo electrónico, y para Apple el token, cifrado. No almacenamos ninguna ficha del Google.',
            'Si el proveedor no ejecuta su buzón de correo en sí mismo, le enviaremos un enlace de inicio de sesión para estar seguro y no conecte nada.',
            'Usamos los datos de acceso de Apple y Google para gestionar la cuenta y las comunicaciones asociadas. No los vendemos ni utilizamos para publicidad o entrenamiento de modelos de IA. Para el correo se aplican las reglas de comunicación anteriores.',
            'El uso de Ovateo de la información recibida de Google APIs se ajusta a los [Google API Servicios Política de datos de usuario](https://developers.google.com/terms/api-services-user-data-policy), incluyendo los requisitos de Uso Limitado.',
            {
              list: [
                'Si eliminas tu cuenta Ovateo, eliminamos el identificador y el token y revocamos el acceso en Apple.',
                'Puede terminar la conexión en cualquier momento, en [Google bajo “Connecciones”](https://myaccount.google.com/connections) o [en la configuración de su cuenta de Apple](https://support.apple.com/102571).',
                'Si lo terminas en Apple, te firmamos por todas partes y eliminamos la conexión. Queda tu cuenta Ovateo. Con una dirección oculta, nuestros correos electrónicos ya no te llegan. Así que si ya no quieres usar Ovateo, borra [su cuenta](/konto/datenschutz) primero.',
              ],
            },
          ],
        },
        {
          title: 'Canales conectados en Twitch, YouTube y Kick',
          body: [
            'Los creadores pueden optar por vincular sus canales. Ellos dan permiso directamente en la plataforma.',
            {
              list: [
                'Almacenamos el identificador, el nombre y la dirección del canal, los permisos concedidos y la ficha de acceso de la plataforma, cifrado.',
                'Los tres nos dicen si el canal está en vivo, y el título y el comienzo de la corriente. Mostramos esto en la página del creador.',
                'Twitch y Kick nos envían nuevos seguidores, suscripciones y Bits o Kicks enviados, con el nombre de la persona en la plataforma. El creador puede mostrarlos como una alerta en el flujo. Eliminamos estos eventos después de 14 días y las alertas después de 30 días.',
                'Si el creador gira en el comando chat, recibimos los mensajes de chat y comprobar si uno de ellos es el comando. No almacenamos mensajes o nombres al hacerlo.',
              ],
            },
            'Para YouTube, Ovateo utiliza los YouTube API Servicios y sólo lee qué canal pertenece a la cuenta y si es en vivo. [Política de privacidad de Google](https://policies.google.com/privacy) aplica. Para estos datos también seguimos los [Google API Servicios Política de datos de usuario](https://developers.google.com/terms/api-services-user-data-policy), incluyendo los requisitos de Uso Limitado. No lo vendemos, no lo use para la publicidad y no entrenemos inteligencia artificial con ella.',
            'Si el creador desvincula el canal en el estudio o elimina su cuenta, eliminamos inmediatamente el acceso y los detalles del canal. También pueden retirar el acceso en la plataforma, en Google bajo [“Connecciones”](https://myaccount.google.com/connections).',
          ],
        },
        {
          title: 'Discord servidores',
          body: [
            'Los creadores pueden conectar su servidor Discord. Como miembro, unirse es voluntario, y usted accede a Discord para hacerlo.',
            {
              list: [
                'Desde el creador almacenamos el identificador y nombre del servidor y los roles que asignan a sus niveles.',
                'De usted almacenamos el identificador y el nombre de su cuenta Discord y qué servidores se unieron a través de Ovateo. Devolvemos el acceso Discord nos da para unirse justo después.',
                'Discord aprende que usted se une al servidor y qué papel tiene allí. Dependiendo de su configuración, la gente en el servidor puede ver su papel y por lo tanto su nivel.',
              ],
            },
            'Si desconectas Discord bajo “Memberships” o eliminas tu cuenta, eliminamos tus roles y eliminamos estos detalles. Discord también procesa datos en los EE.UU. y [Política de privacidad de Discord](https://discord.com/privacy) se aplica.',
          ],
        },
        {
          title: 'Comprobando las cargas',
          body: [
            `Analizamos archivos en nuestro servidor para detectar software malicioso. Una vez activado, [Shield de Project Arachnid](https://projectarachnid.com/en/) recibe en Canadá imágenes y vídeos para detectar material conocido de abuso sexual infantil. Se excluyen los adjuntos de mensajes privados. Ante un bloqueo automático puede presentar alegaciones y solicitar una revisión humana a ${contact}.`,
            'Nuestros moderadores miran el contenido reportado y las muestras aleatorias. Sólo leen mensajes privados si alguien en la conversación los informa.',
          ],
        },
        {
          title: 'Cookies y almacenamiento del navegador',
          body: [
            {
              table: [
                ['Nombre', '¿Para qué?'],
                [
                  'session, csrf',
                  'Acceso y seguridad de las solicitudes hasta 400 días. La sesión caduca tras 30 días de inactividad.',
                ],
                ['locale', 'Recuerda tu idioma por un año'],
                ['sidebar', 'Recuerda cómo configurar la barra lateral durante un año'],
                ['oauth_state, channel_state, discord_state, profile_state', '10 min'],
                ['visitor', 'Guarda la elección de medición durante 24 horas.'],
                [
                  'Aplicación web',
                  'Una página para cuando estés fuera de línea, los mensajes en tu lista de lectura, y si este dispositivo recibe notificaciones',
                ],
                [
                  'Almacenamiento del navegador',
                  'Recuerda los borradores y dónde quieres ir después de firmar',
                ],
              ],
            },
            'Durante un pago, Stripe establece sus propias cookies para detectar fraude. No hay cookies publicitarias.',
            'Puede rechazar cookies y borrar los datos del sitio, incluido el carrito, en el navegador. Algunas funciones pueden quedar inhabilitadas. Desactive la medición opcional en [Privacidad](/konto/datenschutz).',
          ],
        },
        {
          title: '¿Cuánto tiempo guardamos datos?',
          body: [
            {
              list: [
                'Datos de cuenta hasta que elimine su cuenta.',
                'Sesiones cerradas durante 30 días, enlaces de registro por un día después de que caducan.',
                'Recibos y registros contables durante diez años, como exige la legislación suiza.',
                'Solicitudes de formulario de contacto por un año.',
                'Exportaciones de datos durante siete días.',
                'Copias Watermarked por un día. El registro de quién ha descargado el archivo hasta que elimine su cuenta o el archivo se elimina.',
                'Eventos de canales conectados durante 14 días, alertas creadas desde ellos durante 30 días.',
                'La cuenta se elimina pasados al menos 14 días. Las suscripciones, liquidaciones o disputas pendientes pueden retrasarlo. Pueden conservarse documentos obligatorios y accesos adquiridos. Las copias de seguridad se sustituyen periódicamente.',
              ],
            },
          ],
        },
        {
          title: 'Sus derechos',
          body: [
            'Usted puede ver, corregir, tomar con usted y eliminar sus datos. Usted puede comenzar una exportación o eliminación usted mismo debajo de [Cuenta, Privacidad](/konto/datenschutz). También puede oponerse al procesamiento o tener restringido.',
            `Para ejercer sus derechos o retirar el consentimiento, escriba a ${contact}. El acceso suele ser gratuito y se facilita en 30 días.`,
            'Usted puede presentar una queja con el [Federal Data Protection and Information Commissioner](https://www.edoeb.admin.ch), o en la UE con la autoridad supervisora donde vive.',
          ],
        },
        {
          title: 'Edad mínima',
          body: [
            'Ovateo es para personas mayores de 16 años. Si aprendemos que una cuenta pertenece a una persona más joven, la eliminamos.',
          ],
        },
      ],
    },
    inhaltsrichtlinie: {
      title: 'Política de contenido',
      lead: 'Se aplica a todo en Ovateo: publicaciones, archivos, mensajes, comentarios, perfiles y ofertas. También se aplica al contenido hecho con inteligencia artificial.',
      sections: [
        {
          title: 'Lo que se permite',
          body: [
            'Usted puede publicar y vender su propio contenido si usted tiene todos los derechos necesarios. Describe cada oferta para que los fans sepan lo que obtendrán antes de comprar. Label pagó publicidad.',
            'Obtenga permiso antes de grabar llamadas. Identifique las representaciones sintéticas realistas que puedan inducir a error. Se prohíben la suplantación, el acoso sexual a menores, las amenazas, la difusión de datos privados y el phishing.',
          ],
        },
        {
          title: 'Lo que está prohibido',
          body: [
            {
              list: [
                'Pornografía, contenido sexualmente explícito, servicios sexuales y nudidad',
                'Cualquier representación sexualizada de personas menores de 18 años',
                'Registros de personas sin su consentimiento',
                'Contenido, música, software o claves de licencia sin los derechos necesarios',
                'Pide violencia, odio, acoso e instrucciones por delitos',
                'Juego, rifas y competiciones con una cuota de entrada y un premio',
                'Promesas de inversión, esquemas piramidales y ofertas “hacer rico rápido”',
                'Reclamaciones de curación médica y venta de medicamentos, drogas, tabaco o armas',
                'Venta de activos criptográficos o moneda del juego',
                'Servicios de citas y escolta',
                'Recaudación de fondos y pagos no relacionados con su contenido',
                'Ofertas engañosas y críticas falsas',
                'Malware',
              ],
            },
            '[Stripe lista de empresas prohibidas y restringidas](https://stripe.com/legal/restricted-businesses) también se aplica.',
          ],
        },
        {
          title: 'Edad',
          body: [
            'Los creadores menores de 18 años necesitan autorización de su representante legal. No pueden cobrar por mensajes, adjuntos, peticiones personalizadas, rondas de preguntas, videollamadas ni sesiones de grupo.',
          ],
        },
        {
          title: '¿Cómo lo verificamos?',
          body: [
            {
              list: [
                'Stripe verifica la identidad de cada creador antes de que las ofertas pagadas sean visibles.',
                'Hacemos controles por muestreo. Puede solicitar una revisión humana de los bloqueos automáticos.',
                'Miramos la página antes del primer pago.',
              ],
            },
          ],
        },
        {
          title: 'Contenido de presentación',
          body: [
            'Puede denunciar contenido público sin cuenta indicando su correo y mensajes privados desde la conversación. Los plazos previstos son 24 horas para protección de menores y contenido ilegal, 72 horas para derechos de autor, acoso, fraude y contenido sexual y 7 días para los demás casos.',
            'Si algo infringe sus derechos de autor, elija “Copyright” en el [formulario de informe](/melden). Entonces pediremos los detalles que necesitamos.',
          ],
        },
        {
          title: 'Lo que sucede después de una violación',
          body: [
            {
              table: [
                ['Violación', 'Consecuencia'],
                ['Menor, primera vez', 'Bloqueamos el contenido.'],
                ['Repetidas', 'Suspendemos la cuenta temporalmente y suspendimos los pagos.'],
                [
                  'Serio, como el contenido sexual, el fraude o la violencia',
                  'Suspendemos la cuenta de inmediato y permanentemente.',
                ],
                [
                  'Representación sexual de menores',
                  'Suspendemos de inmediato y permanentemente e informamos a la autoridad responsable.',
                ],
              ],
            },
            `La persona afectada recibe las razones por correo electrónico y puede apelar dentro de 14 días: ${contact}. Un humano revisa cada apelación. En el caso de los delitos, podemos dejar fuera las razones.`,
          ],
        },
      ],
    },
    nutzungsbedingungen: {
      title: 'Términos de uso',
      lead: 'Lo que se aplica cuando usas Ovateo como fan o como creador.',
      sections: [
        {
          title: '1. Con quién está el contrato',
          body: [
            `Ovateo es operado por ${operator}. Al crear una cuenta o hacer su primera compra, usted entra en un contrato con nosotros.`,
            `El vendedor de los pedidos pagados en Ovateo es ${operator}. Los creadores suministran el contenido, bienes o servicios. Diríjase a nosotros en caso de problemas de entrega, acceso o defectos.`,
          ],
        },
        {
          title: '2. Su cuenta',
          body: [
            'Usted debe tener al menos 16 años y dar la información correcta. Proteger el acceso a su buzón de correo electrónico, porque lo utiliza para iniciar sesión. No comparta su cuenta.',
            'Si usted compra como invitado, creamos una cuenta para su dirección de correo electrónico para que pueda encontrar sus compras de nuevo.',
            'Los creadores menores de 18 años necesitan autorización de su representante legal. No pueden cobrar por mensajes, adjuntos, peticiones personalizadas, rondas de preguntas, videollamadas ni sesiones de grupo.',
          ],
        },
        {
          title: '3. Compra',
          body: [
            'Revise y corrija el pedido antes de confirmarlo. Su confirmación es vinculante. Aceptamos el pedido al confirmar el pago o habilitar el acceso y enviamos una confirmación electrónica.',
            'El precio mostrado es el precio final. Dependiendo de su tarjeta, su banco puede cobrar sus propios honorarios. Los pagos son procesados por Stripe.',
            'El contenido comprado es para su uso personal. Usted no puede pasar, revenderlo o mostrarlo públicamente a menos que el creador lo permita.',
            'Si un creador archiva un post o producto, usted mantiene su acceso. Si tenemos que bloquear algo que compró por razones legales, usted puede pedir un reembolso.',
            'En mercancías y encargos rigen la variante, el plazo y la entrega o recogida elegidos. Pueden aplicarse gastos de importación. En [Pedidos](/bestellungen) puede seguir envíos, solicitar devoluciones y cancelar paquetes mensuales. Estos incluyen el envío y requieren una suscripción de pago activa y existencias.',
          ],
        },
        {
          title: '4. Composición',
          body: [
            {
              list: [
                'Una mes o un año de mes y se renueva hasta que se cancele.',
                'Usted puede cancelar en cualquier momento menos de [Miembros](/mitgliedschaften). Usted mantiene el acceso hasta el final del período pagado.',
                'Puedes pausarla entre 1 y 3 meses. Durante ese tiempo no pagas ni tienes acceso.',
                'Si un pago falla, le avisaremos y probaremos de nuevo. Su acceso continúa durante 7 días y luego se suspende. Después de 21 días sin pago, la membresía termina.',
                'Si el creador cambia el precio de un nivel, usted mantiene su precio actual.',
                'Si no cancela antes de que termine la prueba, la suscripción pasa a ser de pago al precio indicado. Los regalos, alquileres y pases temporales no se renuevan automáticamente.',
              ],
            },
          ],
        },
        {
          title: '5. Derecho de retiro',
          body: [
            'En Suiza no existe por regla general un derecho de desistimiento para compras en línea. Se mantienen los derechos por defectos y las cancelaciones pactadas. Cuando se aplica la normativa de la UE, el plazo suele ser de 14 días desde la recepción del bien o la celebración del contrato de servicios o contenido digital.',
            'Los bienes personalizados pueden quedar excluidos. Para perder anticipadamente el derecho sobre contenido digital de pago deben iniciarse las prestaciones con consentimiento expreso, reconocimiento de la pérdida y la confirmación exigida. Los servicios requieren en general ejecución completa con dicho consentimiento y reconocimiento.',
            `Envíe una declaración inequívoca a ${contact} o por correo postal. Si procede, devuelva los bienes en 14 días. Por regla general reembolsamos en 14 días por el medio original, sujeto a la recepción de los bienes o del justificante de envío.`,
          ],
        },
        {
          title: '6. Reembolsos',
          body: [
            `Si algo no funciona o algo que se anunció falta, póngase en contacto con el creador o ${contact}. El creador o podemos devolver una compra en su totalidad o en parte. Después de un reembolso completo, su acceso termina.`,
          ],
        },
        {
          title: '7. Pagar mensajes y consejos',
          body: [
            'Para un mensaje pagado, usted ve antes de comprar por cuando el creador tiene que responder. Si no contestan a tiempo, usted obtiene automáticamente la cantidad completa de vuelta.',
            'Los consejos son voluntarios y no reciben nada a cambio. No son donaciones para fines fiscales.',
            'Reembolsamos las preguntas sin respuesta tres días después del cierre y las solicitudes retiradas antes de la aceptación, rechazadas o no entregadas a tiempo.',
            'Puede cancelar sin coste dentro del plazo indicado. Reembolsamos si el creador cancela o no se conecta antes de la mitad de la sesión. Su propia ausencia no basta para exigir un reembolso.',
          ],
        },
        {
          title: '8. También para los creadores: su página',
          body: [
            'Para ofrecer servicios de pago necesita una cuenta de cobro habilitada y verificar su identidad. Se aplica el [acuerdo de cuentas conectadas de Stripe](https://stripe.com/legal/connect-account).',
            'Su contenido sigue siendo suyo. Usted nos permite almacenar, convertir, mostrar y vender en su nombre durante tanto tiempo como sea en Ovateo o los compradores tienen acceso a él.',
            'Si vincula un canal, las reglas de la plataforma siguen vigentes allí, para YouTube el [YouTube Condiciones de servicio](https://www.youtube.com/t/terms). Usted decide lo que su canal responde al comando chat.',
            'Usted confirma que usted tiene todos los derechos necesarios y usted sigue el [Política de contenido](/inhaltsrichtlinie). Si terceros hacen reclamaciones contra nosotros debido a su contenido, usted es responsable de ellos si la infracción fue su culpa.',
          ],
        },
        {
          title: '9. Comisiones y pagos a creadores',
          body: [
            {
              table: [
                ['¿Qué?', 'Comisión'],
                ['Ventas en el Plan Estándar', '5%'],
                ['Ventas en el plan Pro, CHF 39 por mes', '2%'],
                ['Ventas en el plan Premium, CHF 99 por mes', '1%'],
                ['Ventas en el plan de negocios, CHF 149 por mes', '0%'],
                ['Propinas', '0%'],
                ['Comisiones de pago de Stripe', 'Coste real sin recargo'],
              ],
            },
            'Cargamos un plan pagado cada mes con antelación. Puedes cancelarlo en cualquier momento, efectivo al final del mes pagado. Una actualización se aplica de inmediato y cuesta la diferencia para el resto del mes; una rebaja se aplica desde el siguiente cargo.',
            {
              list: [
                'Su parte va a su cuenta Stripe y desde allí a su cuenta bancaria en el horario que usted elija.',
                'En los primeros 90 días después de su primer pago, transferimos con un retraso de 7 días. Miramos su página antes del primer pago.',
                'Para mensajes pagados, usted recibe su parte después de su respuesta.',
                'Para reembolsos y reembolsos, deducimos su parte de nuevo.',
                'Usted recibe una declaración cada mes. Cuida de sus propios impuestos y contribuciones sociales.',
              ],
            },
            'Usted puede archivar los mensajes y productos que han sido vendidos pero no eliminarlos, por lo que los compradores mantienen su acceso.',
            'Las comisiones excluyen impuestos y portes netos. Gestione su plan en el [estudio](/studio/tarif). Rigen las participaciones acordadas al pagar. Los creadores deben disponer de los derechos, atender los pedidos y proteger los datos de los clientes.',
          ],
        },
        {
          title: '10. Reglas y suspensiones',
          body: [
            'El [Política de contenido](/inhaltsrichtlinie) se aplica a todos. También está prohibido interrumpir la tecnología, evitar la protección del contenido o recopilar los datos de otras personas automáticamente.',
            'Si hay una violación, podemos bloquear el contenido y las cuentas y poner los pagos en espera hasta que se resuelva el caso. Usted recibe las razones y puede apelar.',
          ],
        },
        {
          title: '11. Disponibilidad y responsabilidad',
          body: [
            'Nos aseguramos de que Ovateo funcione de forma fiable pero no puede prometer una operación ininterrumpida.',
            'Nuestra responsabilidad es ilimitada para la intención, negligencia grave y lesiones personales. De lo contrario se limita a daños previsibles, en lo que la ley permite. Sus derechos legales en caso de defectos siguen sin afectarse.',
          ],
        },
        {
          title: '12. Cierre de su cuenta',
          body: [
            'Usted puede eliminar su cuenta en cualquier momento bajo [Cuenta, Privacidad](/konto/datenschutz). Cancelar membresía activa primero. Si usted tiene una página, deja de vender una vez que usted pide la eliminación, y sus membresías terminan después del tiempo ya pagado. Sus compradores guardan lo que compraron individualmente. Mantenemos los recibos por el tiempo que la ley requiere.',
            'Podemos terminar el contrato con 30 días de antelación, o inmediatamente en el caso de violaciones graves. Pagamos cualquier saldo que se le debe como creador una vez que los reembolsos abiertos y los reembolsos son resueltos.',
          ],
        },
        {
          title: '13. Cambios',
          body: [
            'Si hacemos cambios significativos en estos términos, le decimos por correo electrónico al menos 30 días de antelación. Si no está de acuerdo, puede cerrar su cuenta antes de entonces.',
          ],
        },
        {
          title: '14. Derecho y jurisdicción',
          body: [
            'Rige el derecho sustantivo suizo cuando la elección de ley sea admisible. Se mantienen las normas imperativas de protección al consumidor. Se aplican los fueros legales, incluidos los obligatorios en materia de consumo.',
          ],
        },
      ],
    },
  },
  contents: 'Índice',
}));
