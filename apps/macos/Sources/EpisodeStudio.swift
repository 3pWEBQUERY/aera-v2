import SwiftUI

struct EpisodeWelcome {
    let field: String
    let goal: String
    let destination: String
    let setupPayment: Bool
    init?(_ desk: Record, start: Bool) {
        let plan = desk["plan"]
        let next = [
            "community": "/studio/angebote", "shop": "/studio/angebote", "stream": "/studio/kanaele",
            "courses": "/studio/kurse", "patreon": "/studio/umzug", "site": "/studio/design",
        ]
        guard start || !desk["online"].bool, let index = EpisodeFormat.goals.firstIndex(of: plan["goal"].string),
            let path = next[plan["goal"].string]
        else { return nil }
        field = EpisodeFormat.name(plan["field"].string)
        goal = EpisodeFormat.goalNames[index]
        destination = path
        setupPayment = !desk["paid"].bool
    }
}

private struct EpisodeWelcomeCard: View {
    let model: EpisodeWelcome
    @Environment(MacNavigation.self) private var navigation
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text(LocalizedStringKey(model.field))
                Text("·")
                Text(LocalizedStringKey(model.goal))
            }.foregroundStyle(.secondary)
            Label("Deine Vorlage ist eingerichtet.", systemImage: "checkmark.circle.fill").font(.title2.bold())
            Text("Passe die Seite an, verbinde deine Angebote und prüfe vor dem Veröffentlichen die Vorschau.")
                .fixedSize(horizontal: false, vertical: true)
            HStack {
                Button("Seite prüfen") { navigation.go("/seite") }.buttonStyle(.borderedProminent)
                Button(LocalizedStringKey(model.goal)) { navigation.go(model.destination) }
                if model.setupPayment {
                    Button("Auszahlung einrichten") { navigation.go("/seite?aufgabe=payout_account") }
                }
            }.controlSize(.large)
        }.frame(maxWidth: .infinity, alignment: .leading).padding(20).deskSurface()
    }
}

