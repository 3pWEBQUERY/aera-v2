import AVFoundation
@preconcurrency import ScreenCaptureKit
import SwiftUI
@preconcurrency import WebRTC

enum MacCallRole {
    static func valid(_ value: String, group: Bool) -> Bool {
        value == "creator" || (group ? UUID(uuidString: value) != nil : value == "fan")
    }

    static func offers(_ me: String, to other: String, group: Bool) -> Bool {
        guard me != other, valid(me, group: group), valid(other, group: group) else { return false }
        return me == "creator" || (group && other != "creator" && me < other)
    }
}

struct MacGuestTile: View {
    let track: RTCVideoTrack
    let name: String
    let media: Record?
    var body: some View {
        ZStack {
            Color.black
            if let media, !media["camera"].bool && !media["screen"].bool {
                Image(systemName: "video.slash").font(.largeTitle)
            } else {
                VideoSurface(track: track)
            }
        }.aspectRatio(media?["screen"].bool == true ? 1.6 : 1, contentMode: .fit)
            .overlay(alignment: .bottomLeading) {
                HStack {
                    Text(name)
                    if media?["microphone"].bool == false { Image(systemName: "mic.slash.fill") }
                    if media?["screen"].bool == true { Image(systemName: "display") }
                }.padding(8).background(.black.opacity(0.5))
            }
    }
}

private final class ScreenFrames: NSObject, SCStreamOutput {
    let source: RTCVideoSource
    let capturer: RTCVideoCapturer
    init(_ source: RTCVideoSource) {
        self.source = source
        self.capturer = RTCVideoCapturer(delegate: source)
    }
    func stream(_ stream: SCStream, didOutputSampleBuffer sample: CMSampleBuffer, of type: SCStreamOutputType) {
        guard type == .screen, sample.isValid, let image = sample.imageBuffer,
            let info = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false)
                as? [[SCStreamFrameInfo: Any]],
            let status = info.first?[.status] as? Int, status == SCFrameStatus.complete.rawValue
        else { return }
        let frame = RTCVideoFrame(
            buffer: RTCCVPixelBuffer(pixelBuffer: image), rotation: ._0,
            timeStampNs: Int64(DispatchTime.now().uptimeNanoseconds))
        source.capturer(capturer, didCapture: frame)
    }
}

/// Only the user's selection in the system picker can supply frames to the call.
@MainActor @Observable final class MacScreenShare: NSObject, SCContentSharingPickerObserver, SCStreamDelegate {
    private static weak var current: MacScreenShare?
    private weak var call: MemberCall?
    private var stream: SCStream?
    private var frames: ScreenFrames?
    private(set) var active = false

    func present(call: MemberCall) {
        guard call.canShare, !active else { return }
        guard Self.current == nil else {
            call.status = "Es läuft bereits eine Bildschirmfreigabe."
            return
        }
        Self.current = self
        self.call = call
        active = true
        let picker = SCContentSharingPicker.shared
        picker.add(self)
        picker.isActive = true
        picker.present()
    }
    func finish() {
        guard active else { return }
        active = false
        Self.current = nil
        SCContentSharingPicker.shared.remove(self)
        SCContentSharingPicker.shared.isActive = false
        call?.stopSharing()
        call = nil
        if let stream { Task { try? await stream.stopCapture() } }
        stream = nil
        frames = nil
    }
    nonisolated func contentSharingPicker(_ picker: SCContentSharingPicker, didCancelFor stream: SCStream?) {
        Task { @MainActor in if self.stream == nil { finish() } }
    }
    nonisolated func contentSharingPickerStartDidFailWithError(_ error: Error) {
        Task { @MainActor in
            call?.status = "Bildschirmfreigabe nicht verfügbar."
            finish()
        }
    }
    nonisolated func stream(_ stream: SCStream, didStopWithError error: Error) {
        Task { @MainActor in if self.stream === stream { finish() } }
    }
    nonisolated func contentSharingPicker(
        _ picker: SCContentSharingPicker, didUpdateWith filter: SCContentFilter, for stream: SCStream?
    ) {
        Task { @MainActor in
            guard active, let call, call.canShare, stream === self.stream else { return }
            let config = SCStreamConfiguration()
            let size = filter.contentRect.size
            let scale = min(1600 / max(1, size.width), 1000 / max(1, size.height), CGFloat(filter.pointPixelScale))
            config.width = max(2, Int(size.width * scale / 2) * 2)
            config.height = max(2, Int(size.height * scale / 2) * 2)
            config.minimumFrameInterval = CMTime(value: 1, timescale: 15)
            config.pixelFormat = kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange
            config.capturesAudio = false
            config.queueDepth = 3
            do {
                if let stream {
                    try await stream.updateContentFilter(filter)
                    try await stream.updateConfiguration(config)
                } else {
                    let output = ScreenFrames(call.screenSource())
                    let chosen = SCStream(filter: filter, configuration: config, delegate: self)
                    self.frames = output
                    self.stream = chosen
                    try chosen.addStreamOutput(
                        output, type: .screen, sampleHandlerQueue: DispatchQueue(label: "com.ovateo.share"))
                    try await chosen.startCapture()
                    guard active, self.stream === chosen, call.canShare else {
                        try? await chosen.stopCapture()
                        return
                    }
                    call.shareTrack(output.source)
                }
            } catch {
                call.status = "Die Freigabe konnte nicht gestartet werden."
                finish()
            }
        }
    }
}

