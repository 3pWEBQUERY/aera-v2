import AVFoundation
import CoreImage.CIFilterBuiltins
import SwiftUI

struct StreamSource: Identifiable {
    enum Kind: String {
        case alerts = "/stream-alerts"
        case overlay = "/stream-overlay"
        case football = "/fm-obs"
        case shop = "/stream-shop"
        case community = "/stream-shop/community"
        var title: String {
            switch self {
            case .alerts: "Stream-Alerts"
            case .football: "Vereinsheft"
            case .overlay: "Einblendung"
            case .shop: "Live-Shop"
            case .community: "Community"
            }
        }
    }
    let id = UUID()
    let kind: Kind
    private var token = ""
    private(set) var handle = ""
    private(set) var english = false
    private(set) var light = false
    var needsConfirmation: Bool { kind == .football || kind == .alerts }
    static func valid(_ value: String) -> Bool {
        value.count == 43 && value.range(of: "^[A-Za-z0-9_-]{43}$", options: .regularExpression) != nil
    }
    init?(_ url: URL) {
        guard Routes.primary(url) else { return nil }
        if url.path.hasPrefix("/stream-shop/") {
            let name = String(url.path.dropFirst("/stream-shop/".count))
            guard url.fragment == nil, CreatorOptions.validHandle(name) else { return nil }
            let options = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
            func read(_ key: String) -> String? { options.first { $0.name == key }?.value }
            kind = read("view") == "community" ? .community : .shop
            handle = name
            english = read("lang") == "en"
            light = read("theme") == "light"
        } else {
            guard let type = Kind(rawValue: url.path), type != .shop, type != .community, url.query == nil,
                let key = url.fragment, Self.valid(key)
            else { return nil }
            kind = type
            token = key
        }
    }
    func request() throws -> URLRequest {
        let path: String
        switch kind {
        case .alerts: path = "/alert-stream"
        case .football: path = "/fm/stream"
        case .overlay: path = "/stream-overlay"
        case .shop, .community:
            path = Routes.query(kind == .shop ? "/episodes/signal" : "/episodes/panel", [("handle", handle)])
        }
        guard let url = Routes.url("/v1" + path) else { throw APIError.rejected }
        var request = URLRequest(url: url)
        if kind == .shop || kind == .community {
            request.timeoutInterval = 5
            request.cachePolicy = .reloadIgnoringLocalCacheData
        }
        request.httpShouldHandleCookies = false
        request.setValue(Routes.origin, forHTTPHeaderField: "Origin")
        switch kind {
        case .alerts:
            var parts = URLComponents(url: url, resolvingAgainstBaseURL: false)
            parts?.scheme = "wss"
            request.url = parts?.url
            request.setValue("aera-alerts, " + token, forHTTPHeaderField: "Sec-WebSocket-Protocol")
        case .football:
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: ["token": token])
        case .overlay: request.setValue(token, forHTTPHeaderField: "x-overlay-token")
        default: break
        }
        return request
    }
    static func transport() -> URLSession {
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.urlCredentialStorage = nil
        config.urlCache = nil
        config.timeoutIntervalForRequest = 15
        return URLSession(configuration: config, delegate: DirectOnly(), delegateQueue: nil)
    }
}

struct StreamButton: View {
    let source: StreamSource
    @Environment(\.openWindow) private var openWindow
    @Environment(MacNavigation.self) private var navigation
    var body: some View {
        Button("Im Stream-Fenster öffnen", systemImage: "rectangle.on.rectangle") {
            navigation.stream = source
            openWindow(id: "stream")
        }
    }
}

struct StreamWindow: View {
    var reader: StreamReader?
    @Environment(MacNavigation.self) private var navigation
    var body: some View {
        Group {
            if let source = navigation.stream {
                StreamView(source: source, reader: reader).id(source.id)
            } else {
                ContentUnavailableView(
                    "Keine Quelle ausgewählt", systemImage: "rectangle.on.rectangle",
                    description: Text("Öffne eine Quelle in der Regie, im Studio oder mit ⌘L."))
            }
        }.frame(minWidth: 420, minHeight: 270).onDisappear { navigation.stream = nil }
    }
}

