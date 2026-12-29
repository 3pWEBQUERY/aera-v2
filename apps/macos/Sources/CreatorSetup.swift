import SwiftUI

enum CreatorOptions {
    static let features = ["posts": "Beiträge", "memberships": "Mitgliedschaften", "inbox": "Nachrichten",
        "shop": "Shop", "tips": "Trinkgelder", "stream_tools": "Stream-Werkzeuge", "forum": "Forum", "courses": "Kurse"]
    static let checklist = ["guardian_consent": "Einwilligung der gesetzlichen Vertretung", "second_factor": "Zweiter Faktor",
        "first_post": "Erster Beitrag", "tiers_ready": "Mitgliedschaftsstufen", "payout_account": "Auszahlungskonto",
        "link_channel": "Kanal verknüpfen", "publish_page": "Seite veröffentlicht"]
    static func validHandle(_ input: String) -> Bool {
        input.range(of: "^(?!..--)[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$", options: .regularExpression) != nil
    }
    static func price(_ input: String) -> Int? {
        let value = input.replacingOccurrences(of: ",", with: ".")
        guard value.range(of: "^[0-9]{1,4}([.][0-9]{1,2})?$", options: .regularExpression) != nil,
              let amount = Decimal(string: value, locale: Locale(identifier: "en_US_POSIX")) else { return nil }
        let cents = NSDecimalNumber(decimal: amount * 100).intValue
        return (100...100000).contains(cents) ? cents : nil
    }
}

struct CreatorSetup: View {
    var opening = StudioPageQuery()
    var start = false
    @Environment(Session.self) private var session
    @Environment(MacNavigation.self) private var navigation
    @State private var setup: Record?
    @State private var issue: String?
    @State private var working = false
    @State private var name = ""
    @State private var handle = ""
    @State private var birth = ""
    @State private var types = Set<String>()
    @State private var features = Set<String>()
    @State private var color = "#3057ee"
    @State private var offer = "skip"
    @State private var tier = ""
    @State private var price = ""
    @State private var guardian = ""
    @State private var address = ""
    @State private var confirming = false
    private var currency: String { setup?["suggested_price"]["currency"].string ?? "CHF" }
    private var step: Int { setup?["step"].number ?? 1 }
    private var blocked: Bool { setup?["guardian_consent_status"].string == "required" }
    private var valid: Bool {
        switch step {
        case 1: !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && name.utf16.count <= 40 &&
            CreatorOptions.validHandle(handle) && ProfileDate.parse(birth) != nil
        case 2: !types.isEmpty
        case 4: color.range(of: "^#[0-9a-fA-F]{6}$", options: .regularExpression) != nil
        case 5: offer != "tier" || (CreatorOptions.price(price) != nil && !tier.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && tier.utf16.count <= 40)
        default: true
        }
    }

    var body: some View {
        Group {
            if setup?["completed"].bool == true {
                Studio(initial: start ? "/pages/home" : "/studio", opening: opening)
            } else {
                Form {
                    if let issue { Retry(error: issue) { await load() } }
                    if let setup {
                        Section {
                            Text("Deine Creator-Seite").font(.title.bold())
                            ProgressView("Schritt \(step) von 5", value: Double(step), total: 5)
                        }
                        if blocked {
                            Section("Einwilligung der gesetzlichen Vertretung") {
                                TextField("Name", text: $guardian)
                                TextField("E-Mail", text: $address)
                                ActionButton("Einwilligung anfragen", confirm: "Anfrage per E-Mail versenden?") {
                                    _ = try await session.api.record("/creators/me/guardian-consent", .post,
                                         ["guardian_name": guardian, "guardian_email": address])
                                    await load()
                                }.disabled(guardian.isEmpty || !address.contains("@"))
                            }
                        } else {
                            fields(setup)
                            HStack {
                                if working { ProgressView().controlSize(.small) }
                                Spacer()
                                Button(step == 5 ? "Einrichtung abschliessen" : step == 1 ? "Seite anlegen …" : "Weiter") {
                                    if step == 1 { confirming = true } else { advance() }
                                }.disabled(!valid).buttonStyle(.borderedProminent).controlSize(.large)
                            }
                        }
                    } else if issue == nil { ProgressView() }
                }.frame(maxWidth: 760).disabled(working)
            }
        }
        .task { if session.member?.team == nil { await load() } }
        .confirmationDialog("Creator-Seite für @\(handle) anlegen?", isPresented: $confirming) {
            Button("Seite anlegen") { advance() }
        } message: {
            Text("Dein Geburtsdatum wird dabei festgelegt. Die Seite bleibt bis zur Veröffentlichung ein Entwurf.")
        }
    }

