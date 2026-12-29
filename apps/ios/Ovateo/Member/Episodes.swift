import SwiftUI

private func episodePhoto(_ mediaID: String?) -> Photo? {
    guard let mediaID, UUID(uuidString: mediaID) != nil else { return nil }
    return Photo(url: "/v1/images/\(mediaID)/display", alt: nil)
}

struct EpisodeLinks: View {
    let handle: String
    let items: [Record]

    var body: some View {
        ForEach(items, id: \.id) { row in
            NavigationLink {
                EpisodeView(handle: handle, id: row.id)
            } label: {
                HStack(spacing: 12) {
                    Picture(photo: episodePhoto(row["cover"].string), icon: "play.rectangle")
                        .frame(width: 90, height: 64).clipShape(RoundedRectangle(cornerRadius: 10))
                    VStack(alignment: .leading, spacing: 4) {
                        if row["live"].bool { LiveLabel() }
                        if let sponsor = row["sponsor"].string.nonempty {
                            Text("Werbung · " + sponsor).font(.caption.bold())
                        }
                        Text(row.name).font(.headline).multilineTextAlignment(.leading)
                    }
                    Spacer()
                    Image(systemName: "chevron.right").foregroundStyle(.secondary)
                }.contentShape(Rectangle())
            }.buttonStyle(.plain)
        }
    }
}

private struct LiveLabel: View {
    var body: some View {
        Label("Jetzt live", systemImage: "dot.radiowaves.left.and.right")
            .font(.subheadline.bold()).foregroundStyle(Color.ovateo)
    }
}

struct EpisodeReading: Decodable {
    struct Episode: Decodable {
        let id: String
        let version: Int
        let live, ended: Bool
        let sponsor: String?
        let content: Content
        let votes: [Int]
        #if os(macOS)
        var credit: EpisodeCreditInfo? = nil
        var moments: [EpisodeMoment]? = nil
        #endif
    }
    struct Content: Decodable {
        let title, intro, field, replay, question: String
        let cover: String?
        let choices, offers: [String]
        let closed: Bool
        let servings: Int
        let steps: [Step]
    }
    struct Step: Decodable, Hashable {
        let title, note, link, unit: String
        let image: String?
        let amount: Double
        let seconds: Int
        #if os(macOS)
        var product: String? = nil
        var location: [Double]? = nil
        var phase: String? = nil
        #endif

        func quantity(for servings: Int, base: Int) -> String? {
            guard amount > 0, base > 0 else { return nil }
            let scaled = amount * Double(servings) / Double(base)
            let value = scaled.formatted(
                .number.locale(Locale(identifier: "de_CH")).precision(.fractionLength(0...2)))
            return unit.isEmpty ? value : "\(value) \(unit)"
        }
    }
    struct Offer: Decodable, Identifiable {
        let id, name, kind: String
        let left: Int?
        #if os(macOS)
        var price: Int? = nil
        var currency: String? = nil
        var restricted: Bool? = nil
        var from: Bool? = nil
        var image: String? = nil
        var renewal: EpisodeRenewal? = nil
        #endif
        var route: OfferRoute? {
            guard let type = [OfferKind.tiers, .products, .bundles].first(where: { $0.payment == kind })
            else {
                return nil
            }
            return OfferRoute(kind: type, id: id)
        }
    }

    struct Challenge: Decodable {
        let goal, count: Int
    }
    let challenge: Challenge?
    let progress: EpisodeProgress?
    let episode: Episode
    let choice: Int?
    let offers: [Offer]
    let extra: String?
    let creator: String

    static func link(_ raw: String, second: Int = 0) -> URL? {
        guard let url = URL(string: raw), Routes.secure(url), let host = url.host?.lowercased(),
            !host.isEmpty, !Routes.belongsToOvateo(url) || Routes.allowed(url)
        else { return nil }
        guard second > 0, var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            return url
        }
        if ["youtube.com", "youtu.be", "twitch.tv"].contains(where: {
            host == $0 || host.hasSuffix("." + $0)
        }) {
            var query = (parts.queryItems ?? []).filter { $0.name != "t" }
            query.append(URLQueryItem(name: "t", value: "\(second)s"))
            parts.queryItems = query
        } else if host == "vimeo.com" || host.hasSuffix(".vimeo.com") {
            parts.fragment = "t=\(second)s"
        } else {
            return url
        }
        return parts.url
    }
}

