import SwiftUI

struct FootballJournal: View {
    let issue: FootballIssue
    let handle, slug: String
    let vote: ([String: Any]) async throws -> Void
    let switchTo: (FootballIssue.Page) -> Void
    var body: some View {
        let copy = issue.editorial
        VStack(alignment: .leading, spacing: 20) {
            if let notice = copy["correction"].string.nonempty {
                Label(notice, systemImage: "info.circle").font(.subheadline).foregroundStyle(.secondary)
            }
            if let teaser = copy["teaser"].string.nonempty {
                Text(teaser).font(.title3.weight(.semibold)).lineSpacing(3).textSelection(.enabled)
            }
            if issue.sections.contains("cover"), let story = copy["story"].string.nonempty {
                Text(story).font(.system(.body, design: .serif)).lineSpacing(5).textSelection(.enabled)
            }
            ForEach(issue.ballots) { ballot in
                FootballBallotView(ballot: ballot, send: vote)
            }
            if issue.roster != nil { FootballAlbumLink(issue: issue) }
            if issue.pages.contains(.eleven) {
                Button { switchTo(.eleven) } label: {
                    HStack(spacing: 13) {
                        Image(systemName: "soccerball.inverse").font(.largeTitle)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Wen stellst du auf?").font(.headline)
                            Text("Meine Elf").font(.subheadline)
                        }
                        Spacer()
                        Image(systemName: "chevron.right").font(.subheadline.bold())
                    }
                    .padding(18).contentShape(Rectangle())
                    .foregroundStyle(.white)
                    .background(alignment: .trailing) {
                        PitchLines().stroke(.white.opacity(0.28), lineWidth: 1.5).frame(width: 130, height: 160)
                            .rotationEffect(.degrees(21)).offset(x: 8, y: 18)
                    }
                    .background(Color(red: 0.025, green: 0.33, blue: 0.25)).clipShape(.rect(cornerRadius: 16))
                }.buttonStyle(.plain)
            }
            if issue.sections.contains("paper"), let paper = copy["paper"].string.nonempty {
                let columns = paper.components(separatedBy: "\n\n")
                VStack(alignment: .leading, spacing: 14) {
                    if columns.count > 1 {
                        Text(columns[0]).font(.caption.bold()).tracking(1.3)
                        Rectangle().frame(height: 3)
                    }
                    Text(columns.dropFirst(columns.count > 1 ? 1 : 0).joined(separator: "\n\n"))
                        .font(.system(.body, design: .serif)).lineSpacing(4).textSelection(.enabled)
                }.padding(20)
                .foregroundStyle(FootballIssue.night)
                .background(Color(red: 0.955, green: 0.936, blue: 0.87), in: .rect(cornerRadius: 5))
            }
            if issue.canExport {
                FileButton(path: Routes.query("/fm/pdf", [("handle", handle), ("slug", slug), ("stand", issue.frame.id)]),
                           title: "Vereinsheft-\(issue.frame["episode"].number).pdf")
            }
        }
    }
}

struct FootballFixtures: View {
    let issue: FootballIssue
    var body: some View {
        LazyVStack(alignment: .leading, spacing: 16) {
            Text("Spielplan").font(.title.bold())
            ForEach(issue.games, id: \.id) { game in
                NavigationLink {
                    FootballReport(issue: issue, game: game)
                } label: {
                    VStack(alignment: .leading, spacing: 10) {
                        Text([FootballIssue.date(game["day"].string), game["competition"].string, game["stage"].string]
                            .filter { !$0.isEmpty }.joined(separator: " · ")).font(.caption).foregroundStyle(.secondary)
                        HStack(spacing: 14) {
                            VStack(spacing: 7) {
                                ForEach(["home", "away"], id: \.self) { key in
                                    HStack {
                                        Text(game[key].string)
                                            .fontWeight(issue.isClub(game, side: key) ? .bold : .regular)
                                        Spacer()
                                        if FootballIssue.played(game) {
                                            Text(String(game[key + "Goals"].number)).font(.headline).monospacedDigit()
                                        }
                                    }
                                }
                            }
                            Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.secondary)
                        }
                    }.contentShape(Rectangle())
                }.buttonStyle(.plain)
                Divider()
            }
        }
    }
}

private struct PlayerCardLink<Content: View>: View {
    let issue: FootballIssue
    let player: String
    @ViewBuilder var content: () -> Content
    @Environment(Session.self) private var session
    var body: some View {
        if issue.roster != nil, session.member != nil {
            NavigationLink {
                FootballAlbumView(handle: issue.book["handle"].string, slug: issue.book["slug"].string,
                                  stand: issue.frame.id, playerID: player)
            } label: {
                HStack {
                    content()
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.secondary)
                }.contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityHint("Sammelkarte öffnen")
        } else { content() }
    }
}

