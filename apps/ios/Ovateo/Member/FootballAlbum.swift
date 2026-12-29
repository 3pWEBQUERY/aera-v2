import SwiftUI
#if os(iOS)
import UIKit
#else
import AppKit
#endif

/// The edition supplies only the players, photos and attributes released to this reader.
struct FootballRoster {
    let book, stand, club, season: String
    let cards: [Card]
    struct Card: Identifiable {
        let id, name, position: String
        let number: Int
        let highlights: [(String, Int)]
        let portrait: String?
        let backgroundPath: String?
        let art: Record
        let illustration: Int?
        let performance: Record
        let seasonDetails: [Competition]
        var initials: String {
            name.split(separator: " ").prefix(2).compactMap(\.first).map(String.init).joined().uppercased()
        }
    }
    struct Competition: Identifiable {
        let id: String
        let name: String
        let metrics: [(label: String, value: Double)]
        private static let fields = [
            ("expectedGoals", "xG"), ("expectedAssists", "xA"), ("shots", "Schüsse"),
            ("onTarget", "Schüsse aufs Tor"), ("passes", "Pässe"), ("completed", "Angekommene Pässe"),
            ("keyPasses", "Schlüsselpässe"), ("interceptions", "Abgefangene Bälle"),
            ("tacklesWon", "Gewonnene Tacklings"), ("cleanSheets", "Zu null"),
            ("playerOfMatch", "Spieler des Spiels"), ("distanceKm", "Laufdistanz (km)"),
            ("sprints", "Intensive Sprints"), ("yellowCards", "Gelbe Karten"), ("redCards", "Rote Karten"),
        ]
        init?(_ row: Record) {
            let kind = row["kind"].string
            guard let title = FootballRoster.competitions[kind] else { return nil }
            id = kind
            name = title
            metrics = Self.fields.compactMap { key, label in
                guard let value = row[key].raw as? NSNumber else { return nil }
                return (label, value.doubleValue)
            }
            if metrics.isEmpty { return nil }
        }
    }
    // Use only the resolved background for the released issue. The Studio rules stay private.
    static func backgroundPath(_ value: String) -> String? {
        if ["blue", "bronze", "silver", "gold", "red"].contains(value) {
            return "/avatare/vereinsheft/\(value).webp"
        }
        guard UUID(uuidString: value) != nil else { return nil }
        return "/v1/images/\(value)/display"
    }
    static func available(in frame: Record) -> Bool {
        frame["editorial"]["sections"].array.contains { $0.string == "squad" }
    }
    static let skills = [
        "pace": "Tempo", "finishing": "Abschluss", "passing": "Passen", "dribbling": "Dribbling",
        "tackling": "Tackling", "stamina": "Ausdauer", "leadership": "Führung", "strength": "Kraft",
        "heading": "Kopfball", "reflexes": "Reflexe",
    ]
    static let competitions = [
        "overall": "Gesamt", "league": "Liga", "cup": "Pokal", "continental": "Kontinental",
        "non_competitive": "Testspiele", "international": "Länderspiele",
    ]
    private static let demo = [
        "Luca Kern", "Ben Meier", "Nico Blum", "Levin Roth", "Leo Gärtner", "Ari Kessler",
        "Juri Held", "Alex Zeller", "Lio Frei", "Emil Wild", "Mika Ort", "Elia Schmid",
        "Jonas Wolf", "Jari Baum", "Tom Brunner", "Silvan Widmerli",
    ]