@MainActor @Observable final class StreamReader {
    private let exchange: ExternalPageRequest?
    init(exchange: ExternalPageRequest? = nil) { self.exchange = exchange }

    private static let httpDate: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        formatter.dateFormat = "EEE, dd MMM yyyy HH:mm:ss 'GMT'"
        return formatter
    }()

    /// Der HTTP-Zeitstempel hat Sekundengenauigkeit. Die Restlaufzeit ab Anfragebeginn
    /// rechnen, damit eine langsame Antwort den Verkauf nicht verlängert.
    static func localSignal(_ signal: Record, serverDate: String?, started: Date, now: Date) -> Record {
        guard signal["until"].exists else { return signal }
        let timestamp = signal["until"].string
        let format = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
        guard var end = (try? Date(timestamp, strategy: format)) ?? timestamp.apiDate else { return Record() }
        if let serverDate, let server = httpDate.date(from: serverDate) {
            let offset = started.timeIntervalSince(server)
            if abs(offset) > 1 { end.addTimeInterval(offset) }
        }
        guard end > now else { return Record() }
        var fields = signal.object
        fields["until"] = end.ISO8601Format(format)
        return Record(fields)
    }

    private(set) var row = Record()
    private(set) var issue: String?
    private(set) var image: NSImage?
    private var player: AVAudioPlayer?
    private var voice: AVAudioPlayer?
    private let speaker = AVSpeechSynthesizer()
    private var until = Date.distantPast
    private var version = UUID()
    private var expiry: Task<Void, Never>?
    private var seen = Set<String>()
    private var sound: NSSound?
    var muted = false { didSet { if muted { silence() } } }
    private func silence() {
        player?.stop()
        voice?.stop()
        sound?.stop()
        if speaker.isSpeaking { speaker.stopSpeaking(at: .immediate) }
    }
    func clear() {
        version = UUID()
        expiry?.cancel()
        expiry = nil
        silence()
        row = Record()
        image = nil
        issue = nil
    }
    func run(_ source: StreamSource) async {
        clear()
        let current = version
        let api = exchange == nil ? StreamSource.transport() : nil
        defer { api?.invalidateAndCancel() }
        while !Task.isCancelled && current == version {
            do {
                let request = try source.request()
                if source.kind == .alerts {
                    guard let api else { throw APIError.rejected }
                    try await alerts(api, request, current)
                    return
                }
                let started = Date.now
                let data: Data
                let response: URLResponse
                if let exchange {
                    let (bytes, http) = try await exchange(request)
                    data = bytes
                    response = http
                } else if let api {
                    (data, response) = try await api.data(for: request)
                } else { throw APIError.rejected }
                guard !Task.isCancelled, current == version else { return }
                guard let status = (response as? HTTPURLResponse)?.statusCode else { throw APIError.unexpected }
                if [401, 403, 404, 410].contains(status), source.kind != .community, source.kind != .shop {
                    throw APIError.rejected
                }
                guard status == 200 else { throw APIError.unexpected }
                let value = try Record(data: data)
                issue = nil
                display(value, kind: source.kind,
                    serverDate: (response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Date"), started: started)
                try await Task.sleep(
                    for: .milliseconds(source.kind == .overlay ? 10000 : source.kind == .football ? 1100 : 3000))
            } catch {
                guard !Task.isCancelled, current == version else { return }
                guard let delay = retryDelay(after: error, kind: source.kind) else { return }
                do { try await Task.sleep(for: delay) } catch { return }
            }
        }
    }

    /// A brief outage should not blank the leaderboard in a running broadcast.
    /// Revocations always clear it; offers and polls must never linger on failure.
    func retryDelay(after error: Error, kind: StreamSource.Kind) -> Duration? {
        if case APIError.rejected = error {
            clear()
            issue = "Quelle gesperrt oder abgelaufen."
            return nil
        }
        if kind == .overlay && row.exists { return .seconds(10) }
        row = Record()
        image = nil
        silence()
        if kind == .shop || kind == .community {
            expiry?.cancel()
            return .seconds(3)
        }
        issue = "Verbindung unterbrochen. Neuer Versuch in fünf Sekunden."
        return .seconds(5)
    }
    func display(_ value: Record, kind: StreamSource.Kind, serverDate: String?, started: Date) {
        expiry?.cancel()
        expiry = nil
        switch kind {
        case .alerts: return
        case .community: row = value["panel"]; return
        case .overlay:
            row = value["kind"].string == "goal" && !value["goal"].exists ? Record() : value
            return
        case .football:
            if value["clear"].bool {
                row = Record()
            } else if value["event"].exists {
                row = value
                until = Date.now.addingTimeInterval(Double(value["style"]["duration"].number))
            } else if Date.now >= until {
                row = Record()
            } else if row.exists {
                var fields = row.object
                fields["live"] = value["live"].raw
                if value["clearQuote"].bool {
                    var event = row["event"].object
                    event["quote"] = nil
                    event["name"] = nil
                    fields["event"] = event
                }
                row = Record(fields)
            }
            return
        case .shop: break
        }
        let now = Date.now
        row = Self.localSignal(value["signal"], serverDate: serverDate, started: started, now: now)
        guard let until = row["until"].string.apiDate else { return }
        // Ablauf und QR-Code dürfen nicht auf die nächste Antwort der Quelle warten.
        expiry = Task { [weak self] in
            do { try await Task.sleep(for: .seconds(max(0, until.timeIntervalSinceNow))) } catch { return }
            if !Task.isCancelled { self?.row = Record() }
        }
    }
    private func alerts(_ api: URLSession, _ request: URLRequest, _ current: UUID) async throws {
        let socket = api.webSocketTask(with: request)
        socket.resume()
        defer { socket.cancel(with: .goingAway, reason: nil) }
        try await withTaskCancellationHandler {
            do {
                try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
                    socket.sendPing { error in
                        if let error { continuation.resume(throwing: error) } else { continuation.resume() }
                    }
                }
                guard !Task.isCancelled, current == version else { return }
                issue = nil
                while !Task.isCancelled {
                    let frame = try await socket.receive()
                    guard !Task.isCancelled, current == version else { return }
                    let data: Data
                    switch frame {
                    case .string(let text): data = Data(text.utf8)
                    case .data(let bytes): data = bytes
                    @unknown default: continue
                    }
                    guard let event = try? Record(data: data), UUID(uuidString: event.id) != nil else { continue }
                    if !event["again"].bool && seen.contains(event.id) {
                        try await socket.send(.string(event.id))
                        continue
                    }
                    async let photo = asset(event["image_url"].string, api)
                    async let soundData = asset(muted ? "" : event["sound_url"].string, api)
                    let (bitmap, audio) = await (photo, soundData)
                    guard !Task.isCancelled, current == version else { return }
                    image = bitmap.flatMap { NSImage(data: $0) }
                    row = event
                    if !muted { play(event, audio) }
                    try await Task.sleep(for: .milliseconds(max(500, min(60000, event["duration_ms"].number))))
                    guard !Task.isCancelled, current == version else { return }
                    row = Record()
                    image = nil
                    silence()
                    if seen.count >= 2000 { seen.removeAll() }
                    seen.insert(event.id)
                    try await socket.send(.string(event.id))
                }
            } catch {
                if socket.closeCode.rawValue == 4401 { throw APIError.rejected }
                throw error
            }
        } onCancel: {
            socket.cancel(with: .goingAway, reason: nil)
        }
    }
    private func asset(_ value: String, _ api: URLSession) async -> Data? {
        guard !value.isEmpty, let url = Routes.url(value) ?? URL(string: value), Routes.secure(url),
            let (data, response) = try? await api.data(from: url),
            (response as? HTTPURLResponse)?.statusCode == 200, data.count <= 10 * 1024 * 1024
        else { return nil }
        return data
    }
    private func play(_ event: Record, _ audio: Data?) {
        let volume = Float(min(100, max(0, event["design"]["volume"].number))) / 100
        guard volume > 0 else { return }
        if let audio {
            player = try? AVAudioPlayer(data: audio)
            player?.volume = volume
            player?.play()
        } else {
            sound = NSSound(named: "Glass")?.copy() as? NSSound
            sound?.volume = volume
            sound?.play()
        }
        let speech = event["speech"]
        guard let text = speech["text"].string.nonempty else { return }
        if let wav = Data(base64Encoded: speech["audio"].string), let audio = try? AVAudioPlayer(data: wav) {
            voice = audio
            audio.volume = volume
            audio.play()
        } else {
            let line = AVSpeechUtterance(string: text)
            line.voice = AVSpeechSynthesisVoice(language: speech["locale"].string)
            line.volume = volume
            speaker.speak(line)
        }
    }
}

