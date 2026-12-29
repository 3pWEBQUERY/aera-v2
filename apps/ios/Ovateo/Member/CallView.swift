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
    #if os(macOS)
    @State private var sharing = MacScreenShare()
    @State private var window: MacCallWindow?
    @State private var windowError: String?
    @State private var cameras: [AVCaptureDevice] = []
    @State private var checking = false
    @State private var microphones = [String:String]()
    @State private var reconnectInput: String?
    @State private var reconnect = false
    private var microphonePicker: some View {
        HStack {
            Picker("Mikrofon",selection:Binding(get:{ call.inputID },set:{ uid in
                guard uid != call.inputID else { return }
                if joined && call.needsInputReconnect { reconnectInput = uid }
                else { call.changeInput(uid) }
            })) {
                Text("Standard").tag("")
                ForEach(microphones.keys.sorted(),id:\.self) { key in Text(microphones[key] ?? "").tag(key) }
                if !call.inputID.isEmpty && microphones[call.inputID] == nil {
                    Text("Nicht verbunden").tag(call.inputID)
                }
            }.frame(maxWidth:320)
            Button("Aktualisieren",systemImage:"arrow.clockwise") {
                microphones = MacCallInput.devices
            }.labelStyle(.iconOnly)
        }
        .disabled(joined && !call.canShare)
        .confirmationDialog("Mikrofon wechseln?", isPresented:Binding(
            get:{ reconnectInput != nil },set:{ if !$0 {reconnectInput=nil} }
        ), titleVisibility:.visible,presenting:reconnectInput) { uid in
            Button("Erneut beitreten") {
                guard call.canShare, MacCallInput.devices[uid] != nil else {return}
                sharing.finish()
                call.changeInput(uid)
                reconnect = true
                call.stop()
            }
        } message:{ _ in
            Text("Der Call verbindet sich neu. Eine laufende Bildschirmfreigabe endet.")
        }
    }
    private func loadWindow() async {
        do {
            window = try await MacCallWindow.load(route, group: group, api: session.api)
            windowError = nil
        } catch { if !Task.isCancelled { windowError = error.localizedDescription } }
    }
    #endif
    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            VStack(spacing: 20) {
                #if os(macOS)
                if let window { MacCallClock(window: window) }
                if let windowError { Retry(error: windowError, action: loadWindow) }
                #endif
                #if os(macOS)
                Text(LocalizedStringKey(call.status)).font(.headline).padding(.top)
                #else
                Text(call.status).font(.headline).padding(.top)
                #endif
                ScrollView {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 165))]) {
                        #if os(macOS)
                        if let share = call.shared {
                            VideoSurface(track: share).aspectRatio(1.6, contentMode: .fit)
                                .overlay(alignment: .bottomLeading) { Text("Deine Freigabe").padding(8).background(.black.opacity(0.5)) }
                        }
                        #endif
                        ForEach(call.remote.keys.sorted(), id: \.self) { key in
                            #if os(macOS)
                            if let track = call.remote[key] {
                                MacGuestTile(track: track, name: call.names[key] ?? "", media: call.media[key])
                            }
                            #else
                            if let track = call.remote[key] {
                                VideoSurface(track: track).aspectRatio(0.8, contentMode: .fit)
                                    .overlay(alignment: .bottomLeading) { Text(call.names[key] ?? "").padding(8).background(.black.opacity(0.5)) }
                            }
                            #endif
                        }
                        if let local = call.local, call.camera {
                            VideoSurface(track: local).aspectRatio(0.8, contentMode: .fit).scaleEffect(x: -1)
                                .overlay(alignment: .bottomLeading) { Text("Du").padding(8).background(.black.opacity(0.5)) }
                        }
                    }.padding()
                }
                .overlay {
                    if call.needsPlaceholder {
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
                    #if os(macOS)
                    TimelineView(.periodic(from: .now, by: 1)) { clock in
                        if window?.phase(clock.date) == .open {
                            HStack {
                                if !cameras.isEmpty {
                                    Picker("Kamera", selection: $call.cameraID) {
                                        Text("Standard").tag("")
                                        ForEach(cameras, id: \.uniqueID) { Text($0.localizedName).tag($0.uniqueID) }
                                    }.frame(maxWidth: 255).disabled(call.local != nil)
                                }
                                Button(call.local == nil ? "Kamera testen" : "Vorschau beenden") {
                                    if call.local != nil { call.endPreview() }
                                    else {
                                        checking = true
                                        Task {
                                            await call.preview()
                                            cameras = RTCCameraVideoCapturer.captureDevices()
                                            checking = false
                                        }
                                    }
                                }.disabled(checking)
                                Button(call.ended ? "Erneut beitreten" : "Jetzt beitreten") {
                                    call.endPreview()
                                    joined = true
                                }.buttonStyle(.borderedProminent).disabled(checking)
                            }
                        }
                    }
                    #else
                    Button(call.ended ? "Erneut beitreten" : "Jetzt beitreten") { joined = true }.buttonStyle(.borderedProminent)
                    #endif
                }
                #if os(macOS)
                microphonePicker
                if joined, call.canShare {
                    HStack {
                        Button(sharing.active ? "Freigabe beenden" : "Bildschirm teilen …", systemImage: "rectangle.on.rectangle") {
                            if sharing.active { sharing.finish() } else { sharing.present(call: call) }
                        }
                        if call.isHost {
                            Menu("Teilnehmende (\(call.names.count))") {
                                ForEach(call.names.keys.sorted(), id: \.self) { id in
                                    Menu(call.names[id] ?? "Gast") {
                                        Button("Mikrofon stummschalten") { Task { await call.moderate(id, remove: false) } }
                                        Button("Aus Anruf entfernen …", role: .destructive) { call.pendingRemoval = id }
                                    }
                                }
                            }.fixedSize().disabled(call.names.isEmpty)
                        }
                    }
                    .confirmationDialog("Gast für die restliche Sitzung entfernen?", isPresented: Binding(
                        get: { call.pendingRemoval != nil }, set: { if !$0 { call.pendingRemoval = nil } }
                    ), titleVisibility: .visible, presenting: call.pendingRemoval) { id in
                        Button("Entfernen", role: .destructive) { Task { await call.moderate(id, remove: true) } }
                    } message: { id in Text(call.names[id] ?? "Gast") }
                }
                #endif
                HStack(spacing: 20) {
                    Button("Mikrofon", systemImage: call.audio ? "mic.fill" : "mic.slash.fill") { call.toggleAudio() }
                        .accessibilityValue(call.audio ? "Ein" : "Aus")
                    Button("Kamera", systemImage: call.camera ? "video.fill" : "video.slash.fill") { call.toggleCamera() }
                        .accessibilityValue(call.camera ? "Ein" : "Aus")
                    Button("Verlassen", systemImage: "phone.down.fill") {
                        #if os(macOS)
                        if joined { sharing.finish(); call.stop(); call.status = "Verbindung beendet. Du kannst dem Call erneut beitreten." }
                        else { call.stop(); dismiss() }
                        #else
                        call.stop(); dismiss()
                        #endif
                    }.tint(.red)
                }.buttonStyle(.borderedProminent).buttonBorderShape(.circle).labelStyle(.iconOnly).font(.title2)
            }.foregroundStyle(.white).padding()
        }
        #if os(macOS)
        .task(id: route) {
            microphones = MacCallInput.devices
            cameras = RTCCameraVideoCapturer.captureDevices()
            await loadWindow()
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(15)) } catch { return }
                await loadWindow()
                if window?.phase(.now) == .closed {
                    sharing.finish()
                    call.stop()
                    return
                }
            }
        }
        #endif
        .task(id: joined) {
            guard joined else { return }
            #if os(macOS)
            let activity = ProcessInfo.processInfo.beginActivity(options: [.idleDisplaySleepDisabled], reason: "Ovateo Video-Call")
            defer { ProcessInfo.processInfo.endActivity(activity) }
            repeat {
                reconnect = false
                await call.join(route: route, group: group, api: session.api)
                sharing.finish()
            } while reconnect && !Task.isCancelled && window?.phase(.now) == .open
            #else
            await call.join(route: route, group: group, api: session.api)
            #endif
            if !Task.isCancelled { joined = false }
        }
        .onDisappear {
            #if os(macOS)
            sharing.finish()
            #endif
            call.stop()
        }
    }
}

