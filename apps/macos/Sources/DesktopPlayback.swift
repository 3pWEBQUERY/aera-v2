import AVKit
import SwiftUI

struct SubtitleTrack {
    struct Cue {
        let start: Double
        let end: Double
        let text: String
    }
    let cues: [Cue]
    private let ends: [Double]
    static func seconds(_ label: String) -> Double? {
        let parts = label.split(separator: ":", omittingEmptySubsequences: false)
        guard (2...3).contains(parts.count), let minute = Int(parts[parts.count - 2]), (0...59).contains(minute),
            let second = Double(parts.last ?? ""), second >= 0, second < 60
        else { return nil }
        let hour = parts.count == 3 ? (Int(parts[0]) ?? -1) : 0
        guard (0...9999).contains(hour) else { return nil }
        return Double(hour * 3600 + minute * 60) + second
    }
    init(_ data: Data) throws {
        guard data.count <= 1_048_576, let utf8 = String(data: data, encoding: .utf8) else { throw APIError.unexpected }
        let value = utf8.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\r", with: "\n")
            .trimmingCharacters(in: CharacterSet(charactersIn: "\u{feff}"))
        guard value.hasPrefix("WEBVTT") else { throw APIError.unexpected }
        var lines = [Cue]()
        for block in value.components(separatedBy: "\n\n").dropFirst() {
            let rows = block.split(separator: "\n").map(String.init)
            guard !rows.isEmpty, !rows[0].hasPrefix("NOTE"), rows[0] != "STYLE", rows[0] != "REGION",
                let index = rows.prefix(2).firstIndex(where: { $0.contains("-->") })
            else { continue }
            let time = rows[index].split(whereSeparator: \.isWhitespace)
            guard time.count >= 3, time[1] == "-->", let start = Self.seconds(String(time[0])),
                let end = Self.seconds(String(time[2])), end > start
            else { continue }
            let text = rows.dropFirst(index + 1).joined(separator: "\n")
                .replacingOccurrences(of: "<[^>]*>", with: "", options: .regularExpression)
                .replacingOccurrences(of: "&lt;", with: "<").replacingOccurrences(of: "&gt;", with: ">")
                .replacingOccurrences(of: "&nbsp;", with: " ").replacingOccurrences(of: "&amp;", with: "&")
            if !text.isEmpty { lines.append(Cue(start: start, end: end, text: text)) }
        }
        guard !lines.isEmpty else { throw EditFailure("Diese Untertitel enthalten keinen lesbaren Text.") }
        cues = lines.sorted { $0.start < $1.start }
        var maximum = 0.0
        ends = cues.map {
            maximum = max(maximum, $0.end)
            return maximum
        }
    }
    func text(at seconds: Double) -> String {
        guard seconds.isFinite, seconds >= 0 else { return "" }
        var low = 0
        var high = ends.count
        while low < high {
            let mid = (low + high) / 2
            if ends[mid] <= seconds { low = mid + 1 } else { high = mid }
        }
        return cues.dropFirst(low).prefix(while: { $0.start <= seconds }).filter { $0.end > seconds }.map(\.text)
            .joined(separator: "\n")
    }
    static func address(media: String, caption: String, token: String) -> URL? {
        guard UUID(uuidString: media) != nil, UUID(uuidString: caption) != nil, !token.isEmpty, token.utf8.count <= 1000
        else { return nil }
        return Routes.url(Routes.query("/v1/media/" + media + "/captions/" + caption, [("token", token)]))
    }
    static func load(media: String, caption: String, token: String) async throws -> Self {
        guard let url = address(media: media, caption: caption, token: token) else { throw APIError.rejected }
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.urlCache = nil
        let transfer = URLSession(configuration: config, delegate: DirectOnly(), delegateQueue: nil)
        defer { transfer.finishTasksAndInvalidate() }
        let (bytes, response) = try await transfer.data(from: url)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200, http.mimeType == "text/vtt" else {
            throw APIError.unexpected
        }
        return try Self(bytes)
    }
}

