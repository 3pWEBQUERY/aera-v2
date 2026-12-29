# Ovateo für macOS im Vergleich zur Web-App

Die Tabelle ordnet alle **160 Seitenmuster** aus [apps/web/app](../web/app) ihren SwiftUI-Einstiegen zu. Das Seitenmuster öffnet den jeweiligen Next.js-Quelltext. Die Swift-Typen führen zur Implementierung, einschliesslich des mit iOS geteilten Codes.

[Unterseiten, geprüfte Funktionen und verbleibende Grenzen](Unterseiten.md)

## Was geprüft wurde

Der [Generator](Scripts/Webvergleich.mts) liest alle Dateien namens `page.tsx`, entfernt Next.js-Routengruppen und prüft für jedes Muster die manuelle Zuordnung sowie die Existenz der genannten Swift-Typen. Der [Linktest](Tests/MacTests.swift) prüft ergänzend die Annahme von Beispieladressen durch die Linkverarbeitung. Daraus ergeben sich keine Aussagen zu vollständiger Bedienbarkeit, Rechteprüfung, Datenpersistenz oder visueller Übereinstimmung.

Zur Orientierung dienen [`Root`](Sources/App.swift), [`MemberDetail`](../ios/Ovateo/Member/MemberSheet.swift), [`Desktop`](Sources/Desktop.swift), [`DeskLinkedView`](Sources/DeskLinks.swift), [`DeskDestination`](Sources/Studio.swift). [`DeskRecords`](Sources/DeskRecords.swift) und [`StudioEditor`](Sources/StudioEditor.swift) sind wiederverwendete Ansichten. Für diese Bereiche bestimmen auch [Aktionen](Sources/DeskActions.swift) und [Formularschema](Config/StudioForms.json) den Funktionsumfang.

## Abweichungen und offene Prüfungen

- Der Link zur Ausweisprüfung öffnet am Mac einen Rückkehrhinweis. Die Identitätsprüfung selbst erfolgt über Stripe.
- Die Quellenprüfung deckt keine vollständigen Abläufe mit echten Zahlungen, zugestellten E-Mails, externen Konten oder Live-Übertragungen ab.

Im Verzeichnis `apps/macos` aktualisiert `node Scripts/Webvergleich.mts` die Übersicht. Mit `--check` wird sie ohne Schreibzugriff geprüft.

## Start und Abmeldung (2)

| Webmuster | SwiftUI und beteiligte Typen | Schwerpunkt |
|---|---|---|
| [`/`](../web/app/page.tsx) | [`Root`](Sources/App.swift) · [`PlatformHome`](Sources/PlatformHome.swift) · [`PlatformCalculator`](Sources/PlatformHome.swift) | Startseite, Einnahmenrechner und Beispiele |
| [`/abmelden`](../web/app/abmelden/page.tsx) | [`PrivateLinkView`](Sources/PrivateLinks.swift) · [`MacPrivateLink`](Sources/PrivateLinks.swift) | E-Mail-Abo per Link beenden |

## Administration (19)