@MainActor @Observable final class EpisodeReader {
    let handle, id: String
    private(set) var reading: EpisodeReading?
    private(set) var voting = false
    private(set) var problem: String?
    private(set) var voteNotice: String?
    private var revision = 0

    init(handle: String, id: String) {
        self.handle = handle
        self.id = id.lowercased()
    }

    func refresh(_ api: API) async {
        guard !voting else { return }
        revision += 1
        let request = revision
        do {
            let path = Routes.query("/episodes/read", [("handle", handle), ("id", id)])
            let next: EpisodeReading = try await api.get(path)
            guard request == revision else { return }
            guard next.episode.id == id, next.episode.content.servings > 0 else {
                throw APIError.unexpected
            }
            reading = next
            problem = nil
        } catch {
            guard request == revision, !Task.isCancelled, !(error is CancellationError) else { return }
            if let apiError = error as? APIError {
                switch apiError {
                case .service(403, _), .service(404, _), .expired, .secondFactor: reading = nil
                default: break
                }
            }
            problem = error.localizedDescription
        }
    }

    func vote(_ index: Int, version: Int, api: API) async {
        guard !voting, problem == nil, let item = reading?.episode, !item.content.closed,
            item.content.choices.indices.contains(index), item.version == version
        else { return }
        // Ein vor der Stimmabgabe gestarteter Abruf darf das Ergebnis nicht überschreiben.
        revision += 1
        voting = true
        voteNotice = nil
        do {
            _ = try await api.record(
                "/episodes/vote", .post, ["id": id, "version": version, "choice": index])
        } catch APIError.service(409, _) {
            voteNotice = "Die Abstimmung hat sich geändert. Prüfe die aktuellen Antworten."
        } catch APIError.service(404, _) {
            reading = nil
            problem = APIError.service(404, nil).localizedDescription
            voting = false
            return
        } catch {
            voting = false
            if !(error is CancellationError) { voteNotice = error.localizedDescription }
            return
        }
        voting = false
        await refresh(api)
    }
}

struct EpisodeView: View {
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    @State private var reader: EpisodeReader
    #if os(macOS)
    @State private var impressions = Set<String>()
    #endif

    init(handle: String, id: String) {
        _reader = State(initialValue: EpisodeReader(handle: handle, id: id))
    }