    @ViewBuilder private func fields(_ data: Record) -> some View {
        switch step {
        case 1:
            Section("Profil") {
                if let code = navigation.referredBy {
                    HStack {
                        Label("Empfehlung · " + code, systemImage: "person.2")
                        Button("Entfernen") { navigation.referredBy = nil }
                    }
                }
                TextField("Anzeigename", text: $name)
                TextField("Adresse", text: $handle, prompt: Text("dein-name")).autocorrectionDisabled()
                Text("ovateo.com/c/" + handle).foregroundStyle(.secondary).textSelection(.enabled)
                if CreatorOptions.validHandle(handle) { HandleAvailability(handle: $handle) }
                TextField("Geburtsdatum", text: $birth, prompt: Text("JJJJ-MM-TT")).privacySensitive()
                Text("Für die Adresse sind 3 bis 40 Kleinbuchstaben, Zahlen und Bindestriche möglich.").foregroundStyle(.secondary)
            }
        case 2:
            Section("Womit beschäftigst du dich?") {
                let topics = Discover.topics.merging(["other": "Sonstiges"]) { a, _ in a }
                ForEach(topics.keys.sorted(), id: \.self) { key in
                    Toggle(topics[key] ?? key, isOn: included(key, in: $types))
                }
            }
        case 3:
            Section("Bereiche") {
                ForEach(data["features"].array.map { $0["key"].string }, id: \.self) { key in
                    Toggle(CreatorOptions.features[key] ?? key, isOn: included(key, in: $features))
                }
            }
        case 4:
            Section("Akzentfarbe") {
                HStack(spacing: 13) {
                    ForEach(["#3057ee", "#7044d5", "#ab2678", "#b83c1f", "#087564", "#232733"], id: \.self) { hex in
                        let rgb = Int(hex.dropFirst(), radix: 16) ?? 0
                        let swatch = Color(red: Double(rgb >> 16) / 255, green: Double(rgb >> 8 & 255) / 255, blue: Double(rgb & 255) / 255)
                        Button { color = hex } label: {
                            Circle().fill(swatch).frame(width: 38, height: 38)
                                .overlay { if hex == color { Image(systemName: "checkmark").foregroundStyle(.white) } }
                        }.buttonStyle(.plain).accessibilityLabel(hex)
                    }
                }
                TextField("Farbcode", text: $color)
            }
        default:
            Section("Erstes Angebot") {
                Picker("Angebot", selection: $offer) {
                    Text("Später einrichten").tag("skip")
                    Text("Trinkgelder").tag("tips")
                    Text("Mitgliedschaft").tag("tier")
                }
                if offer == "tier" {
                    TextField("Name der Stufe", text: $tier)
                    TextField("Monatspreis in " + currency, text: $price)
                }
                Text("Nach der Einrichtung kannst du die Seite im Studio prüfen und veröffentlichen.").foregroundStyle(.secondary)
            }
        }
    }

