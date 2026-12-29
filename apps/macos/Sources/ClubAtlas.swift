import SwiftUI

struct ClubItinerary {
    struct Stop: Identifiable {
        let id, title, region, city: String
        let coord: CGPoint?
        let frame: Record
        var games = [Record]()
        var snapshots = [String: String]()
        var wins = 0
        var losses = 0
        var titles = 0
        var club: Bool { id.hasPrefix("club:") }
        var tone: Color { club ? .indigo : wins > losses ? .green : losses > wins ? .red : .orange }
    }
    let stations: [Stop]
    let dots: [Stop]
    let places: [Stop]
    static func point(_ row: Record) -> CGPoint? {
        guard let lon = (row["lon"].raw as? NSNumber)?.doubleValue,
            let lat = (row["lat"].raw as? NSNumber)?.doubleValue, abs(lon) <= 180, abs(lat) <= 90
        else { return nil }
        return CGPoint(x: lon * 100, y: -lat * 100)
    }
    static func club(_ f: Record) -> Record {
        let data = f["data"]
        return data["clubs"].array.first { $0.id == data["club"].string } ?? Record()
    }
    static func allowed(_ f: Record, _ key: String) -> Bool {
        f["editorial"]["sections"].array.contains { $0.string == key }
    }
    init(frames: [Record], group: Bool = false, focus: String = "") {
        var legs = [[Record]]()
        var keys = [String]()
        for frame in frames where Self.allowed(frame, "journey") {
            let data = frame["data"]
            let club = data["club"].string
            let key =
                group
                ? club : ["station", "club", "team", "manager"].map { data[$0].string }.joined(separator: "\u{1f}")
            if group, let index = keys.firstIndex(of: key) {
                legs[index].append(frame)
            } else if keys.last == key {
                legs[legs.count - 1].append(frame)
            } else {
                keys.append(key)
                legs.append([frame])
            }
        }
        var stops = [Stop]()
        var results = [String: (Record, Record, Bool)]()
        for (index, leg) in legs.enumerated() {
            guard let last = leg.last else { continue }
            let f = leg.last(where: { Self.point(Self.club($0)) != nil }) ?? last
            let club = Self.club(f)
            let place = f["places"]["home"]
            var stop = Stop(
                id: "club:" + String(index + 1), title: club.name.nonempty ?? last["season"].string,
                region: place["region"].string.nonempty ?? club["country"].string,
                city: f["editorial"]["ground"]["city"].string.nonempty ?? place["city"].string,
                coord: Self.point(club) ?? Self.point(place), frame: last)
            var honours = Set<String>()
            for frame in leg {
                if Self.allowed(frame, "honours") {
                    for entry in frame["data"]["honours"].array where entry["kind"].string == "title" {
                        honours.insert(frame["season"].string + ":" + entry.name)
                    }
                }
                guard focus.isEmpty || stop.id == focus, Self.allowed(frame, "matches") else { continue }
                let data = frame["data"]
                let own = Self.club(frame)
                for game in data["matches"].array {
                    guard game["day"].string <= frame["day"].string, game["homeGoals"].exists, game["awayGoals"].exists
                    else { continue }
                    let home =
                        game["homeId"].exists
                        ? game["homeId"].string == data["team"].string : game["home"].string == own.name
                    let away =
                        game["awayId"].exists
                        ? game["awayId"].string == data["team"].string : game["away"].string == own.name
                    if home != away { results[frame["season"].string + ":" + game.id] = (frame, game, home) }
                }
            }
            stop.titles = honours.count
            stops.append(stop)
        }
        stations = stops
        var grounds = [String: Stop]()
        for (frame, game, home) in results.values.sorted(by: { $0.1["day"].string < $1.1["day"].string }) {
            let place = frame["places"]["games"][game.id]
            let label = game["stadium"].string
            let name = label.isEmpty || label.hasPrefix("#") ? place["stadium"].string.nonempty ?? label : label
            guard !name.isEmpty else { continue }
            let club =
                frame["data"]["clubs"].array.first { $0.name == game["home"].string && $0["stadium"].string == label }
                ?? Record()
            let coord = Self.point(place) ?? Self.point(club)
            let key = "ground:" + name + ":" + (coord.map { String(describing: $0) } ?? game.text("homeId", "home"))
            var row =
                grounds[key]
                ?? Stop(
                    id: key, title: name, region: place["region"].string.nonempty ?? club["country"].string,
                    city: place["city"].string.nonempty ?? club.name, coord: coord, frame: frame)
            row.games.append(game)
            row.snapshots[game.id] = frame.text("lineage", "id")
            let diff = (game["homeGoals"].number - game["awayGoals"].number) * (home ? 1 : -1)
            if diff > 0 { row.wins += 1 } else if diff < 0 { row.losses += 1 }
            grounds[key] = row
        }
        let list = grounds.values.sorted { $0.title.localizedStandardCompare($1.title) == .orderedAscending }
        places = list
        dots = (stops.filter { focus.isEmpty || $0.id == focus } + list).filter { $0.coord != nil }
    }
}