    var body: some View {
        List {
            if let problem = reader.problem {
                Retry(error: problem) { await reader.refresh(session.api) }
            }
            if let data = reader.reading {
                let item = data.episode
                let content = item.content
                Section {
                    if let cover = episodePhoto(content.cover) {
                        Picture(photo: cover).aspectRatio(16 / 9, contentMode: .fit).fullWidthMediaRow()
                    }
                    VStack(alignment: .leading, spacing: 8) {
                        if item.live && reader.problem == nil { LiveLabel() }
                        if let sponsor = item.sponsor {
                            #if os(macOS)
                            EpisodeSponsorTag(episode: item.id, brand: sponsor, credit: item.credit,
                                impressions: $impressions).id(item.credit?.since)
                            #else
                            Label("Bezahlte Partnerschaft mit " + sponsor, systemImage: "briefcase")
                                .font(.subheadline.weight(.semibold))
                            #endif
                        }
                        Text(content.title).font(.title.bold()).accessibilityAddTraits(.isHeader)
                        Text(data.creator).font(.subheadline).foregroundStyle(.secondary)
                        if !content.intro.isEmpty { Text(content.intro).padding(.top, 4) }
                    }.padding(.vertical, 6)
                    if let url = EpisodeReading.link(content.replay) {
                        Link(destination: url) { Label("Aufzeichnung ansehen", systemImage: "play.circle") }
                    }
                }
                #if os(macOS)
                if item.live && reader.problem == nil {
                    EpisodeSpotlight(handle: reader.handle, episode: item.id)
                }
                #endif
                if !content.question.isEmpty {
                    EpisodePoll(item: item, choice: data.choice, sending: reader.voting) { index in
                        await reader.vote(index, version: item.version, api: session.api)
                    }.disabled(reader.problem != nil)
                }
                if let message = reader.voteNotice { Text(message).font(.callout) }
                EpisodePlanner(reader: reader, data: data)
                    .id(GuideIdentity(steps: content.steps, field: content.field, servings: content.servings))
                if let slug = data.extra {
                    NavigationLink("Zum begleitenden Beitrag") {
                        ArticleView(handle: reader.handle, slug: slug, focusComments: false)
                    }
                }
                if !data.offers.isEmpty {
                    Section("In dieser Folge") {
                        #if os(macOS)
                        EpisodeReplayLinks(data: data)
                        #endif
                        ForEach(content.offers, id: \.self) { id in
                            if let offer = data.offers.first(where: { $0.id == id }), let route = offer.route {
                                #if os(macOS)
                                EpisodeOfferLink(handle: reader.handle, episode: item.id, live: item.live, offer: offer, route: route)
                                #else
                                NavigationLink {
                                    EpisodeOffer(handle: reader.handle, route: route)
                                } label: {
                                    MemberRow(
                                        title: offer.name,
                                        subtitle: offer.left == 0 ? "Ausverkauft" : route.kind.title,
                                        icon: route.kind.symbol)
                                }
                                #endif
                            }
                        }
                    }
                }
            }
        }
        .overlay { if reader.reading == nil && reader.problem == nil { ProgressView("Folge laden") } }
        .navigationTitle("Folge").navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let reading = reader.reading,
                let url = Routes.url("/c/\(reader.handle.segment)/serie/\(reader.id)")
            {
                ShareLink(item: url, subject: Text(reading.episode.content.title))
            }
        }
        .refreshable { await reader.refresh(session.api) }
        .task(id: phase) {
            guard phase == .active else { return }
            while !Task.isCancelled {
                await reader.refresh(session.api)
                guard let item = reader.reading?.episode, !item.ended else { return }
                do {
                    try await Task.sleep(for: .seconds(item.live && reader.problem == nil ? 6 : 20))
                } catch {
                    return
                }
            }
        }
    }
}

struct EpisodeOffer: View {
    let handle: String
    let route: OfferRoute
    @Environment(Session.self) private var session
    #if os(macOS)
    var campaign: EpisodeCampaign? = nil
    @Environment(\.purchaseOrigin) private var origin
    #endif
    @State private var profile: CreatorProfile?
    @State private var problem: String?

    var body: some View {
        Group {
            if let profile {
                route.destination(in: profile)
                    #if os(macOS)
                    .environment(\.purchaseOrigin, campaign?.origin(for: profile.creator.id, previous: origin) ?? origin)
                    #endif
            } else if let problem {
                Retry(error: problem, action: load)
            } else {
                ProgressView("Angebot laden")
            }
        }.task { await load() }
    }

    // Preis, Zugangsrechte und Verfügbarkeit stammen immer aus dem aktuellen Creator-Angebot.
    private func load() async {
        problem = nil
        do {
            let page = try await session.api.record("/creators/" + handle.segment)
            profile = try CreatorProfile.read(page, fallback: nil)
        } catch {
            if !Task.isCancelled { problem = error.localizedDescription }
        }
    }
}

private struct EpisodePoll: View {
    let item: EpisodeReading.Episode
    let choice: Int?
    let sending: Bool
    let vote: (Int) async -> Void

    var body: some View {
        Section {
            Text(item.content.question).font(.headline)
            ForEach(item.content.choices.indices, id: \.self) { i in
                let count = item.votes.indices.contains(i) ? item.votes[i] : 0
                Button {
                    Task { await vote(i) }
                } label: {
                    HStack {
                        Image(systemName: choice == i ? "checkmark.circle.fill" : "circle")
                        Text(item.content.choices[i]).foregroundStyle(.primary)
                        Spacer()
                        Text("\(count)").monospacedDigit().foregroundStyle(.secondary)
                    }.padding(.vertical, 5)
                }
                .disabled(sending || item.content.closed)
                .accessibilityLabel(item.content.choices[i])
                .accessibilityValue(count == 1 ? "Eine Stimme" : "\(count) Stimmen")
                .accessibilityAddTraits(choice == i ? .isSelected : [])
            }
        } header: {
            Text(item.content.closed ? "Abstimmung beendet" : "Abstimmung")
        }
    }
}

