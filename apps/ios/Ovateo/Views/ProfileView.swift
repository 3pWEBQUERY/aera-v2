import SwiftUI

struct MemberLink: Identifiable {
    let name: String
    let icon: String
    let path: String
    var id: String { path }
    init(_ name: String, _ icon: String, _ path: String) {
        self.name = name
        self.icon = icon
        self.path = path
    }

    static let overview = [
        MemberLink("Übersicht", "house.fill", "/uebersicht"),
        MemberLink("Entdecken", "safari.fill", "/entdecken"),
        MemberLink("Marken-Marktplatz", "briefcase.fill", "/kooperationen"),
        MemberLink("Bibliothek", "books.vertical.fill", "/bibliothek"),
        MemberLink("Leseliste", "bookmark.fill", "/leseliste"),
        MemberLink("Podcasts", "headphones", "/bibliothek/podcasts"),
        MemberLink("Postfach", "bubble.left.and.bubble.right.fill", "/postfach"),
        MemberLink("Mitteilungen", "bell.fill", "/mitteilungen")
    ]
    static let activity = [
        MemberLink("Mitgliedschaften", "star.circle.fill", "/mitgliedschaften"),
        MemberLink("Käufe & Belege", "bag.fill", "/kaeufe"),
        MemberLink("Bestellungen", "shippingbox.fill", "/bestellungen"),
        MemberLink("Anfragen", "envelope.open.fill", "/anfragen"),
        MemberLink("Calls", "video.fill", "/calls"),
        MemberLink("Freunde einladen", "person.badge.plus", "/empfehlen")
    ]
    static let settings = [
        MemberLink("Profil bearbeiten", "person.crop.circle.fill", "/konto/profil"),
        MemberLink("Darstellung & Sprache", "circle.lefthalf.filled", "/konto/darstellung"),
        MemberLink("Benachrichtigungen", "bell.fill", "/konto/benachrichtigungen"),
        MemberLink("Sicherheit", "lock.shield.fill", "/konto/sicherheit"),
        MemberLink("Geräte", "iphone", "/konto/geraete"),
        MemberLink("Zahlungsarten", "creditcard.fill", "/konto/zahlungsarten"),
        MemberLink("Datenschutz & Kontolöschung", "hand.raised.fill", "/konto/datenschutz")
    ]
    static let info = [
        MemberLink("Hilfe", "questionmark.circle.fill", "/hilfe"),
        MemberLink("Impressum", "info.circle.fill", "/impressum"),
        MemberLink("Datenschutzerklärung", "hand.raised.fill", "/datenschutz"),
        MemberLink("Nutzungsbedingungen", "doc.text.fill", "/nutzungsbedingungen"),
        MemberLink("Inhaltsrichtlinie", "checkmark.shield.fill", "/inhaltsrichtlinie")
    ]
}