    private func included(_ key: String, in set: Binding<Set<String>>) -> Binding<Bool> {
        Binding(get: { set.wrappedValue.contains(key) }, set: { enabled in
            if enabled { set.wrappedValue.insert(key) } else { set.wrappedValue.remove(key) }
        })
    }
    private func payload() -> [String: Any] {
        switch step {
        case 1:
            var identity = ["name": name, "birth_date": birth, "handle": handle]
            identity["referral_code"] = navigation.referredBy
            return identity
        case 2: return ["creator_types": types.sorted()]
        case 3:
            let keys = setup?["features"].array.map { $0["key"].string } ?? []
            return ["features": keys.map { ["key": $0, "enabled": features.contains($0)] as [String: Any] }]
        case 4: return ["accent_color": color.lowercased()]
        default:
            if offer == "tier", let cents = CreatorOptions.price(price) {
                return ["kind": offer, "tier_name": tier, "monthly_price": ["amount_minor": cents, "currency": currency]]
            }
            return ["kind": offer]
        }
    }
    private func advance() {
        guard valid, !working else { return }
        working = true
        issue = nil
        Task {
            defer { working = false }
            do {
                let step = self.step
                let result = try await session.api.record("/onboarding/steps/\(step)", .put, payload())
                if step == 1 { navigation.referredBy = nil }
                apply(result)
                if step == 1 || result["completed"].bool { await session.verify() }
                if result["completed"].bool { navigation.go("/studio") }
            } catch APIError.service(_, "handle_taken") { issue = "Diese Adresse ist bereits vergeben." }
            catch { issue = error.localizedDescription }
        }
    }
    private func apply(_ result: Record) {
        setup = result
        name = result.name.nonempty ?? session.member?.displayName ?? ""
        birth = result["birth_date"].string
        handle = result["handle"].string
        types = Set(result["creator_types"].array.map(\.string))
        features = Set(result["features"].array.filter { $0["enabled"].bool }.map { $0["key"].string })
        color = result["accent_color"].string.nonempty ?? "#3057ee"
        price = NSDecimalNumber(decimal: Decimal(result["suggested_price"]["amount_minor"].number) / 100).stringValue
    }
    private func load() async {
        do { apply(try await session.api.record("/onboarding")); issue = nil }
        catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }
}

struct PagePublication: View {
    @Environment(Session.self) private var session
    var body: some View {
        MemberList("/creators/me/publish-state") { page, _, reload in
            Section("Bereit zur Veröffentlichung") {
                Records(page["checklist"].array) { item in
                    let key = item["key"].string
                    HStack {
                        Label(CreatorOptions.checklist[key] ?? key, systemImage: item["done"].bool ? "checkmark.circle.fill" : "circle")
                        Spacer()
                        if key == "second_factor" { NavigationLink("Sicherheit") { AccountSecurity() } }
                        else if key == "first_post" { NavigationLink("Beiträge") { StudioPosts() } }
                        else if !item["required"].bool { Text("Optional").foregroundStyle(.secondary) }
                    }
                }
            }
            Section {
                let online = page["status"].string == "published"
                ActionButton(online ? "Offline nehmen" : "Seite veröffentlichen",
                    confirm: online ? "Diese Seite offline nehmen?" : "Deine Seite öffentlich zugänglich machen?") {
                    _ = try await session.api.record("/creators/me/" + (online ? "unpublish" : "publish"), .post)
                    await reload()
                }.disabled(!online && !page["can_publish"].bool)
            }
            Section("Bereiche") { NavigationLink("Bereiche bearbeiten") { StudioFeatures() } }
        }.navigationTitle("Veröffentlichung")
    }
}

struct StudioFeatures: View {
    @Environment(Session.self) private var session
    @State private var saving = false
    @State private var issue: String?
    var body: some View {
        MemberList("/creators/me/features") { _, rows, reload in
            Records(rows) { row in
                let key = row["key"].string
                Toggle(CreatorOptions.features[key] ?? key, isOn: Binding(get: { row["enabled"].bool }, set: { value in
                    saving = true
                    Task {
                        defer { saving = false }
                        do {
                            _ = try await session.api.record("/creators/me/features/" + key.segment, .patch, ["enabled": value])
                            await reload()
                        } catch { issue = error.localizedDescription }
                    }
                })).disabled(saving || !row["available"].bool)
            }
        }.navigationTitle("Bereiche").problem($issue)
    }
}
