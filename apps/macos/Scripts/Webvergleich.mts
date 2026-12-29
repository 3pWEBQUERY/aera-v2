import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const mac = dirname(dirname(fileURLToPath(import.meta.url)));
const web = join(mac, '../web/app');
const report = join(mac, 'Webvergleich.md');

// Wie in Localize.mts sind nur die page.tsx-Dateien massgeblich. Die Testdaten bleiben unverändert.
const pages = readdirSync(web, { recursive: true, encoding: 'utf8' })
  .filter((name) => /(^|\/)page\.tsx$/.test(name))
  .map((name) => ({
    file: join(web, name),
    route:
      '/' +
      name
        .split('/')
        .slice(0, -1)
        .filter((segment) => !segment.startsWith('('))
        .join('/'),
  }))
  .sort((a, b) => (a.route < b.route ? -1 : a.route > b.route ? 1 : 0));

// Pro Webmuster werden der Einstieg und gegebenenfalls weitere beteiligte Typen benannt.
// Erst den gemeinsamen SwiftUI-Code lesen, dann die macOS-spezifischen Implementierungen.
const symbols = new Map<string, string>();
for (const source of [join(mac, '../ios/Ovateo'), join(mac, 'Sources')]) {
  for (const name of readdirSync(source, { recursive: true, encoding: 'utf8' }).sort()) {
    if (
      !name.endsWith('.swift') ||
      ['App/OvateoApp.swift', 'App/MemberTabs.swift', 'Views/WelcomeView.swift'].includes(name)
    )
      continue;
    const file = join(source, name);
    const code = readFileSync(file, 'utf8');
    for (const match of code.matchAll(/^[^\n/{}]*?\b(?:class|enum|struct)\s+(\w+)\b/gm))
      symbols.set(match[1]!, file);
  }
}