private struct EpisodeSteps: View {
    let content: EpisodeReading.Content
    @Binding var portions: Int
    @Binding var checked: Set<Int>
    private var recipe: Bool { content.field == "cooking" }
    #if os(macOS)
    let data: EpisodeReading
    let handle: String
    @State private var phase = ""
    @State private var hideDone = false
    private var indices: [Int] {
        content.steps.indices.filter { index in
            (!hideDone || !checked.contains(index)) && (phase.isEmpty || (content.steps[index].phase ?? "planned") == phase)
        }
    }
    #else
    private var indices: [Int] { Array(content.steps.indices) }
    #endif

    var body: some View {
        Section(recipe ? "Einkaufsliste" : "Schritt für Schritt") {
            if recipe {
                Stepper(
                    "Portionen: \(portions)",
                    value: $portions, in: 1...50)
            }
            ProgressView(value: Double(checked.count), total: Double(content.steps.count)) {
                Text("\(checked.count) von \(content.steps.count) erledigt").font(.subheadline)
            }
            #if os(macOS)
            Toggle("Erledigte ausblenden", isOn: $hideDone)
            if content.field == "dev" {
                Picker("Status", selection: $phase) {
                    Text("Alle").tag("")
                    ForEach(EpisodeFormat.phases.indices, id: \.self) { i in
                        Text(LocalizedStringKey(EpisodeFormat.phaseNames[i])).tag(EpisodeFormat.phases[i])
                    }
                }.pickerStyle(.segmented)
            }
            EpisodeGuideOverview(content: content, checked: checked, portions: portions, indices: indices)
            #endif
            ForEach(indices, id: \.self) { index in
                let step = content.steps[index]
                VStack(alignment: .leading, spacing: 9) {
                    if let image = episodePhoto(step.image) {
                        #if os(macOS)
                        EpisodeStepPhoto(photo: image, title: step.title)
                        #else
                        Picture(photo: image).aspectRatio(16 / 9, contentMode: .fit)
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                        #endif
                    }
                    Button {
                        if !checked.insert(index).inserted { checked.remove(index) }
                    } label: {
                        HStack(alignment: .firstTextBaseline) {
                            Image(systemName: checked.contains(index) ? "checkmark.circle.fill" : "circle")
                                .foregroundStyle(Color.ovateo)
                            Text(step.title).font(.headline).strikethrough(checked.contains(index))
                            Spacer()
                            if let amount = step.quantity(
                                for: recipe ? portions : 1,
                                base: recipe ? content.servings : 1)
                            {
                                Text(amount).monospacedDigit()
                            }
                        }.frame(minHeight: 44).contentShape(Rectangle())
                    }.buttonStyle(.plain).accessibilityValue(checked.contains(index) ? "Erledigt" : "Offen")
                    if !step.note.isEmpty { Text(step.note).font(.callout) }
                    #if os(macOS)
                    EpisodeStepDetails(data: data, handle: handle, step: step)
                    #endif
                    if step.seconds > 0 {
                        let duration = String(format: "%02d:%02d", step.seconds / 60, step.seconds % 60)
                        if content.field == "fitness" {
                            #if os(macOS)
                            EpisodeTimer(seconds: step.seconds)
                            #else
                            Label(duration, systemImage: "timer").monospacedDigit()
                            #endif
                        } else if let replay = EpisodeReading.link(content.replay, second: step.seconds) {
                            Link(destination: replay) {
                                Label("Ab \(duration) ansehen", systemImage: "play.circle")
                            }
                            .buttonStyle(.borderless)
                        }
                    }
                    if let link = EpisodeReading.link(step.link) {
                        Link(destination: link) {
                            Label(link.host ?? "Link öffnen", systemImage: "arrow.up.right")
                        }
                        .buttonStyle(.borderless)
                    }
                }
            }
        }
    }
}

struct EpisodeProgress: Decodable {
    let revision, servings: Int
    let done: [Int]
    let note: String
    let plannedOn: String?
    let changed: Bool
}