#if os(iOS)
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

#endif

/// Serialize changes to the shared audio session away from SwiftUI. A delayed
/// hang-up must not turn off audio for a call that has already reconnected.
private actor CallAudio {
    static let shared = CallAudio()
    private var owner: String?

    func activate(_ id: String) throws {
        try Task.checkCancellation()
        #if os(iOS)
        let sound = AVAudioSession.sharedInstance()
        try sound.setCategory(.playAndRecord, mode: .videoChat, options: [.defaultToSpeaker, .allowBluetoothHFP])
        try sound.setActive(true)
        #endif
        owner = id
    }

    func deactivate(_ id: String) {
        guard owner == id else { return }
        owner = nil
        #if os(iOS)
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        #endif
    }
}

@MainActor @Observable final class MemberCall: NSObject, RTCPeerConnectionDelegate {
    private static let defaultFactory: RTCPeerConnectionFactory = {
        RTCInitializeSSL()
        return RTCPeerConnectionFactory(encoderFactory: RTCDefaultVideoEncoderFactory(), decoderFactory: RTCDefaultVideoDecoderFactory())
    }()
    private var factory: RTCPeerConnectionFactory {
        #if os(macOS)
        if let inputFactory { return inputFactory }
        #endif
        return Self.defaultFactory
    }
    #if os(macOS)
    private var inputFactory: RTCPeerConnectionFactory?
    private var input: MacCallInput?
    private(set) var inputID = ""
    var needsInputReconnect: Bool { input == nil }
    func changeInput(_ uid: String) {
        if let input, !input.select(uid) { status = "Mikrofon nicht verfügbar"; return }
        inputID = uid
    }
    #endif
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
    var audio = true {
        didSet {
            #if os(macOS)
            if let input, !input.capture(audio) { audio = false; status = "Mikrofon nicht verfügbar" }
            #endif
            updatePresence()
        }
    }
    var camera = true { didSet { updatePresence() } }
    var needsPlaceholder: Bool {
        #if os(macOS)
        if shared != nil { return false }
        #endif
        return remote.isEmpty && (local == nil || !camera)
    }
    #if os(macOS)
    var cameraID = ""
    func preview() async {
        guard !canShare, capture == nil else { return }
        let source = factory.videoSource()
        capture = RTCCameraVideoCapturer(delegate: source)
        local = factory.videoTrack(with: source, trackId: "ovateo-preview")
        camera = true
        await startCamera()
    }
    func endPreview() {
        guard !canShare else { return }
        local?.isEnabled = false
        capture?.stopCapture(completionHandler: nil)
        local = nil
        capture = nil
    }
    var canShare: Bool { socket != nil && !ended }
    var isHost: Bool { group && me == "creator" }
    var pendingRemoval: String?
    var shared: RTCVideoTrack?
    var media = [String: Record]()
    private var presence = [String: RTCDataChannel]()
    func screenSource() -> RTCVideoSource { factory.videoSource(forScreenCast: true) }
    func shareTrack(_ source: RTCVideoSource) {
        guard canShare else { return }
        shared = factory.videoTrack(with: source, trackId: "ovateo-screen")
        replaceVideo()
    }
    func stopSharing() {
        guard let shared else { return }
        shared.isEnabled = false
        self.shared = nil
        replaceVideo()
    }
    private func replaceVideo() {
        for pc in peers.values {
            pc.senders.first(where: { $0.track?.kind == "video" })?.track = shared ?? local
        }
        updatePresence()
    }
    func moderate(_ id: String, remove: Bool) async {
        guard isHost, canShare, participants[id] != nil, let api, UUID(uuidString: id) != nil else { return }
        do {
            try await MacCallWindow.moderate(api, route: path, seat: id, remove: remove)
            if remove { forget(id) }
        } catch { status = error.localizedDescription }
    }
    #endif
    private func updatePresence() {
        #if os(macOS)
        guard let data = try? JSONSerialization.data(withJSONObject:
            ["camera": camera || shared != nil, "screen": shared != nil, "microphone": audio]) else { return }
        for channel in presence.values where channel.readyState == .open {
            _ = channel.sendData(RTCDataBuffer(data: data, isBinary: false))
        }
        #endif
    }
    private func forget(_ who: String) {
        #if os(macOS)
        presence.removeValue(forKey: who)?.close()
        media[who] = nil
        if pendingRemoval == who { pendingRemoval = nil }
        #endif
        peers.removeValue(forKey: who)?.close()
        participants[who] = nil
        remote[who] = nil
        names[who] = nil
        early[who] = nil
    }
    private func shouldOffer(_ who: String) -> Bool {
        #if os(macOS)
        return MacCallRole.offers(me, to: who, group: group)
        #else
        return group && who != "creator" && me < who
        #endif
    }
    var local: RTCVideoTrack?
    var remote = [String: RTCVideoTrack]()
    var names = [String: String]()
    var status = "Bereit für den Call"
    private(set) var ended = false
    private var soundActive = false