type Entry = [targets: string, focus: string];
const entries: Record<string, Entry> = {
  '/': ['Root PlatformHome PlatformCalculator', 'Startseite, Einnahmenrechner und Beispiele'],
  '/abmelden': ['PrivateLinkView MacPrivateLink', 'E-Mail-Abo per Link beenden'],
  '/admin': ['AdminDesk', 'Rollen und Bereiche'],
  '/admin/creator': ['DeskRecords', '/admin/creators'],
  '/admin/creator/[id]': ['DeskDetail StudioEditor', 'Creator prüfen und verwalten'],
  '/admin/kennzahlen': ['AdminMetrics AdminPageQuery', '/admin/metrics'],
  '/admin/konten': ['DeskRecords', '/admin/users'],
  '/admin/konten/[id]': ['DeskDetail StudioEditor', 'Kontodetails und Aktionen'],
  '/admin/massnahmen': ['DeskRecords', '/admin/moderation-actions'],
  '/admin/meldungen': ['DeskRecords', '/admin/reports'],
  '/admin/meldungen/[id]': ['DeskDetail StudioEditor', 'Prüfung übernehmen und entscheiden'],
  '/admin/plattform': ['DeskRecords StudioEditor', '/admin/feature-flags'],
  '/admin/plattform/gebuehren': ['DeskRecords StudioEditor', '/admin/fee-rules'],
  '/admin/plattform/hinweise': ['DeskRecords StudioEditor', '/admin/system-messages'],
  '/admin/protokoll': ['DeskRecords', '/admin/audit-log'],
  '/admin/server': ['DeskRecords', '/admin/server'],
  '/admin/support': ['LinkedSupport', 'Kontosuche für den Support'],
  '/admin/support/[id]': ['LinkedSupport SupportSession', 'Protokollierte Supportsitzung'],
  '/admin/uploads': ['DeskRecords ScanApprovals', 'Uploads prüfen'],
  '/admin/zahlungen': ['DeskRecords DeskDetail', '/admin/payments'],
  '/admin/zugang': ['Desktop AccountSecurity AdminDesk', 'Rollen und zweiter Faktor'],
  '/anfragen': ['ActivityView', 'Eigene Anfragen'],
  '/anfragen/[id]': ['RequestDetail', 'Anfrage und Lieferung'],
  '/anfragen/neu/[handle]/[typeId]': ['MemberDetail OfferSection', 'Anfrageangebot auswählen'],
  '/anmelden': ['MacSignIn MacLoginLink', 'E-Mail, Apple und Google'],
  '/anmelden/bestaetigen': ['SignInView MacLoginLink', 'Bestätigung nach Sitzungsstatus'],
  '/anmelden/fertig': ['Root MacLoginLink', 'Rückkehr und Weiterleitung nach Anmeldung'],
  '/anmelden/link': ['Root MacEmailLink MacEmailLinkView Routes', 'Anmeldelink prüfen und bestätigen'],
  '/bestellungen': ['ActivityView OrderDetail', 'Bestellung und Status'],
  '/beteiligungen': ['IncomingPartnerships', 'Beteiligungen und gemeinsame Pakete'],
  '/bibliothek': ['LibraryView', 'Sammlung und Filter'],
  '/bibliothek/kurs/[courseId]': ['CourseReader', 'Lektionen und Lernfortschritt'],
  '/bibliothek/podcasts': ['PodcastsView', 'Podcast-Abos'],
  '/bibliothek/produkt/[productId]': ['DeliveryView', 'Produktdateien und Freischaltung'],
  '/c/[handle]': ['CreatorView WebsiteLive WebsiteCanvas', 'Klassisches Profil oder veröffentlichte Website'],
  '/c/[handle]/[slug]': ['WebsiteLive WebsiteCanvas WebsiteArchiveControls', 'Unterseite und Archivfilter'],
  '/c/[handle]/aktion/[slug]': ['StoreView CampaignSection', 'Aktionsseite'],
  '/c/[handle]/beitrag/[slug]': ['ArticleView', 'Beitrag, Freischaltung und Kommentare'],
  '/c/[handle]/bundle/[slug]': ['DirectOffer OfferSection', 'Paketdetails und Kauf'],
  '/c/[handle]/chat': ['ForumView MacChannel', 'Chatkanäle'],
  '/c/[handle]/chat/[slug]': ['MacChannel', 'Kanal und markierte Nachricht'],
  '/c/[handle]/forum': ['ForumView ForumBoard', 'Bereiche und Suche'],
  '/c/[handle]/forum/[slug]': ['ForumBoard ForumFeed', 'Themen, Filter und Rangliste'],
  '/c/[handle]/forum/[slug]/[thread]': ['ForumThread ForumReplies', 'Thema und Antworten'],
  '/c/[handle]/forum/[slug]/neu': ['MacTopicComposer', 'Thema oder Fragerunde erstellen'],
  '/c/[handle]/forum/[slug]/wiki': ['ForumWiki WikiContent', 'Wiki lesen'],
  '/c/[handle]/forum/[slug]/wiki/bearbeiten': ['ForumWiki WikiDesk', 'Wiki bearbeiten und speichern'],
  '/c/[handle]/forum/[slug]/wiki/verlauf': ['ForumWiki WikiDesk', 'Versionen anzeigen und übernehmen'],
  '/c/[handle]/forum/moderation': ['CommunityDesk', 'Meldungen des Creators'],
  '/c/[handle]/kurs/[slug]': ['DirectOffer OfferSection', 'Kursangebot und Kauf'],
  '/c/[handle]/links': [
    'CreatorLinks PublicLinkDirectory LinkGuestForm LinkElement',
    'Öffentliche Link-Seite',
  ],
  '/c/[handle]/links/[slug]': [
    'CreatorLinks PublicLinkDirectory LinkGuestForm LinkElement',
    'Weitere Link-Seite',
  ],
  '/c/[handle]/produkt/[slug]': ['DirectOffer OfferSection MacProductPage', 'Produktdetails und Warenkorb'],
  '/c/[handle]/serie/[id]': [
    'EpisodeView EpisodeGuideOverview EpisodeSpotlight',
    'Folge, Mitmachen und Live-Angebot',
  ],
  '/c/[handle]/vereinsheft/[slug]': [
    'FootballView FootballReader FootballAlbumView ClubReadDetails ClubAtlas ClubInteractions',
    'Vereinsheft und Sammelalbum',
  ],
  '/calls': ['ActivityView MacAppointments', 'Einzel- und Gruppentermine'],
  '/calls/[id]': ['BookingDetail', 'Einzeltermin'],
  '/calls/[id]/raum': ['MacRoomEntry CallView MacScreenShare', 'Videoanruf und Bildschirmfreigabe'],
  '/calls/gruppe/[id]': ['BookingDetail', 'Gruppentermin'],
  '/calls/gruppe/[id]/raum': ['MacRoomEntry CallView MacScreenShare', 'Gruppenraum und Bildschirmfreigabe'],
  '/calls/neu/[handle]/[typeId]': ['MemberDetail OfferSection', 'Terminangebot auswählen'],
  '/datenschutz': ['LegalView', 'Datenschutzerklärung'],
  '/einladung': ['InvitationView MacInvitation', 'Persönliche Einladung'],
  '/einwilligung': ['PrivateLinkView MacPrivateLink', 'Einwilligung der gesetzlichen Vertretung'],
  '/einwilligung/ausweis': ['Root MacLinks', 'Rückkehr von der Identitätsprüfung'],
  '/einwilligung/auszahlung': ['PrivateLinkView MacPrivateLink', 'Auszahlung einrichten'],
  '/empfehlen': ['ActivityView', 'Freunde einladen'],
  '/entdecken': ['Discover', 'Creator und Inhalte finden'],
  '/fan-pass': ['FanPassView', 'Fortschritt, Notizen und Termine'],
  '/fm': ['FootballLibrary PersonalClub', 'Vereinshefte und lokale Spielstände'],
  '/fm-obs': ['StreamWindow StreamCard', 'Vereinsheft im Stream'],
  '/folgen/[handle]': ['CreatorView', 'Creatorprofil und Folgen-Schaltfläche'],
  '/geschenk/[code]': ['InvitationView', 'Geschenk einlösen'],
  '/hilfe/[[...path]]': ['MacHelp HelpDetail', 'Hilfethemen, Suche und Tutorials'],
  '/impressum': ['LegalView', 'Impressum'],
  '/inhaltsrichtlinie': ['LegalView', 'Inhaltsrichtlinie'],
  '/kaeufe': ['ActivityView', 'Käufe und Belege'],
  '/konto/[[...bereich]]': ['AccountView AccountSecurity', 'Kontobereiche, Daten und Sicherheit'],
  '/kooperationen': [
    'PublicCampaigns PartnershipDestination SponsorDocument SponsorFileInbox',
    'Öffentliche Kampagnen und Marktplatz',
  ],
  '/leseliste': ['ReadingListView', 'Gespeicherte Beiträge'],
  '/mein-heft': ['FootballLibrary', 'Eigene Vereinshefte'],
  '/melden': ['ReportAddress ReportView', 'Meldeziel aus Adresse, Kommentar oder Gespräch bestimmen'],
  '/mitgliedschaften': ['ActivityView MembershipDetail MacMembershipTools', 'Stufenwechsel und Abos'],
  '/mitteilungen': ['NoticesView', 'Mitteilungen und Filter'],
  '/nachricht/[handle]': ['ComposeView', 'Direktnachricht verfassen'],
  '/nutzungsbedingungen': ['LegalView', 'Nutzungsbedingungen'],
  '/postfach/[[...id]]': ['InboxView ConversationView', 'Postfach, Einzel- und Gruppenchats'],
  '/registrieren': ['MacSignIn MacLoginLink', 'Mitglieds- oder Creator-Konto'],
  '/seite': ['StudioProfile CreatorPageDraft PageTaskLanding', 'Creator-Seite bearbeiten'],
  '/seite/ansicht': ['FanPreview', 'Vorschau nach Rolle, Sprache und Breite'],
  '/sponsoring': ['PublicSponsoring SponsorDirectory', 'Creator-Suche und Sponsoring'],
  '/start': ['CreatorSetup PublicShortcut', 'Einrichtung und Werbecode'],
  '/stream-alerts': ['StreamWindow StreamReader', 'Stream-Ereignisse und Ton'],
  '/stream-freigabe': ['PrivateLinkView', 'Stream-Nachrichten freigeben oder ablehnen'],
  '/stream-overlay': ['StreamWindow StreamCard', 'Einblendungen'],
  '/stream-shop/[handle]': ['StreamWindow StreamCard', 'Live-Shop oder Community-Anzeige'],
  '/studio': [
    'CreatorSetup Studio StudioOverview StudioUpdates StudioTrends',
    'Einrichtung und Studioübersicht',
  ],
  '/studio/aktionsseiten': ['DeskRecords StudioEditor', '/campaigns'],
  '/studio/aktivitaet': ['StudioHistory StudioEvent', '/studio/activity'],
  '/studio/anfragen/[[...id]]': ['DeskRecords DeskLinkedView DeskDetail', 'Angebote, Anfragen und Details'],
  '/studio/angebote': [
    'StudioOffers ProductEditor TierEditor StudioBundleEditor OfferSettings',
    'Stufen, Produkte, Pakete, Trinkgeld, Zeitpässe und Kündigungsrabatt',
  ],
  '/studio/auswertungen': ['StudioReport StudioBreakdown CohortReport', 'Zeiträume, Umsatz und Kohorten'],
  '/studio/auswertungen/[postId]': ['DeskLinkedView StudioReport', 'Einzelbeitrag auswerten'],
  '/studio/automationen': ['DeskRecords StudioEditor', '/automations'],
  '/studio/avatare': ['DeskRecords StudioEditor', '/creators/me/avatar-packs'],
  '/studio/beitraege': ['StudioPosts PostEditor', 'Beiträge, Medien und Veröffentlichung'],
  '/studio/beitragsansicht': ['FanPreview', 'Beitragsdarstellung konfigurieren'],
  '/studio/bestellungen': ['OrderStudio', 'Bestellungen bearbeiten'],
  '/studio/bindung': ['DeskRecords StudioEditor', 'Treueprämien, Willkommensfolge und Rückgewinnung'],
  '/studio/calls/[[...id]]': ['DeskRecords DeskLinkedView DeskDetail', 'Termine, Angebote und Verfügbarkeit'],
  '/studio/chat': ['DeskRecords', '/forums?kind=chat'],
  '/studio/chat/[id]': ['LinkedRecord DeskDetail', 'Kanal verwalten'],
  '/studio/chat/neu': ['LinkedRecord StudioEditor', 'Kanal erstellen'],
  '/studio/design': ['DesignStudio', 'Farben, Schriften und Erscheinungsbild'],
  '/studio/discord': ['ExternalConnections DeskRecords', 'Discord verbinden und Rollen zuordnen'],
  '/studio/domain': ['DeskRecords StudioEditor', '/domains'],
  '/studio/einnahmen': [
    'StudioIncome StudioVerification DeskDetail',
    'Guthaben, Auszahlungen, Filter und Erstattungen',
  ],
  '/studio/einstellungen': ['DeskRecords StudioEditor', '/creators/me'],
  '/studio/empfehlungen': ['DeskRecords StudioEditor', 'Empfehlungen und separates Fanprogramm'],
  '/studio/erweiterungen': [
    'StudioExtensions ExtensionsDesk EpisodeExtensionGuide ExtensionProbe',
    'Berechtigungen, Schlüssel und OBS-Erweiterung',
  ],
  '/studio/exporte': ['DeskRecords FileButton', 'Exporte erstellen und herunterladen'],
  '/studio/forum': ['DeskRecords CommunityDesk', 'Foren verwalten'],
  '/studio/forum/[id]': ['LinkedRecord DeskDetail WikiDesk', 'Forendetails und Wiki'],
  '/studio/forum/auswertung': ['StudioReport', 'Forum-Statistik'],
  '/studio/forum/meldungen': ['CommunityDesk', 'Moderationszentrale'],
  '/studio/forum/neu': ['LinkedRecord StudioEditor', 'Forum erstellen'],
  '/studio/highlights': ['DeskRecords DeskDetail', 'Videoquellen und Highlight-Suche'],
  '/studio/highlights/[id]': ['DeskDetail HighlightCuts', 'Clips, Zuschnitt, Untertitel und Download'],
  '/studio/kalender': ['EditorialCalendar', 'Redaktionskalender'],
  '/studio/kanaele': ['ExternalConnections', 'Kanäle verknüpfen'],
  '/studio/knoepfe': ['BuyButtonStudio', 'Kaufbuttons'],
  '/studio/kommentare': ['StudioComments ModeratedComment CommunityDesk', '/comments'],
  '/studio/kooperationen': ['MacCreatorCollaboration SponsorCampaignHandoff', 'Kooperationen für Creator'],
  '/studio/kurse': ['CourseCatalog', 'Kurse verwalten'],
  '/studio/kurse/[courseId]': ['CourseWorkshop LessonEditor', 'Module, Lektionen und Quiz'],
  '/studio/kurzlinks': ['DeskRecords StudioEditor', '/tracking-links'],
  '/studio/links': [
    'StudioLinkPages LinkStudioDraft LinkDraftArchive LinkPreviewSurface StudioLinkQR LinkBlockList LinkImportView',
    'Link-Seiten, Bausteine und Import',
  ],
  '/studio/mitglieder': ['DeskRecords MemberFilterBar', 'Mitglieder filtern'],
  '/studio/mitglieder/[userId]': ['DeskDetail', 'Zugänge, Notizen und Nachrichten'],
  '/studio/postfach/[[...id]]': ['CreatorMail ConversationView', 'Creator-Postfach und Gespräche'],
  '/studio/rabatte': ['DeskRecords StudioEditor', '/promo-codes'],
  '/studio/rundnachrichten/[[...id]]': [
    'DeskRecords StudioEditor ReachEstimate',
    'Rundnachrichten und Reichweite',
  ],
  '/studio/sammlungen': ['DeskRecords StudioEditor', '/collections'],
  '/studio/serien': ['EpisodeStudio EpisodeComposer LiveDirector', 'Folgen, Regie und Verkäufe'],
  '/studio/sprachen': ['StudioLanguages StudioTranslation', '/creators/me/translation'],
  '/studio/stream-alerts': ['DeskRecords StudioEditor StreamWindow', 'Alert-Widgets und Stream-Fenster'],
  '/studio/suche': ['SEOStudio', 'Suche und Teilen'],
  '/studio/tarif': ['CreatorPlan', 'Tarif und Rechnungen'],
  '/studio/team': ['DeskRecords StudioEditor', '/team'],
  '/studio/umzug': ['PatreonMigrationStudio', 'CSV, Stufen, Rabatt und Einladungen'],
  '/studio/vereinsheft': [
    'ClubStudio ClubImageDesk ClubStadiumLibrary',
    'Vereinsheft erstellen und verwalten',
  ],
  '/studio/versand': ['ShippingStudio', 'Versand und Rückgabe'],
  '/studio/website': [
    'WebsiteStudio WebsiteInspector WebsitePreview WebsiteCanvas WebsiteArchiveControls',
    'Gestaltung, Vorschau und Archiv',
  ],
  '/studio/werben': ['CreatorReferrals', 'Creator-Partnerprogramm'],
  '/studio/wunschliste': ['DeskRecords StudioEditor', '/wishlist'],
  '/studio/ziel': ['DeskRecords StudioEditor', '/funding-goals'],
  '/team': ['TeamSwitcher', 'Einladungen und Arbeitsbereich'],
  '/termin': ['MacPrivateLink PrivateLinkView LinkBooking', 'Termin einer Link-Seite per Link öffnen'],
  '/uebersicht': ['HomeView', 'Feed und persönliche Übersicht'],
  '/warteliste': ['PrivateLinkView InvitationView', 'Warteliste bestätigen oder verlassen'],
};

