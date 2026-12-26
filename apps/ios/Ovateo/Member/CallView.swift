import SwiftUI
import AVFoundation
@preconcurrency import WebRTC

struct CallView: View {
    let route: String
    let group: Bool
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var call = MemberCall()
    @State private var joined = false
    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            VStack(spacing: 20) {
                Text(call.status).font(.headline).padding(.top)
                ScrollView {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 165))]) {
                        ForEach(call.remote.keys.sorted(), id: \.self) { key in
                            if let track = call.remote[key] {
                                VideoSurface(track: track).aspectRatio(0.8, contentMode: .fit)
                                    .overlay(alignment: .bottomLeading) { Text(call.names[key] ?? "").padding(8).background(.black.opacity(0.5)) }
                            }
                        }
                        if let local = call.local, call.camera {
                            VideoSurface(track: local).aspectRatio(0.8, contentMode: .fit).scaleEffect(x: -1)
                                .overlay(alignment: .bottomLeading) { Text("Du").padding(8).background(.black.opacity(0.5)) }
                        }
                    }.padding()
                }
                .overlay {
                    if call.remote.isEmpty && (call.local == nil || !call.camera) {
                        Image(systemName: group ? "person.3.fill" : "video.fill")
                            .font(.system(size: 42))
                            .frame(width: 110, height: 110)
                            .background(.indigo.opacity(0.45), in: Circle())
                            .accessibilityHidden(true)
                    }
                }
                if !joined {
                    Text("Du kannst Mikrofon und Kamera vor dem Beitritt ausschalten.")
                        .multilineTextAlignment(.center).font(.subheadline).foregroundStyle(.white.opacity(0.8))
                    Button(call.ended ? "Erneut beitreten" : "Jetzt beitreten") { joined = true }.buttonStyle(.borderedProminent)
                }
                HStack(spacing: 20) {
                    Button("Mikrofon", systemImage: call.audio ? "mic.fill" : "mic.slash.fill") { call.toggleAudio() }
                        .accessibilityValue(call.audio ? "Ein" : "Aus")
                    Button("Kamera", systemImage: call.camera ? "video.fill" : "video.slash.fill") { call.toggleCamera() }
                        .accessibilityValue(call.camera ? "Ein" : "Aus")
                    Button("Verlassen", systemImage: "phone.down.fill") { call.stop(); dismiss() }.tint(.red)
                }.buttonStyle(.borderedProminent).buttonBorderShape(.circle).labelStyle(.iconOnly).font(.title2)
            }.foregroundStyle(.white).padding()
        }
        .task(id: joined) {
            guard joined else { return }
            await call.join(route: route, group: group, api: session.api)
            if !Task.isCancelled { joined = false }
        }
        .onDisappear { call.stop() }
    }
}

private struct VideoSurface: UIViewRepresentable {
    let track: RTCVideoTrack
    final class Coordinator { var track: RTCVideoTrack? }
    func makeCoordinator() -> Coordinator { Coordinator() }
    func makeUIView(context: Context) -> RTCMTLVideoView {
        let view = RTCMTLVideoView()
        view.videoContentMode = .scaleAspectFit
        return view
    }
    func updateUIView(_ view: RTCMTLVideoView, context: Context) {
        guard context.coordinator.track !== track else { return }
        context.coordinator.track?.remove(view)
        context.coordinator.track = track
        track.add(view)
    }
    static func dismantleUIView(_ view: RTCMTLVideoView, coordinator: Coordinator) { coordinator.track?.remove(view) }
}