    init(_ issue: Record, requested: String?) throws {
        guard let frame = issue["frames"].array.last, Self.available(in: frame),
            requested == nil || requested == frame.id || requested == frame["lineage"].string,
            !issue["retained"].bool, !issue["book"].id.isEmpty, !frame.id.isEmpty
        else { throw APIError.service(404, nil) }
        book = issue["book"].id
        stand = frame.id
        let data = frame["data"]
        season = frame["season"].string
        club = data["clubs"].array.first { $0.id == data["club"].string }?.name ?? issue["book"].name
        let sample = issue["book"]["handle"].string == "gamex" && issue["book"]["slug"].string == "demo"
        let records = Dictionary(grouping: data["stats"].array) { $0["player"].string }
        let uploads = Dictionary(grouping: frame["editorial"]["portraits"].array) { $0["player"].string }
        let matches = Dictionary(grouping: frame["teamMatches"].array) { $0["player"].string }
        cards = data["players"].array.enumerated().map { offset, player in
            let id = player.id
            let team = player["team"].string.nonempty ?? data["team"].string
            let stats = records[id, default: []].filter { $0["team"].string == team }
            let rows = ["overall", "league", "cup", "continental", "non_competitive", "international"].compactMap {
                kind -> Record? in
                let found = stats.filter { $0["kind"].string == kind }
                return found.count == 1 ? found.first : nil
            }
            let row = rows.first { $0["appearances"].number > 0 || $0["starts"].number > 0 || $0["minutes"].number > 0 }
            let skills: [(String, Int)] = Self.skills.compactMap { key, title in
                guard let value = player["attributes"][key].raw as? Int else { return nil }
                return (title, value)
            }.sorted { $0.1 == $1.1 ? $0.0 < $1.0 : $0.1 > $1.1 }
            let photo = uploads[id]?.first?["image"].string.nonempty
            let image = matches[id]?.first?["image"].string ?? ""
            let demoIndex =
                sample ? Self.demo.indices.first { id == "p\($0 + 1)" && Self.demo[$0] == player.name } : nil
            return Card(
                id: id, name: player.name, position: player["position"].string, number: offset + 1,
                highlights: Array(skills.prefix(3)), portrait: photo,
                backgroundPath: Self.backgroundPath(frame["portraitBackgrounds"][id].string),
                art: photo == nil ? issue["teamImages"][image] : Record(),
                illustration: demoIndex, performance: row ?? rows.first ?? Record(),
                seasonDetails: rows.compactMap(Competition.init))
        }
    }
}

@MainActor @Observable final class FootballCollection {
    private struct Response: Decodable {
        let owner: String
        let players: Set<String>
        let editable: Bool
    }
    private(set) var roster: FootballRoster?
    private(set) var owned = Set<String>()
    private(set) var editable = false
    private(set) var writing: String?
    private(set) var error: String?
    private var generation = 0
    private var account = ""

    func refresh(_ session: Session, path: String, stand: String?, reload: Bool = true) async {
        guard let owner = session.member?.id, writing == nil else { return }
        generation += 1
        let current = generation
        do {
            let frame: FootballRoster
            if !reload, account == owner, let roster {
                frame = roster
            } else {
                frame = try FootballRoster(await session.api.record(path), requested: stand)
            }
            guard session.member?.id == owner, current == generation else { return }
            let url = Routes.query("/fm/album", [("book", frame.book), ("stand", frame.stand)])
            let result: Response = try await session.api.get(url)
            guard session.member?.id == owner, current == generation else { return }
            guard result.owner == owner else { throw APIError.expired }
            roster = frame
            account = owner
            accept(result, frame)
        } catch {
            if current == generation && !Task.isCancelled { failed(error) }
        }
    }
    func toggle(_ id: String, session: Session) async {
        guard let roster, let owner = session.member?.id, owner == account, !session.signingOut,
            editable, writing == nil, roster.cards.contains(where: { $0.id == id })
        else { return }
        generation += 1
        writing = id
        defer { writing = nil }
        do {
            let reply = try await session.api.record(
                "/fm/album", .post,
                [
                    "book": roster.book, "stand": roster.stand, "owner": owner,
                    "players": [id], "collect": !owned.contains(id),
                ])
            let result = try reply.decode(Response.self)
            guard result.owner == owner, session.member?.id == owner else { throw APIError.expired }
            accept(result, roster)
        } catch { failed(error) }
    }
    private func accept(_ result: Response, _ frame: FootballRoster) {
        owned = result.players.intersection(frame.cards.map(\.id))
        editable = result.editable
        error = nil
    }
    private func failed(_ issue: Error) {
        editable = false
        if let failure = issue as? APIError {
            switch failure {
            case .expired, .secondFactor, .service(403, _), .service(404, _):
                roster = nil
                owned.removeAll()
            default: break
            }
        }
        error = issue.localizedDescription
    }
}

struct FootballAlbumView: View {
    let handle, slug: String
    let stand: String?
    var collectedOnly = false
    var playerID: String?
    @Environment(Session.self) private var session
    var body: some View {
        let path = Routes.query("/fm/read", [("handle", handle), ("slug", slug), ("stand", stand)])
        AlbumContents(path: path, stand: stand, collectedOnly: collectedOnly, playerID: playerID)
            .id([path, session.member?.id ?? "", playerID ?? ""])
            .navigationTitle("Sammelkarten").navigationBarTitleDisplayMode(.inline)
    }
}

