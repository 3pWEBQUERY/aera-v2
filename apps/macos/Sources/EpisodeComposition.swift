import SwiftUI

enum EpisodeFormat {
    static let fields = ["gaming", "beauty", "fitness", "cooking", "music", "podcast", "photo", "art", "travel", "dev"]
    static let names = [
        "Gaming", "Beauty", "Fitness", "Kochen", "Musik", "Podcast", "Fotografie", "Kunst", "Reisen", "Entwicklung",
    ]
    static let goals = ["community", "shop", "stream", "courses", "patreon", "site"]
    static let goalNames = ["Community", "Shop", "Streaming", "Kurse", "Mitgliedschaften", "Website"]
    static let phases = ["planned", "building", "done"]
    static let phaseNames = ["Geplant", "In Arbeit", "Erledigt"]
    static func name(_ field: String) -> String {
        fields.firstIndex(of: field).map { names[$0] } ?? field
    }
    static func tools(field: String, goal: String) -> [String] {
        var tools = ["posts"]
        switch goal {
        case "community": tools += ["memberships", "forum", "inbox"]
        case "shop": tools += ["shop", "inbox"]
        case "stream": tools += ["shop", "memberships", "stream_tools", "tips"]
        case "courses": tools += ["courses", "inbox", "memberships"]
        case "patreon": tools += ["memberships", "forum"]
        default: tools += ["inbox"]
        }
        if ["beauty", "photo", "art", "music"].contains(field), !tools.contains("shop") { tools.append("shop") }
        if field == "gaming", !tools.contains("stream_tools") { tools.append("stream_tools") }
        return tools
    }
    static func price(_ offer: Record) -> String {
        Record(["currency": offer["currency"].string, "amount_minor": offer["price"].number]).money
    }
    static func time(_ seconds: Int) -> String {
        String(format: "%02d:%02d", seconds / 60, seconds % 60)
    }

    static func linkOK(_ value: String) -> Bool {
        value.isEmpty || (value.utf16.count <= 1000 && EpisodeReading.link(value) != nil)
    }

    static func pin(_ offer: Record, episode: Record, desk: Record, minutes: Int, percent: Int) throws -> [String: Any]
    {
        let seen = episode["content"]["offers"].array.map(\.string)
        guard episode["published"].bool, episode["live"].bool, desk["online"].bool, desk["stream"].bool,
            desk["paid"].bool,
            !offer.id.isEmpty, !offer["restricted"].bool, !(offer["left"].exists && offer["left"].number == 0),
            seen.contains(offer.id) || seen.count < 30, episode["moments"].array.count < 200,
            (1...240).contains(minutes),
            percent == 0 || ((5...90).contains(percent) && offer["fixed"].bool && offer["kind"].string != "bundle")
        else { throw EditFailure("Dieses Angebot kann nicht eingeblendet werden.") }
        var data: [String: Any] = [
            "id": episode.id, "version": episode["version"].number, "action": "pin", "offer": offer.id,
            "minutes": minutes,
        ]
        if percent != 0 { data["discount"] = percent }
        return data
    }
}

struct EpisodeStepDraft: Identifiable {
    let id = UUID()
    var title, note, image, link, unit, product, phase: String
    var seconds: Int
    var amount: Double
    var location: Bool
    var latitude, longitude: Double
    init(_ source: Record = Record()) {
        title = source["title"].string
        note = source["note"].string
        image = source["image"].string
        link = source["link"].string
        unit = source["unit"].string
        product = source["product"].string
        phase = source["phase"].string
        seconds = source["seconds"].number
        amount = (source["amount"].raw as? NSNumber)?.doubleValue ?? 0
        let coordinates = source["location"].raw as? [NSNumber] ?? []
        location = coordinates.count == 2
        latitude = coordinates.first?.doubleValue ?? 0
        longitude = coordinates.last?.doubleValue ?? 0
    }
    func object(offers: [String]) throws -> [String: Any] {
        guard (1...100).contains(title.trimmedMarketText.utf16.count), note.utf16.count <= 1500,
            unit.utf16.count <= 24, (0...86400).contains(seconds), (0...100000).contains(amount),
            EpisodeFormat.linkOK(link.trimmedMarketText), phase.isEmpty || EpisodeFormat.phases.contains(phase),
            product.isEmpty || offers.contains(product), image.isEmpty || UUID(uuidString: image) != nil,
            ![title, note, unit].contains(where: { $0.contains("\0") }),
            !location || ((-90...90).contains(latitude) && (-180...180).contains(longitude))
        else { throw EditFailure("Prüfe Titel, Werte und Verknüpfungen der Schritte.") }
        var item: [String: Any] = [
            "title": title.trimmedMarketText, "note": note.trimmedMarketText,
            "image": image.nonempty as Any? ?? NSNull(), "link": link.trimmedMarketText, "seconds": seconds,
            "amount": amount, "unit": unit.trimmedMarketText,
        ]
        if location { item["location"] = [latitude, longitude] }
        if !phase.isEmpty { item["phase"] = phase }
        if !product.isEmpty { item["product"] = product }
        return item
    }
}

