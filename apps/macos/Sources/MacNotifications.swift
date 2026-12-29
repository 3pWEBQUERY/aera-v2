import SwiftUI
import UserNotifications

@MainActor final class MacDelegate: NSObject, NSApplicationDelegate {
    func applicationWillFinishLaunching(_ notification: Notification) {
        UNUserNotificationCenter.current().delegate = DeviceNotifications.shared
    }
    func application(_ application: NSApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data) {
        DeviceNotifications.shared.registered(token)
    }
    func application(_ application: NSApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        DeviceNotifications.shared.registrationFailed()
    }
}

enum MacPush {
    static func payload(_ token: Data, environment: String) -> [String: String]? {
        guard ["sandbox", "production"].contains(environment), (16...256).contains(token.count) else { return nil }
        return ["environment": environment, "token": token.map { String(format: "%02x", $0) }.joined()]
    }
    @MainActor static func destination(_ path: String) -> URL? {
        if let url = Routes.pushTarget(path) { return url }
        guard let url = Routes.url(path), Routes.primary(url), url.query == nil, url.fragment == nil,
            let target = DeskLinkTarget(url.path), target.id != nil,
            ["/studio/postfach", "/bookings", "/group-sessions"].contains(target.area.base)
        else { return nil }
        return url
    }
}

@MainActor @Observable final class DeviceNotifications: NSObject, UNUserNotificationCenterDelegate {
    static let shared = DeviceNotifications()
    private weak var api: API?
    private var generation = UUID()
    private var operation: Task<Void, Never>?
    private var timeout: Task<Void, Never>?
    private(set) var remote = false
    private(set) var working = false
    var pendingURL: URL?
    func received(_ path: String) {
        guard let target = MacPush.destination(path) else { return }
        revision += 1
        pendingURL = target
    }
    func foregroundNotification(_ path: String) -> Bool {
        guard owner != nil, enabled, MacPush.destination(path) != nil else { return false }
        revision += 1
        return true
    }
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse
    )
        async
    {
        guard response.actionIdentifier == UNNotificationDefaultActionIdentifier,
            let path = response.notification.request.content.userInfo["path"] as? String
        else { return }
        await received(path)
    }
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification
    )
        async -> UNNotificationPresentationOptions
    {
        guard let path = notification.request.content.userInfo["path"] as? String,
            await foregroundNotification(path)
        else { return [] }
        return [.banner, .sound]
    }

    var revision = 0
    var conversation: String?
    var creatorUnread = false
    var enabled = false
    var problem: String?
    private var owner: String?
    private var last: (Int, Bool)?

    func bind(_ id: String, api: API) {
        if owner == id, self.api === api { return }
        if owner != nil { endSession() }
        self.api = api
        UNUserNotificationCenter.current().delegate = self
        conversation = nil
        creatorUnread = false
        owner = id
        last = nil
        enabled = UserDefaults.standard.bool(forKey: "notices." + id)
        if enabled { register() }
    }

    private func register() {
        guard enabled, owner != nil, MacCapabilities.pushEnvironment != nil else { return }
        working = true
        timeout?.cancel()
        timeout = Task {
            do { try await Task.sleep(for: .seconds(25)) } catch { return }
            if working { registrationFailed() }
        }
        NSApp.registerForRemoteNotifications()
    }
    func registered(_ token: Data) {
        guard enabled, owner != nil, let api, let environment = MacCapabilities.pushEnvironment else { return }
        guard let body = MacPush.payload(token, environment: environment) else {
            registrationFailed()
            return
        }
        timeout?.cancel()
        let current = generation
        let last = operation
        working = true
        operation = Task {
            await last?.value
            guard current == generation, enabled, !Task.isCancelled else { return }
            do {
                _ = try await api.record("/me/mac-push", .put, body)
                guard current == generation else { return }
                working = false
                remote = true
                problem = nil
                UserDefaults.standard.set(true, forKey: "remoteNoticesRegistered")
            } catch {
                if current == generation && enabled { registrationFailed() }
            }
        }
    }
    func registrationFailed() {
        guard working, enabled else { return }
        timeout?.cancel()
        working = false
        remote = false
        problem = "Push ist derzeit nicht verfügbar. Mitteilungen werden bei laufender App angezeigt."
    }
    func toggle(_ value: Bool) async {
        guard let owner, !working else { return }
        problem = nil
        working = true
        let current = generation
        defer { if generation == current && !enabled { working = false } }
        do {
            if !value {
                if remote || UserDefaults.standard.bool(forKey: "remoteNoticesRegistered") {
                    _ = try await api?.record("/me/push-subscription", .delete)
                    guard current == generation else { return }
                    UserDefaults.standard.removeObject(forKey: "remoteNoticesRegistered")
                }
                if MacCapabilities.pushEnvironment != nil { NSApp.unregisterForRemoteNotifications() }
                UNUserNotificationCenter.current().removeAllDeliveredNotifications()
                remote = false
            }
            let granted =
                value
                ? try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) : false
            guard current == generation, owner == self.owner else { return }
            enabled = granted
            UserDefaults.standard.set(granted, forKey: "notices." + owner)
            problem = value && !granted ? "Erlaube Mitteilungen für Ovateo in den Systemeinstellungen." : nil
            working = false
            if granted { register() }
        } catch {
            guard current == generation else { return }
            working = false
            problem = error.localizedDescription
        }
    }
    func update(notices: Int, unread: Bool) async {
        guard owner != nil else { return }
        NSApp.dockTile.badgeLabel = notices > 0 ? String(notices) : unread ? "•" : nil
        let previous = last
        last = (notices, unread)
        guard enabled, !remote, let previous, previous.0 < notices || (!previous.1 && unread) else { return }
        let content = UNMutableNotificationContent()
        content.title = "Ovateo"
        content.body = !previous.1 && unread ? "Du hast neue Nachrichten." : "Du hast neue Mitteilungen."
        content.sound = .default
        content.userInfo = ["path": !previous.1 && unread ? "/postfach" : "/mitteilungen"]
        do {
            try await UNUserNotificationCenter.current().add(
                .init(identifier: "activity", content: content, trigger: nil))
        } catch { problem = error.localizedDescription }
    }
    func endSession() {
        if owner != nil && MacCapabilities.pushEnvironment != nil { NSApp.unregisterForRemoteNotifications() }
        generation = UUID()
        timeout?.cancel()
        operation?.cancel()
        operation = nil
        working = false
        problem = nil
        remote = false
        api = nil
        pendingURL = nil
        owner = nil
        enabled = false
        last = nil
        NSApp.dockTile.badgeLabel = nil
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    }
}

