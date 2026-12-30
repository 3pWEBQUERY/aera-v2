import SwiftUI
import AuthenticationServices

struct AccountView: View {
    let section: String
    #if os(macOS)
    var initialCurrency: String? = nil
    #endif
    @Environment(Session.self) private var session
    var body: some View {
        #if os(macOS)
        if let item = MemberLink.desktopSettings.first(where: { $0.path == "/konto/" + section }) {
            MemberSubpage(item: item, destinations: MemberLink.desktopSettings) { content }
        } else {
            MemberDirectory(settingsOnly: true)
        }
        #else
        content
        #endif
    }
    @ViewBuilder private var content: some View {
        switch section {
        case "profil", "darstellung":
            PreferenceScreen(appearance: section == "darstellung")
        case "benachrichtigungen": NotificationSettings()
        case "sicherheit": AccountSecurity()
        case "geraete":
            MemberList("/me/sessions") { _, devices, reload in
                PersonalRecords(devices) { item in
                    Section {
                        SessionRow(item:item)
                        if item["current"].bool {
                            ActionButton("Abmelden", confirm: "Auf diesem Gerät abmelden?", destructive: true) { await session.logout() }
                        } else {
                            ActionButton("Sitzung beenden", confirm: "Dieses Gerät abmelden?", destructive: true) {
                                _ = try await session.api.record("/me/sessions/" + item.id.segment, .delete)
                                await reload()
                            }
                        }
                    }
                }
            }
        #if os(macOS)
        case "zahlungsarten": PaymentMethods(initialCurrency: initialCurrency)
        case "seite":
            if session.member?.team == nil { CreatorSetup() }
            else { TeamSwitcher() }
        #else
        case "zahlungsarten": PaymentMethods()
        #endif
        case "datenschutz": PrivacyView()
        default:
            List {
                ForEach(MemberLink.settings) { item in AccountLink(item:item) }
            }
        }
    }
}

#if os(iOS)
typealias PersonalRecords<Content: View> = Records<Content>
#endif

private struct SessionRow: View {
    let item: Record
    var body: some View {
        let ua = item["user_agent"].string
        let kind = ["OvateoMac", "Ovateo", "iPhone", "iPad", "Android", "Windows", "Macintosh", "Linux"].first(where:ua.contains)
        let title = kind == "OvateoMac" ? "Ovateo für Mac" : kind == "Ovateo" ? "Ovateo für iOS" : kind == "Macintosh" ? "Mac" : kind ?? "Browser"
        let symbol = ["Ovateo":"iphone","iPhone":"iphone","iPad":"ipad","Android":"smartphone"][kind ?? ""] ?? "desktopcomputer"
        VStack(alignment:.leading,spacing:8) {
            MemberRow(title:item["current"].bool ? "Dieses Gerät" : title, subtitle: item["current"].bool ? title : item["last_seen_at"].date,
                      icon:symbol)
            DisclosureGroup("Details") {
                LabeledContent("Angemeldet",value:item["created_at"].date)
                LabeledContent("Zuletzt aktiv",value:item["last_seen_at"].date)
                if let ip = item["ip"].string.nonempty { LabeledContent("IP-Adresse",value:ip).privacySensitive() }
                if !ua.isEmpty { Text(ua).font(.caption).foregroundStyle(.secondary).textSelection(.enabled) }
            }.font(.subheadline)
        }
    }
}

extension API {
    func uploadPhoto(_ image: UIImage, commentPostID: String? = nil, forPost: Bool = false, forWebsite: Bool = false, forumID: String? = nil) async throws -> String {
        let ratio = min(1, 1200 / max(image.size.width, image.size.height))
        let size = CGSize(width: image.size.width * ratio, height: image.size.height * ratio)
        #if os(macOS)
        let jpeg = try image.compressedJPEG(size: size)
        #else
        let format = UIGraphicsImageRendererFormat(); format.scale = 1
        let jpeg = UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.84) { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
        #endif
        var fields: [String: Any] = ["kind": "image", "purpose": "avatar", "file_name": "Profil.jpg",
                                    "mime_type": "image/jpeg", "size_bytes": jpeg.count]
        if forPost {
            fields["purpose"] = "content"
            fields["file_name"] = "Beitrag.jpg"
        }
        if forWebsite {
            fields["purpose"] = "public_image"
            fields["file_name"] = "Website.jpg"
        }
        if let forumID {
            fields["forum_id"] = forumID
            fields["purpose"] = "community"
            fields["file_name"] = "Club.jpg"
        }
        if let commentPostID {
            fields["post_id"] = commentPostID
            fields["purpose"] = "community"
            fields["file_name"] = "Kommentar.jpg"
        }
        let upload = try await record("/media", .post, fields)
        guard let url = URL(string: upload["upload_url"].string), Routes.secure(url), upload["method"].string == "PUT" else { throw APIError.rejected }
        var request = URLRequest(url: url)
        request.httpMethod = "PUT"
        request.allHTTPHeaderFields = upload["headers"].raw as? [String: String]
        let result = try await URLSession(configuration: .ephemeral).upload(for: request, from: jpeg)
        guard let http = result.1 as? HTTPURLResponse, (200..<300).contains(http.statusCode) else { throw APIError.unexpected }
        let id = upload["media_id"].string
        let route = "/media/" + id.segment
        var file = try await record(route + "/complete", .post)
        for _ in 0..<20 {
            if file["status"].string == "ready" { return id }
            if ["failed","blocked"].contains(file["status"].string) { throw APIError.rejected }
            try await Task.sleep(for: .seconds(1))
            file = try await record(route)
        }
        throw APIError.unexpected
    }
}