struct EpisodeStudio: View {
    var start = false
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    @State private var resource = MemberResource()
    @State private var composing: EpisodeComposition?
    @State private var selected = ""
    @State private var query = ""
    @State private var revision = 0
    @State private var commanding = false
    private var desk: Record { resource.value ?? Record() }
    private var active: Record? { desk.items.first { $0["live"].bool } }
    private var filtered: [Record] {
        desk.items.filter { query.isEmpty || $0["content"].name.localizedStandardContains(query) }
    }
    private var current: Record? {
        filtered.first { $0.id == selected } ?? filtered.first { $0["live"].bool } ?? filtered.first
    }
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                HStack {
                    Text("Folgen").font(.largeTitle.bold())
                    if resource.loading { ProgressView().controlSize(.small) }
                    Spacer()
                    NavigationLink {
                        LiveDirector()
                    } label: {
                        Label("Live-Regie", systemImage: "dot.radiowaves.left.and.right")
                    }
                    Button("Neue Folge", systemImage: "plus") {
                        composing = EpisodeComposition(field: desk["plan"]["field"].string.nonempty ?? "podcast")
                    }.buttonStyle(.borderedProminent).disabled(!desk.exists)
                }.controlSize(.large)
                if let problem = resource.problem { Retry(error: problem) { await load() } }
                if desk.exists {
                    if let welcome = EpisodeWelcome(desk, start: start) { EpisodeWelcomeCard(model: welcome) }
                    if !desk.items.isEmpty {
                        HStack {
                            TextField("Suchen", text: $query).textFieldStyle(.roundedBorder).frame(maxWidth: 220)
                            Picker("Folge", selection: Binding(get: { current?.id ?? "" }, set: { selected = $0 })) {
                                if filtered.isEmpty { Text("Keine Treffer").tag("") }
                                ForEach(filtered, id: \.id) { item in
                                    Text((item["live"].bool ? "● LIVE · " : "") + item["content"].name).tag(item.id)
                                }
                            }.labelsHidden()
                        }.controlSize(.large)
                    }
                    if let item = current {
                        overview(item)
                        if !item["ended"].bool {
                            EpisodeStage(desk: desk, item: item, hasLive: active != nil) { action in
                                try await control(action)
                            }.id(item.id)
                        }
                        EpisodeNumbers(item: item, desk: desk)
                    } else if !query.isEmpty {
                        ContentUnavailableView.search(text: query)
                    } else {
                        ContentUnavailableView("Noch keine Folgen", systemImage: "play.rectangle")
                    }
                    if active == nil {
                        EpisodeTemplate(plan: desk["plan"]) { revision += 1 }
                    }
                    EpisodeSources(handle: desk["handle"].string)
                }
            }.padding(22).disabled(commanding)
        }.navigationTitle("Folgen")
            .sheet(item: $composing, onDismiss: { revision += 1 }) { draft in
                EpisodeComposer(draft: draft, desk: desk) { id in
                    selected = id
                    query = ""
                }
            }
            .task(id: revision) { await load() }
            .refreshable { await load() }
            .task(id: phase) {
                guard phase == .active else { return }
                while !Task.isCancelled {
                    do { try await Task.sleep(for: .seconds(8)) } catch { return }
                    guard active != nil, !commanding, composing == nil, !resource.loading else { continue }
                    await load()
                }
            }
    }

    private func load() async {
        guard session.member?.team == nil, session.member?.creatorId != nil else { return }
        await resource.fetch("/episodes/studio", session.api)
    }
    private func control(_ action: [String: Any]) async throws {
        guard !commanding, session.member?.team == nil else { throw APIError.rejected }
        commanding = true
        defer { commanding = false }
        do { _ = try await session.api.record("/episodes/control", .post, action) } catch {
            await load()
            throw error
        }
        await load()
    }

    private func overview(_ item: Record) -> some View {
        let content = item["content"]
        let handle = desk["handle"].string
        return VStack(alignment: .leading, spacing: 15) {
            HStack(spacing: 16) {
                if let image = content["cover"].string.nonempty {
                    Picture(photo: Photo(url: "/v1/images/" + image.segment + "/display", alt: nil))
                        .frame(width: 124, height: 84).clipShape(.rect(cornerRadius: 12))
                }
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Text(LocalizedStringKey(EpisodeFormat.name(content["field"].string)))
                        if item["live"].bool {
                            Label("Jetzt live", systemImage: "dot.radiowaves.left.and.right").foregroundStyle(.red)
                        } else {
                            Text(item["published"].bool ? "Veröffentlicht" : "Entwurf")
                        }
                    }.font(.callout.weight(.medium)).foregroundStyle(.secondary)
                    Text(content.name).font(.title2.bold())
                    if let sponsor = item["sponsor"].string.nonempty {
                        Label(sponsor, systemImage: "briefcase").font(.callout)
                    }
                }
                Spacer()
                if item["published"].bool, let url = Routes.url("/c/" + handle.segment + "/serie/" + item.id.segment) {
                    ShareLink(item: url).labelStyle(.iconOnly)
                }
            }
            if !content["intro"].string.isEmpty { Text(content["intro"].string).lineLimit(4) }
            HStack {
                if item["published"].bool {
                    NavigationLink("Als Fan ansehen") { EpisodeView(handle: handle, id: item.id) }
                }
                if !item["live"].bool {
                    Button("Bearbeiten", systemImage: "pencil") { composing = EpisodeComposition(item) }
                }
                Button("Als Vorlage nutzen", systemImage: "doc.on.doc") {
                    composing = EpisodeComposition(item, duplicate: true)
                }
                Spacer()
                if !item["published"].bool && !item["live"].bool {
                    ActionButton(
                        "Löschen", system: "trash", confirm: "Entwurf und Stimmen endgültig löschen?", destructive: true
                    ) {
                        try await control(["id": item.id, "version": item["version"].number, "action": "delete"])
                    }.labelStyle(.iconOnly)
                }
            }
        }.padding(18).deskSurface()
    }
}