/// The bundled atlas uses lon × 100 and −lat × 100. Its compact paths only contain
/// absolute moves, relative line pairs and closed rings.
enum ClubAtlasPaths {
    static func decode(_ source: String) -> Path {
        var path = Path()
        for raw in source.split(separator: "M") {
            let values = raw.split(whereSeparator: { $0 == " " || $0 == "l" || $0 == "z" }).compactMap { Double($0) }
            guard values.count >= 4, values.count.isMultiple(of: 2) else { continue }
            var point = CGPoint(x: values[0], y: values[1])
            path.move(to: point)
            for i in stride(from: 2, to: values.count, by: 2) {
                point.x += values[i]
                point.y += values[i + 1]
                path.addLine(to: point)
            }
            path.closeSubpath()
        }
        return path
    }
    static let countries: [String: Path] = {
        guard let url = Bundle.main.url(forResource: "atlas", withExtension: "json"),
            let data = try? Data(contentsOf: url),
            let rows = try? JSONDecoder().decode([String: String].self, from: data)
        else { return [:] }
        return rows.mapValues(decode)
    }()
}

private struct ClubProjection {
    let transform: CGAffineTransform
    let scale: CGFloat
    let points: [CGPoint]
    init(dots: [ClubItinerary.Stop], size: CGSize, zoom: CGFloat, offset: CGSize) {
        let coords = dots.compactMap(\.coord)
        let x = coords.map(\.x)
        let y = coords.map(\.y)
        let left = x.min() ?? 0
        let right = x.max() ?? 0
        let top = y.min() ?? 0
        let bottom = y.max() ?? 0
        let midX = (left + right) / 2
        let midY = (top + bottom) / 2
        let cosine = max(0.2, cos(midY * .pi / 18000))
        let factor =
            max(
                0.001,
                min((size.width - 105) / max(260, (right - left) * cosine), (size.height - 98) / max(180, bottom - top))
            ) * zoom
        scale = factor
        let t = CGAffineTransform(
            a: factor * cosine, b: 0, c: 0, d: factor, tx: size.width / 2 - midX * factor * cosine + offset.width,
            ty: size.height / 2 - midY * factor + offset.height)
        transform = t
        var located = [CGPoint]()
        for coord in coords {
            let center = coord.applying(t)
            var proposal = center
            for i in 1...60 {
                if !located.contains(where: { hypot($0.x - proposal.x, $0.y - proposal.y) < 29 }) { break }
                let dist = CGFloat((i - 1) / 10 + 1) * 31
                let angle = CGFloat(i) * CGFloat.pi / 5
                proposal = CGPoint(x: center.x + cos(angle) * dist, y: center.y + sin(angle) * dist)
            }
            located.append(proposal)
        }
        points = located
    }
}