struct MemberIcon: View {
    let symbol: String
    @ScaledMetric(relativeTo: .body) private var side = 30
    private var color: Color {
        switch symbol {
        case "gift.fill", "heart.fill", "bell.fill": .pink
        case "star.circle.fill", "ticket.fill", "bookmark.fill": .orange
        case "creditcard.fill", "bag.fill", "shippingbox.fill": .teal
        case "video.fill", "bubble.left.and.bubble.right.fill", "person.badge.plus": .green
        case "person.2.circle.fill", "envelope.open.fill", "circle.lefthalf.filled": .purple
        case "lock.shield.fill", "hand.raised.fill", "checkmark.shield.fill": .indigo
        default: .blue
        }
    }
    var body: some View {
        Image(systemName: symbol)
            .font(.system(size: min(side, 42) * 0.53, weight: .semibold))
            .symbolRenderingMode(.hierarchical)
            .foregroundStyle(.white)
            .frame(width: min(side, 42), height: min(side, 42))
            .background(color.gradient, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            .accessibilityHidden(true)
    }
}

struct ProfileView: View {
    let user: Member
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @State private var confirm = false
    @State private var insertLink = false
    @State private var address = ""
    var body: some View {
        profile
        .navigationTitle("Profil")
        .refreshable { await session.verify() }
        .profileDialogs(session: session, confirm: $confirm, insertLink: $insertLink, address: $address)
    }
    @ViewBuilder private var profile: some View {
        #if os(macOS)
        MacMemberProfile(user: user, confirm: $confirm, insertLink: $insertLink)
        #else
        List {
            Section {
                HStack(spacing: 15) {
                    Picture(photo: user.avatar, initials: user.name).frame(width: 62, height: 62).clipShape(Circle())
                    VStack(alignment: .leading, spacing: 4) {
                        Text(user.name).font(.headline)
                        if user.displayName != nil { Text(user.email).font(.subheadline).foregroundStyle(.secondary).textSelection(.enabled) }
                        if user.email.lowercased().hasSuffix("@privaterelay.appleid.com") {
                            Label("Apple · E-Mail-Adresse verborgen",systemImage:"apple.logo").font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }.padding(.vertical, 7).privacySensitive()
                NavigationLink {
                    List {
                        if let problem = community.loadError { Retry(error:problem) { await community.reload() } }
                        ForEach(community.creators) { creator in
                            NavigationLink(value: creator) {
                                HStack(spacing: 12) {
                                    Avatar(creator: creator)
                                    MemberRow(title:creator.name, subtitle:creator.membership ?? (creator.following == true ? "Gefolgt" : "@" + creator.handle))
                                }
                            }
                        }
                        if community.creators.isEmpty && community.loadError == nil {
                            ContentUnavailableView("Noch keine Creator",systemImage:"star.circle.fill",
                                description: Text("Hier erscheinen Creator, denen du folgst oder bei denen du etwas gekauft hast."))
                            NavigationLink("Creator entdecken") { DiscoveryView() }
                        }
                    }.navigationTitle("Meine Creator")
                        .task { await community.reload() }
                        .refreshable { await community.reload() }
                } label: { Label { Text("Meine Creator") } icon: { MemberIcon(symbol: "person.2.circle.fill") } }
                #if os(iOS)
                if user.socialEditorID != nil {
                    NavigationLink { SocialEditorView(onPublished: {}) } label: {
                        Label { Text("Ovateo Social") } icon: { MemberIcon(symbol: "rectangle.grid.2x2.fill") }
                    }.accessibilityIdentifier("social-editor")
                }
                if user.socialComposerID != nil {
                    NavigationLink { SocialComposerView(onPublished: {}) } label: {
                        Label { Text("Beitrag erstellen") } icon: { MemberIcon(symbol: "square.and.pencil") }
                    }.accessibilityIdentifier("social-compose")
                }
                #endif
                if user.creatorId != nil {
                    NavigationLink { LiveDirector() } label: {
                        Label { Text("Live-Regie") } icon: { MemberIcon(symbol: "antenna.radiowaves.left.and.right") }
                    }
                }
                NavigationLink {
                    BrandMarketView()
                } label: {
                    Label {
                        HStack {
                            Text("Marken-Marktplatz")
                            if community.partnerships.unread { Text("Neu").font(.caption.bold()).foregroundStyle(Color.ovateo) }
                        }
                    } icon: { MemberIcon(symbol: "briefcase.fill") }
                }
                NavigationLink {
                    List {
                        Section("Inhalte & Austausch") {
                            ForEach(MemberLink.overview) { link($0) }
                            if community.football { link(MemberLink("Mein Heft", "soccerball", "/mein-heft")) }
                        }
                        Section("Meine Aktivitäten") { ForEach(MemberLink.activity) { link($0) } }
                        Section("Konto") {
                            link(MemberLink("Kontoübersicht", "person.crop.circle.fill", "/konto"))
                            settingsLinks
                        }
                    }
                    .navigationTitle("Alle Mitgliederbereiche")
                    .navigationBarTitleDisplayMode(.inline)
                } label: { Label { Text("Alle Mitgliederbereiche") } icon: { MemberIcon(symbol: "square.grid.2x2.fill") } }
            }
            Section("Meine Aktivitäten") {
                if community.football { link(MemberLink("Mein Heft", "soccerball", "/mein-heft")) }
                ForEach(MemberLink.activity) { link($0) }
                Button { insertLink = true } label: {
                    Label { Text("Ovateo-Link öffnen") } icon: { MemberIcon(symbol: "gift.fill") }
                }.foregroundStyle(.primary)
            }
            Section("Konto") {
                settingsLinks
            }
            Section("Hilfe & Rechtliches") { ForEach(MemberLink.info) { link($0) } }
            Section {
                Button("Abmelden", systemImage: "rectangle.portrait.and.arrow.right", role: .destructive) { confirm = true }
                    .disabled(session.signingOut)
            }
        }
        #endif
    }
    private var settingsLinks: some View {
        ForEach(MemberLink.settings) { item in AccountLink(item:item) }
    }
    private func link(_ item: MemberLink) -> some View {
        Button { session.open(item.path, item.name) } label: {
            HStack {
                Label { Text(LocalizedStringKey(item.name)) } icon: { MemberIcon(symbol: item.icon) }
                Spacer()
                Image(systemName: "chevron.right").font(.caption.weight(.semibold)).foregroundStyle(.tertiary)
            }.contentShape(Rectangle())
        }.buttonStyle(.plain)
    }
}

private extension View {
    func profileDialogs(session: Session, confirm: Binding<Bool>, insertLink: Binding<Bool>, address: Binding<String>) -> some View {
        self
        .alert("Ovateo-Link öffnen", isPresented: insertLink) {
            TextField("https://ovateo.com/…", text: address)
                .textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL)
            Button("Abbrechen", role: .cancel) { address.wrappedValue = "" }
            Button("Öffnen") {
                defer { address.wrappedValue = "" }
                if let link = Routes.memberLink(address.wrappedValue) ?? Routes.marketLink(address.wrappedValue) { session.present(link, "Ovateo") }
                else { session.issue = "Füge einen gültigen Link aus dem Ovateo-Mitgliederbereich ein." }
            }
        } message: { Text("Füge einen Link zu einer Kampagne, einem Media-Kit, einem Budgetplan, einem Beitrag, einem Geschenk oder einer Einladung ein.") }
        .confirmationDialog("Von Ovateo abmelden?", isPresented: confirm, titleVisibility: .visible) {
            Button("Abmelden", role: .destructive) { Task { await session.logout() } }
            Button("Abbrechen", role: .cancel) {}
        }
    }
}