struct PrivacyView: View {
    @Environment(Session.self) private var session
    var body: some View {
        MemberList("/me/deletion") { info, _, reload in
            Section {
                ConsentToggle()
                NavigationLink("Datenschutzerklärung") { LegalView(name: "datenschutz") }
                NavigationLink("Meine Daten exportieren") { ExportsView() }
            }
            #if os(macOS)
            if let id = session.member?.id { StatisticPreference(user: id) }
            #endif
            Section("Kontolöschung") {
                if info["request"].exists {
                    Text("Geplante Löschung am " + info["request"]["execute_at"].date)
                    if !info["request"]["by_staff"].bool {
                        ActionButton("Löschung zurückziehen", confirm: "Konto behalten?") {
                            _ = try await session.api.record("/me/deletion", .delete)
                            await reload()
                        }
                    }
                } else if info["blocked_by"].exists {
                    Text("Beende zuerst deine laufenden Abonnements oder deinen Tarif.")
                } else {
                    Text("Die Löschung betrifft das gesamte Ovateo-Konto mit allen zugehörigen Inhalten.")
                    ActionButton("Kontolöschung beantragen", confirm: "Das gesamte Konto zur Löschung vormerken?", destructive: true) {
                        _ = try await session.api.record("/me/deletion", .post)
                        await reload()
                    }
                }
            }
        }
    }
}
private struct ConsentToggle: View {
    @Environment(Session.self) private var session
    @State private var value: Bool?
    @State private var busy = false
    @State private var issue: String?
    var body: some View {
        Toggle("Nutzungsanalyse zulassen", isOn: Binding(get: { value ?? false }, set: { next in
            busy = true
            Task {
                defer { busy = false }
                do {
                    _ = try await session.api.record("/privacy-consent", .put, ["analytics": next, "policy_version": MemberInfo.values["version"].string])
                    value = next
                } catch { issue = error.localizedDescription }
            }
        })).disabled(busy || value == nil)
            .task {
                do { value = try await session.api.record("/me")["analytics_consent"].bool }
                catch { issue = error.localizedDescription }
            }.problem($issue)
    }
}
private struct ExportsView: View {
    @Environment(Session.self) private var session
    var body: some View {
        MemberList("/exports?kind=personal_data") { _, rows, reload in
            let running = rows.contains { ["running","queued"].contains($0["status"].string) }
            ActionButton("Export anfordern", confirm: "Eine Kopie deiner persönlichen Daten erstellen?") {
                _ = try await session.api.record("/exports", .post, ["kind": "personal_data"])
                await reload()
            }.disabled(running)
            if running {
                ProgressView("Export wird erstellt").task {
                    while !Task.isCancelled {
                        do { try await Task.sleep(for:.seconds(5)) } catch { return }
                        await reload()
                    }
                }
            }
            Records(rows.filter { $0["kind"].string == "personal_data" }) { item in
                MemberRow(title: item["created_at"].date, subtitle: item.status,
                          detail: item["expires_at"].exists ? "Verfügbar bis " + item["expires_at"].date : "",icon:"archivebox")
                if item["status"].string == "ready", (item["expires_at"].string.apiDate ?? .distantFuture) > Date() {
                    FileButton(path: "/exports/" + item.id.segment + "/download", title: "Ovateo.zip", linked: true)
                }
            }
        }.navigationTitle("Datenexport")
    }
}