private struct EpisodeStage: View {
    let desk: Record
    let item: Record
    let hasLive: Bool
    let send: ([String: Any]) async throws -> Void
    @State private var selected = ""
    @State private var minutes = 5
    @State private var discount = 0
    @State private var rehearsal = false
    private var live: Bool { item["live"].bool }
    private var offers: [Record] {
        let chosen = item["content"]["offers"].array.map(\.string)
        return desk["offers"].array.filter { row in
            guard !row["restricted"].bool, !(row["left"].exists && row["left"].number == 0) else { return false }
            return chosen.contains(row.id) || (live && chosen.count < 30)
        }
    }
    private var offer: Record? { offers.first { $0.id == selected } ?? offers.first }
    private func command(_ name: String) -> [String: Any] {
        ["action": name, "id": item.id, "version": item["version"].number]
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Label("Live-Shop", systemImage: "bag").font(.title3.bold())
                Spacer()
                if live {
                    NavigationLink("Community") { LiveDirector() }
                    ActionButton("Regie beenden", confirm: "Regie beenden und Zeitmarken sichern?", destructive: true) {
                        try await send(command("end"))
                    }
                }
            }
            if live {
                let now = Date.now
                if let end = item["activeUntil"].string.apiDate, end > now {
                    HStack {
                        Text("Auf Sendung").foregroundStyle(.red)
                        Text(timerInterval: now...end, countsDown: true).monospacedDigit()
                        Spacer()
                        ActionButton("Ausblenden") { try await send(command("hide")) }
                    }
                }
                if !desk["paid"].bool { Text("Richte für den Verkauf die Auszahlung ein.") }
                if let offer {
                    selector
                    controls(offer)
                } else {
                    Text("Keine Angebote")
                }
            } else if !desk["stream"].bool {
                NavigationLink("Stream-Werkzeuge aktivieren") { StudioFeatures() }
            } else if !item["published"].bool || !desk["online"].bool {
                Text("Veröffentliche zuerst die Folge und die Creator-Seite.")
            } else if !hasLive {
                HStack {
                    ActionButton("Live-Regie starten", confirm: "Live-Regie für diese Folge starten?") {
                        try await send(command("start"))
                    }.buttonStyle(.borderedProminent)
                    if offer != nil { Toggle("Vorschau", isOn: $rehearsal).toggleStyle(.switch) }
                }
                if rehearsal, let offer {
                    selector
                    if let url = Routes.url("/c/" + desk["handle"].string.segment + offer["path"].string),
                        PurchaseOrigin.publicHandle(url) == desk["handle"].string
                    {
                        HStack(spacing: 18) {
                            if let qr = StreamCard.qr(url) {
                                Image(nsImage: qr).interpolation(.none).resizable().frame(width: 104, height: 104)
                                    .padding(8).background(.white)
                            }
                            VStack(alignment: .leading, spacing: 8) {
                                Text(offer.name).font(.title3.bold())
                                Text(EpisodeFormat.price(offer))
                                Text("Private Vorschau. Der QR-Code führt zum echten Angebot.").font(.callout)
                                Link("Angebot prüfen", destination: url)
                            }
                        }
                    }
                }
            } else {
                NavigationLink("Zur laufenden Folge") { LiveDirector() }
            }
        }.padding(18).deskSurface()
    }
    private var selector: some View {
        Picker("Angebot", selection: Binding(get: { offer?.id ?? "" }, set: { selected = $0 })) {
            ForEach(offers, id: \.id) { row in
                Text(row.name + " · " + EpisodeFormat.price(row)).tag(row.id)
            }
        }
    }
    @ViewBuilder private func controls(_ offer: Record) -> some View {
        let eligible = offer["fixed"].bool && offer["kind"].string != "bundle"
        let percent = eligible ? discount : 0
        HStack {
            Picker("Minuten", selection: $minutes) {
                ForEach([1, 3, 5, 10, 15, 30, 60, 120, 240], id: \.self) { value in Text(String(value)).tag(value) }
            }
            Picker("Rabatt", selection: $discount) {
                ForEach([0, 5, 10, 15, 20, 25, 30, 40, 50], id: \.self) { value in Text("\(value) %").tag(value) }
            }.disabled(!eligible)
            ActionButton("Einblenden", confirm: offer.name + " · \(minutes) min · \(percent) %") {
                try await send(EpisodeFormat.pin(offer, episode: item, desk: desk, minutes: minutes, percent: percent))
            }.buttonStyle(.borderedProminent).disabled(
                !desk["paid"].bool || !desk["online"].bool || !desk["stream"].bool)
        }.onChange(of: offer.id) { discount = 0 }
        if !item["content"]["offers"].array.contains(where: { $0.string == offer.id }) {
            Text("Beim Einblenden wird das Angebot zur Folge hinzugefügt.").font(.callout)
        }
        if percent != 0 {
            Text(
                "Der Rabatt gilt für alle bis zum Wechsel, Ausblenden oder Ablauf. Bei Abos gilt er nur für die erste Zahlung."
            )
            .font(.callout).foregroundStyle(.secondary)
        }
    }
}

