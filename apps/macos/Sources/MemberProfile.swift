import SwiftUI

extension MemberLink {
    // The creator workspace is handled by MacNavigation, outside the shared member URL allowlist.
    static let creatorAccount = MemberLink("Creator-Seite", "person.crop.rectangle", "/konto/seite")
    static let desktopSettings = settings + [creatorAccount]
}

/// Shared surface for the personal area and the Studio canvas. Uses the window's
/// colours so both increase-contrast mode and the dark appearance remain legible.
extension View {
    func deskSurface(radius: CGFloat = 16, highlighted: Bool = false) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        return background(Color(nsColor: .textBackgroundColor), in: shape)
            .background(.background, in: shape)
            .overlay(shape.strokeBorder(highlighted ? Color.ovateo.opacity(0.55) : Color.primary.opacity(0.105)))
            .contentShape(shape)
    }
}

struct ProfileWaves: View {
    var color = Color.ovateo
    var body: some View {
        LinearGradient(
            colors: [color.opacity(0.065), color.opacity(0.13), .purple.opacity(0.13)],
            startPoint: .leading, endPoint: .trailing
        )
        .overlay {
            Canvas { context, size in
                let w = size.width
                let h = size.height
                for i in 0..<32 {
                    let t = CGFloat(i) / 31
                    var wave = Path()
                    wave.move(to: CGPoint(x: w * 0.2, y: h * 1.3))
                    wave.addCurve(
                        to: CGPoint(x: w * 1.05, y: h * (0.95 - 1.33 * t)),
                        control1: CGPoint(x: w * 0.57, y: -h * (0.96 - t * 1.8)),
                        control2: CGPoint(x: w * 0.77, y: h * (2.0 - 2.9 * t)))
                    context.stroke(wave, with: .color(color.opacity(0.18)), lineWidth: 0.8)
                }
            }
            .mask(LinearGradient(colors: [.clear, .clear, .white, .white], startPoint: .leading, endPoint: .trailing))
        }.allowsHitTesting(false).accessibilityHidden(true)
    }
}

struct MacMemberProfile: View {
    let user: Member
    @Binding var confirm: Bool
    @Binding var insertLink: Bool
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community

