import SwiftUI

@main
struct MacApp: App {
    @NSApplicationDelegateAdaptor(MacDelegate.self) private var appDelegate
    @State private var session = Session(transport: OvateoTransport(), push: .shared)
    @State private var navigation = MacNavigation()

    @AppStorage(MacLanguage.preference) private var choice = ""
    private var language: String { MacLanguage.resolve(choice, account: session.member?.locale) }
    private func localized(_ key: String) -> String { MacLanguage.text(key, language) }

    private var application: some View {
        Root()
            .sponsorFileInbox()
            .environment(session)
            .environment(navigation).environment(\.locale, Locale(identifier: language))
            .frame(minWidth: 830, minHeight: 550)
            .tint(.ovateo)
            .preferredColorScheme(
                    session.member?.colorMode == "dark" ? .dark : session.member?.colorMode == "light" ? .light : nil)
    }

    var body: some Scene {
        Window("Ovateo", id: "main") {
            #if DEBUG
            if SecureStorage.isTesting { Color.clear } else { application }
            #else
            application
            #endif
        }
        .defaultSize(width: 1230, height: 825)
        .windowResizability(.contentMinSize)
        .commands {
            SidebarCommands()
            CommandGroup(replacing: .appSettings) {
                Button(localized("Einstellungen …")) { navigation.go("/profil") }.keyboardShortcut(",")
            }
            CommandMenu(localized("Gehe zu")) {
                ForEach(Array(MacNavigation.shortcuts.enumerated()), id: \.offset) { index, item in
                    Button(localized(item.name)) { navigation.go(item.path) }
                        .keyboardShortcut(KeyEquivalent(Character(String(index + 1))))
                }
                Button(localized("Sponsoring")) { navigation.go("/sponsoring") }
                Divider()
                Button(localized("Ovateo-Link öffnen …")) { navigation.enterLink = true }.keyboardShortcut("l")
                Button(localized("Creator suchen")) { navigation.search() }.keyboardShortcut("f")
                Button(localized("Aktualisieren")) { navigation.reload += 1 }.keyboardShortcut("r")
                Divider()
                if session.member != nil {
                    Button(localized("Abmelden")) { Task { await session.logout() } }.disabled(session.signingOut)
                } else {
                    Button(localized("Anmelden …")) {
                        session.signInPage = session.phase == .confirmation ? .code : .email
                    }
                }
            }
            CommandMenu(localized("Studio")) {
                if session.member?.creatorId != nil || session.member?.team != nil {
                    Button(localized("Übersicht")) { navigation.go("/studio") }.keyboardShortcut("0")
                    Divider()
                    ForEach(DeskArea.sections, id: \.name) { group in
                        let entries = group.areas.filter { $0.permits(session.member?.team) }
                        if !entries.isEmpty {
                            Menu(localized(group.name)) {
                                ForEach(entries) { area in
                                    Button(localized(area.name)) { navigation.go("/studio/" + area.path) }
                                }
                            }
                        }
                    }
                } else {
                    Button(localized("Creator werden")) { navigation.go("/studio") }
                }
            }
            CommandGroup(replacing: .help) {
                Button(localized("Ovateo-Hilfe")) { navigation.go("/hilfe") }
                ForEach(Routes.legal, id: \.self) { key in
                    Button(localized(MemberInfo.values["pages"][key].name)) { navigation.go("/" + key) }
                }
            }
        }
        Window("Ovateo Live", id: "stream") {
            StreamWindow().environment(navigation).environment(\.locale, Locale(identifier: language))
        }.defaultSize(width: 720, height: 480).windowResizability(.contentMinSize)
    }
}