private struct GuideIdentity: Hashable {
    let steps: [EpisodeReading.Step]
    let field: String
    let servings: Int
}

private struct EpisodePlanner: View {
    @Environment(Session.self) private var session
    let reader: EpisodeReader
    let data: EpisodeReading
    @State private var base: EpisodeProgress?
    @State private var portions: Int
    @State private var checked: Set<Int>
    @State private var planned: Bool
    @State private var date: Date
    @State private var note: String
    @State private var busy = false
    @State private var problem: String?

    // Kalendertag in der lokalen Zeitzone, ohne Uhrzeit.
    private static var day: DateFormatter {
        let format = DateFormatter()
        format.locale = Locale(identifier: "en_US_POSIX")
        format.calendar = Calendar(identifier: .gregorian)
        format.dateFormat = "yyyy-MM-dd"
        return format
    }

    init(reader: EpisodeReader, data: EpisodeReading) {
        self.reader = reader
        self.data = data
        let initial = data.progress
        let savedDate = initial?.plannedOn.flatMap { Self.day.date(from: $0) }
        _base = State(initialValue: initial)
        _portions = State(initialValue: initial?.servings ?? data.episode.content.servings)
        _checked = State(initialValue: Set(initial?.done ?? []))
        _planned = State(initialValue: savedDate != nil)
        _date = State(initialValue: savedDate ?? Date())
        _note = State(initialValue: initial?.note ?? "")
    }

    private var dayValue: String? { planned ? Self.day.string(from: date) : nil }
    private var saved: Bool {
        guard let base, !base.changed else { return false }
        return base.note == note && base.plannedOn == dayValue && base.servings == portions
            && Set(base.done) == checked
    }

    var body: some View {
        let item = data.episode
        if !item.content.steps.isEmpty {
            #if os(macOS)
            EpisodeSteps(content: item.content, portions: $portions, checked: $checked, data: data, handle: reader.handle)
                .disabled(busy)
            #else
            EpisodeSteps(content: item.content, portions: $portions, checked: $checked).disabled(busy)
            #endif
        }
        if let challenge = data.challenge, challenge.goal > 0 {
            Section("Community-Ziel") {
                ProgressView(
                    value: Double(min(challenge.goal, challenge.count)), total: Double(challenge.goal)
                ) {
                    Text("\(challenge.count) von \(challenge.goal) Abschlüssen").monospacedDigit()
                }
            }
        }
        Section {
            if base?.changed == true { Text("Anleitung geändert. Prüfe die Schritte noch einmal.") }
            Toggle("Termin planen", isOn: $planned)
            if planned { DatePicker("Geplant für", selection: $date, displayedComponents: .date) }
            TextField("Private Notiz", text: $note, axis: .vertical).lineLimit(2...6)
            if note.utf16.count > 500 { Text("Deine Notiz ist zu lang. Maximal 500 Zeichen.") }
            if let problem { Text(problem).font(.callout) }
            Button {
                Task { await save() }
            } label: {
                Label(
                    busy ? "Speichern …" : saved ? "Gespeichert" : "Im Fan-Pass speichern",
                    systemImage: saved ? "checkmark.circle.fill" : "bookmark")
            }
            .disabled(saved || note.utf16.count > 500 || reader.problem != nil)
        } header: {
            Text("Fan-Pass")
        } footer: {
            Text(
                "Notiz und Datum sind privat. Creator sehen die Gesamtzahl gespeicherter und abgeschlossener Folgen."
            )
        }.disabled(busy)
    }

    private func save() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            let result = try await session.api.record(
                "/episodes/progress", .post,
                [
                    "id": data.episode.id, "version": data.episode.version, "revision": base?.revision ?? 0,
                    "done": checked.sorted(), "servings": portions,
                    "planned_on": (dayValue as Any?) ?? NSNull(),
                    "note": note,
                ])
            let current = try result["progress"].decode(EpisodeProgress.self)
            base = current
            note = current.note
            problem = nil
            await reader.refresh(session.api)
        } catch APIError.service(409, _) {
            problem = "Der Stand hat sich geändert. Kopiere deine Notiz und öffne die Folge erneut."
        } catch {
            if !Task.isCancelled { problem = error.localizedDescription }
        }
    }
}