const routes = new Set(pages.map((page) => page.route));
if (pages.length !== routes.size) throw new Error('Doppeltes Webmuster');
const unlisted = [...routes].filter((route) => !Object.hasOwn(entries, route));
const stale = Object.keys(entries).filter((route) => !routes.has(route));
if (unlisted.length || stale.length) {
  throw new Error('Zuordnung aktualisieren. Neu: ' + unlisted.join(', ') + '. Entfernt: ' + stale.join(', '));
}

// A stale fixture can otherwise leave the native link test green after a web route changes.
if (process.argv.includes('--check')) {
  const inventory = JSON.parse(readFileSync(join(mac, 'Tests/WebPages.json'), 'utf8'));
  if (JSON.stringify(inventory) !== JSON.stringify(pages.map(({ route }) => route))) {
    throw new Error('Testdaten für Web-Links veraltet. Bitte Scripts/Localize.mts ausführen.');
  }
}

function fileLink(file: string) {
  return relative(mac, file).replace(
    /[()[\] ]/g,
    (char) => '%' + char.charCodeAt(0).toString(16).toUpperCase(),
  );
}
function typeLink(symbol: string) {
  const file = symbols.get(symbol);
  if (!file) throw new Error('Swift-Typ fehlt: ' + symbol);
  return '[`' + symbol + '`](' + fileLink(file) + ')';
}
function source(symbol: string) {
  return readFileSync(symbols.get(symbol)!, 'utf8');
}
const sections = [
  ['Start und Abmeldung', '/', '/admin'],
  ['Administration', '/admin', '/anfragen'],
  ['Anfragen, Anmeldung, Bestellungen und Bibliothek', '/anfragen', '/c/'],
  ['Öffentliche Creator-Seiten', '/c/', '/calls'],
  ['Calls, Konto, Community und Streams', '/calls', '/studio'],
  ['Creator-Studio', '/studio', '/team'],
  ['Team und persönliche Übersicht', '/team', '\uffff'],
] as const;
const lines = [
  '# Ovateo für macOS im Vergleich zur Web-App',
  '',
  'Die Tabelle ordnet alle **' +
    pages.length +
    ' Seitenmuster** aus [apps/web/app](../web/app) ihren SwiftUI-Einstiegen zu. Das Seitenmuster öffnet den jeweiligen Next.js-Quelltext. Die Swift-Typen führen zur Implementierung, einschliesslich des mit iOS geteilten Codes.',
  '',
  '[Unterseiten, geprüfte Funktionen und verbleibende Grenzen](Unterseiten.md)',
  '',
  '## Was geprüft wurde',
  '',
  'Der [Generator](Scripts/Webvergleich.mts) liest alle Dateien namens `page.tsx`, entfernt Next.js-Routengruppen und prüft für jedes Muster die manuelle Zuordnung sowie die Existenz der genannten Swift-Typen. Der [Linktest](Tests/MacTests.swift) prüft ergänzend die Annahme von Beispieladressen durch die Linkverarbeitung. Daraus ergeben sich keine Aussagen zu vollständiger Bedienbarkeit, Rechteprüfung, Datenpersistenz oder visueller Übereinstimmung.',
  '',
  'Zur Orientierung dienen ' +
    ['Root', 'MemberDetail', 'Desktop', 'DeskLinkedView', 'DeskDestination'].map(typeLink).join(', ') +
    '. ' +
    typeLink('DeskRecords') +
    ' und ' +
    typeLink('StudioEditor') +
    ' sind wiederverwendete Ansichten. Für diese Bereiche bestimmen auch [Aktionen](Sources/DeskActions.swift) und [Formularschema](Config/StudioForms.json) den Funktionsumfang.',
  '',
  '## Abweichungen und offene Prüfungen',
  '',
  '- Der Link zur Ausweisprüfung öffnet am Mac einen Rückkehrhinweis. Die Identitätsprüfung selbst erfolgt über Stripe.',
  '- Die Quellenprüfung deckt keine vollständigen Abläufe mit echten Zahlungen, zugestellten E-Mails, externen Konten oder Live-Übertragungen ab.',
];
if (source('ForumView').includes('if thread == "wiki"') && !source('ForumView').includes('WikiDesk(')) {
  lines.push(
    '- Die direkten Wiki-Links für Bearbeitung und Verlauf öffnen die Leseansicht. Die Versionsverwaltung ist unter Studio → Foren → Wiki erreichbar.',
  );
}
if (!source('MemberDetail').includes('ReportAddress(')) {
  lines.push(
    '- Die Web-Meldeseite ermittelt Inhalte auch über URL-Parameter. Der direkte Mac-Einstieg erwartet Angaben im Pfad. Meldungen direkt aus einem Beitrag sind separat erreichbar.',
  );
}
if (source('MacNavigation').includes('"werben": "/fan-referral-program"')) {
  lines.push(
    '- Der Direktlink für das Creator-Partnerprogramm öffnet das Fanprogramm. Das Partnerprogramm ist separat im Studio erreichbar.',
  );
}
lines.push(
  '',
  'Im Verzeichnis `apps/macos` aktualisiert `node Scripts/Webvergleich.mts` die Übersicht. Mit `--check` wird sie ohne Schreibzugriff geprüft.',
);
let mapped = 0;
for (const [title, first, end] of sections) {
  const subset = pages.filter(({ route }) => route >= first && route < end);
  lines.push(
    '',
    '## ' + title + ' (' + subset.length + ')',
    '',
    '| Webmuster | SwiftUI und beteiligte Typen | Schwerpunkt |',
    '|---|---|---|',
  );
  for (const { route, file } of subset) {
    const [targets, focus] = entries[route]!;
    const links = targets.split(' ').map(typeLink).join(' · ');
    lines.push(
      '| [`' +
        route +
        '`](' +
        fileLink(file) +
        ') | ' +
        links +
        ' | ' +
        (focus.startsWith('/') ? '`' + focus + '`' : focus) +
        ' |',
    );
    mapped++;
  }
}
if (mapped !== pages.length) throw new Error('Mindestens ein Abschnitt fehlt.');
const marker = '<!-- Ende der erzeugten Übersicht -->';
const previous = existsSync(report) ? readFileSync(report, 'utf8') : '';
const appendix = previous.includes(marker) ? previous.slice(previous.indexOf(marker) + marker.length) : '\n';
const content = [...lines, '', marker].join('\n') + appendix;
if (process.argv.includes('--check')) {
  if (previous !== content) throw new Error('Webvergleich.md muss aktualisiert werden.');
} else writeFileSync(report, content);
console.log(mapped + ' Webmuster mit Swift-Quellen abgeglichen.');