struct DesktopPlayback: View {
    @Environment(Session.self) private var session
    let player: AVPlayer
    let item: Record
    @Binding var link: Record?
    @State private var selection = ""
    @State private var track: SubtitleTrack?
    @State private var subtitle = ""
    @State private var speed: Float = 1
    @State private var issue: String?
    @State private var played = 0.0
    @State private var position = 0.0
    @State private var lastPosition: Double?
    @State private var lastRenewal = Date.distantPast
    @State private var pausedForFailure = false
    @State private var renew = false
    private var video: Bool { item["kind"].string == "video" }
    private var token: String { link?["playback_token"].string ?? "" }
    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            VideoPlayer(player: player) {
                if !subtitle.isEmpty {
                    VStack {
                        Spacer()
                        Text(subtitle).font(.title3.weight(.medium)).multilineTextAlignment(.center)
                            .padding(.horizontal, 10).padding(.vertical, 4)
                            .foregroundStyle(.white).background(.black.opacity(0.82), in: .rect(cornerRadius: 4))
                    }.padding(.bottom, 48).padding(.horizontal).allowsHitTesting(false)
                }
            }.frame(minHeight: video ? 270 : 105)
            HStack(spacing: 10) {
                Button("15 Sekunden zurück", systemImage: "gobackward.15") { seek(max(0, position - 15)) }.labelStyle(
                    .iconOnly)
                Button("30 Sekunden vor", systemImage: "goforward.30") { seek(position + 30) }.labelStyle(.iconOnly)
                Picker("Geschwindigkeit", selection: $speed) {
                    ForEach([Float(0.75), 1, 1.25, 1.5, 2], id: \.self) { rate in Text(rate.formatted() + "×").tag(rate)
                    }
                }.labelsHidden().fixedSize().onChange(of: speed) { _, rate in
                    player.defaultRate = rate
                    if player.rate > 0 { player.rate = rate }
                }
                Spacer()
                if !item["captions"].array.isEmpty {
                    Picker("Untertitel", selection: $selection) {
                        Text("Aus").tag("")
                        ForEach(item["captions"].array, id: \.id) { caption in
                            Text(caption.name.nonempty ?? caption["language"].string).tag(caption.id)
                        }
                    }.fixedSize()
                }
            }
            if let issue { Text(issue).font(.callout).foregroundStyle(.secondary) }
            if pausedForFailure { ActionButton("Wiedergabe fortsetzen") { try await refresh() }.disabled(renew) }
            ForEach(item["chapters"].array, id: \.chapterStart) { chapter in
                let seconds = Double(chapter.chapterStart) / 1000
                let active =
                    item["chapters"].array.last { Double($0.chapterStart) / 1000 <= position }?.chapterStart
                    == chapter.chapterStart
                Button {
                    seek(seconds)
                } label: {
                    HStack {
                        Image(systemName: active ? "play.fill" : "play")
                        Text(chapter.name)
                        Spacer()
                        Text(Duration.milliseconds(chapter.chapterStart).formatted(.time(pattern: .minuteSecond)))
                            .monospacedDigit()
                    }
                }.buttonStyle(.borderless)
            }
        }.task(id: selection + "|" + token) {
            track = nil
            subtitle = ""
            issue = nil
            guard !selection.isEmpty else { return }
            do {
                let loaded = try await SubtitleTrack.load(media: item.id, caption: selection, token: token)
                try Task.checkCancellation()
                track = loaded
            } catch { if !Task.isCancelled { issue = "Untertitel konnten nicht geladen werden." } }
        }.task(id: item.id) { await observe() }
            .onDisappear {
                player.pause()
                Task { await save() }
            }
    }
    private func seek(_ seconds: Double) {
        lastPosition = nil
        let duration = player.currentItem?.duration.seconds ?? .nan
        let target = duration.isFinite ? min(duration, seconds) : seconds
        player.seek(to: CMTime(seconds: max(0, target), preferredTimescale: 1000))
    }
    private func observe() async {
        var lastSave = Date.now
        while !Task.isCancelled {
            let value = player.currentTime().seconds
            if value.isFinite && value >= 0 {
                if let previous = lastPosition, player.timeControlStatus == .playing, value > previous,
                    value - previous < 2
                {
                    played += value - previous
                }
                lastPosition = value
                if Int(position) != Int(value) { position = value.rounded(.down) }
                subtitle = track?.text(at: value) ?? ""
            }
            if !renew && !pausedForFailure && player.currentItem?.status == .failed {
                if Date.now.timeIntervalSince(lastRenewal) > 60 {
                    do { try await refresh() } catch { pausedForFailure = true }
                } else {
                    pausedForFailure = true
                }
            }
            if Date.now.timeIntervalSince(lastSave) >= 15 && played >= 1 {
                lastSave = .now
                await save()
            }
            do { try await Task.sleep(for: .milliseconds(track == nil ? 350 : 100)) } catch { return }
        }
    }
    private func save() async {
        let elapsed = player.currentTime().seconds
        guard elapsed.isFinite, elapsed > 0, elapsed < 864000 else { return }
        let watched = Int(played)
        let playback = token
        played -= Double(watched)
        _ = try? await session.api.record(
            "/library/progress/" + item.id.segment, .put, ["position_ms": Int(elapsed * 1000)])
        if watched > 0, !playback.isEmpty {
            _ = try? await session.api.record(
                "/media/" + item.id.segment + "/playback", .post, ["playback_token": playback, "seconds": watched])
        }
    }
    private func refresh() async throws {
        guard !renew else { return }
        renew = true
        defer { renew = false }
        let current = position
        let access = try await session.api.record("/media/" + item.id.segment + "/link", .post)
        guard let url = access.mediaURL else { throw APIError.unexpected }
        try Task.checkCancellation()
        lastRenewal = .now
        link = access
        lastPosition = nil
        player.replaceCurrentItem(with: AVPlayerItem(url: url))
        await player.seek(to: CMTime(seconds: current, preferredTimescale: 1000))
        guard !Task.isCancelled else { return }
        player.playImmediately(atRate: speed)
        pausedForFailure = false
    }
}
extension Record {
    fileprivate var chapterStart: Int { self["starts_at_ms"].number }
}