struct MacNotificationControls: View {
    let device: DeviceNotifications
    var body: some View {
        Section {
            Toggle(
                "Mitteilungen auf diesem Mac",
                isOn: Binding(
                    get: { device.enabled },
                    set: { value in
                        Task { await device.toggle(value) }
                    })
            ).disabled(device.working)
            if device.working { ProgressView().controlSize(.small) }
            if let problem = device.problem { Text(problem).foregroundStyle(.secondary) }
        } header: {
            Text("Dieser Mac")
        } footer: {
            if device.remote {
                Text("Apple Push ist aktiv. Auch bei geschlossener App erhältst du Mitteilungen ohne private Vorschau.")
            } else {
                Text("Solange Ovateo geöffnet ist, meldet es neue Nachrichten und Aktivitäten ohne private Vorschau.")
            }
        }
    }
}

/// A socket event invalidates local data. Only the authenticated API supplies content.
enum MacRealtime {
    enum Change: Equatable {
        case conversation(String), community, chat(String)
        init?(_ data: Data) {
            guard data.count <= 4096, let raw = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                return nil
            }
            func id(_ key: String) -> String? {
                guard let value = raw[key] as? String, UUID(uuidString: value) != nil else { return nil }
                return value.lowercased()
            }
            switch raw["type"] as? String {
            case "message", "seen":
                guard let value = id("conversation_id") else { return nil }
                self = .conversation(value)
            case "community": self = .community
            case "chat":
                guard let value = id("forum_id"), id("id") != nil else { return nil }
                self = .chat(value)
            default: return nil
            }
        }
    }
    @MainActor static func account(_ session: Session) -> String {
        guard let user = session.member else { return "" }
        return user.id + "/" + (user.team?.creatorId ?? user.creatorId ?? "") + "/"
            + (user.team?.roles.joined(separator: ",") ?? "")
    }
    @MainActor static func listen(_ session: Session, creator: String? = nil, update: @MainActor (Change) async -> Void)
        async
    {
        let identity = account(session)
        guard !identity.isEmpty, let transport = session.api.transport as? OvateoTransport else { return }
        var retry = 1
        while !Task.isCancelled && account(session) == identity {
            do {
                let socket = try transport.socket(Routes.query("/v1/realtime", [("creator", creator)]))
                socket.maximumMessageSize = 4096
                socket.resume()
                defer { socket.cancel(with: .goingAway, reason: nil) }
                try await withTaskCancellationHandler {
                    while !Task.isCancelled {
                        let message = try await socket.receive()
                        guard !Task.isCancelled, account(session) == identity else { return }
                        let data: Data
                        switch message {
                        case .data(let value): data = value
                        case .string(let value): data = Data(value.utf8)
                        @unknown default: continue
                        }
                        retry = 1
                        if let event = Change(data) { await update(event) }
                    }
                } onCancel: {
                    socket.cancel(with: .goingAway, reason: nil)
                }
            } catch {
                do { try await Task.sleep(for: .seconds(retry)) } catch { return }
                retry = min(45, retry * 2)
            }
        }
    }
}