struct AccountSecurity: View {
    @Environment(Session.self) private var session
    @State private var setup: Record?
    @State private var code = ""
    @State private var registrar = PasskeyRegistrar()
    private func addPasskey(_ reload: @escaping () async -> Void) -> some View {
        ActionButton("Passkey hinzufügen", system: "person.badge.key") {
            try await registrar.create(session.api)
            await reload()
            await session.verify()
        }
    }
    var body: some View {
        MemberList("/me/passkeys") { _, entries, reload in
            Section {
                let methods = session.member?.mfaMethods ?? []
                let enabled = !methods.isEmpty || !entries.isEmpty
                Label(enabled ? "Zusätzlicher Schutz aktiv" : "Zusätzlicher Schutz aus",
                      systemImage:enabled ? "checkmark.shield.fill" : "shield")
                    .foregroundStyle(enabled ? Color.green : .primary)
                Text("Ein Passkey nutzt Face ID, Touch ID oder den Gerätecode. Eine Authenticator-App erzeugt Bestätigungscodes.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            Section("Passkeys") {
                if entries.isEmpty { Text("Kein Passkey hinterlegt").foregroundStyle(.secondary) }
                Records(entries) { key in
                    MemberRow(title: key.name.nonempty ?? "Passkey", subtitle: "Erstellt " + key["created_at"].date, detail: key["last_used_at"].exists ? "Zuletzt verwendet " + key["last_used_at"].date : "",icon:"key.fill")
                    ActionButton("Passkey löschen", confirm: "Diesen Passkey aus dem Konto entfernen?", destructive: true) {
                        _ = try await session.api.record("/me/passkeys/" + key.id.segment, .delete); await reload(); await session.verify()
                    }
                }
                #if os(macOS)
                if !MacCapabilities.passkeys {
                    Text("Für neue Passkeys braucht die Mac-App die Freigabe für ovateo.com. Du kannst hier eine Authenticator-App einrichten.")
                        .foregroundStyle(.secondary)
                } else { addPasskey(reload) }
                #else
                addPasskey(reload)
                #endif
            }
            Section("Authenticator-App") {
                if let setup {
                    #if os(macOS)
                    MacAuthenticatorSetup(setup: setup)
                    #else
                    if let url = URL(string: setup["otpauth_url"].string), url.scheme == "otpauth" {
                        Link("In Authenticator-App einrichten", destination: url)
                        if let key = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "secret" })?.value {
                            Text(key).font(.body.monospaced()).textSelection(.enabled).privacySensitive()
                        }
                    }
                    Text("Bewahre deine Wiederherstellungscodes sicher auf. Sie werden nur einmal angezeigt.")
                    Text(setup["recovery_codes"].array.map(\.string).joined(separator: "\n")).font(.body.monospaced()).textSelection(.enabled).privacySensitive()
                    #endif
                    TextField("Bestätigungscode", text: $code).textContentType(.oneTimeCode).keyboardType(.numberPad)
                    ActionButton("Einrichtung bestätigen") {
                        _ = try await session.api.record("/me/mfa/confirm", .post, ["code": code])
                        self.setup = nil; code = ""; await session.verify()
                    }.disabled(code.count != 6 || !code.allSatisfy(\.isNumber))
                    Button("Einrichtung abbrechen",role:.cancel) { self.setup = nil; code = "" }
                } else if session.member?.mfaMethods?.contains("totp") == true {
                    Label("Aktiv", systemImage: "checkmark.seal")
                    #if os(macOS)
                    ActionButton("Authenticator-App wechseln", confirm: "Nach der Bestätigung ersetzt das neue Gerät den bisherigen Authenticator.") {
                        setup = try await session.api.record("/me/mfa", .post)
                    }
                    #endif
                } else {
                    ActionButton("Zweiten Faktor einrichten") { setup = try await session.api.record("/me/mfa", .post) }
                }
            }
        }
    }
}

@MainActor final class PasskeyRegistrar: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    private var controller: ASAuthorizationController?
    private var window: ASPresentationAnchor?
    private var completion: CheckedContinuation<ASAuthorizationPlatformPublicKeyCredentialRegistration, Error>?
    func create(_ api: API) async throws {
        let data = try await api.record("/me/passkeys/challenge", .post)
        let key = data["public_key"]
        guard completion == nil, key["rp"]["id"].string == Routes.host,
              let bytes = Data(base64URL: key["challenge"].string),
              let user = Data(base64URL: key["user"]["id"].string),
              let active = authenticationWindow else { throw APIError.unexpected }
        let request = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: Routes.host)
            .createCredentialRegistrationRequest(challenge: bytes, name: key["user"]["name"].string, userID: user)
        request.userVerificationPreference = .required
        let controller = ASAuthorizationController(authorizationRequests: [request])
        controller.delegate = self
        controller.presentationContextProvider = self
        self.controller = controller
        window = active
        defer { self.controller = nil; window = nil; completion = nil }
        let credential: ASAuthorizationPlatformPublicKeyCredentialRegistration
        do {
            credential = try await withCheckedThrowingContinuation { callback in
                completion = callback
                controller.performRequests()
            }
        } catch let error as ASAuthorizationError where error.code == .canceled { return }
        guard let attestation = credential.rawAttestationObject else { throw APIError.rejected }
        let id = credential.credentialID.base64URL
        let payload: [String: Any] = ["type": "public-key", "id": id, "rawId": id, "clientExtensionResults": [:],
            "response": ["clientDataJSON": credential.rawClientDataJSON.base64URL, "attestationObject": attestation.base64URL]]
        _ = try await api.record("/me/passkeys", .post, ["challenge_id": data["challenge_id"].string, "credential": payload, "label": Bundle.main.bundleIdentifier == "com.ovateo.mac" ? "Ovateo Mac" : "Ovateo iOS"])
    }
    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        window ?? ASPresentationAnchor()
    }
    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard self.controller === controller else { return }
        if let value = authorization.credential as? ASAuthorizationPlatformPublicKeyCredentialRegistration {
            completion?.resume(returning: value)
        } else { completion?.resume(throwing: APIError.unexpected) }
        completion = nil
    }
    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        guard self.controller === controller else { return }
        completion?.resume(throwing: error); completion = nil
    }
}
