import SwiftUI

@main
struct OvateoApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @State private var session = Session(transport: OvateoTransport(), push: .shared)

    var body: some Scene {
        WindowGroup {
            RootView()
                .memberSurface()
                .environment(session)
                .tint(.ovateo)
        }
    }
}

struct RootView: View {
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var scenePhase
    @State private var lastInactive: Date?
    @State private var pendingLink: URL?
    @State private var publicProfile: URL?
    @State private var reviewLink = false

    var body: some View {
        @Bindable var session = session
        Group {
            switch session.phase {
            case .checking:
                VStack(spacing: 25) { Wordmark(); ProgressView() }
            case .signedOut where publicProfile.flatMap(SocialLink.init) != nil:
                if let url = publicProfile, let link = SocialLink(url) {
                    SocialVisitor(url:url,link:link,session:session) {
                        publicProfile = nil
                        session.push.pendingURL = nil
                    }.id(url)
                }
            case .signedOut, .confirmation:
                WelcomeView(confirming: session.phase == .confirmation)
            case .signedIn:
                if let user = session.member {
                    MemberTabs(api: session.api, shelf: session.shelf)
                        .id(user.id)
                        .task(id: user.id) { await session.inboxSync.prepare(session) }
                        .preferredColorScheme(user.colorMode == "dark" ? .dark : user.colorMode == "light" ? .light : nil)
                }
            case .unavailable(let error):
                NavigationStack {
                    ContentUnavailableView {
                        Label("Keine Verbindung", systemImage: "wifi.slash")
                    } description: {
                        Text(error)
                    } actions: {
                        if !session.shelf.stored.isEmpty {
                            NavigationLink("Offline lesen") { OfflineView() }.buttonStyle(.borderedProminent)
                        }
                        Button("Erneut versuchen") { Task { await session.verify() } }.buttonStyle(.bordered)
                        Button("Abmelden", role: .destructive) { Task { await session.logout() } }
                    }
                }
            }
        }
        .task { if session.phase == .checking { await session.verify() } }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background { lastInactive = Date() }
            if phase == .active, let lastInactive, Date().timeIntervalSince(lastInactive) > 30,
               session.phase == .signedIn, session.destination == nil {
                Task { await session.verify() }
            }
        }
        .task(id: session.member?.id) {
            if let user = session.member { await session.push.bind(user: user, api: session.api) }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active, let user = session.member { Task { await session.push.bind(user: user, api: session.api) } }
        }
        .onChange(of: session.push.pendingURL, initial: true) { _, _ in deliverPending() }
        .onChange(of: session.phase) { _, _ in deliverPending() }
        .onOpenURL { receive($0) }
        .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
            if let url = activity.webpageURL { receive(url) }
        }
        .confirmationDialog("Mit diesem E-Mail-Link anmelden?", isPresented: $reviewLink, titleVisibility: .visible) {
            Button("Abbrechen", role: .cancel) { pendingLink = nil }
            Button("Anmeldung bestätigen") {
                if let pendingLink { Task { await session.signInLink(pendingLink) } }
                pendingLink = nil
            }
        }
        .sheet(item: $session.signInPage, onDismiss: { deliverPending() }) { page in
            SignInView(page: page)
        }
        .sheet(item: $session.destination, onDismiss: {
            deliverPending()
            if session.phase == .signedIn { Task { await session.verify() } }
        }) { page in
            MemberSheet(page: page, session: session)
                .id(page.id)
                .presentationDetents([.large])
                .presentationDragIndicator(.hidden)
        }
        .environment(\.openURL, OpenURLAction { url in
            if session.phase == .signedIn, let market = Routes.marketLink(url.absoluteString) {
                session.present(market, "Marken-Marktplatz")
                return .handled
            }
            guard Routes.belongsToOvateo(url), !Routes.sponsoringPortal(url) else { return .systemAction }
            guard Routes.allowed(url), session.phase == .signedIn else { return .discarded }
            session.present(url, "Ovateo")
            return .handled
        })
        .problem($session.issue)
    }

    private func receive(_ url: URL) {
        if StripeFlow.handle(url) { return }
        if let link = Routes.signInLink(url.absoluteString), session.member == nil {
            pendingLink = link
            if session.signInPage != nil { session.signInPage = nil }
            else if session.destination != nil { session.destination = nil }
            else { deliverPending() }
        } else if let memberURL = Routes.memberLink(url.absoluteString) ?? Routes.marketLink(url.absoluteString) {
            if session.phase != .signedIn, SocialLink(memberURL) != nil {
                publicProfile = memberURL
            } else {
                publicProfile = nil
            }
            session.push.pendingURL = memberURL
            deliverPending()
        }
    }

    private func deliverPending() {
        if session.destination == nil, session.signInPage == nil, pendingLink != nil,
           session.phase == .signedOut || session.phase == .confirmation { reviewLink = true }
        if session.phase == .signedIn { pendingLink = nil }
        if session.phase == .signedOut, let incoming = session.push.pendingURL, SocialLink(incoming) != nil {
            publicProfile = incoming
        }
        guard session.phase == .signedIn, let url = session.push.pendingURL ?? publicProfile else { return }
        publicProfile = nil
        session.push.pendingURL = nil
        session.present(url, "Ovateo")
    }
}

extension View {
    func problem(_ message: Binding<String?>) -> some View {
        alert("Ovateo", isPresented: Binding(get: { message.wrappedValue != nil },
                                            set: { if !$0 { message.wrappedValue = nil } })) {
            Button("OK", role: .cancel) { message.wrappedValue = nil }
        } message: { Text(message.wrappedValue ?? "") }
    }
}

extension Color {
    static let ovateo = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0.55, green: 0.67, blue: 1, alpha: 1)
            : UIColor(red: 0.16, green: 0.31, blue: 0.90, alpha: 1)
    })
}
