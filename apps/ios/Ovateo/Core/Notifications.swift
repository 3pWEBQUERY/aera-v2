import SwiftUI
import UserNotifications

#if os(iOS)
@MainActor final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        DeviceNotifications.shared.registered(deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        DeviceNotifications.shared.registrationFailed()
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping @Sendable () -> Void
    ) {
        let path = response.actionIdentifier == UNNotificationDefaultActionIdentifier
            ? response.notification.request.content.userInfo["path"] as? String : nil
        Self.finishResponse(path, completion: completionHandler)
    }

    // UIKit can restore the window synchronously in this callback. The implicit
    // async delegate bridge may resume it on a background executor.
    nonisolated static func finishResponse(_ path: String?, completion: @escaping @Sendable () -> Void) {
        Task { @MainActor in
            defer { completion() }
            if let path { DeviceNotifications.shared.received(path) }
        }
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping @Sendable (UNNotificationPresentationOptions) -> Void
    ) {
        let path = notification.request.content.userInfo["path"] as? String
        Task { @MainActor in
            guard let path, DeviceNotifications.shared.foregroundNotification(path) else {
                completionHandler([])
                return
            }
            completionHandler([.banner, .list, .sound])
        }
    }
}

#endif

extension Routes {
    static func pushTarget(_ path: String) -> URL? {
        guard let url = url(path), primary(url), allowed(url),
              let section = url.pathComponents.dropFirst().first,
              ["c", "calls", "postfach", "mitteilungen", "uebersicht", "mein-heft"].contains(section)
        else { return nil }
        return url
    }
}

#if os(iOS)
struct DeviceRegistration: Encodable, Equatable {
    let token: String
    let environment: String
    init(token: Data) {
        self.token = token.map { String(format: "%02x", $0) }.joined()
        #if DEBUG
        environment = "sandbox"
        #else
        environment = "production"
        #endif
    }
}

@MainActor @Observable final class DeviceNotifications {
    static let shared = DeviceNotifications()
    private(set) var signedIn = false
    private(set) var revision = 0
    private(set) var enabled = false
    private(set) var denied = false
    private(set) var working = false
    var problem: String?
    var pendingURL: URL?
    private var api: API?
    private var owner: String?
    private var registration: DeviceRegistration?
    private var timeout: Task<Void, Never>?
    private var inFlight: Task<Void, Never>?
    private var attempt = 0
    private var registering = false

    private func preference(_ id: String) -> String { "ovateo.push." + id }

    func foregroundNotification(_ path: String) -> Bool {
        guard signedIn, Routes.pushTarget(path) != nil else { return false }
        revision += 1
        return true
    }

    func received(_ path: String) {
        guard let target = Routes.pushTarget(path) else { return }
        revision += 1
        pendingURL = target
    }

    func bind(user: Member, api: API) async {
        if owner != user.id {
            if owner != nil { endSession() }
            owner = user.id
            self.api = api
            signedIn = true
        }
        let status = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
        guard owner == user.id else { return }
        denied = status == .denied
        if denied {
            if enabled || UserDefaults.standard.bool(forKey: preference(user.id)) { await disable() }
        } else if !enabled && !working && status != .notDetermined && UserDefaults.standard.bool(forKey: preference(user.id)) {
            beginRegistration()
        }
    }

    func enable() async {
        guard let owner, !working else { return }
        working = true
        problem = nil
        do {
            let allowed = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])
            guard self.owner == owner else { return }
            denied = !allowed
            if allowed { beginRegistration() } else { working = false }
        } catch { registrationFailed() }
    }

    private func beginRegistration() {
        registering = true
        working = true
        timeout?.cancel()
        timeout = Task {
            do { try await Task.sleep(for: .seconds(25)) } catch { return }
            if working { registrationFailed() }
        }
        UIApplication.shared.registerForRemoteNotifications()
    }

    func registrationFailed() {
        guard owner != nil, working else { return }
        registering = false
        timeout?.cancel()
        working = false
        problem = "Die Registrierung bei Apple ist fehlgeschlagen. Prüfe die Verbindung und versuche es erneut."
    }

    func registered(_ token: Data) {
        let record = DeviceRegistration(token: token)
        guard let api, let owner, !token.isEmpty, (registering || (enabled && !working)) else { return }
        registering = false
        timeout?.cancel()
        if enabled && registration == record { working = false; return }
        attempt += 1
        let version = attempt
        working = true
        inFlight?.cancel()
        inFlight = Task {
            defer { if version == attempt { working = false } }
            do {
                let bytes = try JSONEncoder().encode(record)
                _ = try await api.data("/v1/me/ios-push", method: .put, body: bytes)
                guard self.owner == owner && version == attempt else { return }
                registration = record
                enabled = true
                UserDefaults.standard.set(true, forKey: preference(owner))
                problem = nil
            } catch {
                guard self.owner == owner && version == attempt else { return }
                enabled = false
                problem = "Das Gerät konnte nicht bei Ovateo registriert werden. Bitte versuche es erneut."
            }
        }
    }

    func disable() async {
        guard let api, let owner else { return }
        registering = false
        attempt += 1
        let version = attempt
        timeout?.cancel()
        inFlight?.cancel()
        working = true
        defer { if version == attempt { working = false } }
        do {
            try await api.change(.delete, "/me/push-subscription")
            guard self.owner == owner && attempt == version else { return }
            UserDefaults.standard.removeObject(forKey: preference(owner))
            enabled = false
            registration = nil
            problem = nil
            UIApplication.shared.unregisterForRemoteNotifications()
            UNUserNotificationCenter.current().removeAllDeliveredNotifications()
        } catch {
            if version == attempt { problem = "Die Änderung konnte nicht gespeichert werden. Bitte versuche es erneut." }
        }
    }

    func endSession() {
        guard owner != nil else { return }
        registering = false
        attempt += 1
        timeout?.cancel()
        inFlight?.cancel()
        signedIn = false
        owner = nil
        api = nil
        registration = nil
        pendingURL = nil
        enabled = false
        working = false
        denied = false
        problem = nil
        UIApplication.shared.unregisterForRemoteNotifications()
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    }
}

#endif

struct NotificationOptions: Decodable {
    struct Entry: Decodable, Identifiable {
        let kind: String
        let creatorId: String
        let pushEnabled: Bool
        let emailEnabled: Bool
        var id: String { creatorId + "." + kind }
        var offersEmail: Bool { kind != "post_comment" }
        var offersPush: Bool { kind != "offer" }
        var title: String? {
            switch kind {
            case "new_post": "Neue Beiträge"
            case "live": "Livestreams"
            case "message": "Nachrichten und Calls"
            case "comment_reply": "Antworten auf Kommentare"
            case "community": "Community"
            case "offer": "Angebote"
            case "creator_tasks": "Nachrichten von Mitgliedern"
            case "post_comment": "Kommentare zu eigenen Beiträgen"
            default: nil
            }
        }
    }
    let creators: [Creator]
    let prefs: [Entry]
}

struct PreferenceChange: Encodable {
    struct Update: Encodable {
        let creator_id: String
        let kind: String
        let push_enabled: Bool?
        let email_enabled: Bool?
    }
    let prefs: [Update]
    init(_ item: NotificationOptions.Entry, push: Bool? = nil, email: Bool? = nil) {
        prefs = [Update(creator_id: item.creatorId, kind: item.kind, push_enabled: push, email_enabled: email)]
    }
}