/// Nur das separate Aufnahmefenster umstellen, beim Schliessen den ursprünglichen Zustand wiederherstellen.
private struct StreamBackdrop: NSViewRepresentable {
    let clean: Bool
    final class Backdrop: NSView {
        private var original: (NSColor, Bool, Bool)?
        var clean = false { didSet { apply() } }
        override func viewWillMove(toWindow newWindow: NSWindow?) {
            if newWindow !== window { restore() }
            super.viewWillMove(toWindow: newWindow)
        }
        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            apply()
        }
        func restore() {
            guard let window, let original else { return }
            window.backgroundColor = original.0
            window.isOpaque = original.1
            window.hasShadow = original.2
            self.original = nil
        }
        private func apply() {
            guard clean, let window else {
                restore()
                return
            }
            if original == nil { original = (window.backgroundColor, window.isOpaque, window.hasShadow) }
            window.isOpaque = false
            window.backgroundColor = .clear
            window.hasShadow = false
        }
    }
    func makeNSView(context: Context) -> Backdrop { Backdrop() }
    func updateNSView(_ view: Backdrop, context: Context) { view.clean = clean }
    static func dismantleNSView(_ view: Backdrop, coordinator: ()) { view.restore() }
}

private struct StreamView: View {
    let source: StreamSource
    @State private var live = false
    @State private var reader: StreamReader
    init(source: StreamSource, reader: StreamReader?) {
        self.source = source
        _reader = State(initialValue: reader ?? StreamReader())
    }
    @State private var clean = false
    var body: some View {
        VStack(spacing: 0) {
            if !live && source.needsConfirmation {
                ContentUnavailableView {
                    Label(source.kind.title, systemImage: "dot.radiowaves.left.and.right")
                } description: {
                    Text(
                        "Der Live-Betrieb verarbeitet echte Ereignisse und markiert sie als angezeigt. Verwende jeweils nur eine aktive Quelle."
                    )
                } actions: {
                    Button("Live starten") { live = true }.buttonStyle(.borderedProminent)
                }
            } else if let issue = reader.issue, !clean {
                ContentUnavailableView(issue, systemImage: "wifi.slash")
            } else if reader.row.exists {
                let data = reader.row
                let position = data["design"].text("position").nonempty ?? data["style"]["position"].string
                StreamCard(source: source, row: data, image: reader.image)
                    .frame(
                        maxWidth: .infinity, maxHeight: .infinity,
                        alignment: position == "top" ? .top : position == "bottom" ? .bottom : .center
                    )
                    .padding().transition(.opacity)
            } else if !clean {
                ContentUnavailableView(
                    source.english ? "Waiting for a live event" : "Warten auf Live-Inhalte", systemImage: "waveform")
            } else {
                Color.clear
            }
        }
        .animation(.easeInOut(duration: 0.24), value: reader.row.exists)
        .background(StreamBackdrop(clean: clean))
        .preferredColorScheme(source.light ? .light : .dark)
        .navigationTitle(source.kind.title)
        .toolbar {
            if source.kind == .alerts {
                Button(
                    reader.muted ? "Ton einschalten" : "Stummschalten",
                    systemImage: reader.muted ? "speaker.slash" : "speaker.wave.2"
                ) { reader.muted.toggle() }
            }
            Toggle("Wartehinweise ausblenden", systemImage: "eye.slash", isOn: $clean)
            if source.needsConfirmation && live {
                Button("Beenden", systemImage: "stop.fill") {
                    live = false
                    reader.clear()
                }
            }
        }
        .task(id: live) {
            guard live || !source.needsConfirmation else { return }
            await reader.run(source)
        }
        .onDisappear { reader.clear() }
    }
}