struct EpisodeComposition: Identifiable {
    let id = UUID()
    let prior: Record
    var title, intro, field, cover, replay, question, extra: String
    var steps: [EpisodeStepDraft]
    var servings: Int
    var choices, offers: [String]
    var closed, publish: Bool
    var locked: Bool { prior["votes"].array.contains { $0.number > 0 } }
    init(_ original: Record = Record(), field: String = "podcast", duplicate: Bool = false) {
        prior = duplicate ? Record() : original
        let content = original["content"]
        title = duplicate ? "" : content.name
        intro = content["intro"].string
        self.field = content["field"].string.nonempty ?? field
        cover = content["cover"].string
        replay = duplicate ? "" : content["replay"].string
        question = content["question"].string
        choices = content["choices"].array.map(\.string)
        extra = duplicate ? "" : content["extra"].string
        offers = content["offers"].array.map(\.string)
        steps = content["steps"].array.map(EpisodeStepDraft.init)
        servings = content["servings"].exists ? content["servings"].number : 2
        closed = !duplicate && content["closed"].bool
        publish = prior["published"].bool
    }
    mutating func toggle(_ offer: String, selected: Bool) {
        if selected {
            if !offers.contains(offer), offers.count < 30 { offers.append(offer) }
        } else {
            offers.removeAll { $0 == offer }
            for i in steps.indices where steps[i].product == offer { steps[i].product = "" }
        }
    }
    func payload() throws -> [String: Any] {
        let question = question.trimmedMarketText
        let answers = choices.map(\.trimmedMarketText)
        guard !prior["live"].bool, EpisodeFormat.fields.contains(field),
            (1...100).contains(title.trimmedMarketText.utf16.count), intro.utf16.count <= 1800,
            EpisodeFormat.linkOK(replay.trimmedMarketText), (1...50).contains(servings),
            steps.count <= 40, offers.count <= 30, Set(offers).count == offers.count,
            offers.allSatisfy({ UUID(uuidString: $0) != nil }), cover.isEmpty || UUID(uuidString: cover) != nil,
            extra.isEmpty || UUID(uuidString: extra) != nil,
            !([title, intro, question] + answers).contains(where: { $0.contains("\0") })
        else { throw EditFailure("Prüfe den Folgentitel und die Aufzeichnung.") }
        guard question.utf16.count <= 180, question.isEmpty ? answers.isEmpty : (2...6).contains(answers.count),
            answers.allSatisfy({ (1...100).contains($0.utf16.count) }),
            Set(answers.map { $0.lowercased() }).count == answers.count,
            !locked
                || (question == prior["content"]["question"].string
                    && answers == prior["content"]["choices"].array.map(\.string))
        else { throw EditFailure("Eine Abstimmung braucht eine Frage und zwei bis sechs unterschiedliche Antworten.") }
        if publish && steps.isEmpty && question.isEmpty && offers.isEmpty && replay.trimmedMarketText.isEmpty
            && extra.isEmpty
        {
            throw EditFailure("Ergänze vor der Veröffentlichung mindestens einen Inhalt.")
        }
        let content: [String: Any] = [
            "title": title.trimmedMarketText, "intro": intro.trimmedMarketText, "field": field,
            "cover": cover.nonempty as Any? ?? NSNull(), "replay": replay.trimmedMarketText, "question": question,
            "closed": closed, "choices": answers, "offers": offers, "extra": extra.nonempty as Any? ?? NSNull(),
            "steps": try steps.map { try $0.object(offers: offers) }, "servings": servings,
        ]
        let previous: [String: Any]? = prior.id.isEmpty ? nil : ["id": prior.id, "version": prior["version"].number]
        return ["content": content, "prior": previous as Any? ?? NSNull(), "publish": publish]
    }
}