/// Serialize changes to the shared audio session away from SwiftUI. A delayed
/// hang-up must not turn off audio for a call that has already reconnected.
private actor CallAudio {
    static let shared = CallAudio()
    private var owner: String?

    func activate(_ id: String) throws {
        try Task.checkCancellation()
        let sound = AVAudioSession.sharedInstance()
        try sound.setCategory(.playAndRecord, mode: .videoChat, options: [.defaultToSpeaker, .allowBluetoothHFP])
        try sound.setActive(true)
        owner = id
    }

    func deactivate(_ id: String) {
        guard owner == id else { return }
        owner = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}

@MainActor @Observable private final class MemberCall: NSObject, RTCPeerConnectionDelegate {
    private static let factory: RTCPeerConnectionFactory = {
        RTCInitializeSSL()
        return RTCPeerConnectionFactory(encoderFactory: RTCDefaultVideoEncoderFactory(), decoderFactory: RTCDefaultVideoDecoderFactory())
    }()
    private var windowID = UUID().uuidString.lowercased()
    private var path = ""
    private var api: API?
    private var me = ""
    private var group = false
    private var socket: URLSessionWebSocketTask?
    private var capture: RTCCameraVideoCapturer?
    private var mic: RTCAudioTrack?
    private var peers: [String: RTCPeerConnection] = [:]
    private var participants: [String: String] = [:]
    private var early: [String: [RTCIceCandidate]] = [:]
    private var servers: [RTCIceServer] = []
    private var constraints: RTCMediaConstraints { RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil) }
    var audio = true
    var camera = true
    var local: RTCVideoTrack?
    var remote = [String: RTCVideoTrack]()
    var names = [String: String]()
    var status = "Bereit für den Call"
    private(set) var ended = false
    private var soundActive = false

    func toggleAudio() {
        if mic != nil && !audio && AVCaptureDevice.authorizationStatus(for: .audio) != .authorized {
            Task { if await AVCaptureDevice.requestAccess(for: .audio) { audio = true; mic?.isEnabled = true } }
        } else { audio.toggle(); mic?.isEnabled = audio }
    }
    func toggleCamera() {
        camera.toggle()
        local?.isEnabled = camera
        if local != nil {
            if camera { Task { await startCamera() } } else { capture?.stopCapture(completionHandler: nil) }
        }
    }
    private func startCamera() async {
        guard await AVCaptureDevice.requestAccess(for: .video), camera, let capture,
              let device = RTCCameraVideoCapturer.captureDevices().first(where: { $0.position == .front }),
              let format = RTCCameraVideoCapturer.supportedFormats(for: device).min(by: {
                  abs(CMVideoFormatDescriptionGetDimensions($0.formatDescription).width - 640)
                  < abs(CMVideoFormatDescriptionGetDimensions($1.formatDescription).width - 640)
              }) else { camera = false; local?.isEnabled = false; return }
        do { try await capture.startCapture(with: device, format: format, fps: min(24, Int(format.videoSupportedFrameRateRanges.first?.maxFrameRate ?? 24))) }
        catch { camera = false; local?.isEnabled = false; status = "Kamera nicht verfügbar" }
    }

    private func startMedia() async throws {
        guard !ended else { throw CancellationError() }
        if audio {
            let allowed = await AVCaptureDevice.requestAccess(for: .audio)
            audio = audio && allowed
        }
        try Task.checkCancellation()
        let id = windowID
        try await CallAudio.shared.activate(id)
        guard !ended, windowID == id, !Task.isCancelled else {
            await CallAudio.shared.deactivate(id)
            throw CancellationError()
        }
        soundActive = true
        mic = Self.factory.audioTrack(withTrackId: "ovateo-mic")
        mic?.isEnabled = audio
        let video = Self.factory.videoSource()
        capture = RTCCameraVideoCapturer(delegate: video)
        local = Self.factory.videoTrack(with: video, trackId: "ovateo-camera")
        local?.isEnabled = camera
        if camera { await startCamera() }
        try Task.checkCancellation()
    }

    func join(route: String, group: Bool, api: API) async {
        ended = false
        windowID = UUID().uuidString.lowercased()
        self.path = route; self.api = api; self.group = group
        status = "Verbindung wird aufgebaut …"
        do {
            let room = try await api.record(path + "/room")
            me = room.text("me", "side")
            guard (group ? me != "creator" : me == "fan"), !me.isEmpty, let transport = api.transport as? OvateoTransport else { throw APIError.rejected }
            servers = room["ice_servers"].array.map { server in
                let urls = server["urls"]
                return RTCIceServer(urlStrings: urls.string.isEmpty ? urls.array.map(\.string) : [urls.string],
                                    username: server["username"].string.nonempty, credential: server["credential"].string.nonempty)
            }
            try await startMedia()
            let ws = try transport.socket("/v1" + path + "/live?session=" + windowID)
            socket = ws
            ws.resume()
            status = "Warte auf weitere Teilnehmende …"
            while !Task.isCancelled {
                let message = try await ws.receive()
                switch message {
                case .string(let string): try await receive(Record(data: Data(string.utf8)))
                case .data(let data): try await receive(Record(data: data))
                @unknown default: break
                }
            }
        } catch {
            if !Task.isCancelled && !ended { status = "Verbindung beendet. Du kannst dem Call erneut beitreten." }
            stop()
        }
    }
    func stop() {
        ended = true
        socket?.cancel(with: .normalClosure, reason: nil)
        socket = nil
        peers.values.forEach { $0.close() }
        peers.removeAll(); remote.removeAll(); participants.removeAll()
        names.removeAll(); early.removeAll(); servers.removeAll()
        mic?.isEnabled = false
        local?.isEnabled = false
        capture?.stopCapture(completionHandler: nil)
        capture = nil; local = nil; mic = nil; api = nil
        if soundActive {
            soundActive = false
            let id = windowID
            Task { await CallAudio.shared.deactivate(id) }
        }
    }
    private func send(_ who: String, _ kind: String, data: [String: Any]? = nil) async throws {
        var signal: [String: Any] = ["session":windowID, "kind":kind]
        if let data { signal["data"] = data }
        let body: [String: Any] = group ? ["to": who, "signal": signal] : signal
        _ = try await api?.record(path + "/signals", .post, body)
    }
    private func receive(_ event: Record) async throws {
        let kind = event["kind"].string, who = event["from"].string, window = event["session"].string
        if kind == "mute" && who == "creator" { mic?.isEnabled = false; audio = false; return }
        if kind == "removed" && event["person"].string == me { stop(); status = "Teilnahme beendet"; return }
        guard !who.isEmpty, who != me, group || who == "creator", !window.isEmpty else { return }
        if kind == "leave" {
            if participants[who] == window {
                peers.removeValue(forKey: who)?.close(); participants[who] = nil; remote[who] = nil; early[who] = nil
            }
            if peers.isEmpty { status = "Warte auf weitere Teilnehmende …" }
            return
        }
        if kind == "join" { try await send(who, "here") }
        let offers = group && who != "creator" && me < who
        if participants[who] != window {
            if participants[who] != nil && kind != "join" && kind != "here" { return }
            peers.removeValue(forKey: who)?.close()
            remote[who] = nil
            early[who] = nil
            let config = RTCConfiguration()
            config.iceServers = servers
            if !servers.isEmpty { config.iceTransportPolicy = .relay }
            config.sdpSemantics = .unifiedPlan
            guard let pc = Self.factory.peerConnection(with: config, constraints: constraints, delegate: self) else { throw APIError.unexpected }
            peers[who] = pc; participants[who] = window; names[who] = event["name"].string.nonempty ?? "Creator"
            if let mic { pc.add(mic, streamIds: ["ovateo"]) }
            if let local { pc.add(local, streamIds: ["ovateo"]) }
            if offers { try await offer(pc, who) }
        }
        guard let pc = peers[who] else { return }
        let data = event["data"]
        switch kind {
        case "restart" where offers: pc.restartIce(); try await offer(pc, who)
        case "description":
            let type = data["type"].string
            guard type == (offers ? "answer" : "offer") else { return }
            try await pc.setRemoteDescription(RTCSessionDescription(type: offers ? .answer : .offer, sdp: data["sdp"].string))
            if !offers {
                let answer = try await pc.answer(for: constraints)
                try await pc.setLocalDescription(answer)
                try await send(who, "description", data: ["type":"answer", "sdp":answer.sdp])
            }
            for candidate in early.removeValue(forKey: who) ?? [] { try? await pc.add(candidate) }
        case "candidate":
            let value = RTCIceCandidate(sdp: data["candidate"].string, sdpMLineIndex: Int32(clamping: data["sdpMLineIndex"].number), sdpMid: data["sdpMid"].string.nonempty)
            if pc.remoteDescription == nil { early[who, default: []].append(value) }
            else { try? await pc.add(value) }
        default: break
        }
    }
    private func offer(_ pc: RTCPeerConnection, _ who: String) async throws {
        let offer = try await pc.offer(for: constraints)
        try await pc.setLocalDescription(offer)
        try await send(who, "description", data: ["type":"offer","sdp":offer.sdp])
    }
    nonisolated func peerConnection(_ pc: RTCPeerConnection, didGenerate candidate: RTCIceCandidate) {
        Task { @MainActor in
            guard let who = peers.first(where: { $0.value === pc })?.key else { return }
            try? await send(who, "candidate", data: ["candidate":candidate.sdp, "sdpMid":candidate.sdpMid as Any? ?? NSNull(), "sdpMLineIndex":candidate.sdpMLineIndex])
        }
    }
    nonisolated func peerConnection(_ pc: RTCPeerConnection, didChange state: RTCIceConnectionState) {
        Task { @MainActor in
            guard let who = peers.first(where: { $0.value === pc })?.key else { return }
            if state == .connected || state == .completed { status = "Verbunden" }
            if state == .failed {
                status = "Verbindung wird erneuert …"
                if group && who != "creator" && me < who {
                    pc.restartIce()
                    try? await offer(pc, who)
                } else { try? await send(who, "restart") }
            }
        }
    }
    nonisolated func peerConnection(_ pc: RTCPeerConnection, didAdd stream: RTCMediaStream) {
        Task { @MainActor in
            if let who = peers.first(where: { $0.value === pc })?.key { remote[who] = stream.videoTracks.first }
        }
    }
    nonisolated func peerConnection(_ pc: RTCPeerConnection, didAdd receiver: RTCRtpReceiver, streams: [RTCMediaStream]) {
        Task { @MainActor in
            if let who = peers.first(where: { $0.value === pc })?.key, let video = receiver.track as? RTCVideoTrack { remote[who] = video }
        }
    }
    nonisolated func peerConnection(_ pc: RTCPeerConnection, didStartReceivingOn transceiver: RTCRtpTransceiver) {
        Task { @MainActor in
            if let who = peers.first(where: { $0.value === pc })?.key, let video = transceiver.receiver.track as? RTCVideoTrack { remote[who] = video }
        }
    }
    nonisolated func peerConnection(_ pc: RTCPeerConnection, didChange state: RTCSignalingState) {}
    nonisolated func peerConnection(_ pc: RTCPeerConnection, didRemove stream: RTCMediaStream) {}
    nonisolated func peerConnectionShouldNegotiate(_ pc: RTCPeerConnection) {}
    nonisolated func peerConnection(_ pc: RTCPeerConnection, didChange state: RTCIceGatheringState) {}
    nonisolated func peerConnection(_ pc: RTCPeerConnection, didRemove candidates: [RTCIceCandidate]) {}
    nonisolated func peerConnection(_ pc: RTCPeerConnection, didOpen channel: RTCDataChannel) {}
}