private struct EpisodeNumbers: View {
    let item: Record
    let desk: Record
    private func name(_ id: String) -> String { desk["offers"].array.first { $0.id == id }?.name ?? "—" }
    var body: some View {
        let content = item["content"]
        let votes = item["votes"].array.map(\.number)
        let revenue = desk["revenue"].array.filter { $0["episode"].string == item.id }
        if !content["choices"].array.isEmpty || !content["offers"].array.isEmpty || !item["moments"].array.isEmpty
            || !revenue.isEmpty
        {
            VStack(alignment: .leading, spacing: 12) {
                if !content["question"].string.isEmpty {
                    Text(content["question"].string).font(.title3.bold())
                    ForEach(Array(content["choices"].array.enumerated()), id: \.offset) { index, choice in
                        let count = votes.indices.contains(index) ? votes[index] : 0
                        ProgressView(value: Double(count), total: Double(max(1, votes.reduce(0, +)))) {
                            LabeledContent(choice.string, value: String(count))
                        }
                    }
                }
                if !item["moments"].array.isEmpty {
                    Text("Zeitmarken").font(.title3.bold())
                    ForEach(Array(item["moments"].array.enumerated()), id: \.offset) { _, moment in
                        LabeledContent(name(moment.id), value: EpisodeFormat.time(moment["second"].number))
                    }
                }
                if !content["offers"].array.isEmpty || !revenue.isEmpty {
                    Text("Verkäufe über diese Folge").font(.title3.bold())
                    if revenue.isEmpty { Text("Noch keine Käufe").foregroundStyle(.secondary) }
                    ForEach(Array(revenue.enumerated()), id: \.offset) { _, row in
                        HStack {
                            Text(row["source"].string == "ovateo-live" ? "Live" : "Aufzeichnung")
                            Text(name(row.id))
                            Spacer()
                            Label(String(row["count"].number), systemImage: "bag")
                            Text(
                                Record(["currency": row["currency"].string, "amount_minor": row["amount"].number]).money
                            )
                            .fontWeight(.semibold)
                        }
                    }
                }
            }.padding(18).deskSurface()
        }
    }
}

private struct EpisodeTemplate: View {
    @Environment(Session.self) private var session
    let plan: Record
    let changed: () -> Void
    @State private var field = "gaming"
    @State private var goal = "stream"
    @State private var style = false
    @State private var features = MemberResource()
    var body: some View {
        DisclosureGroup("Seitenvorlage anwenden") {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Picker("Branche", selection: $field) {
                        ForEach(EpisodeFormat.fields, id: \.self) { key in
                            Text(LocalizedStringKey(EpisodeFormat.name(key))).tag(key)
                        }
                    }
                    Picker("Ziel", selection: $goal) {
                        ForEach(EpisodeFormat.goals.indices, id: \.self) { i in
                            Text(LocalizedStringKey(EpisodeFormat.goalNames[i])).tag(EpisodeFormat.goals[i])
                        }
                    }
                }
                let active = features.rows.filter { $0["enabled"].bool }.map { $0["key"].string }
                ForEach(EpisodeFormat.tools(field: field, goal: goal), id: \.self) { key in
                    Label(
                        LocalizedStringKey(CreatorOptions.features[key] ?? key),
                        systemImage: active.contains(key) ? "checkmark.circle" : "plus.circle")
                }
                Toggle("Erscheinungsbild übernehmen", isOn: $style)
                ActionButton(
                    "Vorlage anwenden",
                    confirm: "Vorlage jetzt anwenden? Änderungen auf veröffentlichten Seiten sind sofort sichtbar."
                ) {
                    _ = try await session.api.record(
                        "/episodes/template", .post,
                        ["blueprint": ["field": field, "goal": goal], "appearance": style])
                    await features.fetch("/creators/me/features", session.api)
                    changed()
                }.buttonStyle(.borderedProminent)
            }.padding(.top, 12)
                .task { await features.fetch("/creators/me/features", session.api) }
        }.padding(18).deskSurface()
            .onAppear {
                field = plan["field"].string.nonempty ?? "gaming"
                goal = plan["goal"].string.nonempty ?? "stream"
            }
    }
}

private struct EpisodeSources: View {
    let handle: String
    var body: some View {
        if CreatorOptions.validHandle(handle), let url = Routes.url("/stream-shop/" + handle),
            let source = StreamSource(url)
        {
            VStack(alignment: .leading, spacing: 12) {
                Label("OBS / Streamlabs", systemImage: "video").font(.title3.bold())
                Text(verbatim: "960 × 260 px").font(.callout).foregroundStyle(.secondary)
                Text(url.absoluteString).textSelection(.enabled)
                HStack {
                    Button("Quelle kopieren", systemImage: "doc.on.doc") {
                        NSPasteboard.general.clearContents()
                        NSPasteboard.general.setString(url.absoluteString, forType: .string)
                    }
                    StreamButton(source: source)
                }
            }.padding(18).deskSurface()
        }
    }
}