    var body: some View {
        GeometryReader { proxy in
            let wide = proxy.size.width >= 830
            let layout =
                wide
                ? AnyLayout(HStackLayout(alignment: .top, spacing: 24))
                : AnyLayout(VStackLayout(alignment: .leading, spacing: 22))
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    identity(compact: proxy.size.width < 605)
                    shortcuts(width: proxy.size.width)
                    layout {
                        VStack(alignment: .leading, spacing: 12) {
                            Text("Konto").font(.title2.bold())
                            LazyVGrid(
                                columns: Array(
                                    repeating: GridItem(.flexible(), spacing: 10), count: proxy.size.width < 499 ? 1 : 2
                                ), spacing: 10
                            ) {
                                ForEach(MemberLink.desktopSettings.dropFirst()) { AccountLink(item: $0) }
                            }
                        }
                        VStack(alignment: .leading, spacing: 12) {
                            Text("Meine Aktivitäten").font(.title2.bold())
                            VStack(spacing: 0) {
                                if community.football { MemberAction(item: .book) }
                                ForEach(MemberLink.activity) { MemberAction(item: $0) }
                                Button {
                                    insertLink = true
                                } label: {
                                    MemberLine(title: "Ovateo-Link öffnen", icon: "link")
                                }.buttonStyle(.plain)
                            }.padding(6).deskSurface()
                        }.frame(width: wide ? min(388, proxy.size.width * 0.32) : nil)
                    }
                    if let error = community.loadError {
                        Retry(error: error) { await community.reload() }
                    }
                    HStack {
                        Menu {
                            ForEach(MemberLink.info) { item in
                                Button {
                                    session.open(item.path, item.name)
                                } label: {
                                    Label(LocalizedStringKey(item.name), systemImage: item.icon)
                                }
                            }
                        } label: {
                            Label("Hilfe & Rechtliches", systemImage: "questionmark.circle")
                        }
                        .menuStyle(.borderlessButton).fixedSize()
                        Spacer()
                        Button("Abmelden", systemImage: "rectangle.portrait.and.arrow.right", role: .destructive) {
                            confirm = true
                        }.buttonStyle(.plain).disabled(session.signingOut)
                    }.foregroundStyle(.secondary).padding(.horizontal, 4)
                }.padding(proxy.size.width > 720 ? 28 : 16)
            }.background(Color.primary.opacity(0.021))
        }
    }

    private func identity(compact: Bool) -> some View {
        HStack(spacing: 18) {
            Group {
                if user.avatar != nil {
                    Picture(photo: user.avatar, initials: user.name)
                } else {
                    let letters = user.name.split(separator: " ").prefix(2).compactMap(\.first).map(String.init)
                    Circle().fill(Color.ovateo.gradient).overlay {
                        Text(letters.joined().uppercased()).font(.system(size: 29, weight: .semibold)).foregroundStyle(
                            .white)
                    }
                }
            }.frame(width: compact ? 62 : 78, height: compact ? 62 : 78).clipShape(Circle())
                .overlay(Circle().strokeBorder(.white.opacity(0.78), lineWidth: 3))
                .shadow(color: Color.ovateo.opacity(0.14), radius: 8, y: 4)
            VStack(alignment: .leading, spacing: 5) {
                Text(user.name).font(.system(size: compact ? 21 : 27, weight: .bold)).lineLimit(2)
                if user.displayName != nil {
                    Text(user.email).foregroundStyle(.secondary).textSelection(.enabled).lineLimit(2)
                }
                if user.email.lowercased().hasSuffix("@privaterelay.appleid.com") {
                    Label("Apple · E-Mail-Adresse verborgen", systemImage: "apple.logo").font(.caption)
                }
            }.privacySensitive()
            Spacer(minLength: 0)
            NavigationLink {
                AccountView(section: "profil")
            } label: {
                if compact {
                    Label("Profil bearbeiten", systemImage: "pencil").labelStyle(.iconOnly)
                } else {
                    Label("Profil bearbeiten", systemImage: "pencil")
                }
            }.buttonStyle(.borderedProminent).controlSize(.large).fixedSize().help("Profil bearbeiten")
                .accessibilityIdentifier("settings-profil")
        }.padding(compact ? 18 : 26).background { ProfileWaves() }.clipShape(.rect(cornerRadius: 22))
    }

    private func shortcuts(width: CGFloat) -> some View {
        let count = DeskScope(user).isOwner ? 4 : 3
        let columns = width >= (count == 3 ? 610 : 812) ? count : (count == 4 && width >= 420 ? 2 : 1)
        return LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: columns), spacing: 10) {
            NavigationLink {
                MyCreators()
            } label: {
                AccountTile(
                    item: MemberLink("Meine Creator", "person.2.fill", ""), compact: true,
                    badge: community.creators.count)
            }
            if DeskScope(user).isOwner {
                NavigationLink {
                    LiveDirector()
                } label: {
                    AccountTile(item: MemberLink("Live-Regie", "antenna.radiowaves.left.and.right", ""), compact: true)
                }
            }
            NavigationLink {
                BrandMarketView()
            } label: {
                AccountTile(
                    item: MemberLink("Marken-Marktplatz", "briefcase.fill", ""), compact: true,
                    badge: community.partnerships.unread ? 1 : 0)
            }
            NavigationLink {
                MemberDirectory()
            } label: {
                AccountTile(item: MemberLink("Alle Mitgliederbereiche", "square.grid.2x2.fill", ""), compact: true)
            }
        }.buttonStyle(.plain)
    }
}

struct AccountTile: View {
    let item: MemberLink
    var detail: String? = nil
    var compact = false
    var badge = 0
    @State private var hovering = false
    var body: some View {
        HStack(spacing: 11) {
            Image(systemName: item.icon).font(.system(size: compact ? 17 : 18, weight: .medium))
                .symbolRenderingMode(.hierarchical).foregroundStyle(Color.ovateo)
                .frame(width: compact ? 23 : 38, height: 38)
                .background(Color.ovateo.opacity(compact ? 0 : 0.085), in: .rect(cornerRadius: 12))
            VStack(alignment: .leading, spacing: 5) {
                Text(LocalizedStringKey(item.name)).font(.system(size: 13, weight: .semibold))
                    .lineLimit(2).fixedSize(horizontal: false, vertical: true)
                if let detail { MacMessage(detail).font(.callout).foregroundStyle(.secondary).lineLimit(2) }
            }
            Spacer(minLength: 0)
            if badge > 0 {
                Text(badge, format: .number).font(.caption.bold()).foregroundStyle(Color.ovateo)
                    .padding(.horizontal, 7).padding(.vertical, 3).background(Color.ovateo.opacity(0.1), in: Capsule())
            } else if !compact {
                Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.tertiary)
            }
        }.padding(.horizontal, 14).frame(maxWidth: .infinity, minHeight: compact ? 54 : 91, alignment: .leading)
            .deskSurface(radius: 14, highlighted: hovering).onHover { hovering = $0 }
    }
}

