import SwiftUI

typealias ExternalPageRequest = @MainActor (URLRequest) async throws -> (Data, HTTPURLResponse)

extension MacLoginLink {
    func activate(_ url: URL, session: Session, navigation: MacNavigation) {
        if let user = session.member, url.path == "/anmelden/bestaetigen", FanLink(url)["vorab"] == "1",
            user.mfaVerified != true, user.mfaMethods?.isEmpty == false
        {
            navigation.afterLogin = destination
            session.signInPage = .code
        } else if session.member != nil {
            navigation.go(destination)
        } else {
            navigation.afterLogin = destination
            session.signInPage = session.phase == .confirmation ? .code : page
        }
    }
}

@MainActor struct MacEmailLink: Identifiable {
    let id = UUID()
    private let token: String
    let destination: String?

    init?(_ url: URL) {
        guard let key = Routes.signInLink(url.absoluteString)?.fragment else { return nil }
        token = key
        let next = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.filter { $0.name == "weiter" }
        if next?.count == 1, let path = next?.first?.value,
            let target = Routes.url(Routes.query("/anmelden", [("weiter", path)]))
        {
            destination = MacLoginLink(target)?.destination
        } else {
            destination = nil
        }
    }

    // An unopened or cancelled link must not redirect a later login.
    func confirm(_ session: Session, navigation: MacNavigation) async throws {
        let previous = navigation.afterLogin
        if let destination { navigation.afterLogin = destination }
        do { try await session.finishSignIn(.email(token: token)) } catch {
            navigation.afterLogin = previous
            throw error
        }
    }
}

struct MacEmailLinkView: View {
    let link: MacEmailLink
    @Environment(Session.self) private var session
    @Environment(MacNavigation.self) private var navigation
    @Environment(\.dismiss) private var dismiss
    @State private var busy = false
    @State private var issue: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Image(systemName: "envelope.badge").font(.largeTitle).foregroundStyle(.tint)
            Text("Mit diesem E-Mail-Link anmelden?").font(.title2.bold())
            Text("Bestätige nur Links, die du selbst angefordert hast.").foregroundStyle(.secondary)
            if let issue { Text(issue).foregroundStyle(.red).fixedSize(horizontal: false, vertical: true) }
            HStack {
                Button("Abbrechen", role: .cancel) { dismiss() }.keyboardShortcut(.cancelAction)
                Spacer()
                if busy {
                    ProgressView().controlSize(.small)
                } else if issue != nil {
                    Button("Neuen Link anfordern") {
                        if let destination = link.destination { navigation.afterLogin = destination }
                        dismiss()
                        session.signInPage = .email
                    }
                }
                Button("Bestätigen") {
                    guard !busy else { return }
                    busy = true
                    Task {
                        defer { busy = false }
                        do {
                            try await link.confirm(session, navigation: navigation)
                            dismiss()
                        } catch { issue = error.localizedDescription }
                    }
                }.buttonStyle(.borderedProminent)
            }.disabled(busy)
        }
        .padding(24).frame(width: 475).interactiveDismissDisabled(busy)
    }
}

enum MacInvitation {
    static func destination(handle: String, token: String) -> URL? {
        guard CreatorOptions.validHandle(handle),
            token.range(of: #"^[A-Za-z0-9_-]{1,200}$"#, options: .regularExpression) != nil
        else { return nil }
        return Routes.url(Routes.query("/c/" + handle.segment, [("einladung", token)]))
    }
}
