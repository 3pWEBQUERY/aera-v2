import SwiftUI
#if os(iOS)
import UIKit
#else
import AppKit
#endif

struct RemoteDesk: Decodable {
    static let path = "/episodes/studio?view=remote"
    enum Mode: String, Decodable, CaseIterable {
        case episode, poll, goal
        var title: String {
            switch self {
            case .episode: "Folge"
            case .poll: "Abstimmung"
            case .goal: "Community-Ziel"
            }
        }
        var icon: String {
            switch self {
            case .episode: "play.rectangle"
            case .poll: "chart.bar.xaxis"
            case .goal: "flag.checkered"
            }
        }
    }

    struct Panel: Decodable {
        let id: String
        let revision: Int
        let mode: Mode?
        let challenge: EpisodeReading.Challenge?
    }

    struct Item: Decodable, Identifiable {
        let id, title, question: String
        let version: Int
        let live, closed: Bool
        let choices: [String]
        let votes: [Int]
        let activeUntil, sponsor: String?
        var total: Int { votes.reduce(0, +) }
        var hasPoll: Bool { !question.isEmpty && choices.count >= 2 }
    }

    let items: [Item]
    let handle: String
    let stream, online: Bool
    let panel: Panel?

    var current: Item? { items.first(where: \.live) }
    var ready: Bool { online && stream }
    var modes: [Mode] {
        guard let current, let panel, panel.id == current.id else { return [] }
        return Mode.allCases.filter {
            switch $0 {
            case .episode: true
            case .poll: current.hasPoll
            case .goal: panel.challenge != nil
            }
        }
    }
    var onAir: Mode? {
        guard ready, let mode = panel?.mode, modes.contains(mode) else { return nil }
        return mode
    }

    func source(english: Bool, light: Bool) -> URL? {
        guard handle.range(of: "^[a-z0-9-]{1,40}$", options: .regularExpression) != nil else { return nil }
        return Routes.url(Routes.query("/stream-shop/" + handle, [
            ("view", "community"), ("lang", english ? "en" : "de"), ("theme", light ? "light" : "dark")
        ]))
    }

    enum Action {
        case start, end, display(Mode?), voting(closed: Bool)
    }

    func send(_ action: Action, for item: Item, api: API) async throws {
        guard items.contains(where: { $0.id == item.id && $0.version == item.version }) else { throw APIError.rejected }
        var body: [String: Any] = ["id": item.id, "version": item.version]
        let path: String
        switch action {
        case .start:
            guard ready, current == nil, !item.live else { throw APIError.rejected }
            path = "/episodes/control"
            body["action"] = "start"
        case .end:
            guard item.live else { throw APIError.rejected }
            path = "/episodes/control"
            body["action"] = "end"
        case .display, .voting:
            guard item.live, let panel, panel.id == item.id else { throw APIError.rejected }
            path = "/episodes/panel"
            body["revision"] = panel.revision
            if case .voting(let closed) = action {
                guard ready, item.hasPoll else { throw APIError.rejected }
                body["action"] = "voting"
                body["closed"] = closed
            } else if case .display(let mode) = action {
                if let mode {
                    guard ready, modes.contains(mode) else { throw APIError.rejected }
                    body["mode"] = mode.rawValue
                } else {
                    body["mode"] = NSNull()
                }
                body["action"] = "display"
            }
        }
        _ = try await api.record(path, .post, body)
    }
}

struct LiveDirector: View {
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    @State private var loader = MarketLoader<RemoteDesk>()
    @State private var sending = false
    @State private var issue: String?

