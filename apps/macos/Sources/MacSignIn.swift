import SwiftUI

@MainActor @Observable final class MacLoginMethods {
    let social = SocialLogin()
    private(set) var apple = true
    private(set) var google = true
    private var loading = false

    // A failed discovery request should never silently remove both login buttons.
    func load(_ api: API) async {
        guard !loading else { return }
        loading = true
        defer { loading = false }
        guard let providers = try? await api.record("/auth/providers") else { return }
        apple = providers["apple"].raw as? Bool ?? true
        google = providers["google"].raw as? Bool ?? true
    }
}

@MainActor @Observable final class MacLoginMail {
    enum Delivery: String, Decodable { case pending, delivered, failed }
    private struct Receipt: Decodable { let receipt: UUID }
    private struct Update: Decodable { let status: Delivery }

    var address = ""
    private(set) var requested: String?
    private(set) var receipt: UUID?
    private(set) var delivery = Delivery.pending
    private(set) var busy = false
    private(set) var error: String?
    private var lastRequest: (address: String, date: Date)?

    var trimmed: String { address.trimmingCharacters(in: .whitespacesAndNewlines) }

    func remaining(at date: Date) -> Int {
        guard let lastRequest, lastRequest.address == trimmed.lowercased() else { return 0 }
        return max(0, Int(ceil(lastRequest.date.addingTimeInterval(60).timeIntervalSince(date))))
    }

    func edit() {
        requested = nil
        receipt = nil
        error = nil
        delivery = .pending
    }

    func send(_ transport: Transport) async {
        guard !busy, remaining(at: .now) == 0 else { return }
        let email = trimmed
        guard email.utf8.count <= 254,
            email.range(
                of: #"^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$"#, options: .regularExpression) != nil
        else {
            error = "Prüfe deine E-Mail-Adresse."
            return
        }
        busy = true
        error = nil
        defer { busy = false }
        do {
            let response = try await transport.authenticate(.requestEmail(email))
            lastRequest = (email.lowercased(), .now)
            address = email
            requested = email
            delivery = .pending
            // Older servers return an empty 202. That is only an acknowledgement.
            receipt = try? JSONDecoder().decode(Receipt.self, from: response).receipt
        } catch APIError.service(422, _) {
            self.error = "Prüfe deine E-Mail-Adresse."
        } catch {
            self.error = error.localizedDescription
        }
    }

    func refresh(_ transport: Transport, for id: UUID) async {
        guard id == receipt, delivery == .pending,
            let data = try? await transport.authenticate(.emailDelivery(id)),
            let update = try? JSONDecoder().decode(Update.self, from: data),
            !Task.isCancelled, id == receipt
        else { return }
        delivery = update.status
    }
}

struct MacSignIn: View {
    let register: Bool
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var mail = MacLoginMail()
    @State private var document: String?
    @FocusState private var focused: Bool
    private var methods: MacLoginMethods { session.login }
    private var busy: Bool { mail.busy || methods.social.busy }

    var body: some View {
        @Bindable var session = session
        VStack(spacing: 16) {
            HStack(spacing: 12) {
                Image(nsImage: NSApp.applicationIconImage).resizable().frame(width: 48, height: 48)
                    .accessibilityHidden(true)
                Group {
                    if mail.delivery == .failed {
                        Text("Zustellung fehlgeschlagen")
                    } else if mail.requested != nil {
                        Text("Schau in dein Postfach")
                    } else if register {
                        Text("Mitglied werden")
                    } else {
                        Text("Anmelden")
                    }
                }
                .font(.title.bold()).accessibilityAddTraits(.isHeader)
                Spacer()
                if busy { ProgressView().controlSize(.small) }
            }
            Group {
                if let address = mail.requested {
                    inbox(address)
                    if mail.delivery == .failed { providerButtons }
                } else {
                    providerButtons
                    if methods.apple || methods.google || MacCapabilities.passkeys {
                        HStack(spacing: 12) {
                            Rectangle().frame(height: 1)
                            Text("oder").foregroundStyle(.secondary)
                            Rectangle().frame(height: 1)
                        }.foregroundStyle(.quaternary)
                    }
                    VStack(spacing: 10) {
                        TextField("E-Mail-Adresse", text: $mail.address)
                            .textContentType(.emailAddress).autocorrectionDisabled().privacySensitive()
                            .textFieldStyle(.roundedBorder).controlSize(.extraLarge)
                            .focused($focused).accessibilityIdentifier("login-email")
                            .onSubmit { send() }
                        sendButton
                    }
                    if register { legal }
                }
                if let error = mail.error {
                    MacMessage(error).foregroundStyle(.red).fixedSize(horizontal: false, vertical: true)
                }
            }.disabled(busy)
            HStack {
                Button("Anmeldelink einfügen") { session.signInPage = .paste }.buttonStyle(.link)
                Spacer()
                Button("Abbrechen") { dismiss() }.keyboardShortcut(.cancelAction)
            }.disabled(busy)
        }
        .padding(26).frame(width: 456).fixedSize(horizontal: false, vertical: true)
        .interactiveDismissDisabled(busy)
        .problem($session.issue)
        .task { await methods.load(session.api) }
        .task(id: mail.receipt) {
            guard let receipt = mail.receipt else { return }
            for seconds in [3, 3, 5, 10, 15, 24, 30] {
                do { try await Task.sleep(for: .seconds(seconds)) } catch { return }
                await mail.refresh(session.api.transport, for: receipt)
                if mail.delivery != .pending { return }
            }
        }
    }

