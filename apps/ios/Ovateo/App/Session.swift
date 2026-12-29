import SwiftUI

@MainActor @Observable final class Session {
    enum Phase: Equatable { case checking, signedOut, confirmation, signedIn, unavailable(String) }
    private(set) var phase = Phase.checking
    private(set) var member: Member?
    private(set) var inboxSync = InboxSync()
    private(set) var revision = 0
    private(set) var signingOut = false
    var destination: Destination?
    #if os(macOS)
    let login = MacLoginMethods()
    var cart = Cart()
    var sponsorBrief = SponsorBrief()
    #endif
    var packagePlan = PackagePlan()
    var showNotices = false
    var signInPage: SignInPage?
    var issue: String?
    let api: API
    let push: DeviceNotifications
    let shelf: OfflineShelf
    private var checkID = 0

    init(transport: Transport, shelf: OfflineShelf? = nil, push: DeviceNotifications? = nil) {
        self.push = push ?? DeviceNotifications()
        self.shelf = shelf ?? OfflineShelf()
        api = API(transport)
        api.invalidated = { [weak self] error in
            guard let self, !self.signingOut else { return }
            #if os(macOS)
            if self.phase == .signedOut, error == .expired {
                self.signInPage = .email
                return
            }
            #endif
            self.lock(error == .secondFactor ? .confirmation : .signedOut)
        }
    }

    private func lock(_ next: Phase) {
        checkID += 1
        api.clear()
        push.endSession()
        shelf.clear()
        inboxSync = InboxSync()
        #if os(macOS)
        cart = Cart()
        sponsorBrief = SponsorBrief()
        #endif
        member = nil
        packagePlan = PackagePlan()
        showNotices = false
        destination = nil
        signInPage = nil
        phase = next
    }

    func verify() async {
        guard !signingOut else { return }
        checkID += 1
        let id = checkID
        let marker = await api.transport.sessionMarker()
        guard id == checkID else { return }
        guard let marker else { lock(.signedOut); return }
        shelf.restore(for: marker)
        do {
            let account: Member = try await api.get("/me")
            guard id == checkID else { return }
            if account.mfaRequired { lock(.confirmation); return }
            if account.id != member?.id { api.clear(); inboxSync = InboxSync(); packagePlan = PackagePlan() }
            #if os(macOS)
            if member?.id != account.id { cart = Cart(); sponsorBrief = SponsorBrief() }
            #endif
            member = account
            signInPage = nil
            phase = .signedIn
            revision += 1
        } catch {
            guard id == checkID, !Task.isCancelled else { return }
            if member == nil {
                phase = .unavailable(error.localizedDescription)
                destination = nil
            }
        }
    }

    func savePreferences(_ fields: [String:Any]) async throws -> Record {
        guard !fields.isEmpty, let owner = member?.id, phase == .signedIn, !signingOut else { throw APIError.rejected }
        let result = try await api.record("/me", .patch, fields)
        let updated = try result.decode(Member.self)
        guard updated.id == owner, member?.id == owner, !signingOut, !updated.mfaRequired else { throw APIError.expired }
        checkID += 1
        member = updated
        revision += 1
        return result
    }

    func open(_ path: String, _ title: String) {
        guard let url = Routes.url(path) else { issue = APIError.rejected.localizedDescription; return }
        present(url, title)
    }

    func present(_ url: URL, _ title: String) {
        let legal = Routes.primary(url) && Routes.legal.contains(String(url.path.dropFirst()))
        #if os(macOS)
        if member == nil, PurchaseOrigin.publicHandle(url) != nil || MacLinks.publicInvitation(url) {
            destination = Destination(url, title: title)
            return
        }
        if !legal, member == nil, Routes.allowed(url) {
            signInPage = phase == .confirmation ? .code : .email
            return
        }
        #endif
        guard (legal || member != nil),
              Routes.allowed(url) else { issue = APIError.rejected.localizedDescription; return }
        if Routes.primary(url), url.path == "/mitteilungen", url.query == nil, phase == .signedIn {
            destination = nil
            showNotices = true
            return
        }
        destination = Destination(url, title: title)
    }

    func logout() async {
        guard !signingOut else { return }
        signingOut = true
        checkID += 1
        defer { signingOut = false }
        do {
            try await api.change(.post, "/auth/sign-out")
        } catch APIError.expired {
            // Bereits abgelaufen
        } catch {
            issue = "Lokal abgemeldet. Die Sitzung konnte online nicht beendet werden. Prüfe deine Geräte im Konto."
        }
        lock(.checking)
        await api.transport.erase()
        phase = .signedOut
    }
}

@MainActor @Observable final class Community {
    let api: API
    private(set) var creators = [Creator]()
    private(set) var saved = [LibraryItem]()
    private(set) var followingChanges = [String: Bool]()
    private(set) var emailChanges = [String: Bool]()
    private(set) var pending = Set<String>()
    private(set) var reactions = [String: [Post.Reaction]]()
    private(set) var polls = [String: Post.Poll]()
    private(set) var unread = false
    private(set) var partnerships = PartnershipActivity()
    private var activityRevision = 0
    var noticeCount = 0
    private(set) var football = false
    private(set) var feedRevision = 0
    var failure: String?
    var loadError: String?
    private var reloadID = 0

    let shelf: OfflineShelf
    init(api: API, shelf: OfflineShelf) { self.api = api; self.shelf = shelf }

