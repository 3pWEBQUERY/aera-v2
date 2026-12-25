import { formatLocale, type PageLocale } from '@aera/core/translation';
import { lastDay, statementResult, type StatementTotals } from '@aera/db/statements';
import { BOLD, createSheet, FONT, pdfMoney } from './pdf';

export interface StatementSheet {
  locale: PageLocale;
  issuer: { name: string; address: string | null };
  creator: string;
  /** Erster Tag des Monats, JJJJ-MM-TT. */
  periodStart: string;
  currency: string;
  totals: StatementTotals;
}

const texts = {
  de: {
    title: 'Monatsabrechnung',
    creator: 'Für',
    period: 'Zeitraum',
    sales: 'Verkäufe',
    kinds: {
      subscription: 'Mitgliedschaften',
      post: 'Einzelne Beiträge',
      product: 'Digitale Produkte',
      tip: 'Trinkgeld',
      paid_message: 'Bezahlte Nachrichten',
      request: 'Wunsch-Anfragen',
      booking: 'Video-Calls',
      group_session: 'Gruppen-Sessions',
      question: 'Bezahlte Fragen',
      message_unlock: 'Bezahlte Anhänge',
      gift: 'Geschenke',
      course: 'Kurse',
      bundle: 'Bundles',
      pass: 'Zeitpässe',
    } as Record<string, string>,
    other: 'Anderes',
    gross: 'Total Verkäufe',
    processing: 'Gebühren für die Zahlung',
    platform: 'Gebühr der Plattform',
    tax: 'MWST',
    net: 'Dein Anteil an den Verkäufen',
    returned: 'Erstattungen und Rückbuchungen',
    returnedGross: 'An Fans zurückgezahlt',
    returnedNet: 'Davon aus deinem Anteil',
    referral: 'Dein Anteil für geworbene Creator',
    shared: 'An andere weitergegeben',
    received: 'Anteile von anderen Seiten',
    result: 'Dein Anteil in diesem Monat',
    transferred: 'Auf dein Auszahlungskonto überwiesen',
    note: 'Erstattungen zählen in dem Monat, in dem sie geschehen. Überweisungen folgen einige Tage nach dem Verkauf, darum weichen sie vom Anteil ab. Die Tage gelten in Schweizer Zeit.',
  },
  en: {
    title: 'Monthly statement',
    creator: 'For',
    period: 'Period',
    sales: 'Sales',
    kinds: {
      subscription: 'Memberships',
      post: 'Single posts',
      product: 'Digital products',
      tip: 'Tips',
      paid_message: 'Paid messages',
      request: 'Requests',
      booking: 'Video calls',
      group_session: 'Group sessions',
      question: 'Paid questions',
      message_unlock: 'Paid attachments',
      gift: 'Gifts',
      course: 'Courses',
      bundle: 'Bundles',
      pass: 'Passes',
    } as Record<string, string>,
    other: 'Other',
    gross: 'Total sales',
    processing: 'Payment fees',
    platform: 'Platform fee',
    tax: 'VAT',
    net: 'Your share of sales',
    returned: 'Refunds and chargebacks',
    returnedGross: 'Paid back to fans',
    returnedNet: 'Of which from your share',
    referral: 'Your share for referred creators',
    shared: 'Shared with others',
    received: 'Shares from other pages',
    result: 'Your share this month',
    transferred: 'Transferred to your payout account',
    note: 'Refunds count in the month they happen. Transfers follow a few days after a sale, so they differ from your share. Days are in Swiss time.',
  },
  es: {
    title: 'Liquidación mensual',
    creator: 'Para',
    period: 'Periodo',
    sales: 'Ventas',
    kinds: {
      subscription: 'Suscripciones',
      post: 'Publicaciones individuales',
      product: 'Productos digitales',
      tip: 'Propinas',
      paid_message: 'Mensajes de pago',
      request: 'Solicitudes',
      booking: 'Videollamadas',
      group_session: 'Sesiones en grupo',
      question: 'Preguntas de pago',
      message_unlock: 'Archivos adjuntos de pago',
      gift: 'Regalos',
      course: 'Cursos',
      bundle: 'Paquetes',
      pass: 'Pases',
    } as Record<string, string>,
    other: 'Otros',
    gross: 'Ventas totales',
    processing: 'Comisiones de pago',
    platform: 'Comisión de la plataforma',
    tax: 'IVA',
    net: 'Tu parte de las ventas',
    returned: 'Reembolsos y contracargos',
    returnedGross: 'Reembolsado a los fans',
    returnedNet: 'Descontado de tu parte',
    referral: 'Comisión por creadores invitados',
    shared: 'Compartido con otros',
    received: 'Ingresos de otras páginas',
    result: 'Tu parte de este mes',
    transferred: 'Transferido a tu cuenta de cobro',
    note: 'Los reembolsos se contabilizan en el mes en que se realizan. Las transferencias se efectúan unos días después de cada venta, por lo que pueden diferir de tu parte. Las fechas se basan en la hora suiza.',
  },
  fr: {
    title: 'Relevé mensuel',
    creator: 'Pour',
    period: 'Période',
    sales: 'Ventes',
    kinds: {
      subscription: 'Abonnements',
      post: 'Publications à l’unité',
      product: 'Produits numériques',
      tip: 'Pourboires',
      paid_message: 'Messages payants',
      request: 'Demandes',
      booking: 'Appels vidéo',
      group_session: 'Séances en groupe',
      question: 'Questions payantes',
      message_unlock: 'Pièces jointes payantes',
      gift: 'Cadeaux',
      course: 'Cours',
      bundle: 'Lots',
      pass: 'Pass',
    } as Record<string, string>,
    other: 'Autres',
    gross: 'Total des ventes',
    processing: 'Frais de paiement',
    platform: 'Frais de plateforme',
    tax: 'TVA',
    net: 'Votre part des ventes',
    returned: 'Remboursements et rétrofacturations',
    returnedGross: 'Remboursé aux fans',
    returnedNet: 'Dont déduit de votre part',
    referral: 'Part liée aux créateurs parrainés',
    shared: 'Part versée à d’autres',
    received: 'Parts reçues d’autres pages',
    result: 'Votre part ce mois-ci',
    transferred: 'Viré sur votre compte de versement',
    note: 'Les remboursements sont comptabilisés le mois où ils ont lieu. Les virements suivent les ventes de quelques jours, ce qui peut expliquer un écart avec votre part. Les dates sont indiquées à l’heure suisse.',
  },
  it: {
    title: 'Rendiconto mensile',
    creator: 'Per',
    period: 'Periodo',
    sales: 'Vendite',
    kinds: {
      subscription: 'Abbonamenti',
      post: 'Singoli post',
      product: 'Prodotti digitali',
      tip: 'Mance',
      paid_message: 'Messaggi a pagamento',
      request: 'Richieste',
      booking: 'Videochiamate',
      group_session: 'Sessioni di gruppo',
      question: 'Domande a pagamento',
      message_unlock: 'Allegati a pagamento',
      gift: 'Regali',
      course: 'Corsi',
      bundle: 'Pacchetti',
      pass: 'Pass',
    } as Record<string, string>,
    other: 'Altro',
    gross: 'Totale vendite',
    processing: 'Commissioni di pagamento',
    platform: 'Commissione della piattaforma',
    tax: 'IVA',
    net: 'La tua quota sulle vendite',
    returned: 'Rimborsi e storni',
    returnedGross: 'Rimborsi ai fan',
    returnedNet: 'Di cui a tuo carico',
    referral: 'Quota per i creator invitati',
    shared: 'Quota ceduta ad altri',
    received: 'Quote ricevute da altre pagine',
    result: 'La tua quota del mese',
    transferred: 'Trasferito sul tuo conto',
    note: 'I rimborsi rientrano nel mese in cui vengono effettuati. I trasferimenti avvengono alcuni giorni dopo la vendita, quindi l’importo può differire dalla tua quota. Le date seguono l’ora svizzera.',
  },
  nl: {
    title: 'Maandoverzicht',
    creator: 'Voor',
    period: 'Periode',
    sales: 'Verkopen',
    kinds: {
      subscription: 'Lidmaatschappen',
      post: 'Losse berichten',
      product: 'Digitale producten',
      tip: 'Fooien',
      paid_message: 'Betaalde berichten',
      request: 'Verzoeken',
      booking: 'Videogesprekken',
      group_session: 'Groepssessies',
      question: 'Betaalde vragen',
      message_unlock: 'Betaalde bijlagen',
      gift: 'Cadeaus',
      course: 'Cursussen',
      bundle: 'Bundels',
      pass: 'Passen',
    } as Record<string, string>,
    other: 'Overig',
    gross: 'Totale verkoop',
    processing: 'Betaalkosten',
    platform: 'Platformkosten',
    tax: 'Btw',
    net: 'Jouw deel van de verkoop',
    returned: 'Terugbetalingen en terugboekingen',
    returnedGross: 'Terugbetaald aan fans',
    returnedNet: 'Waarvan uit jouw deel',
    referral: 'Jouw deel voor aangebrachte makers',
    shared: 'Gedeeld met anderen',
    received: 'Ontvangen van andere pagina’s',
    result: 'Jouw deel deze maand',
    transferred: 'Overgemaakt naar je rekening',
    note: 'Terugbetalingen tellen mee in de maand waarin ze plaatsvinden. Overboekingen volgen enkele dagen na de verkoop en kunnen daardoor afwijken van jouw deel. De datums zijn gebaseerd op de Zwitserse tijd.',
  },
  pt: {
    title: 'Extrato mensal',
    creator: 'Para',
    period: 'Período',
    sales: 'Vendas',
    kinds: {
      subscription: 'Assinaturas',
      post: 'Publicações avulsas',
      product: 'Produtos digitais',
      tip: 'Gorjetas',
      paid_message: 'Mensagens pagas',
      request: 'Pedidos',
      booking: 'Videochamadas',
      group_session: 'Sessões de grupo',
      question: 'Perguntas pagas',
      message_unlock: 'Anexos pagos',
      gift: 'Presentes',
      course: 'Cursos',
      bundle: 'Pacotes',
      pass: 'Passes',
    } as Record<string, string>,
    other: 'Outros',
    gross: 'Total de vendas',
    processing: 'Taxas de pagamento',
    platform: 'Taxa da plataforma',
    tax: 'IVA',
    net: 'A sua parte das vendas',
    returned: 'Reembolsos e estornos',
    returnedGross: 'Reembolsado aos fãs',
    returnedNet: 'Descontado da sua parte',
    referral: 'Comissão por criadores indicados',
    shared: 'Partilhado com outros',
    received: 'Recebido de outras páginas',
    result: 'A sua parte este mês',
    transferred: 'Transferido para a sua conta',
    note: 'Os reembolsos são contabilizados no mês em que ocorrem. As transferências são efetuadas alguns dias após as vendas, pelo que podem diferir da sua parte. As datas seguem a hora da Suíça.',
  },
};

