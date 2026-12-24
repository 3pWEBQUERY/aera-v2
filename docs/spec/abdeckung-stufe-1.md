# Abdeckung der Stufe 1

Jede Anforderung der Stufe 1 aus `PRD-v2.md` mit den Tabellen aus `schema.sql` und den Operationen aus `openapi.yaml`. Die Spalte «Ausserhalb» nennt, was Web, Worker oder ein externer Dienst übernimmt.

Ergebnis: 99 von 99 Anforderungen haben mindestens eine Operation. 96 haben eigene Tabellen; MB-3, MB-4 und MB-6 brauchen keine. Das belegt die Zuordnung, nicht die spätere Umsetzung.

| ID | Anforderung | Tabellen | API-Operationen | Ausserhalb |
| --- | --- | --- | --- | --- |
| S-1 | Seite unter eigener Subdomain direkt nach der Registrierung (https://creatorX.domain.com) | `creators`, `pages` | `checkHandle`, `getMyCreator`, `updateMyCreator`, `publishCreator`, `getPublicPage` | Subdomain-Zuordnung im Web |
| S-2 | Eigene Domain mit automatischem TLS-Zertifikat | `custom_domains` | `listDomains`, `addDomain`, `getDomain`, `deleteDomain`, `checkDomain`, `resolveHost`, `listCertificateDomains` | Zertifikat holt der eigene Server bei Let's Encrypt, später Cloudflare; Worker prüft DNS und Zertifikat |
| S-3 | Baukasten mit Abschnitten (Kopf, Über mich, Angebote, Beiträge, Kurse, Termine, FAQ), frei anzuordnen | `page_sections` | `getPage`, `updatePage`, `getPublicPage` |  |
| S-4 | Design: Farben, Schrift, Logo, heller und dunkler Modus | `themes` | `getTheme`, `updateTheme`, `getPublicPage` |  |
| S-5 | Kompakte Link-Seite für das Profil in sozialen Netzwerken, mit allen Angeboten | `page_sections`, `pages` | `getPage`, `updatePage`, `getPublicPage` |  |
| S-6 | Suchmaschinen: eigene Titel und Beschreibungen, strukturierte Daten, Sitemap, Vorschaubilder | `media_variants`, `pages`, `posts` | `getPage`, `updatePage`, `getPublicPage`, `getSitemapEntries` | Strukturierte Daten und Sitemap rendert das Web |
| S-7 | Hinweis «Erstellt mit …» im Seitenfuss, im Pro-Tarif abschaltbar | `creator_plans`, `plans`, `themes`, `video_usage_monthly` | `updateTheme`, `getPublicPage`, `listPlans`, `getVideoUsage`, `changePlan`, `getPlan`, `previewPlanChange`, `listPlanInvoices` | Prüfung des Tarifs in der API |
| I-1 | Beitragstypen: Text, Bild und Galerie, Video, Audio, Datei, Umfrage, Link | `media_assets`, `poll_options`, `poll_votes`, `polls`, `post_blocks`, `post_media`, `posts` | `createUpload`, `completeUpload`, `getMedia`, `createPost`, `getPostDraft`, `votePoll` |  |
| I-2 | Zugriff und Preis je Beitrag einzeln einstellbar | `entitlements`, `post_access_rules` | `createPost`, `updatePost` |  |
| I-3 | Vorschau für Gesperrtes hinter Milchglas | `post_access_rules` | `listPublicPosts` |  |
| I-4 | Entwürfe, Zeitplanung, früherer Zugang für höhere Stufen über ein Startdatum je Zugangsregel | `post_access_rules`, `posts` | `listMyPosts`, `createPost`, `deletePost`, `restorePost`, `publishPost`, `unschedulePost` | Worker veröffentlicht geplante Beiträge jede Minute; spätere Regeln öffnet `can_access` von selbst |
| I-5 | Sammlungen, Serien, Schlagworte, Suche | `collection_posts`, `collections`, `post_tags`, `posts`, `tags` | `listPublicPosts`, `listPublicCollections`, `listMyPosts`, `listCollections`, `createCollection`, `updateCollection`, `deleteCollection`, `listTags` |  |
| I-6 | Video mit adaptivem Streaming, Kapiteln und Untertiteln | `media_assets`, `media_captions`, `plans`, `video_usage_monthly`, `webhook_events` | `createUpload`, `getMedia`, `updateMedia`, `addCaption`, `deleteCaption`, `createMediaLink`, `getVideoUsage` | Umwandlung im Worker auf dem eigenen Server |
| I-7 | Kommentare, Reaktionen, Anpinnen | `comments`, `posts`, `reactions` | `pinPost`, `unpinPost`, `listComments`, `createComment`, `updateComment`, `deleteComment`, `reactToPost`, `removePostReaction`, `reactToComment`, `removeCommentReaction` |  |
| I-8 | Jeder Beitrag geht auf Wunsch als E-Mail an die berechtigten Fans | `email_messages`, `email_suppressions`, `follows`, `posts`, `webhook_events` | `unsubscribeEmail`, `publishPost`, `receiveEmailWebhook` | Versand im Worker |
| E-1 | Mitgliedschaftsstufen, monatlich und jährlich, mit Platzlimit und Vorteilsliste | `prices`, `subscriptions`, `tiers` | `listTiers`, `createTier`, `updateTier`, `archiveTier`, `createCheckout`, `changeSubscription` | Platzlimit prüft die API beim Checkout unter Sperre |
| E-2 | Kostenlose Follower-Stufe als E-Mail-Liste | `follows` | `followCreator`, `unfollowCreator`, `listMembers` |  |
| E-3 | Einzelfreischaltung eines Beitrags zum Festpreis | `order_items`, `orders`, `post_access_rules`, `prices` | `createPost`, `listPublicPosts`, `createCheckout` |  |
| E-4 | Freie Preiswahl mit Mindestpreis für Beiträge und Produkte | `order_items`, `prices`, `products` | `createPost`, `createProduct`, `updateProduct`, `getPublicProduct`, `createCheckout` |  |
| E-5 | Trinkgeld, einmalig, mit Nachricht | `order_items`, `orders` | `createCheckout` |  |
| E-6 | Digitale Produkte: Datei, Dateipaket, Lizenzschlüssel | `license_keys`, `media_assets`, `order_items`, `orders`, `product_files`, `products` | `createUpload`, `createMediaLink`, `listProducts`, `createProduct`, `getProduct`, `updateProduct`, `archiveProduct`, `addLicenseKeys`, `removeLicenseKeys`, `getProductDelivery`, `getPublicProduct`, `createCheckout`, `getOrder` |  |
| E-7 | Preise je Währung (CHF, EUR, USD) mit Umrechnungsvorschlag | `fx_rates`, `inbox_prices`, `prices`, `stripe_customers` | `createTier`, `updateTier`, `createProduct`, `updateProduct`, `suggestPrices`, `quoteCheckout` | Tageskurse der EZB holt der Worker |
| V-1 | Zugang je Beitrag: öffentlich, kostenlose Follower, eine oder mehrere Stufen, Einzelkauf | `follows`, `post_access_rules` | `createPost`, `getPostDraft`, `updatePost` |  |
| V-2 | Preisart: Festpreis oder freie Preiswahl mit Mindest- und Vorschlagspreis | `prices` | `createPost`, `updatePost` |  |
| V-3 | Paywall-Marke im Editor: Alles darüber ist frei, alles darunter gesperrt | `post_blocks` | `createPost`, `updatePost` |  |
| V-4 | Sperre je Medium: einzelne Bilder einer Galerie, einzelne Dateien oder Tonspuren frei oder gesperrt | `post_media` | `createPost`, `updatePost` |  |
| V-5 | Ansicht «als Nicht-Mitglied», «als Follower» und «als Stufe X» direkt im Editor | `post_access_rules` | `getPostDraft` | Im Editor rechnet das Web die Sicht aus dem ungespeicherten Stand |
| V-6 | Standardwerte je Seite, speicherbare Preisvorlagen, Massenänderung für mehrere Beiträge | `creators`, `pricing_templates` | `getMyCreator`, `updateMyCreator`, `createPost`, `bulkUpdatePosts`, `listPricingTemplates`, `createPricingTemplate`, `updatePricingTemplate`, `deletePricingTemplate` |  |
| V-7 | Preis und Zugang jederzeit änderbar | `entitlements`, `prices`, `sales_settings_log` | `updatePost`, `archivePost` |  |
| V-8 | Auswertung je Beitrag: Aufrufe, Anteil der Vorschau-Besucher, die kaufen, Umsatz, Herkunft | `order_items`, `post_stats_daily` | `getPostStats`, `recordVisit` |  |
| M-1 | Milchglas-Darstellung für gesperrten Text, Bilder, Galerien, Video, Audio und Dateien | `media_variants`, `post_blocks` | `listPublicPosts` | Darstellung im Web |
| M-2 | Text: frei lesbarer Anriss bis zur Paywall-Marke | `post_blocks` | `listPublicPosts` | Fülltext erzeugt das Web aus den Längen |
| M-3 | Bilder: vom Server erzeugte, stark weichgezeichnete Kleinfassung | `media_variants`, `post_media` | `completeUpload`, `listPublicPosts` | Fassungen erzeugt der Worker |
| M-4 | Video und Audio: weichgezeichnetes Standbild mit Dauer | `media_assets`, `media_variants` | `updateMedia`, `listPublicPosts` |  |
| M-5 | Galerien: Der Creator bestimmt, wie viele Bilder frei sichtbar sind | `post_media` | `createPost`, `updatePost`, `listPublicPosts` |  |
| M-6 | Dateien: Name, Typ und Grösse wahlweise sichtbar oder verborgen | `post_media`, `posts` | `createPost`, `updatePost`, `listPublicPosts` |  |
| M-7 | Einstellung je Seite und je Beitrag: Stärke des Milchglases in drei Stufen, Länge des Anrisses, sichtbare Angaben (Titel, Datum, Medienzahl, Dauer, Kommentarzahl) | `creators`, `media_variants`, `posts` | `getMyCreator`, `updateMyCreator`, `createPost`, `updatePost` | Ohne Paywall-Marke gibt `teaser_length` den Anfang des Textes frei; Titel und Datum sind immer zu sehen |
| M-8 | Sichtbarkeit je Beitrag wählbar: hinter Milchglas, nur Titel sichtbar oder für Nicht-Mitglieder ganz verborgen | `posts` | `listPublicPosts`, `createPost`, `updatePost` |  |
| M-9 | Fläche über dem Milchglas: Schloss-Symbol, eigener Text des Creators, Preis und Schaltfläche «Freischalten» oder «Mitglied werden» | `posts` | `createPost`, `updatePost`, `listPublicPosts` |  |
| M-10 | Nach dem Kauf löst sich das Milchglas ohne Neuladen der Seite auf | `entitlements` | `listPublicPosts`, `getCheckoutStatus`, `openRealtime` | Web hört auf /v1/realtime, Ausweichweg ist die Statusabfrage |
| M-11 | Suchmaschinen und Link-Vorschauen erhalten nur den freien Anriss | `posts` | `getSitemapEntries`, `listPublicPosts` | Auszeichnung als kostenpflichtig im Web |
| M-12 | Screenreader erhalten statt der Platzhalter den Hinweis «gesperrter Inhalt» mit Preis und Aktion | `post_blocks` | `listPublicPosts` | Text kommt aus accessible_label |
| D-1 | Postfach zwischen Creator und Fan | `conversations`, `inbox_settings`, `messages` | `getContactOptions`, `listConversations`, `startConversation`, `getConversation`, `listMessages`, `sendMessage`, `discardMessage`, `reactToMessage`, `getConversationFan`, `blockConversation`, `unblockConversation`, `getInboxSettings`, `updateInboxSettings`, `openRealtime` |  |
| D-2 | Bezahlte Nachricht: Der Fan zahlt für eine Nachricht mit Antwortfrist | `inbox_prices`, `inbox_settings`, `order_items`, `orders`, `paid_messages`, `refunds`, `transfers` | `createCheckout`, `getContactOptions`, `sendMessage`, `getInboxSettings`, `updateInboxSettings` | Cron erstattet nach Fristablauf |
| D-3 | Bezahlter Anhang: Der Creator sendet Bild, Video oder Datei gesperrt, der Fan schaltet gegen Preis frei | `entitlements`, `message_attachments`, `message_unlocks`, `order_items`, `orders` | `createMediaLink`, `createCheckout`, `listMessages`, `sendMessage` |  |
| D-4 | Postfach-Filter (bezahlt, unbeantwortet, Frist läuft ab), Vorlagen, Schnellantworten | `conversations`, `message_templates`, `paid_messages` | `listConversations`, `sendMessage`, `markConversationRead`, `listMessageTemplates`, `createMessageTemplate`, `updateMessageTemplate`, `deleteMessageTemplate` |  |
| SW-1 | Stream-Alerts als Browser-Quelle für OBS und Streamlabs: Trinkgeld, neue Mitglieder und Käufe mit eigenem Design und Ton | `alert_events`, `alert_rules`, `alert_widgets` | `listAlertWidgets`, `createAlertWidget`, `updateAlertWidget`, `deleteAlertWidget`, `rotateAlertToken`, `testAlert`, `listAlertEvents`, `repeatAlert`, `openAlertStream` | Darstellung in der Browser-Quelle |
| B-1 | Zahlungsrettung: gestaffelte Wiederholversuche, Nachricht mit Ein-Klick-Aktualisierung der Zahlungsart, 7 Tage Karenz mit Zugriff | `dunning_cases`, `email_messages`, `payment_methods`, `payments`, `subscription_events`, `webhook_events` | `listPaymentMethods`, `addPaymentMethod`, `updatePaymentMethod`, `getSubscription`, `retryPayment`, `getAnalytics`, `receiveStripeWebhook` | Wiederholversuche über Stripe Billing, Nachrichten und Ende nach 21 Tagen im Worker |
| B-2 | Kündigungsablauf fragt den Grund und bietet passend Pause, tiefere Stufe, persönlichen Rabatt oder Jahresabo an | `cancellation_feedback`, `offers`, `subscription_events`, `subscriptions` | `changeSubscription`, `submitCancelReason`, `acceptRetentionOffer`, `cancelSubscription`, `getAnalytics` |  |
| B-3 | Mitglieder pausieren selbst für 1 bis 3 Monate | `subscription_events`, `subscriptions` | `pauseSubscription`, `resumeSubscription` | Cron setzt das Abo fort |
| W-1 | Patreon-Import: Stufen und Mitgliederliste übernehmen, Einladung mit persönlichem Link und Wechselrabatt | `email_messages`, `import_members`, `import_tiers`, `imports`, `offers` | `createCheckout`, `listImports`, `createImport`, `getImport`, `updateImport`, `listImportMembers`, `inviteImportMembers`, `getInvite` | Über die Mitgliederdatei aus Patreon; ihre Schnittstelle setzt einen eigenen Zugang voraus |
| W-2 | Creator wirbt Creator: 12 Monate Anteil an der Plattformgebühr des geworbenen Creators, 20 % | `ledger_entries`, `referral_conversions`, `referral_links`, `transfers` | `getReferral` |  |
| W-3 | Herkunftsmessung: Kurzlinks, UTM-Parameter, Umsatz je Kanal | `analytics_daily`, `orders`, `privacy_consents`, `subscriptions`, `tracking_links` | `setPrivacyConsent`, `createCheckout`, `listTrackingLinks`, `createTrackingLink`, `archiveTrackingLink`, `followTrackingLink`, `recordVisit`, `getAnalytics` |  |
| F-1 | Ein Konto für alle Creator | `login_tokens`, `mfa_factors`, `oauth_accounts`, `passkeys`, `sessions`, `users` | `sendEmailLink`, `verifyEmailLink`, `listAuthProviders`, `startOauth`, `finishOauth`, `finishOauthForm`, `receiveAppleNotification`, `createPasskeyChallenge`, `verifyPasskey`, `verifyMfa`, `signOut`, `getMe`, `updateMe`, `listSessions`, `revokeSession`, `listPasskeys`, `addPasskey`, `createPasskeyRegistration`, `deletePasskey`, `startMfaSetup`, `confirmMfa` | Apple und Google über OAuth |
| F-2 | Checkout in höchstens drei Schritten, Gastkauf nur mit E-Mail möglich | `idempotency_keys`, `login_tokens`, `orders`, `users` | `verifyEmailLink`, `quoteCheckout`, `createCheckout`, `getCheckoutStatus` | Drei Schritte sind Aufgabe der Oberfläche |
| F-3 | Zahlungsarten: Karte, Apple Pay, Google Pay, TWINT, SEPA-Lastschrift | `orders`, `payment_methods`, `payments`, `stripe_customers`, `webhook_events` | `listPaymentMethods`, `addPaymentMethod`, `updatePaymentMethod`, `deletePaymentMethod`, `quoteCheckout`, `createCheckout`, `receiveStripeWebhook` | Eingabe direkt bei Stripe |
| F-4 | Bibliothek mit allen gekauften und abonnierten Inhalten, Fortsetzen an letzter Stelle | `content_progress`, `entitlements` | `createMediaLink`, `listOrders`, `getOrder`, `listLibrary`, `saveProgress` |  |
| F-5 | Mitgliedschaft in zwei Klicks pausieren, wechseln oder kündigen | `payments`, `subscriptions`, `tax_records` | `listOrders`, `listMyPayments`, `getReceipt`, `listSubscriptions`, `getSubscription`, `previewSubscriptionChange`, `changeSubscription`, `pauseSubscription`, `resumeSubscription`, `cancelSubscription` |  |
| F-6 | Benachrichtigungen per E-Mail, je Creator und Art einstellbar | `email_messages`, `notification_prefs` | `getNotificationPrefs`, `updateNotificationPrefs`, `unsubscribeEmail` |  |
| F-7 | Datenexport und Kontolöschung im Konto | `deletion_requests`, `export_jobs`, `users` | `requestDeletion`, `cancelDeletion`, `listExports`, `createExport`, `downloadExport` |  |
| F-10 | Mitgliederbereich als Start nach der Anmeldung | `creators`, `follows`, `posts`, `subscriptions` | `listFeed`, `listLibraryCreators`, `discoverCreators` |  |
| F-11 | Creator entdecken, auch ohne Konto | `creators` | `discoverCreators` |  |
| F-12 | Registrierung auf der Creator-Seite | `follows`, `login_tokens`, `users` | `sendEmailLink`, `verifyEmailLink` |  |
| ST-1 | Onboarding in fünf Schritten bis zum Entwurf der Seite | `creators` | `getOnboarding`, `saveOnboardingStep` |  |
| ST-2 | Startseite: Umsatz heute und im Monat, neue Mitglieder, offene Aufgaben mit Frist | `analytics_daily`, `paid_messages`, `subscription_events` | `getStudioHome` |  |
| ST-3 | Auswertungen: wiederkehrender Monatsumsatz, Umsatz je Erlösart und Beitrag, Kündigungsrate, gerettete Zahlungen, Herkunft | `analytics_daily`, `dunning_cases`, `ledger_entries`, `order_items`, `payments`, `post_stats_daily`, `subscription_events` | `getAnalytics` | Tageswerte berechnet der Worker |
| ST-4 | Mitgliederverwaltung: Liste, Filter, Segmente, Notizen | `entitlements`, `member_notes`, `member_segments`, `subscriptions` | `listMembers`, `getMember`, `addMemberNote`, `updateMemberNote`, `deleteMemberNote`, `grantAccess`, `revokeAccess`, `listSegments`, `createSegment`, `updateSegment`, `deleteSegment` |  |
| ST-5 | Einnahmen: Saldo, Auszahlungsplan, Gebühren je Zahlung, Export für die Buchhaltung | `creator_statements`, `export_jobs`, `fee_rules`, `ledger_entries`, `ledger_transactions`, `payments`, `payout_accounts`, `payouts`, `refunds`, `tax_records`, `transfers` | `getBalance`, `listCreatorPayments`, `refundPayment`, `getPayoutAccount`, `createPayoutAccount`, `updatePayoutSchedule`, `listPayouts`, `listStatements`, `getStatementPdf`, `listExports`, `createExport`, `receiveStripeWebhook` |  |
| ST-6 | Vollständiger Export: Mitglieder mit E-Mail, Inhalte, Umsätze | `export_jobs` | `listExports`, `createExport`, `downloadExport` |  |
| ON-1 | Registrierung per E-Mail-Link, Apple oder Google | `login_tokens`, `oauth_accounts`, `users` | `sendEmailLink`, `verifyEmailLink`, `startOauth`, `finishOauth`, `getOnboarding` |  |
| ON-2 | Schritt 1: Name, Adresse mit Prüfung der Verfügbarkeit und Geburtsdatum | `creators`, `imports` | `saveOnboardingStep`, `checkHandle`, `createImport` |  |
| ON-3 | Schritt 2: Creator-Typ als Mehrfachauswahl | `creators` | `saveOnboardingStep` |  |
| ON-4 | Schritt 3: Bereiche und Funktionen als Schalter, vorbelegt nach Creator-Typ | `creator_features` | `getOnboarding`, `saveOnboardingStep`, `listFeatures` |  |
| ON-5 | Schritt 4: Profilbild, Titelbild, Farbe mit Vorschau | `creators`, `themes` | `saveOnboardingStep`, `updateTheme`, `createUpload`, `getPublicImage` |  |
| ON-6 | Schritt 5: erstes Angebot mit Preisvorschlag | `tiers` | `getOnboarding`, `saveOnboardingStep`, `suggestPrices` |  |
| ON-7 | Jeder Schritt speichert sofort | `creators`, `sessions` | `getOnboarding`, `saveOnboardingStep` |  |
| ON-8 | Fortschrittsanzeige | `creators` | `getOnboarding`, `saveOnboardingStep` | Fortschrittsanzeige im Web |
| ON-9 | Creator unter 18: Die Einwilligung der gesetzlichen Vertretung folgt direkt nach Schritt 1 | `guardian_consents`, `login_tokens`, `users` | `updateMe`, `requestGuardianConsent`, `getGuardianConsent`, `viewGuardianConsent`, `decideGuardianConsent`, `viewGuardianPayout`, `createGuardianPayoutLink` |  |
| ON-10 | Auszahlung und Identitätsprüfung liegen ausserhalb des Onboardings | `creators`, `payout_accounts` | `getPublishState`, `getPayoutAccount`, `createPayoutAccount`, `createPayoutAccountLink`, `viewGuardianPayout`, `createGuardianPayoutLink` |  |
| ON-11 | Messung: Abbruchquote je Schritt und Zeit bis zum Entwurf | `analytics_daily`, `onboarding_events`, `privacy_consents` | `setPrivacyConsent`, `saveOnboardingStep`, `adminGetMetrics` |  |
| MB-1 | Die Seite öffnet im Bearbeitungsmodus mit dem Status «Entwurf, noch nicht öffentlich» | `creators` | `getPublishState`, `unpublishCreator`, `getPage` |  |
| MB-2 | Bearbeiten direkt auf der Seite: Texte und Bilder ändern, Abschnitte verschieben, hinzufügen, entfernen | `page_sections` | `updateMyCreator`, `getPage`, `updatePage` |  |
| MB-3 | Umschalter in der Kopfleiste: Seite, Studio, Als Fan ansehen | – | `getPublicPage`, `listPublicPosts` | Umschalter ist reine Oberfläche, keine eigene Tabelle |
| MB-4 | Knopf «Erstellen» in jeder Ansicht: Beitrag, Produkt, Stufe | – | `createPost`, `createTier`, `createProduct` | Knopf ist reine Oberfläche, nutzt posts, products und tiers |
| MB-5 | Checkliste bis zum Livegang: zweiten Faktor einrichten, Auszahlung einrichten (nur für bezahlte Angebote nötig), ersten Beitrag veröffentlichen, Stufen fertigstellen, Seite veröffentlichen | `payout_accounts`, `tiers` | `getPublishState`, `publishPost`, `createTier`, `getPayoutAccount` |  |
| MB-6 | Was im Onboarding erledigt wurde, ist in der Checkliste bereits abgehakt | – | `getPublishState` | Checkliste wird aus den vorhandenen Daten berechnet, keine eigene Tabelle |
| MB-7 | Leere Abschnitte zeigen den nächsten Schritt mit einer Schaltfläche | `page_sections` | `getPage` | Leere Abschnitte erkennt das Web |
| MB-8 | Veröffentlichen ist möglich, sobald die Pflichtpunkte erfüllt sind | `creators`, `guardian_consents`, `payout_accounts` | `getPublishState`, `publishCreator` |  |
| MB-9 | Nach der Veröffentlichung ersetzt eine Übersicht die Checkliste: Umsatz, neue Mitglieder, offene Aufgaben | `analytics_daily` | `getStudioHome` |  |
| SN-1 | Seitenleiste nach Aufgaben | `creator_features` | `listFeatures` | Reihenfolge und Handy-Leiste im Web |
| SN-2 | Die Navigation zeigt nur eingeschaltete Funktionen | `creator_features` | `listFeatures`, `setFeature` |  |
| SN-3 | Das Abschalten einer Funktion blendet sie aus und löscht keine Daten | `creator_features` | `listFeatures`, `setFeature` |  |
| A-1 | Creator-Prüfung: Stand der Identitätsprüfung bei Stripe, Sichtung der Seite vor der ersten Auszahlung | `creators`, `payout_accounts`, `transfers` | `createPayoutAccount`, `adminListCreators`, `adminGetCreator`, `adminReviewCreator`, `requestCreatorReview`, `getPayoutAccount` |  |
| A-2 | Automatische Prüfung jedes Uploads auf verbotene Inhalte, dazu Stichproben von Hand | `content_scans`, `media_assets` | `createUpload`, `completeUpload`, `adminListScans`, `adminApproveScans`, `adminDecideScan` | ClamAV (Viren) und Shield (bekannte Missbrauchsdarstellungen) im Worker, alles andere sichtet die Moderation von Hand |
| A-3 | Meldungen von Nutzern in einer Warteschlange mit Fristen | `platform_roles`, `reports` | `createReport`, `adminListReports`, `adminGetReport`, `adminUpdateReport` |  |
| A-4 | Massnahmen: Inhalt sperren, Konto sperren, Auszahlung anhalten, mit Begründung an den Betroffenen | `audit_log`, `creators`, `moderation_actions`, `platform_roles`, `transfers` | `adminListModerationActions`, `adminCreateModerationAction`, `adminLiftModerationAction` |  |
| A-5 | Meldeweg für Urheberrechtsverletzungen | `moderation_actions`, `reports` | `createReport`, `adminListReports`, `adminGetReport`, `adminUpdateReport`, `adminCreateModerationAction` |  |
| A-6 | Zahlungsübersicht: Rückbuchungen, Erstattungen, Betrugsverdacht | `disputes`, `payments`, `refunds` | `refundPayment`, `adminListRiskPayments`, `adminRefundPayment`, `receiveStripeWebhook` |  |
| A-7 | Support-Ansicht: Konto nur lesend einsehen, jeder Zugriff protokolliert | `audit_log`, `support_access_sessions` | `adminStartSupportSession`, `adminViewAccount`, `adminEndSupportSession` |  |
| A-8 | Plattform-Kennzahlen: Zahlungsvolumen, Plattformerlös, aktive Creator | `analytics_daily`, `ledger_entries` | `adminGetMetrics` |  |
| A-9 | Schalter für Funktionen, Gebührenregeln, Systemmeldungen | `feature_flags`, `fee_rules`, `plans`, `platform_roles`, `system_messages` | `getPublicPage`, `adminListFeatureFlags`, `adminSetFeatureFlag`, `adminListFeeRules`, `adminCreateFeeRule`, `adminEndFeeRule`, `listSystemMessages`, `adminListSystemMessages`, `adminCreateSystemMessage`, `adminEndSystemMessage` |  |
| A-10 | Unveränderbares Audit-Protokoll aller Admin-Aktionen | `audit_log`, `mfa_factors` | `adminListAuditLog` | Datenbank verhindert Ändern und Löschen |
| A-11 | Server ansehen: Platz, Auslastung, Dienste, Sicherung, Fassung, Warteschlangen, Fehler | keine | `adminGetServer` | Der Server schreibt den Bericht selbst, siehe deploy/vps |
| A-12 | Konten verwalten: alle Konten ansehen und suchen, anlegen, ändern, sperren, freischalten, löschen, Rechte im Admin-Bereich vergeben | `users`, `platform_roles`, `deletion_requests`, `moderation_actions`, `audit_log` | `adminListUsers`, `adminCreateUser`, `adminGetUser`, `adminUpdateUser`, `adminSuspendUser`, `adminUnsuspendUser`, `adminSignOutUser`, `adminSetUserRole`, `adminDeleteUser`, `adminKeepUser` | Den ersten Admin gibt es weiterhin nur über den Server |

## Abnahmekriterien der Stufe 1

| Nr. | Kriterium | Operationen | Stand |
| --- | --- | --- | --- |
| 1 | Seite mit Stufe und Beitrag in unter 15 Minuten | `saveOnboardingStep`, `createTier`, `createPost`, `createPayoutAccount`, `publishCreator` | Ende-zu-Ende-Test (`onboarding.spec.ts`, `area.spec.ts`), Auszahlung gegen eine Nachbildung; mit echtem Stripe im Testmodus offen |
| 2 | Mitgliedschaft mit Karte und TWINT | `createCheckout`, `getCheckoutStatus`, `receiveStripeWebhook` | Ende-zu-Ende-Test (`checkout.spec.ts`) gegen eine Nachbildung; Testkauf mit echtem Stripe offen |
| 3 | Zweites TWINT-Abo nutzt dieselbe Ermächtigung | `createCheckout` | Test (`checkout.test.ts`); Testkauf mit echtem Stripe offen |
| 4 | Einzelpreis sperrt Nicht-Käufer | `listPublicPosts`, `createMediaLink` | Tests (`media.test.ts`, `library.test.ts`, `checkout.spec.ts`) |
| 5 | Zahlungsrettung ohne Unterbruch | `addPaymentMethod`, `retryPayment`, `receiveStripeWebhook` | Tests (`payments.test.ts`, `memberships.test.ts`) |
| 6 | Pause für einen Monat | `pauseSubscription` | Test (`memberships.test.ts`) |
| 7 | Unbeantwortete bezahlte Nachricht wird erstattet | `createCheckout`, `sendMessage` | Tests (`payments.test.ts`, `paid-messages.test.ts`) |
| 8 | Beträge je Zahlung, Kontobuch ergibt null | `listCreatorPayments` | Tests (`payments.test.ts`, `finance.test.ts`), die Datenbank erzwingt die Summe null |
| 9 | Erstattung entzieht den Zugriff | `refundPayment`, `adminRefundPayment` | Tests (`payments.test.ts`, `refunds.test.ts`) |
| 10 | Doppelter Webhook bucht nur einmal | `receiveStripeWebhook` | Test (`payments.test.ts`) |
| 11 | Patreon-Import mit Einladungen | `createImport`, `updateImport`, `inviteImportMembers`, `getInvite` | Tests (`imports.test.ts`, `import.spec.ts`); mit einer echten Liste offen |
| 12 | Eigene Domain in 10 Minuten | `addDomain`, `checkDomain` | Tests (`domains.test.ts`, `domain.spec.ts`); mit einer echten Domain offen |
| 13 | Meldung, Sperre, Audit-Protokoll | `createReport`, `adminListReports`, `adminCreateModerationAction`, `adminListAuditLog` | Tests (`admin.test.ts`, `admin.spec.ts`) |
| 14 | Vollständiger Export | `createExport`, `downloadExport` | Tests (`creator-export.test.ts`, `exports.test.ts`) |
| 15 | Trennung zwischen Creatorn | alle | Test je Operation (`isolation.test.ts`); eine neue Operation ohne Beispieldaten lässt ihn scheitern |
| 16 | Barrierefreiheit | – | Prüfung mit axe in den Ende-zu-Ende-Tests aller Seiten |