private struct Root: View {
    @Environment(Session.self) private var session
    @Environment(MacNavigation.self) private var navigation
    @Environment(\.scenePhase) private var phase
    @Environment(\.openWindow) private var openWindow
    @State private var privateLink: MacPrivateLink?
    @State private var pending: MacEmailLink?
    @State private var identityReturn = false
    @State private var initialURL: URL?
    @State private var resolving: Task<Void, Never>?
    @State private var lastActive = Date.now
    var body: some View {
        @Bindable var session = session
        @Bindable var navigation = navigation
        Group {
            switch session.phase {
            case .checking:
                VStack(spacing: 24) {
                    Wordmark()
                    ProgressView()
                }
            case .unavailable(let error):
                NavigationStack {
                    ContentUnavailableView {
                        Label("Keine Verbindung", systemImage: "wifi.slash")
                    } description: {
                        Text(error)
                    } actions: {
                        if !session.shelf.stored.isEmpty { NavigationLink("Offline lesen") { OfflineView() } }
                        Button("Erneut versuchen") { Task { await session.verify() } }.buttonStyle(.borderedProminent)
                        Button("Abmelden", role: .destructive) { Task { await session.logout() } }
                    }
                }
            default:
                Desktop(session: session).id(session.member?.id)
            }
        }
        .task { if session.phase == .checking { await session.verify() } }
        .onChange(of: session.phase) { previous, value in
            if value == .confirmation { session.signInPage = .code }
            if value == .signedOut {
                if previous == .signedIn { navigation.pendingCampaign = nil }
                navigation.referredBy = nil
                navigation.stream = nil
                navigation.go("/entdecken")
            }
            if value == .signedIn {
                navigation.go(navigation.afterLogin ?? "/uebersicht")
                navigation.afterLogin = nil
            }
            if let initialURL, value == .signedOut || value == .signedIn {
                self.initialURL = nil
                Task { @MainActor in
                    await Task.yield()
                    receive(initialURL)
                }
            }
        }
        .onChange(of: session.member?.mfaVerified) { before, verified in
            if before == false, verified == true, let next = navigation.afterLogin {
                navigation.afterLogin = nil
                navigation.go(next)
            }
        }
        .onChange(of: phase) { _, value in
            if value != .active {
                lastActive = Date.now
            } else if session.member != nil && Date.now.timeIntervalSince(lastActive) > 60 {
                Task { await session.verify() }
            }
        }
        .sheet(item: $session.signInPage) { page in
            if page == .email || page == .register {
                MacSignIn(register: page == .register)
            } else {
                SignInView(page: page).frame(width: 490, height: 455)
            }
        }
        .sheet(isPresented: $navigation.enterLink) { LinkEntry(open: receive) }
        .sheet(item: $privateLink) { link in PrivateLinkView(link: link) }
        .onOpenURL { url in
            if url.isFileURL, url.pathExtension.lowercased() == "ovateobrief" {
                SponsorFileInbox.shared.open(url)
                return
            }
            receive(url)
        }
        .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { if let url = $0.webpageURL { receive(url) } }
        .alert("Identitätsprüfung", isPresented: $identityReturn) {
            Button("Schliessen", role: .cancel) {}
        } message: {
            Text(
                "Stripe übermittelt das Ergebnis direkt an Ovateo. Öffne den ursprünglichen Einwilligungslink erneut, falls du die Prüfung wiederholen möchtest."
            )
        }
        .sheet(item: $pending) { link in MacEmailLinkView(link: link) }
        .problem(Binding(
            get: { session.signInPage == nil ? session.issue : nil },
            set: { if session.signInPage == nil { session.issue = $0 } }))
        .environment(
            \.openURL,
            OpenURLAction { url in
                if Routes.belongsToOvateo(url) {
                    receive(url)
                    return .handled
                }
                return ["https", "mailto", "tel", "otpauth"].contains(url.scheme?.lowercased())
                    ? .systemAction : .discarded
            })
    }

    private func receive(_ url: URL) {
        if session.phase == .checking {
            initialURL = url
            return
        }
        resolving?.cancel()
        guard MacCheckout.isReturn(url) || MacLinks.accepts(url) else {
            if url.scheme == "https" { session.issue = APIError.rejected.localizedDescription }
            return
        }
        if MacLinks.home(url) {
            navigation.go("/")
            return
        }
        if MacLinks.identification(url) {
            identityReturn = true
            return
        }
        if HelpRoute(url) != nil {
            navigation.stack.append(MacPage(url: url, title: "Hilfe"))
            return
        }
        if Routes.primary(url), url.path == "/entdecken", url.query == nil {
            navigation.go("/entdecken")
            return
        }
        if let login = MacLoginLink(url) {
            login.activate(url, session: session, navigation: navigation)
            return
        }
        if SponsorLink(url) != nil {
            navigation.stack.append(MacPage(url: url, title: "Sponsoring"))
            return
        }
        if let shortcut = PublicShortcut(url) {
            switch shortcut.kind {
            case .creator, .start:
                navigation.referredBy = shortcut.code.nonempty
                if session.member != nil {
                    navigation.go("/start")
                } else {
                    navigation.afterLogin = "/start"
                    session.signInPage = session.phase == .confirmation ? .code : .register
                }
            case .tracking, .referral:
                resolving = Task {
                    do {
                        let target = try await shortcut.resolve()
                        guard !Task.isCancelled else { return }
                        receive(target)
                    } catch { if !Task.isCancelled { session.issue = error.localizedDescription } }
                }
            }
            return
        }
        if let source = StreamSource(url) {
            navigation.stream = source
            openWindow(id: "stream")
            return
        }
        if let action = MacPrivateLink(url) {
            privateLink = action
            return
        }
        if MacCheckout.isReturn(url) {
            NSApp.activate(ignoringOtherApps: true)
            NotificationCenter.default.post(name: MacCheckout.returned, object: nil)
            return
        }
        if let link = MacEmailLink(url), session.member == nil {
            session.signInPage = nil
            pending = link
        } else if let link = Routes.marketLink(url.absoluteString) ?? Routes.memberLink(url.absoluteString) {
            if PurchaseOrigin.publicHandle(link) != nil || Routes.document(link) != nil
                || MacLinks.publicInvitation(link) || (Routes.primary(link) && ["/melden","/entdecken"].contains(link.path))
            {
                session.present(link, "Ovateo")
            } else if session.member == nil {
                navigation.afterLogin = link.absoluteString
                session.signInPage = session.phase == .confirmation ? .code : .email
            } else {
                session.present(link, "Ovateo")
            }
        } else if let area = MacNavigation.workspace(url) {
            if session.member == nil {
                navigation.afterLogin = area
                session.signInPage = session.phase == .confirmation ? .code : .email
            } else {
                navigation.go(area)
            }
        } else if url.scheme == "https" {
            session.issue = APIError.rejected.localizedDescription
        }
    }
}
