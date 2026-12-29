import SwiftUI

struct KitPrice: Codable {
    let currency: String
    let amountMinor: Int
    var label: String { Market.money(amountMinor, currency) }
}

struct KitOffer: Decodable, Identifiable {
    let id, title: String
    let description: String?
    let deliveryDays: Int
    let prices: [KitPrice]
    var priceText: String { prices.map(\.label).joined(separator: " · ") }
}

struct KitSettings: Codable, Equatable {
    let revision: Int
    var listed: Bool
    var pitch: String
    var showStats, showChannels: Bool
    var showAudience: Bool?
    var packageIds: [String]
    let challengeGoal: Int

    func data() throws -> Data {
        let encoder = JSONEncoder()
        encoder.keyEncodingStrategy = .convertToSnakeCase
        return try encoder.encode(self)
    }
}

struct KitStudioData: Decodable {
    struct Post: Decodable, Identifiable { let id, title: String; let sponsorName: String? }
    struct Job: Decodable, Identifiable { let id, title, status, createdAt: String }
    let handle: String
    let setup: KitSettings
    let available: [KitOffer]
    let online, inbox: Bool
    let posts: [Post]
    let jobs: [Job]
}

struct SponsoringStudio: View {
    @Environment(Session.self) private var session
    @State private var loader = MarketLoader<KitStudioData>()
    @State private var editor = false
    var body: some View {
        List {
            if let issue = loader.errorText { Retry(error: issue) { await load() } }
            if let data = loader.value {
                #if os(macOS)
                StudioSponsoringLinks(data: data)
                #endif
                Section {
                    let live = data.setup.listed && data.online
                    MemberRow(title: "@\(data.handle)", subtitle: live ? "Öffentlich" : "Nicht öffentlich",
                              detail: data.setup.pitch, icon: live ? "globe" : "lock")
                    Button("Profil & Sichtbarkeit bearbeiten", systemImage: "pencil") { editor = true }
                    if live {
                        NavigationLink { PublicMediaKit(handle: data.handle, own: true) } label: {
                            Label("Öffentliche Ansicht & PDF", systemImage: "doc.richtext")
                        }
                    }
                } footer: {
                    if !data.online { Text("Veröffentliche deine Creator-Seite, damit das Media-Kit sichtbar wird.") }
                }
                Section {
                    let active = data.available.filter { data.setup.packageIds.contains($0.id) }
                    ForEach(active) { offer in
                        MemberRow(title: offer.title, subtitle: Market.delivery(offer.deliveryDays), detail: offer.priceText)
                    }
                    if active.isEmpty {
                        Text("Erstelle ein buchbares Paket und wähle es unter „Profil & Sichtbarkeit“ aus.").foregroundStyle(.secondary)
                    }
                    NavigationLink("Pakete verwalten") { RequestPackages() }
                } header: { Text("Pakete im Media-Kit") }
                footer: {
                    if !data.inbox { Text("Aktiviere zuerst das Postfach in deinem Creator-Studio.") }
                }
                if !data.jobs.isEmpty {
                    Section("Letzte Paketaufträge") {
                        ForEach(data.jobs) { job in
                            NavigationLink { RequestDetail(id: job.id) } label: {
                                MemberRow(title: job.title, subtitle: Record(job.createdAt).date, detail: Market.status(job.status))
                            }
                        }
                    }
                }
                if !data.posts.isEmpty {
                    Section("Transparenz") {
                        NavigationLink("Werbung kennzeichnen") { SponsorDisclosures(posts: data.posts) }
                    }
                }
            }
        }
        .navigationTitle("Mein Media-Kit").navigationBarTitleDisplayMode(.inline)
        .overlay { if loader.loading && loader.value == nil { ProgressView() } }
        .task { await load() }.refreshable { await load() }
        .sheet(isPresented: $editor, onDismiss: { Task { await load() } }) {
            if let data = loader.value { KitEditor(data: data) }
        }
    }
    private func load() async { await loader.fetch("/ecosystem/studio", api: session.api) }
}