    private var providerButtons: some View {
        VStack(spacing: 10) {
            if methods.apple { provider(.apple) }
            if methods.google { provider(.google) }
            if MacCapabilities.passkeys {
                Button {
                    methods.social.start(.passkey, session: session)
                } label: {
                    Label("Passkey verwenden", systemImage: "person.badge.key")
                }.buttonStyle(.link).padding(.top, 3)
            }
        }
    }

    private func provider(_ method: SocialLogin.Method) -> some View {
        let apple = method == .apple
        return Button {
            methods.social.start(method, session: session)
        } label: {
            HStack(spacing: 9) {
                if apple {
                    Image(systemName: "apple.logo").font(.system(size: 19))
                } else {
                    Image("Google").renderingMode(.original).resizable().frame(width: 18, height: 18)
                }
                if apple { Text("Mit Apple anmelden") } else { Text("Mit Google anmelden") }
            }
            .font(.system(size: 15, weight: .medium))
            .foregroundStyle(apple ? Color.white : .black)
            .frame(maxWidth: .infinity, minHeight: 42)
            .background(apple ? Color.black : .white, in: RoundedRectangle(cornerRadius: 11))
            .overlay(RoundedRectangle(cornerRadius: 11).strokeBorder(.primary.opacity(0.22)))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityIdentifier(apple ? "login-apple" : "login-google")
    }

    private func inbox(_ address: String) -> some View {
        VStack(spacing: 12) {
            Text(verbatim: address).font(.headline).privacySensitive().textSelection(.enabled)
            Group {
                switch mail.delivery {
                case .failed:
                    Text(
                        "Die E-Mail konnte nicht zugestellt werden. Prüfe die Adresse oder wähle eine andere Anmeldemethode."
                    )
                case .pending: Text("Link angefordert. Prüfe auch den Spamordner. Der Link gilt 15 Minuten.")
                case .delivered:
                    Text(
                        "Dein Mailserver hat die E-Mail angenommen. Öffne den Link innerhalb von 15 Minuten. Prüfe auch den Spamordner."
                    )
                }
            }
            .foregroundStyle(mail.delivery == .failed ? Color.red : .secondary)
            .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
            sendButton
            Button("Andere E-Mail-Adresse verwenden") {
                mail.edit()
                focused = true
            }.buttonStyle(.link)
        }
    }

    private var sendButton: some View {
        TimelineView(.periodic(from: .now, by: 1)) { time in
            let seconds = mail.remaining(at: time.date)
            Button(action: send) {
                Group {
                    if seconds > 0 {
                        Text("Erneut senden in \(seconds) s").monospacedDigit()
                    } else if mail.requested != nil {
                        Text("Link erneut senden")
                    } else {
                        Text("Link senden")
                    }
                }.frame(maxWidth: .infinity, minHeight: 26)
            }
            .buttonStyle(.borderedProminent).controlSize(.large)
            .disabled(seconds > 0 || mail.trimmed.isEmpty || busy)
            .accessibilityIdentifier("login-send")
        }
    }

    private func send() {
        guard !busy, !mail.trimmed.isEmpty else { return }
        focused = false
        Task { await mail.send(session.api.transport) }
    }

    private var legal: some View {
        VStack(spacing: 6) {
            Text(
                "Mit der Registrierung akzeptierst du die Nutzungsbedingungen. Hier erfährst du auch, wie wir deine Daten verwenden."
            )
            .font(.footnote).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            HStack {
                ForEach(["nutzungsbedingungen", "datenschutz"], id: \.self) { name in
                    Button(MemberInfo.values["pages"][name].name) { document = name }.buttonStyle(.link)
                }
            }
        }
        .sheet(isPresented: Binding(get: { document != nil }, set: { if !$0 { document = nil } })) {
            if let document {
                VStack {
                    LegalView(name: document)
                    Button("Schliessen") { self.document = nil }.keyboardShortcut(.cancelAction).padding()
                }.frame(width: 600, height: 490)
            }
        }
    }
}