struct StreamCard: View {
    let source: StreamSource
    let row: Record
    var image: NSImage?
    private var en: Bool { source.english || row["locale"].string == "en" }
    private var ink: Color {
        StudioColors.color(row["design"]["color"].string, fallback: source.light ? .black : .white)
    }
    private var background: Color {
        let hex = row["design"]["background"].string.nonempty ?? row["style"]["color"].string
        return StudioColors.color(
            hex, fallback: row["design"].exists ? .clear : source.light ? .white : Color(white: 0.12))
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            switch source.kind {
            case .overlay: overlay
            case .community, .shop: broadcast
            case .football:
                let event = row["event"]
                Text("OVATEO · " + event["day"].string).font(.caption.bold())
                Text(event["title"].string).font(.largeTitle.bold())
                Text(event["text"].string).font(.title3)
                choices(row["live"].array, "count")
                if let quote = event["quote"].string.nonempty {
                    Text([event["name"].string.nonempty, quote].compactMap { $0 }.joined(separator: " · ")).italic()
                }
            case .alerts:
                if let image { Image(nsImage: image).resizable().scaledToFit().frame(maxHeight: 180) }
                Text(row["text"].string).font(.largeTitle.bold())
                if row["design"]["show_message"].bool, let message = row["message"].string.nonempty {
                    Text(message).font(.title2)
                }
            }
        }.font(.title3).foregroundStyle(ink).tint(ink).padding(24).background(background, in: .rect(cornerRadius: 22))
    }
    var overlayTitle: String {
        guard row["kind"].string == "top" else { return en ? "Recent support" : "Zuletzt unterstützt" }
        switch row["period"].string {
        case "day": return en ? "Top today" : "Top heute"
        case "week": return en ? "Top this week" : "Top der Woche"
        case "month": return en ? "Top this month" : "Top des Monats"
        default: return en ? "Top supporters" : "Top-Unterstützer"
        }
    }
    @ViewBuilder private var overlay: some View {
        let goal = row["goal"]
        if goal.exists {
            Text(goal.name).font(.title.bold())
            ProgressView(value: Double(min(100, max(0, goal["percent"].number))), total: 100)
            HStack {
                Text("\(goal["percent"].number) % · \(goal["supporters"].number) Fans")
                if row["design"]["show_amount"].bool, goal["amounts"].exists {
                    Spacer()
                    let amounts = goal["amounts"]
                    Text(
                        ["raised_minor", "target_minor"].map { key in
                            Record(["amount_minor": amounts[key].number, "currency": amounts["currency"].string]).money
                        }.joined(separator: " / "))
                }
            }
            if goal["percent"].number >= 100 { Text(verbatim: en ? "Goal reached!" : "Ziel erreicht!").bold() }
            if goal["state"].string == "ended" { Text(verbatim: en ? "Ended" : "Beendet") }
        } else if row["kind"].string != "goal" {
            Text(overlayTitle).font(.title.bold())
            if row.items.isEmpty { Text(verbatim: en ? "Nobody yet. Be the first!" : "Noch niemand. Mach den Anfang!") }
            ForEach(Array(row.items.enumerated()), id: \.offset) { index, person in
                HStack {
                    if row["kind"].string == "top" { Text(String(index + 1)).monospacedDigit().opacity(0.6) }
                    Text(person.name.nonempty ?? "Fan")
                    Spacer()
                    if row["design"]["show_amount"].bool, person["amount"].exists { Text(person["amount"].money).monospacedDigit() }
                }
            }
        }
    }
    @ViewBuilder private var broadcast: some View {
        HStack(spacing: 24) {
            VStack(alignment: .leading, spacing: 10) {
                Text("LIVE · @" + source.handle).font(.headline).opacity(0.75)
                Text(row["title"].string).font(.title.bold())
                if let sponsor = row["sponsor"].string.nonempty { Text(sponsor).font(.caption) }
                if row["offer"].exists {
                    let offer = row["offer"]
                    Text(offer.name).font(.headline)
                    if offer["left"].exists && offer["left"].number == 0 {
                        Text(verbatim: en ? "Sold out" : "Ausverkauft")
                    } else if offer["restricted"].bool {
                        Text(verbatim: en ? "Restricted access" : "Zugang eingeschränkt")
                    } else {
                        HStack {
                            if offer["from"].bool { Text(verbatim: en ? "From" : "Ab") }
                            Text(
                                Record(["amount_minor": offer["price"].number, "currency": offer["currency"].string])
                                    .money)
                            if offer["kind"].string == "tier" { Text(verbatim: en ? "/ month" : "/ Monat") }
                            if offer["left"].exists {
                                Text(verbatim: en ? "Available" : "Verfügbar")
                                Text(String(offer["left"].number))
                            }
                        }
                        if offer["renewal"].exists {
                            HStack {
                                Text(String(offer["renewal"]["months"].number))
                                Text(verbatim: en ? "months" : "Monate")
                                Image(systemName: "arrow.right")
                                Text(
                                    Record([
                                        "amount_minor": offer["renewal"]["price"].number,
                                        "currency": offer["currency"].string,
                                    ]).money)
                                Text(verbatim: en ? "/ month" : "/ Monat")
                            }.font(.callout)
                        }
                    }
                    let now = Date.now
                    if let end = row["until"].string.apiDate, end > now {
                        Text(timerInterval: now...end, countsDown: true).monospacedDigit()
                    }
                } else if row["mode"].string == "poll" {
                    Text(row["question"].string).font(.headline)
                    choices(row["choices"].array, "votes")
                    HStack {
                        Text(String(row["choices"].array.reduce(0) { $0 + $1["votes"].number }))
                        Text(verbatim: en ? "votes" : "Stimmen")
                    }.font(.caption)
                    if row["closed"].bool { Text(verbatim: en ? "Voting closed" : "Abstimmung beendet").font(.caption) }
                } else if row["mode"].string == "goal" {
                    let goal = max(1, row["goal"].number)
                    let count = row["count"].number
                    ProgressView(value: Double(min(goal, count)), total: Double(goal))
                    Text("\(count) / \(goal)").monospacedDigit()
                    if count >= goal { Text(verbatim: en ? "Goal reached!" : "Ziel erreicht!").font(.headline) }
                }
            }.frame(maxWidth: .infinity, alignment: .leading)
            if let url = URL(string: row["url"].string), Routes.secure(url), let image = Self.qr(url) {
                Image(nsImage: image).interpolation(.none).resizable().frame(width: 112, height: 112)
                    .padding(12).background(.white, in: .rect(cornerRadius: 14)).accessibilityLabel(url.absoluteString)
            }
        }
    }
    private func choices(_ list: [Record], _ key: String) -> some View {
        let total = max(1, list.reduce(0) { $0 + $1[key].number })
        return ForEach(Array(list.enumerated()), id: \.offset) { _, option in
            VStack(alignment: .leading) {
                LabeledContent(option["label"].string) {
                    Text(String(option[key].number))
                    if key == "votes" {
                        Text(
                            (Double(option[key].number) / Double(total)).formatted(
                                .percent.precision(.fractionLength(0)))
                        )
                        .monospacedDigit()
                    }
                }
                ProgressView(value: Double(option[key].number), total: Double(total))
            }
        }
    }
    static func qr(_ url: URL) -> NSImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(url.absoluteString.utf8)
        guard let output = filter.outputImage, let cg = CIContext().createCGImage(output, from: output.extent) else {
            return nil
        }
        return NSImage(cgImage: cg, size: output.extent.size)
    }
}