struct FootballReport: View {
    let issue: FootballIssue
    let game: Record
    private let metrics = [
        ("shots", "Schüsse"), ("xg", "Erwartete Tore"), ("possession", "Ballbesitz (%)"),
        ("corners", "Ecken"), ("fouls", "Fouls"), ("passes", "Pässe"), ("completed", "Angekommene Pässe"),
        ("yellowCards", "Gelbe Karten"), ("redCards", "Rote Karten"),
    ]
    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                FootballScore(issue: issue, game: game).accessibilityElement(children: .combine)
                VStack(alignment: .leading, spacing: 20) {
                    Text([game["competition"].string, game["stadium"].string].filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.headline)
                    if let report = game["report"].string.nonempty {
                        Text(report).lineSpacing(4).textSelection(.enabled)
                    }
                    ForEach(metrics, id: \.0) { key, label in
                        let values = game[key].array.compactMap { $0.raw as? NSNumber }
                        if values.count == 2 {
                            numbers(label, home: values[0].doubleValue, away: values[1].doubleValue)
                        }
                    }
                    let events = game["events"].array.filter {
                        ["goal", "red", "yellow"].contains($0["type"].string)
                    }.sorted { $0["minute"].number < $1["minute"].number }
                    ForEach(events.indices, id: \.self) { index in
                        let event = events[index]
                        if let player = issue.roster?.cards.first(where: { $0.id == event["player"].string }) {
                            PlayerCardLink(issue: issue, player: player.id) {
                                HStack {
                                    Text(event["minute"].exists ? "\(event["minute"].number)′" : "–")
                                        .monospacedDigit().frame(minWidth: 38)
                                    FootballFace(card: player, name: player.name)
                                    VStack(alignment: .leading) {
                                        Text(player.name).font(.headline)
                                        Text(["goal": "Tor", "red": "Rote Karte", "yellow": "Gelbe Karte"][event["type"].string] ?? "")
                                            .font(.subheadline).foregroundStyle(.secondary)
                                    }
                                }
                            }
                        }
                    }
                }.frame(maxWidth: 650, alignment: .leading).padding(20)
            }
        }
        .navigationTitle(FootballIssue.played(game) ? "Spielbericht" : "Vorschau")
        .navigationBarTitleDisplayMode(.inline)
    }
    private func numbers(_ name: String, home: Double, away: Double) -> some View {
        VStack(spacing: 8) {
            HStack {
                Text(home.formatted()).bold()
                Spacer()
                Text(name).font(.subheadline).foregroundStyle(.secondary)
                Spacer()
                Text(away.formatted()).bold()
            }.monospacedDigit()
            GeometryReader { geometry in
                let fraction = home + away > 0 ? home / (home + away) : 0
                ZStack(alignment: .leading) {
                    if home + away > 0 {
                        Color.orange
                        Color.ovateo.frame(width: geometry.size.width * fraction)
                    } else { Color.secondary.opacity(0.2) }
                }.clipShape(Capsule())
            }.frame(height: 5)
        }.accessibilityElement(children: .combine)
    }
}

struct FootballTable: View {
    let issue: FootballIssue
    @Environment(\.dynamicTypeSize) private var type
    private var groups: [[Record]] {
        let grouped = Dictionary(grouping: issue.standings) { $0.text("competitionId", "competition") }
        return grouped.keys.sorted().map { key in
            grouped[key, default: []].sorted { $0["position"].number < $1["position"].number }
        }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            let tables = groups
            ForEach(tables.indices, id: \.self) { i in
                let table = tables[i]
                Text(table.first?["competition"].string.nonempty ?? "Tabelle").font(.title2.bold())
                VStack(spacing: 0) {
                    if !type.isAccessibilitySize {
                        row("#", "Verein", "Sp.", "Tore", "Pkt.")
                            .font(.caption.bold()).foregroundStyle(.secondary).padding(.vertical, 10)
                    }
                    ForEach(table.indices, id: \.self) { offset in
                        let team = table[offset]
                        let selected = !team["team"].string.isEmpty && team["team"].string == issue.data["team"].string
                        let goals = "\(team["for"].number):\(team["against"].number)"
                        let rank = team["position"].number
                        let games = team["played"].number
                        let points = team["points"].number
                        Group {
                            if type.isAccessibilitySize {
                                Text("\(rank). \(team.name) · \(points) Punkte · \(games) Spiele · \(goals)")
                                    .padding(.horizontal, 8).frame(maxWidth: .infinity, alignment: .leading)
                            } else {
                                row(String(rank), team.name, String(games), goals, String(points))
                            }
                        }
                        .font(.subheadline).fontWeight(selected ? .bold : .regular)
                        .padding(.vertical, 13).monospacedDigit()
                        .background(selected ? Color.ovateo.opacity(0.14) : Color.clear, in: .rect(cornerRadius: 9))
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel("Platz \(rank), \(team.name), \(games) Spiele, \(goals) Tore, \(points) Punkte")
                        Divider()
                    }
                }
            }
        }
    }
    @ScaledMetric(relativeTo: .subheadline) private var column: CGFloat = 30
    private func row(_ rank: String, _ name: String, _ played: String, _ goals: String, _ points: String) -> some View {
        HStack(spacing: 6) {
            Text(rank).frame(width: column)
            Text(name).frame(maxWidth: .infinity, alignment: .leading)
            Text(played).frame(width: column)
            Text(goals).frame(width: column * 2)
            Text(points).bold().frame(width: column * 1.2)
        }.padding(.trailing, 6)
    }
}