struct KitEditor: View {
    let data: KitStudioData
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var settings: KitSettings
    @State private var busy = false
    @State private var discard = false
    init(data: KitStudioData) {
        self.data = data
        _settings = State(initialValue: data.setup)
    }
    private var canSave: Bool {
        settings != data.setup && settings.pitch.marketLength(settings.listed ? 1 : 0, 700)
            && (!settings.listed || data.online || data.setup.listed)
    }
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    MarketTextField(title: "Kurzprofil", text: $settings.pitch, min: settings.listed ? 1 : 0,
                                    max: 700, hint: "Wofür stehst du und wen erreichst du?")
                    Toggle("Media-Kit veröffentlichen", isOn: $settings.listed)
                        .disabled(!data.online && !data.setup.listed)
                    Toggle("Follower, Beiträge und Folgen zeigen", isOn: $settings.showStats)
                    Toggle("Verknüpfte Kanäle zeigen", isOn: $settings.showChannels)
                    Toggle("Besuche und aktive Mitglieder der letzten 30 vollständigen Tage im Media-Kit und PDF zeigen",
                           isOn: Binding(get: { settings.showAudience == true }, set: { settings.showAudience = $0 }))
                } footer: {
                    Text("Das öffentliche Media-Kit zeigt deinen Namen, das Kurzprofil und alle ausgewählten buchbaren Pakete mit Preisen.")
                }
                Section("Pakete auswählen · \(settings.packageIds.count) von 20") {
                    ForEach(data.available) { offer in
                        Toggle(isOn: selection(offer.id)) {
                            MemberRow(title: offer.title, subtitle: Market.delivery(offer.deliveryDays), detail: offer.priceText)
                        }.disabled(settings.packageIds.count >= 20 && !settings.packageIds.contains(offer.id))
                    }
                    ForEach(data.setup.packageIds.filter { id in !data.available.contains { $0.id == id } }, id: \.self) { id in
                        Toggle("Paket \(id.suffix(8)) · derzeit nicht buchbar", isOn: selection(id))
                    }
                    if data.available.isEmpty { Text("Noch keine buchbaren Pakete.").foregroundStyle(.secondary) }
                }
                ActionButton("Änderungen speichern", system: "checkmark",
                             confirm: settings.listed ? "Diese Angaben öffentlich im Sponsoring-Portal anzeigen?" : nil) {
                    busy = true
                    defer { busy = false }
                    var update = settings
                    #if os(macOS)
                    let available = Set(data.available.map(\.id))
                    update.packageIds.removeAll { !available.contains($0) }
                    #endif
                    _ = try await session.api.data("/v1/ecosystem/setup", method: .put, body: update.data())
                    dismiss()
                }.disabled(!canSave)
            }
            .disabled(busy)
            .scrollDismissesKeyboard(.immediately)
            .navigationTitle("Profil & Sichtbarkeit").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Abbrechen") { if settings == data.setup { dismiss() } else { discard = true } }.disabled(busy)
                }
            }
            .interactiveDismissDisabled(busy || settings != data.setup)
            .confirmationDialog("Änderungen verwerfen?", isPresented: $discard, titleVisibility: .visible) {
                Button("Verwerfen", role: .destructive) { dismiss() }
            }
        }
    }
    private func selection(_ id: String) -> Binding<Bool> {
        Binding(get: { settings.packageIds.contains(id) }, set: { enabled in
            settings.packageIds.removeAll { $0 == id }
            if enabled { settings.packageIds.append(id) }
        })
    }
}

struct SponsorDisclosures: View {
    let posts: [KitStudioData.Post]
    @State private var search = ""
    @State private var changes: [String: String] = [:]
    var body: some View {
        List(posts.filter { search.isEmpty || $0.title.localizedCaseInsensitiveContains(search) }) { post in
            DisclosureEditor(post: post, current: changes[post.id] ?? post.sponsorName ?? "") { name in
                changes[post.id] = name
            }
        }.scrollDismissesKeyboard(.immediately).searchable(text: $search, prompt: "Beitrag suchen").navigationTitle("Kennzeichnung")
    }
}
private struct DisclosureEditor: View {
    let post: KitStudioData.Post
    @Environment(Session.self) private var session
    @State private var sponsor: String
    let saved: String
    let updated: (String) -> Void
    @State private var busy = false
    init(post: KitStudioData.Post, current: String, updated: @escaping (String) -> Void) {
        self.post = post
        self.updated = updated
        saved = current
        _sponsor = State(initialValue: current)
    }
    var body: some View {
        DisclosureGroup {
            TextField("Name der Marke", text: $sponsor)
            ActionButton(sponsor.trimmedMarketText.isEmpty ? "Kennzeichnung entfernen" : "Als Anzeige kennzeichnen",
                         confirm: "Kennzeichnung im veröffentlichten Beitrag ändern?") {
                busy = true
                defer { busy = false }
                let name = sponsor.trimmedMarketText
                _ = try await session.api.record("/ecosystem/disclosure", .put, ["post_id": post.id, "name": name])
                updated(name)
            }.disabled(saved == sponsor.trimmedMarketText || !sponsor.marketLength(0, 90))
        } label: {
            MemberRow(title: post.title, subtitle: saved.isEmpty ? "Kein Sponsor" : "Anzeige · " + saved)
        }.disabled(busy)
    }
}

