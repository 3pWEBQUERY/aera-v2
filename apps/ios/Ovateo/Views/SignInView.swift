import SwiftUI

enum SignInPage: String, Identifiable {
    case email, register, paste, code
    var id: String { rawValue }
    var title: String {
        switch self {
        case .email: "Mit E-Mail anmelden"
        case .register: "Mitglied werden"
        case .paste: "Anmeldelink einfügen"
        case .code: "Anmeldung bestätigen"
        }
    }
}

struct SignInView: View {
    let page: SignInPage
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var address = ""
    @State private var value = ""
    @State private var sent = false
    @State private var working = false
    @State private var error: String?
    @FocusState private var focused: Bool

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 19) {
                    Image(systemName: page == .code ? "lock.shield" : sent ? "envelope.open" : "envelope")
                        .font(.system(size: 32, weight: .medium)).foregroundStyle(Color.ovateo)
                        .frame(width: 62, height: 62).background(Color.ovateo.opacity(0.12), in: Circle())
                    Text(LocalizedStringKey(sent ? "Schau in dein Postfach" : page.title)).font(.largeTitle.bold()).tracking(-1)
                    if page == .code {
                        Text("Gib den Code aus deiner Authenticator-App oder einen Wiederherstellungscode ein.")
                        TextField("Bestätigungscode", text: $value).textContentType(.oneTimeCode)
                            .keyboardType(.asciiCapable).field().focused($focused)
                    } else if sent || page == .paste {
                        if sent { Text("Öffne den Link in der E-Mail an \(address). Du kannst ihn auch hier einfügen.").privacySensitive() }
                        else { Text("Kopiere den Anmeldelink aus deiner Ovateo-E-Mail und füge ihn hier ein. Verwende nur einen selbst angeforderten Link.") }
                        TextField("Anmeldelink", text: $value).keyboardType(.URL).field().privacySensitive()
                        if sent {
                            Button("Andere E-Mail-Adresse verwenden") { sent = false; error = nil; value = "" }
                                .font(.subheadline)
                        }
                    } else {
                        Text(LocalizedStringKey(page == .register
                             ? "Erstelle dein Mitgliedskonto und folge deinen Lieblingscreators. Wir schicken dir einen persönlichen Bestätigungslink."
                             : "Wir schicken dir einen persönlichen Anmeldelink. Du brauchst kein Passwort."))
                        TextField("E-Mail-Adresse", text: $address).keyboardType(.emailAddress)
                            .textContentType(.emailAddress).field().focused($focused).privacySensitive()
                        if page == .register {
                            VStack(alignment: .leading, spacing: 4) {
                                Text("Mit der Registrierung akzeptierst du die Nutzungsbedingungen. Hier erfährst du auch, wie wir deine Daten verwenden.")
                                    .font(.footnote).foregroundStyle(.secondary)
                                ForEach(["nutzungsbedingungen", "datenschutz"], id: \.self) { name in
                                    NavigationLink {
                                        LegalView(name: name)
                                    } label: {
                                        HStack {
                                            Text(MemberInfo.values["pages"][name].name)
                                            Spacer()
                                            Image(systemName: "chevron.right").font(.caption.bold())
                                        }
                                        .font(.subheadline.weight(.medium)).frame(minHeight: 44).contentShape(Rectangle())
                                    }
                                }
                            }
                        }
                    }
                    if let error { Text(error).foregroundStyle(.red).font(.callout) }
                    Button(action: submit) {
                        ZStack {
                            Text(LocalizedStringKey(isEmail ? "Link senden" : "Anmeldung bestätigen"))
                                .frame(maxWidth: .infinity, minHeight: 35).opacity(working ? 0 : 1)
                            if working { ProgressView().tint(.white) }
                        }
                    }
                    .font(.headline).buttonStyle(.borderedProminent).buttonBorderShape(.capsule)
                    .disabled(working || (isEmail ? address : value).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }.padding(24)
            }
            .scrollDismissesKeyboard(.interactively)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() }.disabled(working) } }
            .onSubmit(submit)
        }
        .presentationDetents([.large])
        .interactiveDismissDisabled(working)
    }

    private var isEmail: Bool { !sent && (page == .email || page == .register) }
    private func submit() {
        guard !working else { return }
        error = nil
        focused = false
        working = true
        Task {
            defer { working = false }
            do {
                if isEmail {
                    address = address.trimmingCharacters(in: .whitespacesAndNewlines)
                    guard address.contains("@") && address.count <= 254 else { error = "Prüfe deine E-Mail-Adresse."; return }
                    _ = try await session.api.transport.authenticate(.requestEmail(address))
                    sent = true
                } else if page == .code {
                    let code = value.trimmingCharacters(in: .whitespacesAndNewlines)
                    let body = try JSONEncoder().encode(["code": code])
                    _ = try await session.api.data("/v1/auth/mfa/verify", method: .post, body: body)
                    await session.verify()
                    dismiss()
                } else {
                    guard let token = Routes.signInLink(value)?.fragment else {
                        error = "Füge den vollständigen Anmeldelink von ovateo.com ein."; return
                    }
                    try await session.finishSignIn(.email(token: token))
                    dismiss()
                }
            } catch { self.error = error.localizedDescription }
        }
    }
}

private extension View {
    func field() -> some View {
        textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.continue)
            .padding(16).overlay(RoundedRectangle(cornerRadius: 15).strokeBorder(Color.primary.opacity(0.18)))
    }
}