    var body: some View {
        List {
            if let problem = loader.errorText {
                Retry(error: problem) { await reload() }
            }
            if let desk = loader.value {
                Group {
                    if !desk.ready {
                        Section {
                            Label(desk.online ? "Aktiviere die Stream-Werkzeuge im Studio." : "Veröffentliche zuerst deine Creator-Seite im Studio.", systemImage: "info.circle")
                        }
                    }
                    if let item = desk.current {
                        live(desk, item)
                    } else if desk.items.isEmpty {
                        #if os(macOS)
                        ContentUnavailableView {
                            Label("Keine Folge bereit", systemImage: "play.rectangle")
                        } description: {
                            Text("Erstelle und veröffentliche eine Folge. Danach kannst du sie hier starten.")
                        } actions: {
                            EpisodeStudioLink()
                        }
                        #else
                        ContentUnavailableView("Keine Folge bereit", systemImage: "play.rectangle",
                            description: Text("Erstelle und veröffentliche eine Folge unter Serien im Web-Studio. Danach kannst du sie hier starten."))
                        #endif
                    } else {
                        Section {
                            ForEach(desk.items) { item in
                                VStack(alignment: .leading, spacing: 10) {
                                    Text(item.title).font(.headline)
                                    if let sponsor = item.sponsor {
                                        Label("Werbung · " + sponsor, systemImage: "briefcase").font(.subheadline.weight(.medium))
                                    }
                                    if item.hasPoll { Label(item.question, systemImage: "chart.bar").font(.subheadline).foregroundStyle(.secondary) }
                                    ActionButton("Regie starten", system: "antenna.radiowaves.left.and.right",
                                        confirm: "Live-Regie für „\(item.title)“ starten? Die OBS-Quelle bleibt zunächst leer.") {
                                        await send(.start, desk, item)
                                    }.buttonStyle(.borderedProminent).disabled(!desk.ready)
                                }.padding(.vertical, 6)
                            }
                        } header: { Text("Startbereit") } footer: {
                            Text("Starte die Übertragung separat in deiner Streaming-App.")
                        }
                    }
                }.disabled(sending || loader.errorText != nil)
                #if os(macOS)
                if desk.current != nil || !desk.items.isEmpty { EpisodeStudioLink() }
                #endif
                RemoteSource(desk: desk)
            } else if loader.errorText == nil {
                ProgressView("Live-Regie laden …")
            }
        }
        .navigationTitle("Live-Regie")
        .toolbar {
            if sending { ToolbarItem(placement: .topBarTrailing) { ProgressView() } }
        }
        .problem($issue)
        .refreshable { await reload() }
        .task(id: phase) {
            guard phase == .active else { return }
            while !Task.isCancelled {
                await reload()
                do { try await Task.sleep(for: .seconds(loader.value?.current == nil ? 20 : 5)) }
                catch { break }
            }
        }
    }

    private func reload() async {
        guard !sending else { return }
        await loader.fetch(RemoteDesk.path, api: session.api)
    }

    private func send(_ action: RemoteDesk.Action, _ desk: RemoteDesk, _ item: RemoteDesk.Item) async {
        guard !sending else { return }
        sending = true
        defer { sending = false }
        do { try await desk.send(action, for: item, api: session.api) }
        catch { issue = error.localizedDescription }
        await loader.fetch(RemoteDesk.path, api: session.api)
    }