    func reload() async {
        struct Feature: Decodable { let enabled: Bool }
        reloadID += 1
        let id = reloadID
        let revision = feedRevision
        loadError = nil
        async let known: Page<Creator> = api.get("/library/creators")
        async let list: Page<LibraryItem> = api.get("/library/reading-list")
        async let status: Feature? = try? api.get("/fm/index?status=1")
        do {
            let current = try await known
            guard id == reloadID, !Task.isCancelled else { return }
            if revision == feedRevision {
                creators = current.items
                followingChanges.removeAll()
                emailChanges.removeAll()
                reactions.removeAll()
                polls.removeAll()
            }
        } catch {
            guard id == reloadID, !Task.isCancelled else { return }
            loadError = "Meine Creator · " + error.localizedDescription
        }
        do {
            let reading = try await list
            guard id == reloadID, !Task.isCancelled else { return }
            if revision == feedRevision {
                saved = reading.items
                shelf.reconcile(saved)
            }
        } catch {
            guard id == reloadID, !Task.isCancelled else { return }
            loadError = [loadError, "Leseliste · " + error.localizedDescription].compactMap { $0 }.joined(separator: "\n")
        }
        if let status = await status, id == reloadID { football = status.enabled }
    }

    func refreshPartnerships() async {
        activityRevision += 1
        let id = activityRevision
        if let result: PartnershipActivity = try? await api.get("/me/partnerships/activity"), id == activityRevision {
            partnerships = result
        }
    }

    func refreshBadges() async {
        async let market: Void = refreshPartnerships()
        async let chats: Inbox? = try? api.get("/conversations?as=fan&filter=unread&limit=1&groups=1")
        async let notices: Notices? = try? api.get("/community-notices?limit=1")
        if let chats = await chats { unread = !chats.items.isEmpty || !(chats.groups ?? []).isEmpty }
        if let notices = await notices { noticeCount = notices.unread }
        await market
    }

    func following(_ creator: Creator) -> Bool {
        followingChanges[creator.id] ?? creators.first(where: { $0.id == creator.id })?.following ?? creator.following ?? false
    }

    func email(_ creator: Creator) -> Bool {
        emailChanges[creator.id] ?? creators.first(where: { $0.id == creator.id })?.emailOptIn ?? creator.emailOptIn ?? false
    }

    func follow(_ creator: Creator, active: Bool, email: Bool = false) async {
        guard pending.insert(creator.id).inserted else { return }
        defer { pending.remove(creator.id) }
        do {
            try await api.change(active ? .post : .delete, "/creators/\(creator.handle)/follow",
                                 values: active ? ["email_opt_in": email] : nil)
            followingChanges[creator.id] = active
            emailChanges[creator.id] = active && email
            feedRevision += 1
            let current: Page<Creator> = try await api.get("/library/creators")
            creators = current.items
        } catch { if !Task.isCancelled { failure = error.localizedDescription } }
    }

    func toggleReaction(_ emoji: String, on post: Post) async {
        let key = "reaction." + post.id
        guard post.hasAccess, pending.insert(key).inserted else { return }
        defer { pending.remove(key) }
        var current = reactions[post.id] ?? post.reactions ?? []
        let old = current.first { $0.emoji == emoji }
        let remove = old?.mine == true
        let path = "/v1/posts/" + post.id + "/reaction"
        do {
            if remove {
                _ = try await api.data(Routes.query(path, [("emoji", emoji)]), method: .delete)
            } else {
                _ = try await api.data(path, method: .put, body: try JSONEncoder().encode(["emoji": emoji]))
            }
            let count = (old?.count ?? 0) + (remove ? -1 : 1)
            current.removeAll { $0.emoji == emoji }
            if count > 0 { current.append(.init(emoji: emoji, count: count, mine: !remove)) }
            reactions[post.id] = current
        } catch { if !Task.isCancelled { failure = error.localizedDescription } }
    }

    func vote(_ selection: Set<String>, on post: Post) async {
        let key = "vote." + post.id
        guard post.hasAccess, let poll = polls[post.id] ?? post.poll, !poll.closed,
              poll.multipleChoice || selection.count <= 1,
              selection.isSubset(of: Set(poll.options.map(\.id))), pending.insert(key).inserted else { return }
        defer { pending.remove(key) }
        do {
            let body = try JSONEncoder().encode(["option_ids": selection.sorted()])
            let bytes = try await api.data("/v1/posts/" + post.id + "/vote", method: .put, body: body)
            let decoder = JSONDecoder()
            decoder.keyDecodingStrategy = .convertFromSnakeCase
            polls[post.id] = try decoder.decode(Post.Poll.self, from: bytes)
        } catch { if !Task.isCancelled { failure = error.localizedDescription } }
    }

    func toggleBookmark(_ id: String) async {
        guard pending.insert(id).inserted else { return }
        defer { pending.remove(id) }
        do {
            let remove = saved.contains { $0.id == id }
            try await api.change(remove ? .delete : .put, "/library/reading-list/" + id)
            if remove { saved.removeAll { $0.id == id } }
            let updated: Page<LibraryItem> = try await api.get("/library/reading-list")
            saved = updated.items
            shelf.reconcile(saved)
        } catch { if !Task.isCancelled { failure = error.localizedDescription } }
    }
}