private struct AlbumContents: View {
    let path: String
    let stand: String?
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var collection = FootballCollection()
    @State private var filter: Int
    @State private var search = ""
    @State private var focus: String?
    init(path: String, stand: String?, collectedOnly: Bool, playerID: String?) {
        _focus = State(initialValue: playerID)
        self.path = path
        self.stand = stand
        _filter = State(initialValue: collectedOnly ? 1 : 0)
    }
    var body: some View {
        ScrollView {
            VStack(spacing: 18) {
                if let error = collection.error {
                    Retry(error: error) { await collection.refresh(session, path: path, stand: stand) }
                }
                if let roster = collection.roster {
                    summary(roster)
                    if let focus, let card = roster.cards.first(where: { $0.id == focus }) {
                        FootballCard(card: card, club: roster.club, collection: collection)
                            .frame(maxWidth: 320)
                        Button("Gesamtes Album anzeigen") { self.focus = nil }
                            .buttonStyle(.bordered)
                    } else {
                        Picker("Karten anzeigen", selection: $filter) {
                            Text("Alle").tag(0)
                            Text("Im Album").tag(1)
                            Text("Noch offen").tag(2)
                        }.pickerStyle(.segmented)
                        let cards = roster.cards.filter { card in
                            (filter == 0 || (filter == 1) == collection.owned.contains(card.id))
                                && (search.isEmpty || card.name.localizedStandardContains(search)
                                    || card.position.localizedStandardContains(search))
                        }
                        if cards.isEmpty {
                            ContentUnavailableView(
                                filter == 1 && search.isEmpty ? "Noch keine Karten gesammelt" : "Keine passenden Karten",
                                systemImage: "rectangle.stack", description: Text("Wähle «Alle» oder ändere die Suche."))
                        }
                        let columns = [
                            GridItem(
                                .adaptive(minimum: typeSize.isAccessibilitySize ? 260 : 150), spacing: 14, alignment: .top)
                        ]
                        LazyVGrid(columns: columns, spacing: 18) {
                            ForEach(cards) { card in
                                FootballCard(card: card, club: roster.club, collection: collection)
                            }
                        }
                    }
                } else if collection.error == nil {
                    ProgressView("Album wird geladen …").padding()
                }
            }.padding()
        }
        .background(Color(uiColor: .systemGroupedBackground))
        .searchable(text: $search, prompt: "Spieler oder Position")
        .onChange(of: search) { _, _ in focus = nil }
        .refreshable { await collection.refresh(session, path: path, stand: stand) }
        .task(id: phase) {
            guard phase == .active else { return }
            await collection.refresh(session, path: path, stand: stand)
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(30)) } catch { break }
                await collection.refresh(session, path: path, stand: stand, reload: collection.error != nil)
            }
        }
    }

    private func summary(_ roster: FootballRoster) -> some View {
        VStack(alignment: .leading, spacing: 9) {
            Text(roster.season).font(.caption.bold()).tracking(2).foregroundStyle(.yellow)
            HStack(alignment: .lastTextBaseline) {
                Text(roster.club).font(.system(.title2, design: .serif, weight: .bold))
                Spacer()
                Text("\(collection.owned.count) / \(roster.cards.count)").font(.headline.monospacedDigit())
            }
            ProgressView(value: Double(collection.owned.count), total: Double(max(1, roster.cards.count)))
                .tint(.yellow).accessibilityLabel("Gesammelte Karten")
            if collection.error == nil {
                Label(
                    collection.editable ? "Im Konto · auf allen Geräten" : "Nur zum Lesen",
                    systemImage: collection.editable ? "checkmark.icloud" : "lock"
                )
                .font(.footnote)
            }
        }
        .padding().foregroundStyle(.white)
        .background(
            LinearGradient(
                colors: [Color(red: 0.07, green: 0.28, blue: 0.26), Color(red: 0.04, green: 0.14, blue: 0.16)],
                startPoint: .topLeading, endPoint: .bottomTrailing), in: RoundedRectangle(cornerRadius: 16))
    }
}

struct FootballPortrait<Placeholder: View>: View {
    let card: FootballRoster.Card?
    @ViewBuilder let placeholder: () -> Placeholder
    @Environment(Session.self) private var session
    @State private var image: UIImage?
    @State private var texture: UIImage?

    var body: some View {
        Color.clear
            .overlay {
                if let texture {
                    Image(uiImage: texture).resizable().scaledToFill()
                }
            }
            .overlay {
                if let image {
                    Color.clear.overlay { Image(uiImage: image).resizable().scaledToFill() }
                        .mask {
                            if texture != nil {
                                EllipticalGradient(colors: [.black, .black, .clear], center: UnitPoint(x: 0.5, y: 0.62),
                                    startRadiusFraction: 0.21, endRadiusFraction: 0.57)
                            } else { Color.black }
                        }
                } else {
                    placeholder()
                }
            }
            .clipped()
            .accessibilityHidden(true)
            .task(id: [card?.id, card?.portrait, card?.art.name]) {
                image = nil
                let value = await card?.thumbnail(session)
                if !Task.isCancelled { image = value }
            }
            .task(id: card?.backgroundPath) {
                texture = nil
                guard let path = card?.backgroundPath else { return }
                let value = try? await session.api.image(path)
                if !Task.isCancelled { texture = value }
            }
    }
}

