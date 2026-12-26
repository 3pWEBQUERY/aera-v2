import SwiftUI

/// Shared by the inbox, compose sheet and conversations for this login only.
@MainActor @Observable final class InboxSync {
    enum Status {
        case checking, ready, waiting(String), approval(Record, String), stopped(String)
    }
    private(set) var status = Status.checking
    private(set) var revision = 0
    private(set) var busy = false
    private var device: InboxIdentity?
    private var activeID: String?
    private var inFlight = false
    private var hasIdentity = false
    private let path = "/inbox/sync"

    func watch(_ session: Session) async {
        while !Task.isCancelled && session.inboxSync === self {
            if !busy && !inFlight {
                await update(session)
            }
            do { try await Task.sleep(for: .seconds(hasIdentity ? 8 : 2)) } catch { return }
        }
    }

    func update(_ session: Session) async {
        guard !inFlight, !busy, let owner = session.member?.id, session.inboxSync === self else { return }
        if case .stopped = status { return }
        inFlight = true
        defer { inFlight = false }
        do {
            let current = try await account(session, owner)
            let api = session.api
            let kid = current["kid"].string
            if kid.isEmpty {
                guard !current.exists else { throw ChatError.invalid }
                let first = try InboxIdentity()
                try first.persist(owner: owner)
                do {
                    _ = try await api.record("/inbox/key", .put, first.registration(owner: owner))
                } catch APIError.service(409, _) { return } // Another device registered first.
                connected()
                return
            }
            let trusted = try InboxIdentity.load(owner, expected: kid) != nil
            if trusted && !hasIdentity {
                let previous = activeID
                connected()
                if let previous { try? await close(api, previous) }
            }
            hasIdentity = trusted
            let pending = try await api.record(path)["pending"]
            try Task.checkCancellation()
            guard !busy, session.inboxSync === self else { return }
            if trusted {
                if pending.exists && !pending["mine"].bool {
                    try validate(pending, owner, kid)
                    status = .approval(pending, try InboxIdentity.pairingCode(pending["target"]))
                } else { status = .ready }
                return
            }
            if pending.exists {
                try validate(pending, owner, kid)
                guard pending["mine"].bool else {
                    stop("Ein anderes Gerät wartet auf Freigabe. Schliesse die Verbindung dort zuerst ab.")
                    return
                }
                guard let device, device.kid == pending["target"]["kid"].string else {
                    // A restart loses the one-time key. Retire only this session's request,
                    // then let the next foreground check issue a fresh code.
                    try await close(api, pending.id)
                    activeID = nil
                    self.device = nil
                    status = .checking
                    return
                }
                activeID = pending.id
                status = .waiting(try InboxIdentity.pairingCode(Record(device.publicPart)))
                guard pending["transfer"].exists else { return }
                let identity = try device.receive(pending["transfer"].string, owner: owner, request: pending.id, sender: current)
                let latest = try await account(session, owner)
                guard latest["kid"].string == kid, activeID == pending.id, !busy else { return }
                try identity.persist(owner: owner)
                connected()
                try? await close(api, pending.id)
            } else if activeID != nil {
                stop("Die Anfrage wurde abgelehnt oder ist abgelaufen.")
            } else {
                let temporary = try InboxIdentity()
                device = temporary
                let created = try await api.record(path, .post, ["owner": owner, "kid": kid, "target": temporary.publicPart])["pending"]
                try validate(created, owner, kid)
                guard created["mine"].bool, created["target"]["kid"].string == temporary.kid else { throw ChatError.invalid }
                activeID = created.id
                status = .waiting(try InboxIdentity.pairingCode(Record(temporary.publicPart)))
            }
        } catch {
            guard !Task.isCancelled, !busy else { return }
            if hasIdentity { status = .ready }
            else { status = .stopped("Das Postfach konnte nicht synchronisiert werden. " + error.localizedDescription) }
        }
    }

