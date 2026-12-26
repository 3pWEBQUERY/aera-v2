import SwiftUI
import PhotosUI
import AuthenticationServices

struct AccountView: View {
    let section: String
    @Environment(Session.self) private var session
    var body: some View {
        switch section {
        case "profil", "darstellung":
            MemberList("/me") { value, _, _ in ProfileForm(data: value, appearance: section == "darstellung") }
        case "benachrichtigungen": NotificationSettings()
        case "sicherheit": AccountSecurity()
        case "geraete":
            MemberList("/me/sessions") { _, devices, reload in
                Records(devices) { item in
                    Section {
                        MemberRow(title: item["current"].bool ? "Dieses Gerät" : item["ip"].string,
                                  subtitle: item["user_agent"].string, detail: item["last_seen_at"].date, icon: "desktopcomputer")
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
        case "zahlungsarten": PaymentMethods()
        case "datenschutz": PrivacyView()
        default:
            List {
                ForEach(MemberLink.settings) { row in
                    NavigationLink {
                        AccountView(section: String(row.path.split(separator: "/").last ?? "")).navigationTitle(row.name)
                    } label: { Label(row.name, systemImage: row.icon) }
                }
            }
        }
    }
}

struct ProfileForm: View {
    let data: Record
    let appearance: Bool
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var name: String
    @State private var locale: String
    @State private var theme: String
    @State private var country: String
    @State private var zone: String
    @State private var birthday: String
    @State private var photo: PhotosPickerItem?
    @State private var clear = false
    init(data: Record, appearance: Bool) {
        self.data = data; self.appearance = appearance
        _name = State(initialValue: data["display_name"].string)
        _locale = State(initialValue: data["locale"].string)
        _theme = State(initialValue: data["color_mode"].string)
        _country = State(initialValue: data["country"].string)
        _zone = State(initialValue: data["time_zone"].string)
        _birthday = State(initialValue: String(data["birth_date"].string.prefix(10)))
    }
    var body: some View {
        if appearance {
            Section("Darstellung") {
                Picker("Farbschema", selection: $theme) {
                    Text("System").tag("auto"); Text("Hell").tag("light"); Text("Dunkel").tag("dark")
                }.pickerStyle(.segmented)
                Picker("Inhaltssprache", selection: $locale) {
                    ForEach(["de","en","fr","it","es","pt","nl"], id: \.self) { id in
                        Text(Locale(identifier: "de_CH").localizedString(forLanguageCode: id) ?? id).tag(id)
                    }
                }
            }
        } else {
            Section("Profilbild") {
                PhotosPicker(selection: $photo, matching: .images) {
                    Label(photo == nil ? "Foto auswählen" : "Neues Foto ausgewählt", systemImage: "photo")
                }.onChange(of: photo) { _, _ in if photo != nil { clear = false } }
                if data["avatar"].exists { Button(clear ? "Entfernen rückgängig machen" : "Foto entfernen") { clear.toggle(); photo = nil } }
            }
            Section("Persönliche Angaben") {
                Text(data["email"].string).foregroundStyle(.secondary).privacySensitive()
                TextField("Anzeigename", text: $name).textContentType(.name)
                TextField("Geburtsdatum (JJJJ-MM-TT)", text: $birthday).keyboardType(.numbersAndPunctuation)
                Picker("Land", selection: $country) {
                    Text("Nicht angegeben").tag("")
                    ForEach(Locale.Region.isoRegions.map(\.identifier).filter { $0.count == 2 }.sorted(), id: \.self) { id in
                        Text(Locale(identifier: "de_CH").localizedString(forRegionCode: id) ?? id).tag(id)
                    }
                }
                Picker("Zeitzone", selection: $zone) {
                    ForEach(TimeZone.knownTimeZoneIdentifiers, id: \.self) { Text($0).tag($0) }
                }
            }
        }
        ActionButton("Änderungen speichern", system: "checkmark") {
            var fields: [String: Any] = [:]
            if appearance { fields = ["color_mode": theme, "locale": locale] }
            else {
                if !name.isEmpty { fields["display_name"] = name }
                if !zone.isEmpty { fields["time_zone"] = zone }
                if !country.isEmpty { fields["country"] = country }
                if !birthday.isEmpty && birthday != data["birth_date"].string { fields["birth_date"] = birthday }
                if let photo { fields["avatar_media_id"] = try await session.api.uploadPhoto(photo) }
                if clear { fields["avatar_media_id"] = NSNull() }
            }
            _ = try await session.api.record("/me", .patch, fields)
            await session.verify(); dismiss()
        }
    }
}

extension API {
    func uploadPhoto(_ item: PhotosPickerItem) async throws -> String {
        guard let bytes = try await item.loadTransferable(type: Data.self), let image = UIImage(data: bytes) else { throw APIError.unexpected }
        let ratio = min(1, 1200 / max(image.size.width, image.size.height))
        let size = CGSize(width: image.size.width * ratio, height: image.size.height * ratio)
        let format = UIGraphicsImageRendererFormat(); format.scale = 1
        let jpeg = UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.84) { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
        let upload = try await record("/media", .post, ["kind": "image", "purpose": "avatar", "file_name": "Profil.jpg",
                                                      "mime_type": "image/jpeg", "size_bytes": jpeg.count])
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
            ActionButton("Export anfordern", confirm: "Eine Kopie deiner persönlichen Daten erstellen?") {
                _ = try await session.api.record("/exports", .post, ["kind": "personal_data"])
                await reload()
            }
            Records(rows.filter { $0["kind"].string == "personal_data" }) { item in
                MemberRow(title: item["created_at"].date, subtitle: item.status)
                if item["status"].string == "ready" {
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
    var body: some View {
        MemberList("/me/passkeys") { _, entries, reload in
            Section("Passkeys") {
                Records(entries) { key in
                    MemberRow(title: key.name, subtitle: key["last_used_at"].date)
                    ActionButton("Passkey löschen", confirm: "Diesen Passkey aus dem Konto entfernen?", destructive: true) {
                        _ = try await session.api.record("/me/passkeys/" + key.id.segment, .delete); await reload()
                    }
                }
                ActionButton("Passkey hinzufügen", system: "person.badge.key") {
                    try await registrar.create(session.api)
                    await reload()
                }
            }
            Section("Authenticator-App") {
                if let setup {
                    if let url = URL(string: setup["otpauth_url"].string), url.scheme == "otpauth" {
                        Link("In Authenticator-App einrichten", destination: url)
                        if let key = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "secret" })?.value {
                            Text(key).font(.body.monospaced()).textSelection(.enabled).privacySensitive()
                        }
                    }
                    Text("Bewahre deine Wiederherstellungscodes sicher auf. Sie werden nur einmal angezeigt.")
                    Text(setup["recovery_codes"].array.map(\.string).joined(separator: "\n")).font(.body.monospaced()).textSelection(.enabled).privacySensitive()
                    TextField("Bestätigungscode", text: $code).textContentType(.oneTimeCode).keyboardType(.numberPad)
                    ActionButton("Einrichtung bestätigen") {
                        _ = try await session.api.record("/me/mfa/confirm", .post, ["code": code])
                        self.setup = nil; code = ""; await session.verify()
                    }
                } else if session.member?.mfaMethods?.contains("totp") == true {
                    Label("Aktiv", systemImage: "checkmark.seal")
                } else {
                    ActionButton("Zweiten Faktor einrichten") { setup = try await session.api.record("/me/mfa", .post) }
                }
            }
        }
    }
}

@MainActor final class PasskeyRegistrar: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    private var controller: ASAuthorizationController?
    private var window: UIWindow?
    private var completion: CheckedContinuation<ASAuthorizationPlatformPublicKeyCredentialRegistration, Error>?
    func create(_ api: API) async throws {
        let data = try await api.record("/me/passkeys/challenge", .post)
        let key = data["public_key"]
        guard completion == nil, key["rp"]["id"].string == Routes.host,
              let bytes = Data(base64URL: key["challenge"].string),
              let user = Data(base64URL: key["user"]["id"].string),
              let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first(where: { $0.activationState == .foregroundActive }),
              let active = scene.keyWindow else { throw APIError.unexpected }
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
        _ = try await api.record("/me/passkeys", .post, ["challenge_id": data["challenge_id"].string, "credential": payload, "label": "Ovateo iOS"])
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