private struct FootballCard: View {
    let card: FootballRoster.Card
    let club: String
    let collection: FootballCollection
    @Environment(Session.self) private var session
    @State private var back = false
    @State private var showDetails = false
    private var owned: Bool { collection.owned.contains(card.id) }
    private let gold = Color(red: 1, green: 0.87, blue: 0.59)
    private var ink: Color {
        let role = card.position.uppercased()
        if role.hasPrefix("GK") || role.hasPrefix("TW") { return Color(red: 0.45, green: 0.22, blue: 0.09) }
        if ["ST", "CF", "FW", "ANG"].contains(where: { role.hasPrefix($0) }) {
            return Color(red: 0.5, green: 0.09, blue: 0.2)
        }
        if ["DC", "DR", "DL", "WB", "CB", "IV", "LV", "RV"].contains(where: { role.hasPrefix($0) }) {
            return Color(red: 0.09, green: 0.20, blue: 0.42)
        }
        return Color(red: 0.02, green: 0.30, blue: 0.26)
    }
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text(String(format: "№ %03d", card.number)).foregroundStyle(gold)
                Spacer()
                Text(card.position)
            }.font(.caption.bold().monospacedDigit()).padding(8)
            if back { reverse } else { front }
            HStack(spacing: 0) {
                Button {
                    Task { await collection.toggle(card.id, session: session) }
                } label: {
                    HStack(spacing: 3) {
                        if collection.writing == card.id {
                            ProgressView().controlSize(.small)
                        } else {
                            Image(systemName: owned ? "checkmark" : "plus")
                        }
                        Text(owned ? "Im Album" : "Ins Album")
                    }
                    .frame(maxWidth: .infinity, minHeight: 44).padding(.horizontal, 3)
                    .foregroundStyle(owned ? Color.black : Color.white)
                    .background(owned ? gold : Color.black.opacity(0.46))
                }
                .disabled(!collection.editable || collection.writing != nil)
                .accessibilityLabel(owned ? "\(card.name) aus dem Album entfernen" : "\(card.name) sammeln")
                Button {
                    back.toggle()
                } label: {
                    Image(systemName: "arrow.triangle.2.circlepath")
                        .frame(width: 44, height: 44).contentShape(Rectangle())
                }.accessibilityLabel((back ? "Vorderseite" : "Rückseite") + " · " + card.name)
            }.font(.caption.bold()).buttonStyle(.plain)
        }
        .foregroundStyle(.white)
        .background(ink)
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .padding(4)
        .background(
            LinearGradient(
                colors: [owned ? gold : .gray, .white, owned ? .orange : .gray, .white, owned ? gold : .gray],
                startPoint: .topLeading, endPoint: .bottomTrailing), in: RoundedRectangle(cornerRadius: 14)
        )
        .shadow(color: .black.opacity(0.16), radius: 5, y: 3)
    }

    private var front: some View {
        VStack(spacing: 0) {
            Rectangle().fill(
                RadialGradient(colors: [.white.opacity(0.45), .clear], center: .center, startRadius: 0, endRadius: 100)
            )
            .aspectRatio(1.18, contentMode: .fit)
            .overlay {
                FootballPortrait(card: card) {
                    Image(systemName: "tshirt.fill").resizable().scaledToFit().foregroundStyle(.white.opacity(0.2))
                        .overlay { Text(card.initials).font(.title.bold()).shadow(radius: 3) }.padding(12)
                }
            }
            .clipped()
            .overlay(alignment: .bottomTrailing) {
                if owned { Image(systemName: "star.circle.fill").font(.title2).foregroundStyle(gold, ink).padding(6) }
            }
            .accessibilityHidden(true)
            VStack(spacing: 3) {
                Text(club.uppercased()).font(.caption2.bold())
                Text(card.name).font(.system(.headline, design: .serif)).multilineTextAlignment(.center)
                    .lineLimit(2, reservesSpace: true).minimumScaleFactor(0.8)
            }.frame(maxWidth: .infinity).padding(6)
                .background(Color(red: 1, green: 0.98, blue: 0.91)).foregroundStyle(ink)
            HStack(spacing: 1) {
                ForEach(card.highlights.indices, id: \.self) { i in
                    VStack(spacing: 2) {
                        Text(String(card.highlights[i].1)).font(.headline.bold()).foregroundStyle(gold)
                        Text(card.highlights[i].0).font(.caption2.bold()).lineLimit(1).minimumScaleFactor(0.7)
                    }.frame(maxWidth: .infinity)
                }
            }.padding(.vertical, 7)
        }
    }

    private var reverse: some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(card.name).font(.system(.headline, design: .serif))
            Divider()
            let stats = card.performance
            if let kind = FootballRoster.competitions[stats["kind"].string] {
                Text(kind).font(.caption.bold())
                let fields = [
                    ("appearances", "Einsätze"), ("starts", "Startelf"), ("minutes", "Minuten"),
                    ("goals", "Tore"), ("assists", "Vorlagen"), ("rating", "Note"),
                ]
                ForEach(fields.indices, id: \.self) { i in
                    HStack {
                        Text(fields[i].1)
                        Spacer()
                        Text((stats[fields[i].0].raw as? NSNumber)?.stringValue ?? "–").bold()
                    }.font(.caption.monospacedDigit())
                }
            } else {
                Text("Keine Einsatzdaten").font(.caption)
            }
            if !card.seasonDetails.isEmpty {
                Button {
                    showDetails = true
                } label: {
                    Label("Saisonwerte", systemImage: "chart.bar").font(.caption.bold())
                        .frame(minHeight: 44)
                }
                .accessibilityLabel("Erweiterte Saisonwerte · \(card.name)")
                .sheet(isPresented: $showDetails) {
                    NavigationStack {
                        List(card.seasonDetails) { competition in
                            Section(competition.name) {
                                ForEach(competition.metrics.indices, id: \.self) { index in
                                    let stat = competition.metrics[index]
                                    LabeledContent(stat.label) {
                                        Text(stat.value, format: .number.precision(.fractionLength(0...2)))
                                            .monospacedDigit()
                                    }
                                }
                            }
                        }
                        .navigationTitle(card.name).navigationBarTitleDisplayMode(.inline)
                        .toolbar {
                            ToolbarItem(placement: .confirmationAction) {
                                Button("Fertig") { showDetails = false }
                            }
                        }
                    }
                }
            }
            if !card.highlights.isEmpty {
                Divider()
                ForEach(card.highlights.indices, id: \.self) { i in
                    HStack {
                        Text(card.highlights[i].0)
                        Spacer()
                        Text(String(card.highlights[i].1)).bold()
                    }.font(.caption)
                }
            }
            if card.art.exists {
                Divider()
                Text(card.art["credit"].string).font(.caption2)
                let rights = card.art["rights"]
                if let file = rights["file"].string.nonempty,
                    let source = URL(
                        string: "https://commons.wikimedia.org/wiki/File:"
                            + file.replacingOccurrences(of: " ", with: "_").segment)
                {
                    Link("Wikimedia Commons · Bildausschnitt", destination: source).font(.caption)
                }
                if let url = URL(string: rights["link"].string), url.scheme == "https" {
                    Link(rights["license"].string, destination: url).font(.caption)
                }
            } else if card.illustration != nil && card.portrait == nil {
                Text("Illustration · Ovateo").font(.caption2)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 210, alignment: .topLeading)
        .padding(10).background(Color(red: 1, green: 0.98, blue: 0.91)).foregroundStyle(ink).tint(ink)
    }
}

extension FootballRoster.Card {
    private static let sampleImage: CGImage? = {
        guard let url = Bundle.main.url(forResource: "team", withExtension: "webp") else { return nil }
        return UIImage(contentsOfFile: url.path)?.cgImage
    }()

    @MainActor func thumbnail(_ session: Session) async -> UIImage? {
        if let id = portrait, UUID(uuidString: id) != nil {
            return try? await session.api.image("/v1/images/\(id)/display")
        } else if art["src"].string.hasPrefix("data:image/webp;base64,"),
            let data = Data(base64Encoded: String(art["src"].string.dropFirst("data:image/webp;base64,".count)))
        {
            return UIImage(data: data)
        } else if let i = illustration, let sheet = Self.sampleImage {
            let width = CGFloat(sheet.width) / 4
            let height = CGFloat(sheet.height) / 4
            let rect = CGRect(x: CGFloat(i % 4) * width, y: CGFloat(i / 4) * height, width: width, height: height)
            if let tile = sheet.cropping(to: rect) { return UIImage(cgImage: tile) }
        }
        return nil
    }
}