    func decide(_ session: Session, pending: Record, approve: Bool) async throws {
        guard !busy, session.inboxSync === self, let owner = session.member?.id,
              case let .approval(shown, code) = status, shown.id == pending.id else { return }
        busy = true
        defer { busy = false }
        if approve {
            let current = try await account(session, owner)
            try validate(pending, owner, current["kid"].string)
            guard try InboxIdentity.pairingCode(pending["target"]) == code,
                  let identity = try InboxIdentity.load(owner, expected: current["kid"].string) else { throw ChatError.invalid }
            let wire = try identity.transfer(owner: owner, request: pending.id, target: pending["target"])
            _ = try await session.api.record(path + "/" + pending.id, .put, ["transfer": wire])
        } else { try await close(session.api, pending.id) }
        status = .ready
    }

    func cancel(_ api: API) async throws {
        guard !busy, let activeID else { return }
        busy = true
        defer { busy = false }
        try await close(api, activeID)
        stop("Die Verbindung wurde abgebrochen.")
    }

    func retry() { status = .checking }

    private func account(_ session: Session, _ owner: String) async throws -> Record {
        let result = try await session.api.record("/inbox/key")
        try Task.checkCancellation()
        guard session.inboxSync === self, session.member?.id == owner, result["owner"].string == owner,
              result.object.keys.contains("key") else { throw ChatError.invalid }
        return result["key"]
    }

    private func validate(_ pending: Record, _ owner: String, _ kid: String) throws {
        guard UUID(uuidString: pending.id) != nil, pending["owner"].string == owner,
              pending["kid"].string == kid else { throw ChatError.invalid }
    }

    private func close(_ api: API, _ id: String) async throws {
        do { _ = try await api.record(path + "/" + id, .delete) }
        catch APIError.service(404, _) { }
    }

    private func connected() {
        device = nil
        activeID = nil
        hasIdentity = true
        status = .ready
        revision += 1
    }

    private func stop(_ reason: String) {
        device = nil
        activeID = nil
        status = .stopped(reason)
    }
}

struct InboxSyncPanel: View {
    @Environment(Session.self) private var session
    var body: some View {
        let sync = session.inboxSync
        switch sync.status {
        case .ready: EmptyView()
        case .checking:
            HStack { ProgressView(); Text("Postfach wird synchronisiert …").font(.subheadline) }
        case .stopped(let reason):
            VStack(alignment: .leading, spacing: 12) {
                Text(reason).font(.subheadline)
                Button("Erneut verbinden", systemImage: "arrow.clockwise") { sync.retry() }
            }.buttonStyle(.borderless)
        case .waiting(let code):
            VStack(alignment: .leading, spacing: 12) {
                Label("Postfach verbinden", systemImage: "lock.shield").font(.headline)
                Text("Öffne Ovateo auf deinem bisherigen Gerät oder im bisherigen Browser. Bestätige im Postfach innerhalb von drei Minuten diesen Code.").font(.subheadline)
                codeLabel(code)
                ActionButton("Abbrechen") { try await sync.cancel(session.api) }
            }.buttonStyle(.borderless).disabled(sync.busy)
        case let .approval(pending, code):
            VStack(alignment: .leading, spacing: 12) {
                Label("Neues Gerät verbinden?", systemImage: "lock.shield").font(.headline)
                Text("Das Gerät erhält Zugriff auf deine bisherigen und künftigen Nachrichten. Bestätige nur, wenn du den gleichen Code auf deinem eigenen neuen Gerät siehst.").font(.subheadline)
                codeLabel(code)
                ActionButton("Codes stimmen überein", system: "checkmark.shield") {
                    try await sync.decide(session, pending: pending, approve: true)
                }.buttonStyle(.borderedProminent)
                ActionButton("Ablehnen", destructive: true) {
                    try await sync.decide(session, pending: pending, approve: false)
                }.buttonStyle(.borderless)
            }.disabled(sync.busy).id(pending.id)
        }
    }

    private func codeLabel(_ code: String) -> some View {
        Text(code).font(.title3.monospaced().weight(.semibold))
            .lineLimit(1).minimumScaleFactor(0.6).accessibilityLabel(code.map(String.init).joined(separator: " "))
            .accessibilityIdentifier("inbox-pairing-code")
    }
}

private struct InboxSyncWatcher: ViewModifier {
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    func body(content: Content) -> some View {
        content.task(id: "\(session.member?.id ?? "")-\(phase == .active)") {
            if phase == .active { await session.inboxSync.watch(session) }
        }
    }
}

extension View {
    func syncInbox() -> some View { modifier(InboxSyncWatcher()) }
}