| Webmuster | SwiftUI und beteiligte Typen | Schwerpunkt |
|---|---|---|
| [`/admin`](../web/app/admin/page.tsx) | [`AdminDesk`](Sources/Studio.swift) | Rollen und Bereiche |
| [`/admin/creator`](../web/app/admin/creator/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) | `/admin/creators` |
| [`/admin/creator/[id]`](../web/app/admin/creator/%5Bid%5D/page.tsx) | [`DeskDetail`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | Creator prüfen und verwalten |
| [`/admin/kennzahlen`](../web/app/admin/kennzahlen/page.tsx) | [`AdminMetrics`](Sources/AdminPages.swift) · [`AdminPageQuery`](Sources/AdminPages.swift) | `/admin/metrics` |
| [`/admin/konten`](../web/app/admin/konten/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) | `/admin/users` |
| [`/admin/konten/[id]`](../web/app/admin/konten/%5Bid%5D/page.tsx) | [`DeskDetail`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | Kontodetails und Aktionen |
| [`/admin/massnahmen`](../web/app/admin/massnahmen/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) | `/admin/moderation-actions` |
| [`/admin/meldungen`](../web/app/admin/meldungen/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) | `/admin/reports` |
| [`/admin/meldungen/[id]`](../web/app/admin/meldungen/%5Bid%5D/page.tsx) | [`DeskDetail`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | Prüfung übernehmen und entscheiden |
| [`/admin/plattform`](../web/app/admin/plattform/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | `/admin/feature-flags` |
| [`/admin/plattform/gebuehren`](../web/app/admin/plattform/gebuehren/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | `/admin/fee-rules` |
| [`/admin/plattform/hinweise`](../web/app/admin/plattform/hinweise/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | `/admin/system-messages` |
| [`/admin/protokoll`](../web/app/admin/protokoll/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) | `/admin/audit-log` |
| [`/admin/server`](../web/app/admin/server/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) | `/admin/server` |
| [`/admin/support`](../web/app/admin/support/page.tsx) | [`LinkedSupport`](Sources/DeskLinks.swift) | Kontosuche für den Support |
| [`/admin/support/[id]`](../web/app/admin/support/%5Bid%5D/page.tsx) | [`LinkedSupport`](Sources/DeskLinks.swift) · [`SupportSession`](Sources/StudioSpecial.swift) | Protokollierte Supportsitzung |
| [`/admin/uploads`](../web/app/admin/uploads/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`ScanApprovals`](Sources/AccountTools.swift) | Uploads prüfen |
| [`/admin/zahlungen`](../web/app/admin/zahlungen/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`DeskDetail`](Sources/DeskRecords.swift) | `/admin/payments` |
| [`/admin/zugang`](../web/app/admin/zugang/page.tsx) | [`Desktop`](Sources/Desktop.swift) · [`AccountSecurity`](../ios/Ovateo/Member/Account.swift) · [`AdminDesk`](Sources/Studio.swift) | Rollen und zweiter Faktor |

## Anfragen, Anmeldung, Bestellungen und Bibliothek (13)

| Webmuster | SwiftUI und beteiligte Typen | Schwerpunkt |
|---|---|---|
| [`/anfragen`](../web/app/anfragen/page.tsx) | [`ActivityView`](../ios/Ovateo/Member/ActivityView.swift) | Eigene Anfragen |
| [`/anfragen/[id]`](../web/app/anfragen/%5Bid%5D/page.tsx) | [`RequestDetail`](../ios/Ovateo/Member/ActivityView.swift) | Anfrage und Lieferung |
| [`/anfragen/neu/[handle]/[typeId]`](../web/app/anfragen/neu/%5Bhandle%5D/%5BtypeId%5D/page.tsx) | [`MemberDetail`](../ios/Ovateo/Member/MemberSheet.swift) · [`OfferSection`](../ios/Ovateo/Member/StoreView.swift) | Anfrageangebot auswählen |
| [`/anmelden`](../web/app/anmelden/page.tsx) | [`MacSignIn`](Sources/MacSignIn.swift) · [`MacLoginLink`](Sources/PublicLinks.swift) | E-Mail, Apple und Google |
| [`/anmelden/bestaetigen`](../web/app/anmelden/bestaetigen/page.tsx) | [`SignInView`](../ios/Ovateo/Views/SignInView.swift) · [`MacLoginLink`](Sources/PublicLinks.swift) | Bestätigung nach Sitzungsstatus |
| [`/anmelden/fertig`](../web/app/anmelden/fertig/page.tsx) | [`Root`](Sources/App.swift) · [`MacLoginLink`](Sources/PublicLinks.swift) | Rückkehr und Weiterleitung nach Anmeldung |
| [`/anmelden/link`](../web/app/anmelden/link/page.tsx) | [`Root`](Sources/App.swift) · [`MacEmailLink`](Sources/ExternalEntry.swift) · [`MacEmailLinkView`](Sources/ExternalEntry.swift) · [`Routes`](../ios/Ovateo/Core/Routes.swift) | Anmeldelink prüfen und bestätigen |
| [`/bestellungen`](../web/app/bestellungen/page.tsx) | [`ActivityView`](../ios/Ovateo/Member/ActivityView.swift) · [`OrderDetail`](../ios/Ovateo/Member/ActivityView.swift) | Bestellung und Status |
| [`/beteiligungen`](../web/app/beteiligungen/page.tsx) | [`IncomingPartnerships`](Sources/MacPartnerships.swift) | Beteiligungen und gemeinsame Pakete |
| [`/bibliothek`](../web/app/bibliothek/page.tsx) | [`LibraryView`](Sources/MacLibrary.swift) | Sammlung und Filter |
| [`/bibliothek/kurs/[courseId]`](../web/app/bibliothek/kurs/%5BcourseId%5D/page.tsx) | [`CourseReader`](Sources/CourseReader.swift) | Lektionen und Lernfortschritt |
| [`/bibliothek/podcasts`](../web/app/bibliothek/podcasts/page.tsx) | [`PodcastsView`](../ios/Ovateo/Member/Learning.swift) | Podcast-Abos |
| [`/bibliothek/produkt/[productId]`](../web/app/bibliothek/produkt/%5BproductId%5D/page.tsx) | [`DeliveryView`](../ios/Ovateo/Member/Learning.swift) | Produktdateien und Freischaltung |

## Öffentliche Creator-Seiten (21)

| Webmuster | SwiftUI und beteiligte Typen | Schwerpunkt |
|---|---|---|
| [`/c/[handle]`](../web/app/c/%5Bhandle%5D/page.tsx) | [`CreatorView`](../ios/Ovateo/Views/CreatorView.swift) · [`WebsiteLive`](Sources/WebsiteCanvas.swift) · [`WebsiteCanvas`](Sources/WebsiteCanvas.swift) | Klassisches Profil oder veröffentlichte Website |
| [`/c/[handle]/[slug]`](../web/app/c/%5Bhandle%5D/%5Bslug%5D/page.tsx) | [`WebsiteLive`](Sources/WebsiteCanvas.swift) · [`WebsiteCanvas`](Sources/WebsiteCanvas.swift) · [`WebsiteArchiveControls`](Sources/WebsiteArchive.swift) | Unterseite und Archivfilter |
| [`/c/[handle]/aktion/[slug]`](../web/app/c/%5Bhandle%5D/aktion/%5Bslug%5D/page.tsx) | [`StoreView`](../ios/Ovateo/Member/StoreView.swift) · [`CampaignSection`](../ios/Ovateo/Member/StoreView.swift) | Aktionsseite |
| [`/c/[handle]/beitrag/[slug]`](../web/app/c/%5Bhandle%5D/beitrag/%5Bslug%5D/page.tsx) | [`ArticleView`](Sources/MacArticle.swift) | Beitrag, Freischaltung und Kommentare |
| [`/c/[handle]/bundle/[slug]`](../web/app/c/%5Bhandle%5D/bundle/%5Bslug%5D/page.tsx) | [`DirectOffer`](Sources/PublicLinks.swift) · [`OfferSection`](../ios/Ovateo/Member/StoreView.swift) | Paketdetails und Kauf |
| [`/c/[handle]/chat`](../web/app/c/%5Bhandle%5D/chat/page.tsx) | [`ForumView`](Sources/ForumBrowser.swift) · [`MacChannel`](Sources/ChannelChat.swift) | Chatkanäle |
| [`/c/[handle]/chat/[slug]`](../web/app/c/%5Bhandle%5D/chat/%5Bslug%5D/page.tsx) | [`MacChannel`](Sources/ChannelChat.swift) | Kanal und markierte Nachricht |
| [`/c/[handle]/forum`](../web/app/c/%5Bhandle%5D/forum/page.tsx) | [`ForumView`](Sources/ForumBrowser.swift) · [`ForumBoard`](Sources/ForumBrowser.swift) | Bereiche und Suche |
| [`/c/[handle]/forum/[slug]`](../web/app/c/%5Bhandle%5D/forum/%5Bslug%5D/page.tsx) | [`ForumBoard`](Sources/ForumBrowser.swift) · [`ForumFeed`](Sources/ForumBrowser.swift) | Themen, Filter und Rangliste |
| [`/c/[handle]/forum/[slug]/[thread]`](../web/app/c/%5Bhandle%5D/forum/%5Bslug%5D/%5Bthread%5D/page.tsx) | [`ForumThread`](Sources/ForumThread.swift) · [`ForumReplies`](Sources/ForumDiscussion.swift) | Thema und Antworten |
| [`/c/[handle]/forum/[slug]/neu`](../web/app/c/%5Bhandle%5D/forum/%5Bslug%5D/neu/page.tsx) | [`MacTopicComposer`](Sources/MacForum.swift) | Thema oder Fragerunde erstellen |
| [`/c/[handle]/forum/[slug]/wiki`](../web/app/c/%5Bhandle%5D/forum/%5Bslug%5D/wiki/page.tsx) | [`ForumWiki`](Sources/ForumBrowser.swift) · [`WikiContent`](Sources/MacForum.swift) | Wiki lesen |
| [`/c/[handle]/forum/[slug]/wiki/bearbeiten`](../web/app/c/%5Bhandle%5D/forum/%5Bslug%5D/wiki/bearbeiten/page.tsx) | [`ForumWiki`](Sources/ForumBrowser.swift) · [`WikiDesk`](Sources/StudioSpecial.swift) | Wiki bearbeiten und speichern |
| [`/c/[handle]/forum/[slug]/wiki/verlauf`](../web/app/c/%5Bhandle%5D/forum/%5Bslug%5D/wiki/verlauf/page.tsx) | [`ForumWiki`](Sources/ForumBrowser.swift) · [`WikiDesk`](Sources/StudioSpecial.swift) | Versionen anzeigen und übernehmen |
| [`/c/[handle]/forum/moderation`](../web/app/c/%5Bhandle%5D/forum/moderation/page.tsx) | [`CommunityDesk`](Sources/StudioSpecial.swift) | Meldungen des Creators |
| [`/c/[handle]/kurs/[slug]`](../web/app/c/%5Bhandle%5D/kurs/%5Bslug%5D/page.tsx) | [`DirectOffer`](Sources/PublicLinks.swift) · [`OfferSection`](../ios/Ovateo/Member/StoreView.swift) | Kursangebot und Kauf |
| [`/c/[handle]/links`](../web/app/c/%5Bhandle%5D/links/page.tsx) | [`CreatorLinks`](../ios/Ovateo/Member/CreatorLinks.swift) · [`PublicLinkDirectory`](Sources/PublicLinkDirectory.swift) · [`LinkGuestForm`](Sources/LinkGuestForm.swift) · [`LinkElement`](Sources/LinkElements.swift) | Öffentliche Link-Seite |
| [`/c/[handle]/links/[slug]`](../web/app/c/%5Bhandle%5D/links/%5Bslug%5D/page.tsx) | [`CreatorLinks`](../ios/Ovateo/Member/CreatorLinks.swift) · [`PublicLinkDirectory`](Sources/PublicLinkDirectory.swift) · [`LinkGuestForm`](Sources/LinkGuestForm.swift) · [`LinkElement`](Sources/LinkElements.swift) | Weitere Link-Seite |
| [`/c/[handle]/produkt/[slug]`](../web/app/c/%5Bhandle%5D/produkt/%5Bslug%5D/page.tsx) | [`DirectOffer`](Sources/PublicLinks.swift) · [`OfferSection`](../ios/Ovateo/Member/StoreView.swift) · [`MacProductPage`](Sources/MacProductPage.swift) | Produktdetails und Warenkorb |
| [`/c/[handle]/serie/[id]`](../web/app/c/%5Bhandle%5D/serie/%5Bid%5D/page.tsx) | [`EpisodeView`](../ios/Ovateo/Member/Episodes.swift) · [`EpisodeGuideOverview`](Sources/EpisodeGuide.swift) · [`EpisodeSpotlight`](Sources/EpisodeParticipation.swift) | Folge, Mitmachen und Live-Angebot |
| [`/c/[handle]/vereinsheft/[slug]`](../web/app/c/%5Bhandle%5D/vereinsheft/%5Bslug%5D/page.tsx) | [`FootballView`](../ios/Ovateo/Member/CommunityViews.swift) · [`FootballReader`](../ios/Ovateo/Member/FootballReader.swift) · [`FootballAlbumView`](../ios/Ovateo/Member/FootballAlbum.swift) · [`ClubReadDetails`](Sources/ClubReadLink.swift) · [`ClubAtlas`](Sources/ClubAtlas.swift) · [`ClubInteractions`](Sources/ClubInteractions.swift) | Vereinsheft und Sammelalbum |

## Calls, Konto, Community und Streams (41)

| Webmuster | SwiftUI und beteiligte Typen | Schwerpunkt |
|---|---|---|
| [`/calls`](../web/app/calls/page.tsx) | [`ActivityView`](../ios/Ovateo/Member/ActivityView.swift) · [`MacAppointments`](Sources/MarketPages.swift) | Einzel- und Gruppentermine |
| [`/calls/[id]`](../web/app/calls/%5Bid%5D/page.tsx) | [`BookingDetail`](../ios/Ovateo/Member/ActivityView.swift) | Einzeltermin |
| [`/calls/[id]/raum`](../web/app/calls/%5Bid%5D/raum/page.tsx) | [`MacRoomEntry`](Sources/MarketPages.swift) · [`CallView`](../ios/Ovateo/Member/CallView.swift) · [`MacScreenShare`](Sources/CallTools.swift) | Videoanruf und Bildschirmfreigabe |
| [`/calls/gruppe/[id]`](../web/app/calls/gruppe/%5Bid%5D/page.tsx) | [`BookingDetail`](../ios/Ovateo/Member/ActivityView.swift) | Gruppentermin |
| [`/calls/gruppe/[id]/raum`](../web/app/calls/gruppe/%5Bid%5D/raum/page.tsx) | [`MacRoomEntry`](Sources/MarketPages.swift) · [`CallView`](../ios/Ovateo/Member/CallView.swift) · [`MacScreenShare`](Sources/CallTools.swift) | Gruppenraum und Bildschirmfreigabe |
| [`/calls/neu/[handle]/[typeId]`](../web/app/calls/neu/%5Bhandle%5D/%5BtypeId%5D/page.tsx) | [`MemberDetail`](../ios/Ovateo/Member/MemberSheet.swift) · [`OfferSection`](../ios/Ovateo/Member/StoreView.swift) | Terminangebot auswählen |
| [`/datenschutz`](../web/app/datenschutz/page.tsx) | [`LegalView`](../ios/Ovateo/Member/MemberSheet.swift) | Datenschutzerklärung |
| [`/einladung`](../web/app/einladung/page.tsx) | [`InvitationView`](../ios/Ovateo/Member/StoreView.swift) · [`MacInvitation`](Sources/ExternalEntry.swift) | Persönliche Einladung |
| [`/einwilligung`](../web/app/einwilligung/page.tsx) | [`PrivateLinkView`](Sources/PrivateLinks.swift) · [`MacPrivateLink`](Sources/PrivateLinks.swift) | Einwilligung der gesetzlichen Vertretung |
| [`/einwilligung/ausweis`](../web/app/einwilligung/ausweis/page.tsx) | [`Root`](Sources/App.swift) · [`MacLinks`](Sources/PublicLinks.swift) | Rückkehr von der Identitätsprüfung |
| [`/einwilligung/auszahlung`](../web/app/einwilligung/auszahlung/page.tsx) | [`PrivateLinkView`](Sources/PrivateLinks.swift) · [`MacPrivateLink`](Sources/PrivateLinks.swift) | Auszahlung einrichten |
| [`/empfehlen`](../web/app/empfehlen/page.tsx) | [`ActivityView`](../ios/Ovateo/Member/ActivityView.swift) | Freunde einladen |
| [`/entdecken`](../web/app/entdecken/page.tsx) | [`Discover`](Sources/Discover.swift) | Creator und Inhalte finden |
| [`/fan-pass`](../web/app/fan-pass/page.tsx) | [`FanPassView`](../ios/Ovateo/Member/FanPass.swift) | Fortschritt, Notizen und Termine |
| [`/fm`](../web/app/fm/page.tsx) | [`FootballLibrary`](../ios/Ovateo/Member/FootballReader.swift) · [`PersonalClub`](Sources/ClubReader.swift) | Vereinshefte und lokale Spielstände |
| [`/fm-obs`](../web/app/fm-obs/page.tsx) | [`StreamWindow`](Sources/StreamWindow.swift) · [`StreamCard`](Sources/StreamWindow.swift) | Vereinsheft im Stream |
| [`/folgen/[handle]`](../web/app/folgen/%5Bhandle%5D/page.tsx) | [`CreatorView`](../ios/Ovateo/Views/CreatorView.swift) | Creatorprofil und Folgen-Schaltfläche |
| [`/geschenk/[code]`](../web/app/geschenk/%5Bcode%5D/page.tsx) | [`InvitationView`](../ios/Ovateo/Member/StoreView.swift) | Geschenk einlösen |
| [`/hilfe/[[...path]]`](../web/app/hilfe/%5B%5B...path%5D%5D/page.tsx) | [`MacHelp`](Sources/MacHelp.swift) · [`HelpDetail`](Sources/MacHelp.swift) | Hilfethemen, Suche und Tutorials |
| [`/impressum`](../web/app/impressum/page.tsx) | [`LegalView`](../ios/Ovateo/Member/MemberSheet.swift) | Impressum |
| [`/inhaltsrichtlinie`](../web/app/inhaltsrichtlinie/page.tsx) | [`LegalView`](../ios/Ovateo/Member/MemberSheet.swift) | Inhaltsrichtlinie |
| [`/kaeufe`](../web/app/kaeufe/page.tsx) | [`ActivityView`](../ios/Ovateo/Member/ActivityView.swift) | Käufe und Belege |
| [`/konto/[[...bereich]]`](../web/app/konto/%5B%5B...bereich%5D%5D/page.tsx) | [`AccountView`](../ios/Ovateo/Member/Account.swift) · [`AccountSecurity`](../ios/Ovateo/Member/Account.swift) | Kontobereiche, Daten und Sicherheit |
| [`/kooperationen`](../web/app/kooperationen/page.tsx) | [`PublicCampaigns`](Sources/Sponsoring.swift) · [`PartnershipDestination`](../ios/Ovateo/Market/BrandMarketView.swift) · [`SponsorDocument`](Sources/SponsorFiles.swift) · [`SponsorFileInbox`](Sources/SponsorFiles.swift) | Öffentliche Kampagnen und Marktplatz |
| [`/leseliste`](../web/app/leseliste/page.tsx) | [`ReadingListView`](Sources/MacLibrary.swift) | Gespeicherte Beiträge |
| [`/mein-heft`](../web/app/mein-heft/page.tsx) | [`FootballLibrary`](../ios/Ovateo/Member/FootballReader.swift) | Eigene Vereinshefte |
| [`/melden`](../web/app/melden/page.tsx) | [`ReportAddress`](Sources/ReportAddress.swift) · [`ReportView`](../ios/Ovateo/Member/ContentViews.swift) | Meldeziel aus Adresse, Kommentar oder Gespräch bestimmen |
| [`/mitgliedschaften`](../web/app/mitgliedschaften/page.tsx) | [`ActivityView`](../ios/Ovateo/Member/ActivityView.swift) · [`MembershipDetail`](../ios/Ovateo/Member/ActivityView.swift) · [`MacMembershipTools`](Sources/MacMembershipTools.swift) | Stufenwechsel und Abos |
| [`/mitteilungen`](../web/app/mitteilungen/page.tsx) | [`NoticesView`](Sources/MacNotices.swift) | Mitteilungen und Filter |
| [`/nachricht/[handle]`](../web/app/nachricht/%5Bhandle%5D/page.tsx) | [`ComposeView`](../ios/Ovateo/Member/Conversation.swift) | Direktnachricht verfassen |
| [`/nutzungsbedingungen`](../web/app/nutzungsbedingungen/page.tsx) | [`LegalView`](../ios/Ovateo/Member/MemberSheet.swift) | Nutzungsbedingungen |
| [`/postfach/[[...id]]`](../web/app/postfach/%5B%5B...id%5D%5D/page.tsx) | [`InboxView`](../ios/Ovateo/Views/InboxView.swift) · [`ConversationView`](../ios/Ovateo/Member/Conversation.swift) | Postfach, Einzel- und Gruppenchats |
| [`/registrieren`](../web/app/registrieren/page.tsx) | [`MacSignIn`](Sources/MacSignIn.swift) · [`MacLoginLink`](Sources/PublicLinks.swift) | Mitglieds- oder Creator-Konto |
| [`/seite`](../web/app/seite/page.tsx) | [`StudioProfile`](Sources/StudioProfile.swift) · [`CreatorPageDraft`](Sources/CreatorPageDraft.swift) · [`PageTaskLanding`](Sources/CreatorEntryPoints.swift) | Creator-Seite bearbeiten |
| [`/seite/ansicht`](../web/app/seite/ansicht/page.tsx) | [`FanPreview`](Sources/FanPreview.swift) | Vorschau nach Rolle, Sprache und Breite |
| [`/sponsoring`](../web/app/sponsoring/page.tsx) | [`PublicSponsoring`](Sources/Sponsoring.swift) · [`SponsorDirectory`](Sources/Sponsoring.swift) | Creator-Suche und Sponsoring |
| [`/start`](../web/app/start/page.tsx) | [`CreatorSetup`](Sources/CreatorSetup.swift) · [`PublicShortcut`](Sources/PublicLinks.swift) | Einrichtung und Werbecode |
| [`/stream-alerts`](../web/app/stream-alerts/page.tsx) | [`StreamWindow`](Sources/StreamWindow.swift) · [`StreamReader`](Sources/StreamWindow.swift) | Stream-Ereignisse und Ton |
| [`/stream-freigabe`](../web/app/stream-freigabe/page.tsx) | [`PrivateLinkView`](Sources/PrivateLinks.swift) | Stream-Nachrichten freigeben oder ablehnen |
| [`/stream-overlay`](../web/app/stream-overlay/page.tsx) | [`StreamWindow`](Sources/StreamWindow.swift) · [`StreamCard`](Sources/StreamWindow.swift) | Einblendungen |
| [`/stream-shop/[handle]`](../web/app/stream-shop/%5Bhandle%5D/page.tsx) | [`StreamWindow`](Sources/StreamWindow.swift) · [`StreamCard`](Sources/StreamWindow.swift) | Live-Shop oder Community-Anzeige |

## Creator-Studio (60)

| Webmuster | SwiftUI und beteiligte Typen | Schwerpunkt |
|---|---|---|
| [`/studio`](../web/app/studio/page.tsx) | [`CreatorSetup`](Sources/CreatorSetup.swift) · [`Studio`](Sources/StudioNavigation.swift) · [`StudioOverview`](Sources/Studio.swift) · [`StudioUpdates`](Sources/StudioUpdates.swift) · [`StudioTrends`](Sources/StudioTrends.swift) | Einrichtung und Studioübersicht |
| [`/studio/aktionsseiten`](../web/app/studio/aktionsseiten/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | `/campaigns` |
| [`/studio/aktivitaet`](../web/app/studio/aktivitaet/page.tsx) | [`StudioHistory`](Sources/StudioUpdates.swift) · [`StudioEvent`](Sources/StudioUpdates.swift) | `/studio/activity` |
| [`/studio/anfragen/[[...id]]`](../web/app/studio/anfragen/%5B%5B...id%5D%5D/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`DeskLinkedView`](Sources/DeskLinks.swift) · [`DeskDetail`](Sources/DeskRecords.swift) | Angebote, Anfragen und Details |
| [`/studio/angebote`](../web/app/studio/angebote/page.tsx) | [`StudioOffers`](Sources/StudioOffers.swift) · [`ProductEditor`](Sources/ProductEditor.swift) · [`TierEditor`](Sources/TierEditor.swift) · [`StudioBundleEditor`](Sources/StudioOffers.swift) · [`OfferSettings`](Sources/StudioOffers.swift) | Stufen, Produkte, Pakete, Trinkgeld, Zeitpässe und Kündigungsrabatt |
| [`/studio/auswertungen`](../web/app/studio/auswertungen/page.tsx) | [`StudioReport`](Sources/StudioReports.swift) · [`StudioBreakdown`](Sources/StudioBreakdown.swift) · [`CohortReport`](Sources/StudioBreakdown.swift) | Zeiträume, Umsatz und Kohorten |
| [`/studio/auswertungen/[postId]`](../web/app/studio/auswertungen/%5BpostId%5D/page.tsx) | [`DeskLinkedView`](Sources/DeskLinks.swift) · [`StudioReport`](Sources/StudioReports.swift) | Einzelbeitrag auswerten |
| [`/studio/automationen`](../web/app/studio/automationen/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | `/automations` |
| [`/studio/avatare`](../web/app/studio/avatare/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | `/creators/me/avatar-packs` |
| [`/studio/beitraege`](../web/app/studio/beitraege/page.tsx) | [`StudioPosts`](Sources/StudioPosts.swift) · [`PostEditor`](Sources/PostEditor.swift) | Beiträge, Medien und Veröffentlichung |
| [`/studio/beitragsansicht`](../web/app/studio/beitragsansicht/page.tsx) | [`FanPreview`](Sources/FanPreview.swift) | Beitragsdarstellung konfigurieren |
| [`/studio/bestellungen`](../web/app/studio/bestellungen/page.tsx) | [`OrderStudio`](Sources/OrderStudio.swift) | Bestellungen bearbeiten |
| [`/studio/bindung`](../web/app/studio/bindung/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | Treueprämien, Willkommensfolge und Rückgewinnung |
| [`/studio/calls/[[...id]]`](../web/app/studio/calls/%5B%5B...id%5D%5D/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`DeskLinkedView`](Sources/DeskLinks.swift) · [`DeskDetail`](Sources/DeskRecords.swift) | Termine, Angebote und Verfügbarkeit |
| [`/studio/chat`](../web/app/studio/chat/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) | `/forums?kind=chat` |
| [`/studio/chat/[id]`](../web/app/studio/chat/%5Bid%5D/page.tsx) | [`LinkedRecord`](Sources/DeskLinks.swift) · [`DeskDetail`](Sources/DeskRecords.swift) | Kanal verwalten |
| [`/studio/chat/neu`](../web/app/studio/chat/neu/page.tsx) | [`LinkedRecord`](Sources/DeskLinks.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | Kanal erstellen |
| [`/studio/design`](../web/app/studio/design/page.tsx) | [`DesignStudio`](Sources/DesignStudio.swift) | Farben, Schriften und Erscheinungsbild |
| [`/studio/discord`](../web/app/studio/discord/page.tsx) | [`ExternalConnections`](Sources/StudioSpecial.swift) · [`DeskRecords`](Sources/DeskRecords.swift) | Discord verbinden und Rollen zuordnen |
| [`/studio/domain`](../web/app/studio/domain/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | `/domains` |
| [`/studio/einnahmen`](../web/app/studio/einnahmen/page.tsx) | [`StudioIncome`](Sources/StudioSubpages.swift) · [`StudioVerification`](Sources/StudioSubpages.swift) · [`DeskDetail`](Sources/DeskRecords.swift) | Guthaben, Auszahlungen, Filter und Erstattungen |
| [`/studio/einstellungen`](../web/app/studio/einstellungen/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | `/creators/me` |
| [`/studio/empfehlungen`](../web/app/studio/empfehlungen/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | Empfehlungen und separates Fanprogramm |
| [`/studio/erweiterungen`](../web/app/studio/erweiterungen/page.tsx) | [`StudioExtensions`](Sources/StudioExtensions.swift) · [`ExtensionsDesk`](Sources/StudioSpecial.swift) · [`EpisodeExtensionGuide`](Sources/EpisodeExtensionGuide.swift) · [`ExtensionProbe`](Sources/AccountTools.swift) | Berechtigungen, Schlüssel und OBS-Erweiterung |
| [`/studio/exporte`](../web/app/studio/exporte/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`FileButton`](../ios/Ovateo/Member/ContentViews.swift) | Exporte erstellen und herunterladen |
| [`/studio/forum`](../web/app/studio/forum/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`CommunityDesk`](Sources/StudioSpecial.swift) | Foren verwalten |
| [`/studio/forum/[id]`](../web/app/studio/forum/%5Bid%5D/page.tsx) | [`LinkedRecord`](Sources/DeskLinks.swift) · [`DeskDetail`](Sources/DeskRecords.swift) · [`WikiDesk`](Sources/StudioSpecial.swift) | Forendetails und Wiki |
| [`/studio/forum/auswertung`](../web/app/studio/forum/auswertung/page.tsx) | [`StudioReport`](Sources/StudioReports.swift) | Forum-Statistik |
| [`/studio/forum/meldungen`](../web/app/studio/forum/meldungen/page.tsx) | [`CommunityDesk`](Sources/StudioSpecial.swift) | Moderationszentrale |
| [`/studio/forum/neu`](../web/app/studio/forum/neu/page.tsx) | [`LinkedRecord`](Sources/DeskLinks.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | Forum erstellen |
| [`/studio/highlights`](../web/app/studio/highlights/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`DeskDetail`](Sources/DeskRecords.swift) | Videoquellen und Highlight-Suche |
| [`/studio/highlights/[id]`](../web/app/studio/highlights/%5Bid%5D/page.tsx) | [`DeskDetail`](Sources/DeskRecords.swift) · [`HighlightCuts`](Sources/HighlightCuts.swift) | Clips, Zuschnitt, Untertitel und Download |
| [`/studio/kalender`](../web/app/studio/kalender/page.tsx) | [`EditorialCalendar`](Sources/EditorialCalendar.swift) | Redaktionskalender |
| [`/studio/kanaele`](../web/app/studio/kanaele/page.tsx) | [`ExternalConnections`](Sources/StudioSpecial.swift) | Kanäle verknüpfen |
| [`/studio/knoepfe`](../web/app/studio/knoepfe/page.tsx) | [`BuyButtonStudio`](Sources/CreatorTools.swift) | Kaufbuttons |
| [`/studio/kommentare`](../web/app/studio/kommentare/page.tsx) | [`StudioComments`](Sources/StudioSubpages.swift) · [`ModeratedComment`](Sources/StudioSubpages.swift) · [`CommunityDesk`](Sources/StudioSpecial.swift) | `/comments` |
| [`/studio/kooperationen`](../web/app/studio/kooperationen/page.tsx) | [`MacCreatorCollaboration`](Sources/MarketPages.swift) · [`SponsorCampaignHandoff`](Sources/SponsorPlanning.swift) | Kooperationen für Creator |
| [`/studio/kurse`](../web/app/studio/kurse/page.tsx) | [`CourseCatalog`](Sources/CourseWorkshop.swift) | Kurse verwalten |
| [`/studio/kurse/[courseId]`](../web/app/studio/kurse/%5BcourseId%5D/page.tsx) | [`CourseWorkshop`](Sources/CourseWorkshop.swift) · [`LessonEditor`](Sources/LessonEditor.swift) | Module, Lektionen und Quiz |
| [`/studio/kurzlinks`](../web/app/studio/kurzlinks/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | `/tracking-links` |
| [`/studio/links`](../web/app/studio/links/page.tsx) | [`StudioLinkPages`](Sources/StudioLinkPages.swift) · [`LinkStudioDraft`](Sources/StudioLinkPages.swift) · [`LinkDraftArchive`](Sources/LinkDraftArchive.swift) · [`LinkPreviewSurface`](Sources/StudioLinkPreview.swift) · [`StudioLinkQR`](Sources/StudioLinkPages.swift) · [`LinkBlockList`](Sources/LinkPageBlocks.swift) · [`LinkImportView`](Sources/LinkImportView.swift) | Link-Seiten, Bausteine und Import |
| [`/studio/mitglieder`](../web/app/studio/mitglieder/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`MemberFilterBar`](Sources/Audience.swift) | Mitglieder filtern |
| [`/studio/mitglieder/[userId]`](../web/app/studio/mitglieder/%5BuserId%5D/page.tsx) | [`DeskDetail`](Sources/DeskRecords.swift) | Zugänge, Notizen und Nachrichten |
| [`/studio/postfach/[[...id]]`](../web/app/studio/postfach/%5B%5B...id%5D%5D/page.tsx) | [`CreatorMail`](Sources/CreatorMail.swift) · [`ConversationView`](../ios/Ovateo/Member/Conversation.swift) | Creator-Postfach und Gespräche |
| [`/studio/rabatte`](../web/app/studio/rabatte/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | `/promo-codes` |
| [`/studio/rundnachrichten/[[...id]]`](../web/app/studio/rundnachrichten/%5B%5B...id%5D%5D/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) · [`ReachEstimate`](Sources/Audience.swift) | Rundnachrichten und Reichweite |
| [`/studio/sammlungen`](../web/app/studio/sammlungen/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | `/collections` |
| [`/studio/serien`](../web/app/studio/serien/page.tsx) | [`EpisodeStudio`](Sources/EpisodeStudio.swift) · [`EpisodeComposer`](Sources/EpisodeComposition.swift) · [`LiveDirector`](../ios/Ovateo/Member/LiveDirector.swift) | Folgen, Regie und Verkäufe |
| [`/studio/sprachen`](../web/app/studio/sprachen/page.tsx) | [`StudioLanguages`](Sources/StudioLanguages.swift) · [`StudioTranslation`](Sources/StudioLanguages.swift) | `/creators/me/translation` |
| [`/studio/stream-alerts`](../web/app/studio/stream-alerts/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) · [`StreamWindow`](Sources/StreamWindow.swift) | Alert-Widgets und Stream-Fenster |
| [`/studio/suche`](../web/app/studio/suche/page.tsx) | [`SEOStudio`](Sources/CreatorTools.swift) | Suche und Teilen |
| [`/studio/tarif`](../web/app/studio/tarif/page.tsx) | [`CreatorPlan`](Sources/PaymentsMac.swift) | Tarif und Rechnungen |
| [`/studio/team`](../web/app/studio/team/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | `/team` |
| [`/studio/umzug`](../web/app/studio/umzug/page.tsx) | [`PatreonMigrationStudio`](Sources/PatreonMigrationStudio.swift) | CSV, Stufen, Rabatt und Einladungen |
| [`/studio/vereinsheft`](../web/app/studio/vereinsheft/page.tsx) | [`ClubStudio`](Sources/ClubStudio.swift) · [`ClubImageDesk`](Sources/ClubImages.swift) · [`ClubStadiumLibrary`](Sources/ClubStadiums.swift) | Vereinsheft erstellen und verwalten |
| [`/studio/versand`](../web/app/studio/versand/page.tsx) | [`ShippingStudio`](Sources/ShippingStudio.swift) | Versand und Rückgabe |
| [`/studio/website`](../web/app/studio/website/page.tsx) | [`WebsiteStudio`](Sources/WebsiteStudio.swift) · [`WebsiteInspector`](Sources/WebsiteInspector.swift) · [`WebsitePreview`](Sources/WebsitePreview.swift) · [`WebsiteCanvas`](Sources/WebsiteCanvas.swift) · [`WebsiteArchiveControls`](Sources/WebsiteArchive.swift) | Gestaltung, Vorschau und Archiv |
| [`/studio/werben`](../web/app/studio/werben/page.tsx) | [`CreatorReferrals`](Sources/CreatorReferrals.swift) | Creator-Partnerprogramm |
| [`/studio/wunschliste`](../web/app/studio/wunschliste/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | `/wishlist` |
| [`/studio/ziel`](../web/app/studio/ziel/page.tsx) | [`DeskRecords`](Sources/DeskRecords.swift) · [`StudioEditor`](Sources/StudioEditor.swift) | `/funding-goals` |

## Team und persönliche Übersicht (4)

| Webmuster | SwiftUI und beteiligte Typen | Schwerpunkt |
|---|---|---|
| [`/team`](../web/app/team/page.tsx) | [`TeamSwitcher`](Sources/Studio.swift) | Einladungen und Arbeitsbereich |
| [`/termin`](../web/app/termin/page.tsx) | [`MacPrivateLink`](Sources/PrivateLinks.swift) · [`PrivateLinkView`](Sources/PrivateLinks.swift) · [`LinkBooking`](../ios/Ovateo/Member/CreatorLinks.swift) | Termin einer Link-Seite per Link öffnen |
| [`/uebersicht`](../web/app/uebersicht/page.tsx) | [`HomeView`](Sources/MacFanHome.swift) | Feed und persönliche Übersicht |
| [`/warteliste`](../web/app/warteliste/page.tsx) | [`PrivateLinkView`](Sources/PrivateLinks.swift) · [`InvitationView`](../ios/Ovateo/Member/StoreView.swift) | Warteliste bestätigen oder verlassen |

<!-- Ende der erzeugten Übersicht -->

## Prüfprotokoll für Build 17 vom 29. Dezember 2026

Die [Unterseitenübersicht](Unterseiten.md) hält die geprüften Funktionen pro Web-Seitenmuster fest. Alle 160 Muster haben einen nativen Einstieg. 147 davon wurden in den Tests für Studio, Verwaltung, Mitglieder und öffentliche Ansichten geladen. Für die übrigen 13 prüfen [eigene Tests](Tests/ExternalPageTests.swift) private Ansichten, Rücksprünge und die Startbestätigung für Übertragungen.

| Prüfung | Ergebnis |
|---|---|
| macOS | 333 XCTest-Tests bestanden, darunter Wiederherstellung mit Rückgängig und Wiederholen, Buchungskonflikte und Vorschau für verschiedene Rollen. |
| Lokale API | 75 Anfragen in vier Rollen und ein simulierter Stripe-Kauf. Der Server wies einen veralteten Speicherstand und den Zugriff ohne passende Teamrolle wie erwartet zurück. |
| Web, Kernbibliothek und API | 107 Webtests, 197 Tests der Kernbibliothek und 197 ausgewählte API-Tests bestanden. |
| Editor und Sprache | 18 von Swift erzeugte Dokumente gegen das Webschema geprüft. Alle 3.520 erfassten Texte sind den sieben Sprachkatalogen zugeordnet. |
| Sponsoring | Das Webformular konnte beide Beispieldokumente aus den [Mac-Tests](Tests/SponsorFileTests.swift) unverändert einlesen und wieder ausgeben. Der Webteil ist lokal. Die Dateien enthalten Klartext. |
| Installation | Die App aus dem schreibgeschützt eingebundenen DMG hat die Signatur-, Ticket- und Gatekeeper-Prüfungen bestanden. Build 17 ist aus dem Programme-Ordner gestartet. Der Finder erkennt `.ovateobrief`. |

Das Ergebnis belegt die geprüften Abläufe mit Testdaten. Echte Anmeldungen bei externen Konten, Zahlungsabwicklung, Zustellung von E-Mail und Push, Übertragungen zwischen Geräten und das Publizieren im Produktivsystem bleiben unbestätigt.

SHA-256 des geprüften DMG `0fb00b3cb932326e8983be8c3582ed53d6a93bd6b6bb28abdaddfa6d846c3c4f`.

## Was Build 15 ergänzt

### Vergleich der Funktionen

Bei der Zuordnung der Web-Seiten allein bleiben Fehler innerhalb einer Ansicht unentdeckt. Für diesen Build wurden deshalb auch Berechtigungen, Reihenfolgen, Rückkehr von der Zahlung und gespeicherte Änderungen geprüft.

| Funktion | Verhalten auf dem Mac | Prüffälle |
|---|---|---|
| Website und Studio | Im ersten sichtbaren Titelbereich der Startseite lassen sich Folgen und Nachricht einzeln einblenden, positionieren und ausrichten. Die Auswahl bleibt beim Vorlagenwechsel erhalten. Soziale Profile erscheinen automatisch einmal. Gibt es keinen Titelbereich, stehen die Aktionen am Seitenende. | [Titelbereiche](Tests/WebsiteAreaTests.swift) und [Vorlagen](Tests/WebsiteTests.swift) |
| Mitgliedschaften und weitere Angebote | Manuell gewählte Stufen behalten ihre Reihenfolge. Das Slider-Limit gilt für die gesamte Auswahl. Die Rollenvorschau berücksichtigt zugelassene Stufen und sperrt Kaufaktionen. | [Auswahl und Limits](Tests/WebsiteOfferSelectionTests.swift) |
| Creator-Website | Live-Links, Unterstützung, Serien, Ziele, Empfehlungen und Media-Kit sind auf der Website erreichbar. Für die externen Streams öffnet sich die Plattform über den Systemlink. | [Darstellung und Links](Sources/WebsiteExtras.swift) |
| Kasse und Mitgliedschaften | Währung, Intervall, Gutschein, Trinkgeld und Gastkauf, Fortsetzung nach Anmeldung, erneute Preisbestätigung beim Wechsel, Prüfung des Zahlungsstatus und der Rückgabe. | [Zahlung und Versand](Tests/PaymentJourneyTests.swift) |
| Kooperationen und Creator-Tarif | Reservierungsfristen prüfen, bezahlte Aufträge zuordnen, Umsatzschwellen vergleichen und Preis vor dem Wechsel erneut prüfen. | [Sponsoring und Tarife](Tests/PaymentJourneyTests.swift) |
| Team und Administration | Die App berücksichtigt alle 16 Kombinationen der vier Teamrollen und die Bestätigung des zweiten Faktors in der aktuellen Sitzung. Die Moderation öffnet die Foren- und Chatlisten. Einstellungen einzelner Bereiche bleiben beim Inhaber. Rollenwechsel verwerfen nicht mehr zulässige Formulare. | [Rechtematrix](Tests/DeskPermissionsTests.swift) und [Regeln der Webversion](../web/lib/team.ts) |
| Moderation und Zahlungen | Meldungen übernehmen, verwerfen oder Inhalte sperren. Bereits erledigte und ausstehende Rückzahlungen reduzieren den verfügbaren Erstattungsbetrag. | [Verwaltung](Tests/DeskPermissionsTests.swift) |
| Live, Termine und Gespräche | OBS-Quellen, Testmeldungen, erneute Wiedergabe, Adresswechsel, Zeitplan und Kalender, Kamera-Vorschau und Mikrofonwahl pro Gespräch. Der erste Wechsel vom Standardmikrofon zu einem bestimmten Gerät im aktiven Gespräch erfordert einen bestätigten Wiedereintritt und beendet eine laufende Bildschirmfreigabe. | [Regie und Gespräche](Tests/LiveSourceTests.swift) und [Audioanbindung](Sources/MacCallAudio.m) |

### Testaufbau

Die [vier nativen Abläufe](Tests/BackendContractTests.swift) verwenden die Swift-Clients der App, [lokale HTTP-Anfragen](Scripts/MacContract.test.mts), die Fastify-Routen der Web-API und eine [temporäre Datenbank](Scripts/isolated-tests.sh). Sie simulieren Inhaber, Redaktionsmitglied, Käufer und Gast. Die Testumgebung stellt die Identitäten bereit und simuliert den Zahlungsdienst.

- Zwei Bearbeitungen desselben Entwurfs führen zum erwarteten Versionskonflikt. Entwurf, Rollenvorschau, Veröffentlichung und Wiederherstellung bleiben getrennt.
- Ein Teammitglied tritt bei, wechselt den Arbeitsbereich und verlässt das Team wieder. Die API verweigert der Redaktion die Website-Verwaltung.
- Der gekaufte Beitrag bleibt bis zur Bestätigung gesperrt. Erst die Testbestätigung schaltet ihn frei.
- Alert- und Overlay-Quellen lassen sich anlegen, ändern, mit neuen Adressen versehen und wieder löschen.

### Ergebnisse vom 29. Dezember 2026

| Prüfung | Ergebnis |
|---|---|
| macOS mit Xcode auf Apple Silicon | Alle 258 Testfälle bestanden, einschliesslich der vier Abläufe mit 57 Anfragen an die lokale API. Die zweimal eingereichte Bestellung erzeugte genau einen simulierten Stripe-Vorgang. |
| Weboberfläche und gemeinsame Logik | Alle 103 Webtests und 197 Tests der gemeinsamen Logik bestanden. |
| Server | Im Gesamtlauf bestanden 741 von 742 Tests. Der erste Demo-Creator-Test überschritt das Limit von 60 Sekunden. Anschliessend bestanden alle drei Tests dieser Datei bei unverändertem Limit in zwei getrennten Läufen. Die 12 Website-API-Tests bestanden auch nach der letzten Erweiterung der Kontaktbuttons. |
| Editor und Vorlagen | Das Web-Schema akzeptierte die 17 nativen Vorlagen und ein weiteres Dokument mit allen 19 Bausteintypen. Die Kontaktposition blieb in allen 16 Vorlagen mit Inhalt erhalten. |
| Seiten und Formulare | Der Abgleich erfasste 160 Web-Seitenmuster. Der neu aus den API-Definitionen erzeugte Katalog entsprach den 261 mitgelieferten Formularen. |
| Sprachen | 3.261 Oberflächentexte sind zugeordnet. Alle sieben Zeichenkataloge liessen sich fehlerfrei lesen. |
| Öffentliche Dienste | Die Prüfungen für Apple- und Google-Anmeldung, Sponsoring, 14 Hilfsvideos, Domainzuordnung bei Ovateo und im Apple-Cache sowie den Rücksprung von Stripe bestanden. |

Die Serverprüfungen verwendeten einen frisch generierten Prisma-Client für das aktuelle Projektschema. Ältere Durchläufe mit einem veralteten lokalen Client oder ausgelagerten Testdateien waren fehlerhaft. Die lokale Prüfroutine kontrolliert den Stand des Clients jetzt vor dem Start. Sie nimmt keine Migration an einer bestehenden Datenbank vor.

### Installationsprüfung für Build 15

Am 29. Dezember 2026 wurde die Universal-App mit Developer ID signiert, von Apple notarisiert und aus dem [Installationsabbild](dist/Ovateo.dmg) installiert. Gatekeeper akzeptierte die App. Die Prüfung umfasste den Finder-Hintergrund in beiden Auflösungen, die Symbolpositionen, die Signatur, den Notarisierungsnachweis, die Sandbox, die Push- und Domainberechtigungen, die sechs Schriften und die Sprach- und Hilfekataloge. Alle 31 Binärdateien waren für Apple Silicon und Intel enthalten. Der lokale Spielstandleser bestand den Vergleich für neun FM-Versionen. Der gemeinsame Swift-Code bestand auch die Typprüfung für den iOS-Simulator.

Der Start aus dem Programme-Ordner wurde auf Apple Silicon bestätigt. Die installierte ausführbare Datei entspricht der von Apple freigegebenen Fassung. Die Intel-Ausgabe wurde auf ihre Architektur und Signatur geprüft. Ein Start auf einem zweiten Intel-Mac war nicht Teil des Tests.

Das DMG hat die SHA-256-Prüfsumme `3df974eef7ecf19981d816e0d85e12d67c8329cf4d41aa85befcf734784ae97f`.

### Aussagegrenzen

Die automatische Prüfung deckt ausgewählte Abläufe und Fenstergrössen ab. Sie belegt keine vollständige Gleichheit jedes Zustands mit der Webversion. Der Zugriff auf externe Plattformen, die Stripe-Zahlung und die Identitätsprüfung erfolgen weiterhin über Systemdialoge oder den Standardbrowser. Die öffentliche Erreichbarkeit von Anmelde- und Rückkehradressen prüft keine erfolgreiche Anmeldung mit einem echten Benutzerkonto.

Ausstehend bleiben die Prüfung der tatsächlichen Zahlung und Erstattung samt Webhook, die Zustellung von E-Mail und Push, externe Kontoverknüpfungen, ein Gespräch zwischen zwei Geräten mit Kamera, Mikrofon, Bildschirmfreigabe und TURN, die Wiedergabe in OBS sowie die manuelle Abnahme aller Rollen und Sprachfassungen. Der lokale Audiotest erzeugte eine Peer-Verbindung ohne Aufnahme und prüfte die Gerätewahl. An Produktivkonten wurden für die Tests keine Änderungen vorgenommen.


## Was Build 14 bei der Bedienung ergänzt

Am 29. Dezember 2026 bestanden alle 225 macOS-Tests. Das gemeinsame Website-Schema akzeptierte die 17 mit Swift erzeugten Vorlagen und ein Dokument mit allen 19 Bausteintypen. Für alle 3.148 erfassten Oberflächentexte lagen Einträge in den sieben Sprachdateien vor.

Im zweiten Schritt wurden auch Aktionen innerhalb der Seiten mit der macOS-App verglichen. Dabei fielen beispielsweise Teamaktionen und die Warteliste auf, obwohl die zugehörigen Seiten bereits erreichbar waren. Diese Tabelle trennt die Prüfungen für einzelne Abläufe von der Zuordnung weiter oben.

| Bereich | Was sich am Mac prüfen lässt | Beleg |
|---|---|---|
| Website | Als Inhaber im Studio eine Vorlage wählen, Seiten anlegen, Blöcke und Anker verschieben, Änderungen zurücknehmen, Entwurf sichern und eine frühere Version öffnen. Bei einem Versionskonflikt bleiben lokale Änderungen erhalten. | [Tests des Editors](Tests/WebsiteTests.swift) und [gemeinsames Web-Schema](Scripts/Website.mts) |
| Rollen und Archiv | Zwischen Besucher, Follower und Mitglied wechseln. Die Vorschau öffnet nur die für die Rolle gelieferten Ziele. Die Filter berücksichtigen Zugriff, Typ, Jahr und Wiedergabefortschritt. | [Vorschau](Sources/WebsitePreview.swift) und [Filter](Sources/WebsiteArchive.swift) |
| Creator-Profil | Mitgliedschaften ohne Bild sowie unterschiedlich lange Texte vergleichen, Karten auf schmalen und breiten Fenstern durchblättern und zum Lesemodus wechseln. | [Darstellungsprüfungen](Tests/ProfilePresentationTests.swift) und [Artikel](Tests/MacArticleTests.swift) |
| Angebote, Warenkorb und Kasse | Varianten, Lieferdaten, Geschenke, verfügbare Stückzahlen, Preisänderungen und gemischte Warenkörbe prüfen. Für die Zahlung öffnet sich Stripe. Der Rücksprung allein gilt nicht als Zahlungsbestätigung. | [Shop](Tests/ShopParityTests.swift) und [Angebote](Tests/OfferTests.swift) |
| Teams | Einladungen annehmen oder ablehnen, mit bestätigtem zweiten Faktor wechseln, laufende und pausierte Teams verlassen. Der Austritt aus dem aktuellen Team führt zurück zur eigenen Übersicht. | [Arbeitsbereiche](Tests/TeamTests.swift) |
| Mitglieder | Suchfilter, Leseliste, geschützte Inhalte, Benachrichtigungen, Podcast-Links, Moderatorensuche, Sammelaktionen und frühere Wiki-Versionen prüfen. | [Mitgliederbereiche](Tests/MemberWorkspaceTests.swift) |
| Folgen und Live-Regie | Entwurf duplizieren, Veröffentlichung prüfen, Umfragen und Angebote steuern, Serverzeit berücksichtigen und Ausschnitte festlegen. | [Folgen](Tests/EpisodeStudioTests.swift) und [Ausschnitte](Tests/HighlightCutsTests.swift) |
| Wechsel von Patreon | CSV einlesen, Mitgliedsstufen zuordnen und Einladungen vorbereiten. Der eigentliche Versand muss bestätigt werden. | [Import](Tests/PatreonMigrationTests.swift) |
| Sponsoring | Mehrmonatige Laufzeiten, Exklusivität, Folgebuchungen und die Zustimmung zu Kampagnen prüfen. | [Marktplatz](Tests/MarketParityTests.swift) |
| Startseite | Im Menü **Über Ovateo** den Tarifrechner und die Beispiele öffnen. Die Berechnung verwendet die gelieferten Tarifdaten. | [Startseite](Tests/PlatformHomeTests.swift) |

### Grenzen der Prüfung

- Die erste Verbindung externer Konten wie Discord oder Streaming-Dienste läuft über den Standardbrowser. Für einzelne dynamische Meldungen ist weiterhin deutscher Text möglich.
- Die SwiftUI-Ansichten passen sich an die Breite des Mac-Fensters an. Schriftumbruch, Abstände und Systemdialoge können von der Browserdarstellung abweichen.
- Die Rollenvorschau verwendet schreibgeschützte Ansichten. Bei externen Links und einigen Aktionszielen zeigt sie das Ziel an. Sie sendet keine Nachrichten und schliesst keine Käufe ab.
- Tests mit simulierten Antworten prüfen unter anderem die Daten für die Veröffentlichung, den Versionskonflikt, den Teamwechsel und die Kasse. Es wurden keine öffentlichen Seiten geändert, Einladungen versandt, Teams verlassen oder echte Zahlungen ausgelöst.
- Die öffentlichen Prüfungen betreffen die Weiterleitungen zu Apple und Google, die Rückkehr von Stripe, die Domainzuordnung, den Beitragsabruf, Sponsoring und die Videohilfe. Eine Anmeldung mit jeder Rolle und ein echter Livestream sind darin nicht enthalten.

### Installationsprüfung für Build 14

Die Universal-App für Apple Silicon und Intel läuft ab macOS 14. Beim Paketbau wurden die Ergebnisse des lokalen Spielstandlesers für alle neun unterstützten FM-Versionen mit synthetischen Daten gegen das Web-Schema geprüft. Die Prüfung aus dem eingebundenen Image umfasste Finder-Layout, Signatur, Apple-Notarisierung, Gatekeeper, beide Architekturen für 31 Binärdateien, Sprachkataloge, Schriften und den Inhalt des Leserarchivs. Nach der Installation wurde der vollständige Start von Build 14 aus dem Programme-Ordner bestätigt.

Die SHA-256-Prüfsumme des damaligen Installationsabbilds von Build 14 lautet `cef9c14bffb8f3ac97b76080d626fec33854a699881e0cceeed4cd8ce693b338`.