struct FootballFace: View {
    let card: FootballRoster.Card?
    let name: String
    @State private var image: UIImage?
    var body: some View {
        Group {
            if let image { Image(uiImage: image).resizable().scaledToFill() }
            else {
                ZStack {
                    Color(uiColor: .tertiarySystemFill)
                    Text(name.split(separator: " ").compactMap(\.first).prefix(2).map(String.init).joined())
                        .font(.caption.bold())
                }
            }
        }
        .frame(width: 44, height: 44).clipShape(Circle()).accessibilityHidden(true)
        .task(id: card?.id) {
            image = nil
            let value = await card?.thumbnail(session)
            if !Task.isCancelled { image = value }
        }
    }
    @Environment(Session.self) private var session
}

struct FootballAlbumLink: View {
    let issue: FootballIssue
    @State private var count: Int?
    @Environment(Session.self) private var session
    var body: some View {
        if let roster = issue.roster, session.member != nil {
            NavigationLink {
                FootballAlbumView(handle: issue.book["handle"].string, slug: issue.book["slug"].string, stand: roster.stand)
            } label: {
                HStack(spacing: 14) {
                    HStack(spacing: -16) {
                        ForEach(roster.cards.prefix(3)) { card in
                            FootballFace(card: card, name: card.name)
                                .background(FootballIssue.night, in: Circle())
                                .overlay { Circle().stroke(FootballIssue.night, lineWidth: 2) }
                        }
                    }
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Sammelalbum").font(.headline)
                        Text(count.map { "\($0) von \(roster.cards.count) Karten" } ?? roster.season)
                            .font(.subheadline).foregroundStyle(FootballIssue.gold)
                    }
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right").font(.subheadline.bold())
                }
                .padding(16).foregroundStyle(.white)
                .background(LinearGradient(colors: [issue.ink, FootballIssue.night], startPoint: .topLeading, endPoint: .bottomTrailing))
                .clipShape(.rect(cornerRadius: 16))
            }
            .buttonStyle(.plain)
            .task(id: roster.stand) {
                count = nil
                guard let owner = session.member?.id else { return }
                let url = Routes.query("/fm/album", [("book", roster.book), ("stand", roster.stand)])
                guard let status = try? await session.api.record(url), !Task.isCancelled,
                      owner == session.member?.id, status["owner"].string == owner else { return }
                count = Set(status["players"].array.map(\.string)).intersection(roster.cards.map(\.id)).count
            }
        }
    }
}

struct FootballSquad: View {
    let issue: FootballIssue
    var body: some View {
        LazyVStack(alignment: .leading, spacing: 15) {
            FootballAlbumLink(issue: issue)
            Text("Kader · " + issue.frame["season"].string).font(.title2.bold())
            ForEach(issue.players, id: \.id) { player in
                let card = issue.roster?.cards.first { $0.id == player.id }
                PlayerCardLink(issue: issue, player: player.id) {
                    HStack(spacing: 12) {
                        FootballFace(card: card, name: player.name)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(player.name).font(.headline)
                            Text(player.text("role", "group")).font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        if player["captain"].bool { Text("C").font(.caption.bold()).accessibilityLabel("Kapitän") }
                        Text(player["position"].string).font(.subheadline.monospaced().bold())
                    }.accessibilityElement(children: .combine)
                }
                Divider()
            }
        }
    }
}