    func toggleAudio() {
        if mic != nil && !audio && AVCaptureDevice.authorizationStatus(for: .audio) != .authorized {
            Task { if await AVCaptureDevice.requestAccess(for: .audio) { audio = true; mic?.isEnabled = audio } }
        } else { audio.toggle(); mic?.isEnabled = audio }
    }
    func toggleCamera() {
        camera.toggle()
        local?.isEnabled = camera
        if local != nil {
            if camera { Task { await startCamera() } } else { capture?.stopCapture(completionHandler: nil) }
        }
    }
    private var cameraDevice: AVCaptureDevice? {
        let devices = RTCCameraVideoCapturer.captureDevices()
        #if os(macOS)
        if !cameraID.isEmpty { return devices.first { $0.uniqueID == cameraID } }
        #endif
        return devices.first(where: { $0.position == .front }) ?? devices.first
    }
    private func startCamera() async {
        guard await AVCaptureDevice.requestAccess(for: .video), camera, let capture,
              let device = cameraDevice,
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
        #if os(macOS)
        if !inputID.isEmpty {
            _ = Self.defaultFactory // initialises WebRTC SSL once for both factories
            let device = MacCallInput()
            guard device.select(inputID), device.capture(audio) else {
                throw EditFailure("Mikrofon nicht verfügbar")
            }
            input = device
            inputFactory = device.makeFactory()
        }
        #endif
        mic = factory.audioTrack(withTrackId: "ovateo-mic")
        mic?.isEnabled = audio
        let video = factory.videoSource()
        capture = RTCCameraVideoCapturer(delegate: video)
        local = factory.videoTrack(with: video, trackId: "ovateo-camera")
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
            #if os(macOS)
            guard MacCallRole.valid(me, group: group), let transport = api.transport as? OvateoTransport else { throw APIError.rejected }
            #else
            guard (group ? me != "creator" : me == "fan"), !me.isEmpty, let transport = api.transport as? OvateoTransport else { throw APIError.rejected }
            #endif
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
            if !Task.isCancelled && !ended {
                #if os(macOS)
                switch error {
                case let failure as EditFailure: status = failure.localizedDescription
                case APIError.service(_, "room_closed"): status = "Dieser Raum ist geschlossen."
                case APIError.service(_, "room_removed"): status = "Teilnahme beendet"
                default: status = "Verbindung beendet. Du kannst dem Call erneut beitreten."
                }
                #else
                status = "Verbindung beendet. Du kannst dem Call erneut beitreten."
                #endif
            }
            stop()
        }
    }
    func stop() {
        ended = true
        #if os(macOS)
        pendingRemoval = nil
        shared?.isEnabled = false; shared = nil
        for channel in presence.values {
            if channel.readyState == .open { _ = channel.sendData(RTCDataBuffer(data: Data("bye".utf8), isBinary: false)) }
            channel.close()
        }
        presence.removeAll()
        media.removeAll()
        #endif
        socket?.cancel(with: .normalClosure, reason: nil)
        socket = nil
        peers.values.forEach { $0.close() }
        peers.removeAll(); remote.removeAll(); participants.removeAll()
        names.removeAll(); early.removeAll(); servers.removeAll()
        mic?.isEnabled = false
        local?.isEnabled = false
        capture?.stopCapture(completionHandler: nil)
        capture = nil; local = nil; mic = nil; api = nil
        #if os(macOS)
        _ = input?.capture(false)
        inputFactory = nil
        input = nil
        #endif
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
        if group && who == "creator" && kind == "mute" { mic?.isEnabled = false; audio = false; return }
        if group && who == "creator" && kind == "removed" {
            let id = event["person"].string
            if id == me { stop(); status = "Teilnahme beendet" } else { forget(id) }
            return
        }
        if who == me, kind == "join", window != windowID { stop(); status = "Auf einem anderen Gerät beigetreten"; return }
        guard !who.isEmpty, who != me, !window.isEmpty else { return }
        #if os(macOS)
        guard MacCallRole.valid(who, group: group) else { return }
        #else
        guard group || who == "creator" else { return }
        #endif
        if kind == "leave" {
            if participants[who] == window { forget(who) }
            if peers.isEmpty { status = "Warte auf weitere Teilnehmende …" }
            return
        }
        if participants[who] == nil && !["join", "here", "description"].contains(kind) { return }
        if kind == "join" { try await send(who, "here") }
        let offers = shouldOffer(who)
        if participants[who] != window {
            if participants[who] != nil && kind != "join" && kind != "here" { return }
            forget(who)
            let config = RTCConfiguration()
            config.iceServers = servers
            if !servers.isEmpty { config.iceTransportPolicy = .relay }
            config.sdpSemantics = .unifiedPlan
            guard let pc = factory.peerConnection(with: config, constraints: constraints, delegate: self) else { throw APIError.unexpected }
            peers[who] = pc; participants[who] = window; names[who] = event["name"].string.nonempty ?? (who == "creator" ? "Creator" : "Gast")
            if let mic { pc.add(mic, streamIds: ["ovateo"]) }
            #if os(macOS)
            if let video = shared ?? local { pc.add(video, streamIds: ["ovateo"]) }
            let configChannel = RTCDataChannelConfiguration()
            configChannel.isNegotiated = true
            configChannel.channelId = 0
            if let channel = pc.dataChannel(forLabel: "stand", configuration: configChannel) {
                presence[who] = channel
                channel.delegate = self
            }
            #else
            if let local { pc.add(local, streamIds: ["ovateo"]) }
            #endif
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
                if shouldOffer(who) {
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

#if os(macOS)
extension MemberCall: RTCDataChannelDelegate {
    nonisolated func dataChannelDidChangeState(_ dataChannel: RTCDataChannel) {
        Task { @MainActor in if dataChannel.readyState == .open { updatePresence() } }
    }
    nonisolated func dataChannel(_ dataChannel: RTCDataChannel, didReceiveMessageWith buffer: RTCDataBuffer) {
        guard !buffer.isBinary, buffer.data.count <= 1024 else { return }
        let data = buffer.data
        Task { @MainActor in
            guard let who = presence.first(where: { $0.value === dataChannel })?.key else { return }
            if data == Data("bye".utf8) { forget(who) }
            else if let value = try? Record(data: data) { media[who] = value }
        }
    }
}
#endif