    @ViewBuilder
    private func live(_ desk: RemoteDesk, _ item: RemoteDesk.Item) -> some View {
        Section {
            VStack(alignment: .leading, spacing: 8) {
                Label("Live · @\(desk.handle)", systemImage: "waveform")
                    .font(.subheadline.bold()).foregroundStyle(Color.ovateo)
                Text(item.title).font(.title2.bold())
                if let sponsor = item.sponsor {
                    Label("Werbung · " + sponsor, systemImage: "briefcase").font(.subheadline.weight(.medium))
                }
                Text(desk.onAir.map { "In OBS · " + $0.title } ?? "Community ausgeblendet")
                    .font(.callout).foregroundStyle(.secondary)
                if let end = item.activeUntil?.apiDate, end > .now {
                    Label("Shop-Angebot bis \(end.formatted(date: .omitted, time: .shortened))", systemImage: "bag")
                        .font(.footnote).foregroundStyle(.secondary)
                }
            }.padding(.vertical, 6)
        }
        Section {
            ForEach(desk.modes, id: \.self) { mode in
                Button {
                    Task { await send(.display(mode), desk, item) }
                } label: {
                    HStack {
                        Label(mode.title, systemImage: mode.icon)
                        Spacer()
                        if desk.onAir == mode {
                            Image(systemName: "checkmark.circle.fill").foregroundStyle(Color.ovateo)
                                .accessibilityLabel("Auf Sendung")
                        }
                    }
                }.disabled(!desk.ready || desk.onAir == mode)
            }
            Button("Community ausblenden", systemImage: "eye.slash") {
                Task { await send(.display(nil), desk, item) }
            }.disabled(desk.panel?.mode == nil)
        } header: { Text("Direkt in OBS einblenden") } footer: {
            Text("Ein Tipp wechselt die Community-Quelle. Laufende Shop-Angebote bleiben aktiv.")
        }
        if item.hasPoll {
            Section {
                Text(item.question).font(.headline)
                ForEach(item.choices.indices, id: \.self) { index in
                    let count = item.votes.indices.contains(index) ? item.votes[index] : 0
                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            Text(item.choices[index])
                            Spacer()
                            Text(count.formatted()).monospacedDigit().bold()
                        }
                        ProgressView(value: Double(count), total: Double(max(1, item.total))).accessibilityHidden(true)
                    }.accessibilityElement(children: .combine)
                }
                Button(item.closed ? "Abstimmung wieder öffnen" : "Abstimmung schliessen",
                       systemImage: item.closed ? "lock.open" : "lock") {
                    Task { await send(.voting(closed: !item.closed), desk, item) }
                }.disabled(!desk.ready || !desk.modes.contains(.poll))
            } header: {
                Text("\(item.closed ? "Ergebnis" : "Abstimmung") · \(item.total) \(item.total == 1 ? "Stimme" : "Stimmen")")
            }
        }
        if let goal = desk.panel?.challenge, goal.goal > 0 {
            Section("Community-Ziel") {
                VStack(alignment: .leading, spacing: 10) {
                    Label(goal.count >= goal.goal ? "Ziel erreicht" : "Fan-Pass", systemImage: "flag.checkered")
                        .font(.headline)
                    ProgressView(value: Double(min(goal.count, goal.goal)), total: Double(goal.goal))
                    Text("\(goal.count) von \(goal.goal) Abschlüssen").monospacedDigit()
                }.padding(.vertical, 4)
            }
        }
        Section {
            ActionButton("Regie beenden", system: "stop.circle",
                         confirm: "„\(item.title)“ endgültig beenden? Das beendet auch laufende Live-Angebote. Die Folge lässt sich nicht erneut starten.",
                         destructive: true) {
                await send(.end, desk, item)
            }
        }
    }
}

private struct RemoteSource: View {
    let desk: RemoteDesk
    @State private var english = false
    @State private var light = false
    @State private var copied: URL?

    var body: some View {
        Section {
            Picker("Sprache", selection: $english) {
                Text("Deutsch").tag(false)
                Text("English").tag(true)
            }
            Picker("Design", selection: $light) {
                Text("Dunkel").tag(false)
                Text("Hell").tag(true)
            }
            if let url = desk.source(english: english, light: light) {
                Button(copied == url ? "Adresse kopiert" : "Community-Quelle kopieren",
                       systemImage: copied == url ? "checkmark" : "doc.on.doc") {
                    #if os(macOS)
                    NSPasteboard.general.clearContents()
                    NSPasteboard.general.writeObjects([url as NSURL])
                    #else
                    UIPasteboard.general.url = url
                    #endif
                    copied = url
                }
                #if os(macOS)
                if let stream = StreamSource(url) { StreamButton(source:stream) }
                #endif
                ShareLink(item: url) { Label("Adresse teilen", systemImage: "square.and.arrow.up") }
            }
        } header: { Text("OBS und Streamlabs") } footer: {
            Text("Füge die Adresse als Browserquelle mit 960 × 420 Pixeln hinzu. Bei einem Wechsel von Sprache oder Design kopierst du die neue Adresse erneut.")
        }
    }
}