struct EpisodeComposer: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State var draft: EpisodeComposition
    let desk: Record
    let saved: (String) -> Void
    @State private var section = "base"
    @State private var uploading = false
    @State private var saving = false
    @State private var issue: String?
    @State private var confirming = false
    private var missing: [String] {
        draft.offers.filter { key in !desk["offers"].array.contains(where: { $0.id == key }) }
    }
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button("Abbrechen") { dismiss() }.keyboardShortcut(.cancelAction)
                Spacer()
                Text(draft.prior.exists ? "Folge bearbeiten" : "Neue Folge").font(.title2.bold())
                Spacer()
                if saving { ProgressView().controlSize(.small) }
                Button("Speichern") {
                    if draft.publish || draft.prior["published"].bool { confirming = true } else { submit() }
                }.disabled(!missing.isEmpty || (draft.publish && !desk["online"].bool))
                    .buttonStyle(.borderedProminent).keyboardShortcut(.defaultAction)
            }.padding()
            Picker("Bereich", selection: $section) {
                Text("Folge").tag("base")
                Text("Schritte").tag("steps")
                Text("Abstimmung").tag("poll")
                Text("Angebote").tag("offers")
            }.labelsHidden().pickerStyle(.segmented).padding(.horizontal)
            Form {
                switch section {
                case "steps": steps
                case "poll": poll
                case "offers": offers
                default: base
                }
            }.formStyle(.grouped)
            Divider()
            HStack {
                Toggle("Veröffentlicht", isOn: $draft.publish).toggleStyle(.switch)
                Spacer()
                if !missing.isEmpty {
                    Button("Fehlende Angebote prüfen") { section = "offers" }
                } else if !desk["online"].bool {
                    Text("Veröffentliche zuerst deine Creator-Seite.").foregroundStyle(.secondary)
                }
            }.padding()
        }.disabled(uploading || saving).frame(minWidth: 580, idealWidth: 695, minHeight: 480, idealHeight: 660)
            .interactiveDismissDisabled().problem($issue)
            .confirmationDialog(
                draft.publish ? "Folge veröffentlichen?" : "Folge offline nehmen?",
                isPresented: $confirming, titleVisibility: .visible
            ) {
                Button("Bestätigen") { submit() }
                Button("Abbrechen", role: .cancel) {}
            } message: {
                if draft.prior["published"].bool {
                    Text("Bei inhaltlichen Änderungen oder beim Offline-Nehmen entfällt die Partnerfreigabe.")
                }
            }
    }
    private func submit() {
        saving = true
        Task {
            defer { saving = false }
            do {
                let result = try await session.api.record("/episodes/save", .post, draft.payload())
                guard !result.id.isEmpty else { throw APIError.unexpected }
                saved(result.id)
                dismiss()
            } catch { issue = error.localizedDescription }
        }
    }
    @ViewBuilder private var base: some View {
        Section("Folge") {
            TextField("Titel", text: $draft.title)
            Picker("Format", selection: $draft.field) {
                ForEach(EpisodeFormat.fields, id: \.self) { key in
                    Text(LocalizedStringKey(EpisodeFormat.name(key))).tag(key)
                }
            }
            TextField("Einleitung", text: $draft.intro, axis: .vertical).lineLimit(3...10)
            TextField("Aufzeichnung", text: $draft.replay, prompt: Text("https://"))
            Picker("Beitrag", selection: $draft.extra) {
                Text("Ohne").tag("")
                ForEach(desk["posts"].array, id: \.id) { post in Text(post.name).tag(post.id) }
                if !draft.extra.isEmpty && !desk["posts"].array.contains(where: { $0.id == draft.extra }) {
                    Text("Nicht verfügbar").tag(draft.extra)
                }
            }
        }
        OfferCover(id: $draft.cover, uploading: $uploading, route: "/episodes/save")
    }
    @ViewBuilder private var steps: some View {
        Section {
            if draft.field == "cooking" { Stepper("Portionen: \(draft.servings)", value: $draft.servings, in: 1...50) }
            Button("Schritt hinzufügen", systemImage: "plus") { draft.steps.append(EpisodeStepDraft()) }.disabled(
                draft.steps.count >= 40)
        }
        ForEach($draft.steps) { $step in
            if let index = draft.steps.firstIndex(where: { $0.id == step.id }) {
                Section {
                    HStack {
                        TextField("Titel", text: $step.title)
                        ControlGroup {
                            Button("Nach oben", systemImage: "arrow.up") { draft.steps.swapAt(index, index - 1) }
                                .disabled(index == 0)
                            Button("Nach unten", systemImage: "arrow.down") { draft.steps.swapAt(index, index + 1) }
                                .disabled(index + 1 == draft.steps.count)
                            Button("Entfernen", systemImage: "trash", role: .destructive) {
                                draft.steps.remove(at: index)
                            }
                        }.labelStyle(.iconOnly)
                    }
                    TextField("Notiz", text: $step.note, axis: .vertical).lineLimit(2...8)
                    TextField("Link", text: $step.link, prompt: Text("https://"))
                    TextField("Sekunden", value: $step.seconds, format: .number)
                    TextField("Menge", value: $step.amount, format: .number)
                    TextField("Einheit", text: $step.unit)
                    if draft.field == "travel" || step.location {
                        Toggle("Ort", isOn: $step.location)
                        if step.location {
                            TextField(
                                "Breitengrad", value: $step.latitude, format: .number.precision(.fractionLength(0...7)))
                            TextField(
                                "Längengrad", value: $step.longitude, format: .number.precision(.fractionLength(0...7)))
                        }
                    }
                    if draft.field == "dev" || !step.phase.isEmpty {
                        Picker("Status", selection: $step.phase) {
                            Text("Standard").tag("")
                            ForEach(EpisodeFormat.phases.indices, id: \.self) { i in
                                Text(LocalizedStringKey(EpisodeFormat.phaseNames[i])).tag(EpisodeFormat.phases[i])
                            }
                        }
                    }
                    Picker("Angebot", selection: $step.product) {
                        Text("Ohne").tag("")
                        ForEach(draft.offers, id: \.self) { key in
                            Text(desk["offers"].array.first { $0.id == key }?.name ?? key).tag(key)
                        }
                    }
                } header: {
                    HStack {
                        Text("Schritt")
                        Text(String(index + 1))
                    }
                }
                OfferCover(id: $step.image, uploading: $uploading, route: "/episodes/save")
            }
        }
    }
    @ViewBuilder private var poll: some View {
        Section("Abstimmung") {
            if draft.locked {
                Label("Nach der ersten Stimme bleiben Frage und Antworten unverändert.", systemImage: "lock")
            }
            Group {
                TextField("Frage", text: $draft.question)
                ForEach(draft.choices.indices, id: \.self) { i in
                    HStack {
                        TextField(
                            "Antwort",
                            text: Binding(
                                get: { draft.choices.indices.contains(i) ? draft.choices[i] : "" },
                                set: { if draft.choices.indices.contains(i) { draft.choices[i] = $0 } }))
                        Button("Entfernen", systemImage: "minus.circle") { draft.choices.remove(at: i) }.labelStyle(
                            .iconOnly)
                    }
                }
                Button("Antwort hinzufügen", systemImage: "plus") { draft.choices.append("") }.disabled(
                    draft.choices.count >= 6)
            }.disabled(draft.locked)
            Toggle("Abstimmung beendet", isOn: $draft.closed)
        }
    }
    @ViewBuilder private var offers: some View {
        Section("In dieser Folge") {
            ForEach(missing, id: \.self) { key in
                Button("Nicht verfügbares Angebot entfernen", role: .destructive) { draft.toggle(key, selected: false) }
            }
            ForEach(desk["offers"].array, id: \.id) { offer in
                Toggle(
                    isOn: Binding(
                        get: { draft.offers.contains(offer.id) }, set: { draft.toggle(offer.id, selected: $0) })
                ) {
                    MemberRow(title: offer.name, subtitle: EpisodeFormat.price(offer))
                }.disabled(!draft.offers.contains(offer.id) && draft.offers.count >= 30)
            }
            if desk["offers"].array.isEmpty { Text("Keine Angebote") }
        }
    }
}