struct PublishedKit: Decodable {
    struct Audience: Decodable {
        let from, to: String
        let visits, members: Int
    }
    let audience: Audience?
    struct Stats: Decodable { let followers, posts, episodes: Int }
    struct Channel: Decodable { let platform, title: String }
    let name, handle, pitch: String
    let fields: [String]
    let stats: Stats?
    let channels: [Channel]
    let packages: [KitOffer]
}

struct AudienceMetrics: View {
    let reach: PublishedKit.Audience
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("\(Market.deadline(reach.from)) – \(Market.deadline(reach.to))")
                .font(.caption).foregroundStyle(.secondary)
            LabeledContent("Besuche", value: reach.visits.formatted())
            LabeledContent("Aktive Mitglieder", value: reach.members.formatted())
        }.monospacedDigit()
    }
}

struct PublicMediaKit: View {
    @Environment(\.locale) private var locale
    let handle: String
    var own = false
    @Environment(Session.self) private var session
    @State private var loader = MarketLoader<PublishedKit>()
    var body: some View {
        List {
            if let issue = loader.errorText { Retry(error: issue) { await load() } }
            if let kit = loader.value {
                Section {
                    MemberRow(title: kit.name, subtitle: "@\(kit.handle)", detail: kit.fields.map(Market.field).joined(separator: " · "))
                    Text(kit.pitch).textSelection(.enabled)
                    #if os(macOS)
                    if !own {
                        SponsorFavourite(handle: kit.handle)
                        Button("Creator-Profil") { session.open("/c/" + kit.handle.segment, kit.name) }
                    }
                    #endif
                    if let stats = kit.stats {
                        LabeledContent("Follower", value: stats.followers.formatted())
                        LabeledContent("Beiträge", value: stats.posts.formatted())
                        LabeledContent("Folgen", value: stats.episodes.formatted())
                    }
                    if let reach = kit.audience { AudienceMetrics(reach: reach) }
                    ForEach(kit.channels.indices, id: \.self) { n in
                        LabeledContent(kit.channels[n].platform, value: kit.channels[n].title)
                    }
                }
                ForEach(kit.packages) { package in
                    Section {
                        Text(package.title).font(.headline)
                        if let text = package.description { Text(text) }
                        LabeledContent("Lieferzeit", value: Market.delivery(package.deliveryDays))
                        ForEach(package.prices, id: \.currency) { price in
                            if own { Text(price.label) }
                            else {
                                #if os(macOS)
                                SponsorKitPrice(kit: kit, package: package, price: price)
                                #else
                                NavigationLink {
                                    PackageBookingView(booking: MarketBooking(handle: kit.handle, package: package.id,
                                        title: package.title, currency: price.currency, amount: price.amountMinor, days: package.deliveryDays))
                                } label: { Label(price.label, systemImage: "bag") }
                                #endif
                            }
                        }
                    }
                }
                Section("Teilen") {
                    ShareLink("Öffentlichen Link teilen", item: Routes.sponsoring.appending(path: "kit").appending(path: kit.handle))
                    FileButton(path: Routes.query("/sponsoring/kit.pdf", [("handle", handle), ("lang", locale.language.languageCode?.identifier == "de" ? "de" : "en")]), title: "Ovateo-Media-Kit.pdf")
                }
            }
        }
        .navigationTitle("Media-Kit").navigationBarTitleDisplayMode(.inline)
        .overlay { if loader.loading && loader.value == nil { ProgressView() } }
        .task(id: handle) { await load() }.refreshable { await load() }
    }
    private func load() async {
        await loader.fetch(Routes.query("/sponsoring/kit", [("handle", handle)]), api: session.api)
    }
}