/** Monatsabrechnung als PDF, eine Seite A4 (ST-5). */
export function renderStatement({ locale, issuer, creator, periodStart, currency, totals }: StatementSheet) {
  const t = texts[locale];
  const money = pdfMoney(currency, locale);
  const minus = (minor: number) => (minor ? money(-minor) : money(0));
  const dates = new Intl.DateTimeFormat(formatLocale(locale), { dateStyle: 'long', timeZone: 'UTC' });
  const compact = totals.sales.length > 6;
  const { pdf, row, line, finish } = createSheet({
    lang: formatLocale(locale),
    title: `${t.title} ${periodStart.slice(0, 7)}`,
    author: issuer.name,
    compact,
  });
  const heading = (text: string) => pdf.font(BOLD).fontSize(12).text(text, 56).moveDown(0.6);

  pdf.font(BOLD).fontSize(12).text(issuer.name);
  if (issuer.address) pdf.font(FONT).fontSize(10).text(issuer.address);
  pdf
    .moveDown(compact ? 1 : 3)
    .font(BOLD)
    .fontSize(22)
    .text(t.title)
    .moveDown(compact ? 0.5 : 1);
  row(t.creator, creator);
  row(t.period, dates.formatRange(new Date(periodStart), new Date(lastDay(periodStart))));
  line();
  heading(t.sales);
  for (const { kind, count, gross_minor } of totals.sales)
    row(`${t.kinds[kind] ?? t.other} (${count})`, money(gross_minor));
  row(t.gross, money(totals.gross_minor), true);
  row(t.processing, minus(totals.processing_fee_minor));
  row(t.platform, minus(totals.platform_fee_minor));
  if (totals.tax_minor) row(t.tax, minus(totals.tax_minor));
  row(t.net, money(totals.net_minor), true);
  if (totals.returned_gross_minor || totals.returned_net_minor) {
    line();
    heading(t.returned);
    row(t.returnedGross, minus(totals.returned_gross_minor));
    row(t.returnedNet, minus(totals.returned_net_minor));
  }
  line();
  if (totals.referral_minor) row(t.referral, money(totals.referral_minor));
  if (totals.shared_minor) row(t.shared, minus(totals.shared_minor));
  if (totals.received_minor) row(t.received, money(totals.received_minor));
  row(t.result, money(statementResult(totals)), true);
  row(t.transferred, money(totals.transferred_minor));
  pdf
    .moveDown(compact ? 1 : 2)
    .font(FONT)
    .fontSize(8.5)
    .fillColor('#5b616d')
    .text(t.note, 56);
  return finish();
}