struct MacCallWindow {
    let row: Record
    let group: Bool
    enum Phase { case early, open, closed }
    func phase(_ now: Date) -> Phase {
        guard [group ? "published" : "booked", "completed"].contains(row["status"].string),
            let opens = row["room_opens_at"].string.apiDate, let closes = row["room_closes_at"].string.apiDate,
            !group || row["side"].string == "creator" || ["booked", "completed"].contains(row["seat"]["status"].string)
        else { return .closed }
        if now < opens { return .early }
        return now <= closes ? .open : .closed
    }
    @MainActor static func load(_ route: String, group: Bool, api: API) async throws -> MacCallWindow {
        let parts = route.split(separator: "/")
        guard parts.count == 2, parts.first == (group ? "group-sessions" : "bookings"),
            UUID(uuidString: String(parts[1])) != nil
        else { throw APIError.rejected }
        let row = try await api.record(route)
        guard row.id.lowercased() == String(parts[1]).lowercased() else { throw APIError.unexpected }
        return MacCallWindow(row: row, group: group)
    }
    @MainActor static func moderate(_ api: API, route: String, seat: String, remove: Bool) async throws {
        guard UUID(uuidString: seat) != nil, route.hasPrefix("/group-sessions/") else { throw APIError.rejected }
        _ = try await api.record(route + "/room/" + (remove ? "remove" : "mute"), .post, ["seat_id": seat])
    }
}

struct MacCallClock: View {
    let window: MacCallWindow
    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            HStack(spacing: 12) {
                Text(window.row.name).font(.headline).lineLimit(1)
                if let start = window.row["starts_at"].string.apiDate, let end = window.row["ends_at"].string.apiDate {
                    switch window.phase(context.date) {
                    case .closed: Text("Dieser Raum ist geschlossen.")
                    case .early:
                        Text("Raum öffnet um")
                        Text(window.row["room_opens_at"].date)
                    case .open:
                        if context.date < start {
                            Text("Beginn")
                            Text(timerInterval: context.date...start, countsDown: true)
                        } else if context.date < end {
                            Text("Verbleibende Zeit")
                            Text(timerInterval: context.date...end, countsDown: true)
                        } else {
                            Text("Die Zeit ist um.")
                        }
                    }
                }
            }.font(.callout).monospacedDigit().fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// The stock factory stays in use until this call explicitly selects a named microphone.
@MainActor final class MacCallInput {
    private let adapter = OvateoCallAudio()
    static var devices:[String:String] { OvateoCallAudio.inputNames() }
    var selected:String { adapter.selectedInput }
    var initialized:Bool { adapter.isInitialized }
    var capturing:Bool { adapter.isCapturing }
    func makeFactory() -> RTCPeerConnectionFactory { adapter.makeFactory() }
    func select(_ uid:String) -> Bool { adapter.selectInput(uid) }
    func capture(_ enabled:Bool) -> Bool { adapter.enableCapture(enabled) }
}