extension MemberLink {
    fileprivate static let book = MemberLink("Mein Heft", "soccerball", "/mein-heft")
}

private struct MemberLine: View {
    let title, icon: String
    @State private var hovering = false
    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: icon).symbolRenderingMode(.hierarchical).foregroundStyle(Color.ovateo).frame(width: 20)
            Text(LocalizedStringKey(title)).fontWeight(.medium)
            Spacer()
            Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.tertiary)
        }.padding(.horizontal, 11).frame(minHeight: 40)
            .background(Color.ovateo.opacity(hovering ? 0.075 : 0), in: .rect(cornerRadius: 10))
            .contentShape(Rectangle()).onHover { hovering = $0 }
    }
}

private struct MemberAction: View {
    let item: MemberLink
    @Environment(Session.self) private var session
    var body: some View {
        Button {
            session.open(item.path, item.name)
        } label: {
            MemberLine(title: item.name, icon: item.icon)
        }.buttonStyle(.plain)
    }
}

struct MemberDirectory: View {
    var settingsOnly = false
    @Environment(Community.self) private var community
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                Text(settingsOnly ? "Kontoübersicht" : "Alle Mitgliederbereiche").font(.largeTitle.bold())
                if !settingsOnly {
                    columns("Inhalte & Austausch", MemberLink.overview + (community.football ? [.book] : []))
                    columns("Meine Aktivitäten", MemberLink.activity)
                    MemberAction(item: .init("Kontoübersicht", "person.crop.circle.fill", "/konto"))
                }
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 245))], spacing: 10) {
                    ForEach(MemberLink.desktopSettings) { AccountLink(item: $0) }
                }
            }.padding(26)
        }
    }
    private func columns(_ title: LocalizedStringKey, _ items: [MemberLink]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title).font(.title3.bold())
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 225))]) {
                ForEach(items) { MemberAction(item: $0) }
            }.padding(10).deskSurface()
        }
    }
}

private struct MyCreators: View {
    @Environment(Community.self) private var community
    @State private var query = ""
    var body: some View {
        let matches = community.creators.filter {
            query.isEmpty || ($0.name + " @" + $0.handle).localizedStandardContains(query)
        }
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                HStack {
                    Text("Meine Creator").font(.largeTitle.bold())
                    Spacer()
                    NavigationLink("Creator entdecken") { DiscoveryView() }.controlSize(.large)
                }
                if let problem = community.loadError { Retry(error: problem) { await community.reload() } }
                if community.creators.isEmpty && community.loadError == nil {
                    ContentUnavailableView(
                        "Noch keine Creator", systemImage: "star.circle.fill",
                        description: Text(
                            "Hier erscheinen Creator, denen du folgst oder bei denen du etwas gekauft hast."))
                } else {
                    TextField("Suchen", text: $query).textFieldStyle(.roundedBorder).controlSize(.large)
                    if matches.isEmpty && !query.isEmpty { ContentUnavailableView.search(text: query) }
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 250), spacing: 14)], spacing: 14) {
                        ForEach(matches) { creator in
                            NavigationLink(value: creator) {
                                HStack(spacing: 14) {
                                    Avatar(creator: creator, size: 54)
                                    VStack(alignment: .leading, spacing: 5) {
                                        Text(creator.name).font(.headline).lineLimit(2)
                                        Text(
                                            creator.membership
                                                ?? (creator.following == true ? "Gefolgt" : "@" + creator.handle)
                                        )
                                        .foregroundStyle(.secondary).lineLimit(1)
                                    }
                                    Spacer()
                                    Image(systemName: "chevron.right").foregroundStyle(.tertiary)
                                }.padding().frame(minHeight: 98).deskSurface()
                            }.buttonStyle(.plain)
                        }
                    }
                }
            }.padding(26)
        }.navigationTitle("Meine Creator").task { await community.reload() }.refreshable { await community.reload() }
    }
}

