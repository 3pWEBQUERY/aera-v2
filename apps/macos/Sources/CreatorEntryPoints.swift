import SwiftUI

/// Landing page for an explicit follow request. Opening a link never subscribes the visitor.
struct FollowLanding: View {
    let handle: String
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @State private var creator: Creator?
    @State private var mail = false
    @State private var issue: String?
    var body: some View {
        Group {
            if let creator {
                if creator.id == session.member?.creatorId {
                    CreatorView(original: creator)
                } else {
                    VStack(spacing: 20) {
                        Avatar(creator: creator, size: 82)
                        Text(creator.name).font(.largeTitle.bold())
                        let active = community.following(creator)
                        if active { Label("Gefolgt", systemImage: "checkmark.circle.fill").foregroundStyle(.green) }
                        Toggle(
                            "Updates per E-Mail",
                            isOn: Binding(
                                get: { active ? community.email(creator) : mail },
                                set: { value in
                                    if active {
                                        Task { await community.follow(creator, active: true, email: value) }
                                    } else {
                                        mail = value
                                    }
                                })
                        ).toggleStyle(.switch)
                        HStack {
                            if active {
                                NavigationLink("Entdecken") { Discover() }
                                Button("Nicht mehr folgen", role: .destructive) {
                                    Task {
                                        await community.follow(creator, active: false)
                                        mail = false
                                    }
                                }
                            } else {
                                Button("Folgen", systemImage: "person.badge.plus") {
                                    if session.member == nil {
                                        session.signInPage = .email
                                    } else {
                                        Task { await community.follow(creator, active: true, email: mail) }
                                    }
                                }.buttonStyle(.borderedProminent)
                            }
                            NavigationLink("Zur Seite") { CreatorView(original: creator) }
                        }.controlSize(.large)
                    }.disabled(community.pending.contains(creator.id)).padding(32).frame(maxWidth: 560).deskSurface()
                        .padding(28)
                }
            } else if let issue {
                Retry(error: issue, action: load)
            } else {
                ProgressView()
            }
        }.frame(maxWidth: .infinity).navigationTitle("Folgen").task(id: handle + (session.member?.id ?? "")) {
            await load()
        }
    }
    private func load() async {
        do {
            let data = try await session.api.record("/creators/" + handle.segment)
            let value = try data["creator"].decode(Creator.self)
            if Task.isCancelled { return }
            creator = value
            mail = community.email(value)
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }
}

struct PageTaskLanding: View {
    let task: String
    static func task(from url: URL?) -> String? {
        let link = FanLink(url)
        if link["auszahlung"] != nil { return "payout_account" }
        guard let value = link["aufgabe"],
            ["guardian_consent", "first_post", "tiers_ready", "payout_account", "publish_page"].contains(value)
        else { return nil }
        return value
    }
    @Environment(Session.self) private var session
    @State private var row = Record()
    @State private var currency = ""
    @State private var error: String?
    @State private var ready = false
    @State private var showing = false
    @State private var guardian = ""
    @State private var address = ""
    @State private var sent = false
    @State private var version = 0
    var body: some View {
        Group {
            if session.member?.team != nil || session.member?.creatorId == nil {
                ContentUnavailableView("Kein Zugriff", systemImage: "lock")
            } else {
                switch task {
                case "publish_page": PagePublication()
                case "payout_account":
                    DeskRecords(area: DeskArea("Auszahlungskonto", "/payout-account", "building.columns")).id(version)
                        .toolbar { Button("Aktualisieren", systemImage: "arrow.clockwise") { version += 1 } }
                case "guardian_consent": guardianForm
                default:
                    Group {
                        if let error {
                            Retry(error: error, action: load)
                        } else if !ready {
                            ProgressView()
                        } else if task == "first_post" {
                            StudioPosts().id(version)
                        } else {
                            StudioOffers().id(version)
                        }
                    }.task(id: task) { await load() }
                        .sheet(isPresented: $showing, onDismiss: { version += 1 }) {
                            if task == "first_post" {
                                PostEditor(PublicationTarget(post: row.exists ? row : nil))
                            } else {
                                TierEditor(row: row, currency: currency, saved: {})
                            }
                        }
                }
            }
        }
    }
    private var guardianForm: some View {
        MemberList("/onboarding") { info, _, reload in
            Section("Einwilligung der gesetzlichen Vertretung") {
                let state = info["guardian_consent_status"].string
                if state == "granted" || state == "not_required" {
                    Label("Erledigt", systemImage: "checkmark.circle")
                } else {
                    TextField("Name", text: $guardian)
                    TextField("E-Mail-Adresse", text: $address)
                    if sent || state == "requested" { Label("Gesendet", systemImage: "envelope") }
                    ActionButton("Einladung senden", confirm: "Einladung senden?") {
                        _ = try await session.api.record(
                            "/creators/me/guardian-consent", .post,
                            ["guardian_name": guardian.trimmedMarketText, "guardian_email": address.trimmedMarketText])
                        sent = true
                        await reload()
                    }.disabled(guardian.trimmedMarketText.isEmpty || !address.contains("@"))
                }
            }
        }
    }
    @MainActor static func firstDraft(_ task: String, api: API) async throws -> (Record, String) {
        guard task == "first_post" || task == "tiers_ready" else { throw APIError.rejected }
        let posts = task == "first_post"
        let page = try await api.record(posts ? "/posts?status=draft&limit=100" : "/tiers?limit=100")
        let first = page.items.first { $0["status"].string == "draft" } ?? Record()
        if posts { return (first, "") }
        let currency = try await api.record("/creators/me")["default_currency"].string
        guard Market.currencies.contains(currency) else { throw APIError.unexpected }
        return (first, currency)
    }
    private func load() async {
        guard !ready else { return }
        do {
            let result = try await Self.firstDraft(task, api: session.api)
            try Task.checkCancellation()
            row = result.0
            currency = result.1
            error = nil
            ready = true
            showing = true
        } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
    }
}
