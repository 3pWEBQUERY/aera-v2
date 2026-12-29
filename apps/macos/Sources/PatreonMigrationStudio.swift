import SwiftUI
import UniformTypeIdentifiers

struct PatreonMapping: Equatable {
    static let newTier = "new"
    var choices: [String: String] = [:]
    var discount, months: Int
    init(_ item: Record = Record(), tiers: [Record] = []) {
        let initial = item["status"].string == "needs_mapping"
        discount = initial ? 20 : item["discount_percent"].number
        months = item["discount_months"].exists ? item["discount_months"].number : 3
        for tier in item["tiers"].array {
            let guess = tiers.first {
                $0["status"].string != "archived" && $0.name.caseInsensitiveCompare(tier.name) == .orderedSame
            }
            choices[tier.id] = tier["tier_id"].string.nonempty ?? (initial ? guess?.id ?? Self.newTier : "")
        }
    }
    static func validate(file: URL, size: Int) throws {
        guard file.isFileURL, file.pathExtension.lowercased() == "csv", size > 0 else {
            throw EditFailure("Das ist keine CSV-Datei. Exportiere die Liste bei Patreon nochmals.")
        }
        guard size <= 10 * 1024 * 1024 else { throw EditFailure("Die Datei ist grösser als 10 MB.") }
    }
    func payload(item: Record, tiers: [Record]) throws -> [String: Any] {
        guard !item.id.isEmpty, (0...50).contains(discount), (1...12).contains(months),
            item["tiers"].array.count <= 200
        else { throw APIError.rejected }
        let mapping = try item["tiers"].array.map { source -> [String: Any] in
            guard let choice = choices[source.id] else { throw APIError.rejected }
            if choice == Self.newTier && !source["tier_id"].exists {
                return ["import_tier_id": source.id, "create_tier": true]
            }
            guard choice.isEmpty || tiers.contains(where: { $0.id == choice && $0["status"].string != "archived" })
            else {
                throw APIError.rejected
            }
            return ["import_tier_id": source.id, "tier_id": choice.nonempty as Any? ?? NSNull()]
        }
        var result: [String: Any] = [
            "tier_mapping": mapping, "discount_percent": NSNull(), "discount_months": NSNull(),
        ]
        if discount > 0 {
            result["discount_percent"] = discount
            result["discount_months"] = months
        }
        return result
    }
    enum Blocker: Equatable {
        case mapping, tier, page, payout, security, confirmation, noRecipients
    }
    func blocker(_ item: Record, tiers: [Record], publication: Record, account: Record) -> Blocker? {
        guard item["invitable_count"].number > 0 else { return .noRecipients }
        guard item["status"].string == "ready", self == Self(item, tiers: tiers) else { return .mapping }
        for target in choices.values where !target.isEmpty {
            guard tiers.contains(where: { $0.id == target && $0["status"].string == "published" }) else { return .tier }
        }
        guard publication["status"].string == "published" else { return .page }
        guard publication["paid_offers_visible"].bool else { return .payout }
        guard account["mfa_verified"].bool else { return account["mfa_enabled"].bool ? .confirmation : .security }
        return nil
    }
    static func state(_ fan: Record) -> String {
        if fan["joined"].bool { return "Dabei" }
        if fan["unsubscribed"].bool { return "Abgemeldet" }
        if fan["queued"].bool { return "Wird verschickt" }
        if fan["opened_at"].exists { return "Angesehen" }
        if fan["invited_at"].exists { return "Eingeladen" }
        return "Nicht eingeladen"
    }
}