struct MemberSubpage<Content: View>: View {
    let item: MemberLink
    let destinations: [MemberLink]
    @Environment(MacNavigation.self) private var navigation
    @ViewBuilder let content: () -> Content
    @Environment(Session.self) private var session
    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(spacing: 16) {
                Image(systemName: item.icon).font(.system(size: 23, weight: .medium)).foregroundStyle(Color.ovateo)
                    .frame(width: 52, height: 52).background(Color.ovateo.opacity(0.095), in: .rect(cornerRadius: 16))
                VStack(alignment: .leading, spacing: 3) {
                    Text(item.path.hasPrefix("/konto/") ? "Konto" : "Meine Aktivitäten")
                        .font(.callout).foregroundStyle(.secondary)
                    Text(LocalizedStringKey(item.name)).font(.title.bold())
                }
                Spacer()
                Menu {
                    ForEach(destinations) { target in
                        Button {
                            if target.path == MemberLink.creatorAccount.path {
                                navigation.go(target.path)
                            } else {
                                session.open(target.path, target.name)
                            }
                        } label: {
                            Label(LocalizedStringKey(target.name), systemImage: target.icon)
                        }.disabled(item.id == target.id)
                    }
                } label: {
                    Label("Bereiche", systemImage: "square.grid.2x2")
                }.fixedSize().controlSize(.large)
            }
            content()
                .listStyle(.inset).scrollContentBackground(.hidden)
                .environment(\.defaultMinListRowHeight, 42)
                .toggleStyle(.switch).controlSize(.large)
                .padding(10).frame(maxWidth: .infinity, maxHeight: .infinity)
                .deskSurface(radius: 18)
        }.padding(24).frame(maxWidth: 1080).navigationTitle(LocalizedStringKey(item.name))
    }
}

struct AppearanceSample: View {
    let mode: String
    var body: some View {
        ZStack {
            window(dark: mode == "dark")
            if mode == "auto" {
                window(dark: true).mask {
                    GeometryReader { proxy in
                        Rectangle().offset(x: proxy.size.width / 2)
                    }
                }
            }
        }.frame(maxWidth: 154).frame(height: 84).clipShape(.rect(cornerRadius: 9))
            .overlay(RoundedRectangle(cornerRadius: 9).strokeBorder(.primary.opacity(0.14)))
            .accessibilityHidden(true)
    }
    private func window(dark: Bool) -> some View {
        HStack(spacing: 0) {
            VStack(spacing: 6) {
                HStack(spacing: 3) {
                    ForEach([Color.red, .orange, .green], id: \.self) { color in
                        Circle().fill(color).frame(width: 4, height: 4)
                    }
                }.padding(.bottom, 4)
                Capsule().fill(Color.ovateo).frame(height: 5)
                ForEach(0..<3) { _ in Capsule().fill(.gray.opacity(0.4)).frame(height: 4) }
                Spacer()
            }.padding(7).frame(width: 38).background(.gray.opacity(0.13))
            VStack(alignment: .leading, spacing: 7) {
                ProfileWaves().frame(height: 30).clipShape(.rect(cornerRadius: 4))
                Capsule().fill(.gray.opacity(0.55)).frame(width: 38, height: 5)
                Capsule().fill(.gray.opacity(0.24)).frame(height: 4)
            }.padding(9)
        }.background(dark ? Color(white: 0.16) : .white)
    }
}

/// Keep each item's operations and progress together when a results page has
/// enough space for more than one column. Pagination lives in MemberList.
struct PersonalRecords<Content: View>: View {
    let rows: [Record]
    let empty: String?
    let render: (Record) -> Content
    init(_ rows: [Record], empty: String? = nil, @ViewBuilder render: @escaping (Record) -> Content) {
        self.rows = rows
        self.empty = empty
        self.render = render
    }
    var body: some View {
        if rows.isEmpty, let empty {
            ContentUnavailableView(LocalizedStringKey(empty), systemImage: "tray").frame(minHeight: 210)
        } else {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 280), spacing: 14, alignment: .top)], spacing: 14) {
                ForEach(Array(rows.enumerated()), id: \.offset) { index, row in
                    VStack(alignment: .leading, spacing: 12) {
                        render(row)
                    }.frame(maxWidth: .infinity, minHeight: 75, alignment: .leading).padding(16)
                        .background(Color.primary.opacity(0.032), in: .rect(cornerRadius: 14))
                        .contentShape(Rectangle())
                        .id(row.id.nonempty ?? String(index))
                }
            }.padding(.vertical, 8).listRowSeparator(.hidden)
        }
    }
}