// Keep the action audit separate from route recognition and from the runtime test results.
type Review = { actions: string; result: string };
const audit = JSON.parse(readFileSync(join(mac, 'Scripts/Subpages.json'), 'utf8')) as Record<string, Review>;
if (Object.keys(audit).length !== pages.length) throw new Error('Anzahl der geprüften Seiten stimmt nicht.');
const detail = [
  '# Funktionsvergleich der Unterseiten für Build 17',
  '',
  'Für alle **' +
    pages.length +
    ' Web-Seitenmuster** sind die geprüften Funktionen und der Befund im Mac-Quelltext aufgeführt. Die Links führen zum Web-Einstieg und den zugehörigen Swift-Dateien.',
  '',
  '**Prüftiefe**  Der Vergleich umfasst den Quelltext und ausgewählte automatische Tests. Eine einzelne Route kann je nach Rolle, Daten und Verknüpfung viele verschiedene Abläufe enthalten. Die Zahl der erfassten Seiten lässt deshalb keinen prozentualen Schluss über die Funktionsgleichheit zu.',
  '',
  'Die [Navigationstests](Tests/StudioSubpageTests.swift) prüfen unter anderem Unterpfade, Konto, Filter und Berechtigungen. Die [Tests mit lokaler API](Tests/BackendContractTests.swift) verwenden isolierte Konten und simulierte Zahlungen. [Webvergleich](Webvergleich.md) enthält die übergreifende Zuordnung und frühere Prüfstände.',
  '',
  '## Prüfumfang für Build 17',
  '',
  '- [Navigation](Tests/MacTests.swift) prüft die Erkennung aller 160 Webmuster. [SwiftUI-Fenster](Tests/StudioSubpageTests.swift) laden 79 Studio- und Administrationsseiten, 68 weitere Seiten sowie alle acht Kontobereiche mit Beispieldaten. Dazu gehören auch leere Listen und Fehlerzustände.',
  '- [Externe Einstiege](Tests/ExternalPageTests.swift) ergänzen die 13 bisherigen Ausnahmen. Die Tests prüfen Einladungen, Anmelderückkehr, Freigaben, Buchungen und Stream-Quellen. Der Rücksprung nach der Anmeldung ist ein Zustandswechsel. Bei OBS und Alerts reicht die Prüfung bis zur Startbestätigung.',
  '- [Link-Vorschau](Tests/StudioLinkPreviewTests.swift), [Wiederherstellung und Buchungen](Tests/LinkRecoveryTests.swift), [öffentliche Darstellung](Tests/LinkPresentationTests.swift) und [Dateiübernahme](Tests/SponsorFileTests.swift) besitzen eigene Prüfungen.',
  '- Die Erreichbarkeit von Apple und Google als Anbieter, der Domainzuordnung, der Stripe-Rückkehr und von 14 Videodateien wird öffentlich geprüft. Echte Anmeldungen, E-Mails, Push-Zustellung, Zahlungen, Live-Anrufe und produktive Veröffentlichungen sind damit nicht nachgewiesen.',
  '- Der [Web-Dateiaustausch](../web/components/ecosystem/desktop-transfer.tsx) liegt im lokalen Projekt. Private Briefings und Kampagnen werden nur nach einem bewussten Export übertragen. Die Dateien sind unverschlüsselt.',
  '',
  '## Bereiche',
  '',
  ...sections.map(([title], index) => '- [' + title + '](#bereich-' + (index + 1) + ')'),
];
const cell = (text: string) => text.trim().replaceAll('|', '&#124;').replaceAll('\n', ' ');
for (const [index, [title, first, end]] of sections.entries()) {
  const subset = pages.filter(({ route }) => route >= first && route < end);
  detail.push(
    '',
    '<a id="bereich-' + (index + 1) + '"></a>',
    '',
    '## ' + title + ' (' + subset.length + ')',
    '',
    '| Seite und nativer Einstieg | Funktionen | Befund und Grenzen |',
    '|---|---|---|',
  );
  for (const { route, file } of subset) {
    const item = audit[route];
    if (!item?.actions?.trim() || !item.result?.trim()) throw new Error('Prüfbefund fehlt für ' + route);
    const targets = entries[route]![0].split(' ').map(typeLink).join(' · ');
    detail.push(
      '| [`' +
        route +
        '`](' +
        fileLink(file) +
        ')<br>' +
        targets +
        ' | ' +
        cell(item.actions) +
        ' | ' +
        cell(item.result) +
        ' |',
    );
  }
}
const detailPath = join(mac, 'Unterseiten.md');
const text = detail.join('\n') + '\n';
if (process.argv.includes('--check')) {
  if (readFileSync(detailPath, 'utf8') !== text) throw new Error('Unterseiten.md ist veraltet.');
} else writeFileSync(detailPath, text);
console.log(pages.length + ' Unterseiten mit Funktionen und Prüfbefunden erfasst.');