struct PatreonMigrationStudio: View {
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    @State private var item = Record()
    @State private var account = Record()
    @State private var publication = Record()
    @State private var tiers: [Record] = []
    @State private var draft = PatreonMapping()
    @State private var members = MemberResource()
    @State private var consent = false
    @State private var choosing = false
    @State private var busy = false
    @State private var issue: String?
    private var endpoint: String { "/imports/" + item.id.segment }
    private var memberPath: String { endpoint + "/members?limit=100" }
    private var sending: Bool { item["status"].string == "inviting" }
    private var blocker: PatreonMapping.Blocker? {
        draft.blocker(item, tiers: tiers, publication: publication, account: account)
    }
    var body: some View {
        List {
            intro
            if item.exists {
                status
                mapping.disabled(sending)
                if !sending && item["invitable_count"].number > 0 { invitations }
                people
            }
        }.navigationTitle("Mitglieder importieren").disabled(busy)
            .overlay { if busy { ProgressView() } }
            .fileImporter(isPresented: $choosing, allowedContentTypes: [.commaSeparatedText]) { result in
                Task {
                    do {
                        let file = try result.get()
                        try await change {
                            let access = file.startAccessingSecurityScopedResource()
                            defer { if access { file.stopAccessingSecurityScopedResource() } }
                            let size = try file.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
                            try PatreonMapping.validate(file: file, size: size)
                            let media = try await session.api.uploadStudio(
                                file, field: "file_media_id", path: "/imports")
                            return try await session.api.record(
                                "/imports", .post, ["source": "patreon_csv", "file_media_id": media])
                        }
                    } catch { issue = error.localizedDescription }
                }
            }
            .problem($issue)
            .task { await reload() }
            .refreshable { await reload() }
            .onChange(of: draft) { consent = false }
            .onChange(of: session.signInPage == nil) { if session.signInPage == nil { Task { await reload() } } }
            .task(id: sending && phase == .active) {
                guard sending && phase == .active else { return }
                while !Task.isCancelled {
                    do { try await Task.sleep(for: .seconds(10)) } catch { return }
                    guard !busy && !members.loading && sending else { continue }
                    do {
                        let next = try await session.api.record(endpoint)
                        guard !Task.isCancelled, !busy, next.id == item.id else { return }
                        item = next
                        await members.fetch(memberPath, session.api)
                    } catch {
                        if !Task.isCancelled { issue = error.localizedDescription }
                        return
                    }
                }
            }
    }
    private var intro: some View {
        Section("Bring deine Mitglieder mit") {
            DisclosureGroup("Datei wählen") {
                Text("Öffne bei Patreon «Audience» und filtere die Liste nach zahlenden Mitgliedern.")
                Text(
                    "Exportiere die Liste als CSV mit «Email», «Name», «Tier» und «Patron Status». Für Preisvorschläge wähle auch «Pledge Amount», «Currency» und «Charge Frequency»."
                )
                Text(
                    "Lade die CSV hier hoch und prüfe die Zuordnung. Erst nach deiner Bestätigung versenden wir Einladungen."
                )
            }
            Text(
                "Wir übernehmen nur aktive Mitglieder mit Name, E-Mail, Stufe und Beginn. Die Datei löschen wir gleich nach dem Einlesen. Zahlungsdaten gibt Patreon nicht weiter, darum schliesst jedes Mitglied hier neu ab."
            ).foregroundStyle(.secondary)
            Button(item.exists ? "Neuere Datei einlesen" : "Datei wählen", systemImage: "square.and.arrow.up") {
                choosing = true
            }
            .disabled(sending || !account.exists).buttonStyle(.borderedProminent)
        }
    }
    private var status: some View {
        Section {
            HStack(spacing: 28) {
                count("Mitglieder", item["member_count"].number)
                count("Eingeladen", item["invited_count"].number)
                count("Dabei", item["joined_count"].number)
                count("Nicht eingeladen", item["invitable_count"].number)
            }
            if sending { ProgressView("Einladungen werden verschickt") }
        }
    }
    private func count(_ title: LocalizedStringKey, _ number: Int) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).foregroundStyle(.secondary)
            Text(number, format: .number).font(.title2.bold())
        }
    }
    private var mapping: some View {
        Section("Stufen und Wechselrabatt") {
            Text("Welche Stufe hier entspricht der bei Patreon?").font(.headline)
            ForEach(item["tiers"].array, id: \.id) { row in
                HStack {
                    MemberRow(title: row.name, subtitle: row.money, detail: String(row["member_count"].number))
                    Spacer()
                    Picker(
                        "Stufe",
                        selection: Binding(get: { draft.choices[row.id] ?? "" }, set: { draft.choices[row.id] = $0 })
                    ) {
                        if !row["tier_id"].exists { Text("Als neue Stufe anlegen").tag(PatreonMapping.newTier) }
                        ForEach(tiers, id: \.id) { tier in Text(tier.name).tag(tier.id) }
                        Text("Keine Stufe vorschlagen").tag("")
                    }.frame(maxWidth: 330)
                }
            }
            HStack {
                Picker("Wechselrabatt", selection: $draft.discount) {
                    Text("Kein Rabatt").tag(0)
                    ForEach(1...50, id: \.self) { i in Text("\(i) %").tag(i) }
                }
                if draft.discount > 0 {
                    Picker("Dauer", selection: $draft.months) {
                        ForEach(1...12, id: \.self) { i in Text("\(i) Monate").tag(i) }
                    }
                }
            }
            Text("Er erleichtert den Wechsel, weil alle neu abschliessen müssen. Du trägst ihn selbst.")
                .foregroundStyle(.secondary)
            ActionButton("Zuordnung speichern", confirm: "Zuordnung speichern?") {
                try await change {
                    try await session.api.record(endpoint, .patch, draft.payload(item: item, tiers: tiers))
                }
            }
        }
    }
    private var invitations: some View {
        Section("Einladen") {
            switch blocker {
            case .mapping: Text("Speichere zuerst die Zuordnung der Stufen.")
            case .tier:
                Label("Entwurf", systemImage: "pencil")
                NavigationLink("Zu den Angeboten") { OfferShelf(products: false) }
            case .page:
                Text("Veröffentliche zuerst deine Seite.")
                NavigationLink("Zur Checkliste") { PagePublication() }
            case .payout:
                Text("Richte zuerst die Auszahlung ein, sonst kann niemand Mitglied werden.")
                NavigationLink("Auszahlung einrichten") {
                    DeskRecords(area: DeskArea("Auszahlungskonto", "/payout-account", "building.columns"))
                }
            case .security: NavigationLink("Sicherheit") { AccountSecurity() }
            case .confirmation: Button("Zweiter Faktor") { session.signInPage = .code }
            case .noRecipients: EmptyView()
            case nil:
                Text(
                    "Jede Person bekommt genau eine E-Mail mit ihrem Link und kann weitere abbestellen. Bei vielen Mitgliedern dauert der Versand einige Tage."
                )
                Toggle("Ich darf diese Leute per E-Mail anschreiben", isOn: $consent)
                Text("Sie sind meine Mitglieder bei Patreon, und die Liste stammt aus meinem eigenen Konto.")
                    .foregroundStyle(.secondary)
                ActionButton("Einladungen verschicken", confirm: "Einladungen verschicken?") {
                    guard consent, blocker == nil else { throw APIError.rejected }
                    try await change {
                        try await session.api.record(endpoint + "/invite", .post, ["consent_confirmed": true])
                    }
                }.disabled(!consent)
            }
        }
    }
    private var people: some View {
        Section("Mitgliederliste") {
            ForEach(members.rows, id: \.id) { fan in
                HStack {
                    let tier = item["tiers"].array.first(where: { $0.id == fan["import_tier_id"].string })?.name ?? ""
                    MemberRow(
                        title: fan.name.nonempty ?? fan["email"].string,
                        subtitle: fan.name.isEmpty ? "" : fan["email"].string, detail: tier)
                    Spacer()
                    Text(LocalizedStringKey(PatreonMapping.state(fan))).font(.callout)
                }
            }
            if let problem = members.problem { Retry(error: problem) { await members.fetch(memberPath, session.api) } }
            if members.cursor != nil {
                Button("Weitere laden") { Task { await members.fetch(memberPath, session.api, more: true) } }.disabled(
                    members.loading)
            }
        }
    }
    private func reload() async {
        do { try await change { try await session.api.record("/imports").items.first ?? Record() } } catch {
            if !Task.isCancelled { issue = error.localizedDescription }
        }
    }
    private func change(_ work: () async throws -> Record) async throws {
        guard !busy, session.member?.team == nil, let creator = session.member?.creatorId else { return }
        busy = true
        consent = false
        account = Record()
        defer { busy = false }
        let next = try await work()
        let own = try await session.api.record("/tiers?limit=100").items.filter { $0["status"].string != "archived" }
        let state = try await session.api.record("/creators/me/publish-state")
        let user = try await session.api.record("/me")
        guard !Task.isCancelled, session.member?.creatorId == creator, session.member?.team == nil else { return }
        item = next
        tiers = own
        publication = state
        account = user
        draft = PatreonMapping(item, tiers: own)
        if item.exists { await members.fetch(memberPath, session.api) }
    }
}
