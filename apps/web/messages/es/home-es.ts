export const homeEs = {
  home: {
    metaTitle: 'Ovateo – Membresías y tienda para creadores',
    metaDescription:
      'Vende membresías, publicaciones, descargas y productos físicos en tu página de creador. Tus fans pueden seguirte gratis y enviarte propinas.',
    example: 'Ejemplo',
    close: 'Cerrar',
    menuTitle: 'Menú',
    nav: {
      label: 'Navegación principal',
      home: 'Inicio de Ovateo',
      menu: 'Abrir menú',
      forCreators: 'Para creadores',
      membership: 'Membresía',
      forFans: 'Para fans',
      prices: 'Precios',
      studio: 'Studio',
      discover: 'Descubrir',
      signIn: 'Iniciar sesión',
      account: 'Mi espacio',
      page: 'Mi página',
      create: 'Abrir un estudio',
    },
    roadmap: {
      label: 'Hoja de ruta',
      metaTitle: 'Hoja de ruta de Ovateo – Apps y nuevas funciones',
      title: '¿Qué viene',
      accent: 'después?',
      intro:
        'Ovateo ya está en la web. Descubre qué apps estamos desarrollando y qué tenemos previsto para creadores y fans.',
      jump: 'Ver la hoja de ruta',
      heading: 'Nuestra hoja de ruta',
      filter: 'Filtrar por estado',
      all: 'Todo',
      building: 'En desarrollo',
      planned: 'En los planes',
      available: 'Disponible',
      note: 'Nuestros planes pueden cambiar. Anunciaremos las fechas de lanzamiento en cuanto estén confirmadas.',
      ios: {
        title: 'App para iOS',
        text: 'Guarda publicaciones en tu iPhone o iPad para leerlas sin conexión y recibe avisos cuando te lleguen mensajes.',
      },
      mac: {
        title: 'App para Mac',
        text: 'Diseña tu página en el Mac arrastrando y soltando elementos y retoma tus borradores en Studio.',
      },
      windows: {
        title: 'App para Windows',
        text: 'Escribe y publica desde tu PC. Pulsa Ctrl + K para acceder directamente a las herramientas de Studio.',
      },
      android: {
        title: 'App para Android',
        text: 'Tenemos prevista una app para Android. Mientras tanto, puedes añadir Ovateo a tu pantalla de inicio desde el navegador.',
      },
      live: {
        title: 'Emisiones en directo',
        text: 'Queremos que puedas emitir en directo desde tu página de Ovateo y abrir las puertas de tu estudio a tus fans.',
      },
      web: {
        title: 'App web',
        text: 'Descubre creadores, hazte miembro y lee sus publicaciones en el navegador. Puedes instalar la app web en dispositivos compatibles.',
      },
    },
    hero: {
      label: 'Para creadores independientes',
      pricing: 'Empieza sin cuotas mensuales',
      title1: 'Vive de',
      title2: 'tu trabajo.',
      title3: 'Con tu propio nombre.',
      lede: 'Vende membresías, publicaciones, descargas y productos físicos directamente a tus fans. En tu página, a tus precios.',
      start: 'Abrir un estudio',
      fans: 'Ovateo para fans',
      films: 'Cuatro perfiles de ejemplo',
      filmsHint: 'Escoja una película para ver un perfil',
      open: (name: string, place: string, example: string) => `${name}, ${place}, ${example}. Ver perfil`,
    },
    films: {
      pause: 'Pausar vídeos',
      play: 'Reproducir vídeos',
    },
    manifest: {
      title: '¿Qué es Ovateo?',
      text: 'Ovateo es una plataforma para creadores independientes. En tu página, tus fans pueden seguirte gratis, comprar obras sueltas o hacerse miembros.',
    },
    ways: {
      title: 'Cinco formas',
      titleSecond: 'de ganar dinero.',
      lede: 'No todos tus fans quieren suscribirse. Tú eliges cuánto cuesta cada publicación y quién puede verla.',
      items: {
        membership: {
          name: 'Membresía',
          text: 'Ofrece niveles con ventajas propias y pagos mensuales o anuales. Los miembros pueden pausar, cambiar o cancelar su plan.',
        },
        post: {
          name: 'Publicación individual',
          text: 'Una publicación, un precio. Para comprarla sin suscribirse, basta con un correo electrónico.',
        },
        tip: {
          name: 'Propina',
          text: 'Un agradecimiento con un mensaje que aparece en pantalla durante tus directos.',
        },
        message: {
          name: 'Mensaje de pago',
          text: 'Tus fans te escriben directamente. Si no respondes a tiempo, se les devuelve el dinero.',
        },
        product: {
          name: 'Producto digital',
          text: 'Samples, ajustes preestablecidos, plantillas o láminas para imprimir. Un solo pago y el archivo está listo para descargar.',
        },
      },
      note: 'Los precios son ejemplos. Tú fijas los tuyos. Más adelante podrás emitir en directo en Ovateo.',
    },
    glass: {
      title: 'Muestra que',
      titleSecond: 'hay más.',
      lede: 'Las publicaciones bloqueadas se ven borrosas. Tus fans ven un adelanto. El original se queda en el servidor hasta que tengan acceso.',
      before: 'Sin acceso',
      beforeText: 'Solo se ven el título, la vista previa y el precio. El contenido sigue oculto.',
      after: 'Con acceso',
      afterText:
        'Después de comprar o con la membresía adecuada, el contenido aparece sin recargar la página.',
      figure: (name: string) => `Publicación de ${name}, borrosa antes de obtener acceso y visible después.`,
      locked: (price: string) => `Para miembros o por ${price} por separado`,
      unlock: 'Desbloquear',
      open: 'Desbloqueado',
    },
    fans: {
      title: 'Visita',
      titleSecond: 'sus estudios.',
      lede: 'Asiste a la primera toma. Haz preguntas antes de que salga el episodio. En Ovateo, los creadores comparten su trabajo con quienes lo hacen posible.',
      create: 'Crear una cuenta',
      account: 'Mi espacio',
      discover: 'Descubrir creadores',
      facts: [
        {
          name: 'Comprar sin una cuenta',
          text: 'Para comprar una publicación solo necesitas tu correo electrónico.',
        },
        {
          name: 'Paga como prefieras',
          text: 'Con tarjeta, Apple Pay, Google Pay, TWINT o domiciliación bancaria.',
        },
        {
          name: 'Pausa o cancelación',
          text: 'En cualquier momento desde «Membresías» en tu cuenta.',
        },
      ],
    },
    calc: {
      title: 'Lo que',
      titleSecond: 'recibes.',
      lede: (standard: string, pro: string, proPrice: string) =>
        `Ovateo retiene el ${standard} de tus ingresos, o el ${pro} con el plan Pro de ${proPrice} al mes. Mueve los controles para ver el resultado anual.`,
      plan: 'Plan',
      monthly: 'mensual',
      platform: 'Comisión de la plataforma',
      tips: 'Ovateo no cobra cuota de plataforma en consejos.',
      members: 'Miembros que pagan',
      price: 'Precio por mes',
      more: (rate: string) => `más al año que con una comisión del ${rate}`,
      atOvateo: (rate: string) => `Con Ovateo, ${rate}`,
      atOther: (rate: string) => `Con un cargo de ${rate}`,
      perMonth: (amount: string) => `${amount} al mes`,
      note: (rate: string) =>
        `Ejemplo con el plan Estándar al ${rate}, antes de comisiones de pago e impuestos.`,
    },
    studio: {
      title: 'Dentro de',
      titleSecond: 'tu estudio.',
      lede: 'Publica tu trabajo, mantente en contacto con tus fans y consulta cuánto ganas con cada pago.',
      rows: [
        {
          name: 'Tu página',
          text: 'Añade tu logotipo, elige tus colores y conecta tu propio dominio.',
        },
        {
          name: 'Importar desde Patreon',
          text: 'Importa miembros desde un CSV, asigna sus niveles e invítalos a unirse de nuevo en Ovateo.',
        },
        {
          name: 'Aspectos destacados',
          text: 'Convierta videos largos en cortos clips verticales y ajuste el encuadre en Pro y planos superiores.',
        },
        {
          name: 'Equipo',
          text: 'En Pro y planes superiores, asignar funciones para el trabajo editorial, la bandeja de entrada y las finanzas.',
        },
        {
          name: 'Ingresos',
          text: 'Cada pago con pago bruto, cuota de pago, cuota de plataforma y red.',
        },
        {
          name: 'Retiro',
          text: 'Diario, semanal o mensual a su cuenta.',
        },
        {
          name: 'Recuperación de pagos',
          text: 'Si un cargo falla, lo intentamos de nuevo y le pedimos al miembro un nuevo método de pago.',
        },
        {
          name: 'Bandeja de entrada',
          text: 'Mensajes y preguntas pagadas en un solo lugar, con un plazo.',
        },
        {
          name: 'Alertas en directo',
          text: 'Nuevos miembros, compras y consejos como superposición en OBS o Streamlabs.',
        },
        {
          name: 'Exportación',
          text: 'Exporta miembros y pagos en CSV y tu contenido en un archivo.',
        },
      ],
    },
    start: {
      title: 'Configura tu estudio',
      titleSecond: 'en cinco pasos.',
      steps: [
        'El nombre y la dirección de tu página.',
        'Música, arte, escritura, directos u otra actividad.',
        'Publicaciones, membresías, propinas, mensajes y tienda.',
        'Imagen de perfil, imagen de tapa y color.',
        'Un primer nivel o una propina.',
      ],
      action: 'Abrir un estudio',
      note: 'Tu página se mantiene un borrador hasta que lo publiques.',
    },
    profile: {
      publicPost: (title: string) => `Publicación pública «${title}»`,
      members: 'Para miembros',
    },
    footer: {
      studio: 'Tu estudio',
      fans: 'Para ti como fan',
      about: 'Sobre Ovateo',
      imprint: 'Aviso legal',
      privacy: 'Privacidad',
      terms: 'Términos de uso',
      content: 'Política de contenido',
      language: 'Idioma',
      examples: 'Los perfiles marcados como «Ejemplo» son ficticios. Muestran lo que puedes hacer en Ovateo.',
    },
  },
};