struct ClubAtlas: View {
    let frames: [Record]
    let source: URL?
    let readOnly: Bool
    @Environment(Session.self) private var session
    @State private var group = false
    @State private var focus = ""
    @State private var selected = ""
    @State private var zoom: CGFloat = 1
    @State private var offset = CGSize.zero
    @GestureState private var moved = CGSize.zero
    private func reset() {
        selected = ""
        zoom = 1
        offset = .zero
    }
    var body: some View {
        let plan = ClubItinerary(frames: frames, group: group, focus: focus)
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Picker("Station", selection: $focus) {
                    Text("Alle").tag("")
                    ForEach(plan.stations) { stop in Text(stop.title + " · " + stop.frame["season"].string).tag(stop.id)
                    }
                }
                Toggle("Nach Verein", isOn: $group)
            }
            if !plan.dots.isEmpty {
                map(plan).frame(height: 350).background(Color.cyan.opacity(0.10)).clipShape(.rect(cornerRadius: 14))
            } else {
                Label("Keine Ortsdaten verfügbar", systemImage: "map").foregroundStyle(.secondary)
            }
            let entries = plan.stations.filter { focus.isEmpty || $0.id == focus } + plan.places
            if let item = entries.first(where: { $0.id == selected }) ?? entries.first {
                Picker("Spielort", selection: Binding(get: { item.id }, set: { selected = $0 })) {
                    ForEach(entries) { row in Text(row.title).tag(row.id) }
                }
                HStack {
                    Label(item.title, systemImage: item.club ? "shield.fill" : "sportscourt.fill").foregroundStyle(
                        item.tone
                    ).bold()
                    Spacer()
                    Text(item.city).foregroundStyle(.secondary)
                    if item.club { Label(String(item.titles), systemImage: "trophy.fill") }
                }
                if !item.club {
                    Text(
                        "\(item.wins) Siege · \(item.games.count-item.wins-item.losses) Unentschieden · \(item.losses) Niederlagen"
                    )
                    ForEach(item.games, id: \.id) { game in
                        Button {
                            let path = source?.path ?? ""
                            if path.contains("/vereinsheft/") {
                                session.open(
                                    Routes.query(
                                        path,
                                        [
                                            ("section", "matches"), ("detail", game.id),
                                            ("stand", item.snapshots[game.id]),
                                        ]), item.title)
                            }
                        } label: {
                            HStack {
                                Text(game["day"].string)
                                Spacer()
                                Text(game["home"].string)
                                Text(String(game["homeGoals"].number) + " : " + String(game["awayGoals"].number)).bold()
                                Text(game["away"].string)
                            }.contentShape(Rectangle())
                        }.buttonStyle(.plain).disabled(readOnly || source == nil)
                    }
                }
            }
        }.onChange(of: group) { _, _ in
            focus = ""
            reset()
        }.onChange(of: focus) { _, _ in reset() }
            .onAppear {
                let link = FanLink(source)
                group = link["byClub"] == "1"
                if let value = link["spell"], let number = Int(value), number > 0,
                    number <= ClubItinerary(frames: frames, group: group).stations.count
                {
                    focus = "club:" + value
                }
            }
    }
    private func map(_ plan: ClubItinerary) -> some View {
        GeometryReader { geo in
            let shift = CGSize(width: offset.width + moved.width, height: offset.height + moved.height)
            let projection = ClubProjection(dots: plan.dots, size: geo.size, zoom: zoom, offset: shift)
            ZStack(alignment: .topTrailing) {
                landscape(plan, projection)
                    .contentShape(Rectangle())
                    .gesture(
                        DragGesture().updating($moved) { value, state, _ in state = value.translation }.onEnded {
                            value in
                            let limit = geo.size.width * zoom * 0.47
                            offset.width = min(limit, max(-limit, offset.width + value.translation.width))
                            offset.height = min(limit, max(-limit, offset.height + value.translation.height))
                        })
                ForEach(Array(plan.dots.enumerated()), id: \.element.id) { i, item in
                    Button {
                        selected = item.id
                    } label: {
                        Group {
                            if item.club {
                                Text(String(item.id.dropFirst(5))).bold()
                            } else {
                                Image(systemName: "sportscourt.fill")
                            }
                        }.foregroundStyle(.white).frame(width: item.club ? 32 : 24, height: item.club ? 32 : 24)
                            .background(item.tone, in: Circle()).overlay {
                                Circle().stroke(.white, lineWidth: item.id == selected ? 3 : 1)
                            }
                            .shadow(radius: 2)
                    }.buttonStyle(.plain).help(item.title).accessibilityLabel(item.title).position(projection.points[i])
                }
                VStack {
                    Button {
                        zoom = min(16, zoom * 1.5)
                    } label: {
                        Image(systemName: "plus")
                    }.help("Vergrössern")
                    Button {
                        zoom = max(1, zoom / 1.5)
                    } label: {
                        Image(systemName: "minus")
                    }.help("Verkleinern")
                    Button {
                        reset()
                    } label: {
                        Image(systemName: "scope")
                    }.help("Zurücksetzen")
                }.controlSize(.large).padding(10)
            }
        }
    }
    private func landscape(_ plan: ClubItinerary, _ projection: ClubProjection) -> some View {
        let regions = Set(plan.dots.map(\.region))
        return Canvas { context, size in
            let box = CGRect(origin: .zero, size: size)
            for (code, outline) in ClubAtlasPaths.countries {
                guard outline.boundingRect.applying(projection.transform).intersects(box) else { continue }
                let path = outline.applying(projection.transform)
                context.fill(
                    path,
                    with: .color(
                        regions.contains(code) ? .mint.opacity(0.36) : Color(nsColor: .controlBackgroundColor)),
                    style: FillStyle(eoFill: true))
                context.stroke(path, with: .color(.secondary.opacity(0.55)), lineWidth: 0.8)
            }
            var prior: CGPoint?
            var route = Path()
            for (i, dot) in plan.dots.enumerated() {
                let at = projection.points[i]
                if dot.club {
                    if let from = prior {
                        route.move(to: from)
                        route.addQuadCurve(to: at, control: CGPoint(x: (at.x + from.x) / 2, y: min(at.y, from.y) - 24))
                    }
                    prior = at
                }
                if let source = dot.coord?.applying(projection.transform), source != at {
                    route.move(to: source)
                    route.addLine(to: at)
                }
            }
            context.stroke(route, with: .color(.indigo), style: StrokeStyle(lineWidth: 1.6, dash: [5, 3]))
        }
    }
}
