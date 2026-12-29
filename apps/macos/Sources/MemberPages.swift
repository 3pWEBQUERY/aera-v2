import SwiftUI

struct GuardianReturn: View {
    var body: some View {
        ContentUnavailableView {
            Label("Identitätsprüfung", systemImage: "person.text.rectangle")
        } description: {
            Text("Stripe übermittelt das Ergebnis separat. Öffne für den aktuellen Status den ursprünglichen Einwilligungslink.")
        }
    }
}

struct MacMessageOptions {
    let contact: Record
    var free: Bool { contact["can_write_free"].bool }
    var paid: Bool { contact["paid_messages_enabled"].bool && !contact["prices"].array.isEmpty }
    var follow: Bool { !free && !paid && contact["needs"].string == "follow" }
    var attach: Bool { contact["can_attach"].bool }
    static func checkout(_ token: String?) -> String? {
        guard let token, token.range(of: #"^[A-Za-z0-9_-]{1,200}$"#, options: .regularExpression) != nil else { return nil }
        return "/checkout/" + token + "?returned=true"
    }
}

struct MacMessagePayment: View {
    let contact: Record
    let creator: Record
    let seal: String?
    @Binding var chosen: Bool
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if contact["can_write_free"].bool {
                Toggle("Kostenpflichtige Nachricht", isOn: $chosen).toggleStyle(.checkbox)
            }
            if chosen || !contact["can_write_free"].bool {
                LabeledContent("Antwortfrist in Tagen", value: String(contact["reply_deadline_days"].number))
                    .foregroundStyle(.secondary)
                HStack {
                    ForEach(Array(contact["prices"].array.enumerated()), id: \.offset) { _, price in
                        if let seal {
                            CheckoutLink(creatorID: creator.id, kind: "paid_message", item: creator, price: price,
                                         extra: ["seal": seal])
                        } else { Text(price.priceLabel).bold() }
                    }
                }
            }
        }
    }
}

struct MacMessageReturn: View {
    let token: String?
    let refresh: () async -> Void
    @Environment(Session.self) private var session
    @State private var status = ""
    @State private var retry = 0
    var body: some View {
        if let path = MacMessageOptions.checkout(token) {
            HStack {
                switch status {
                case "paid": Label("Zahlung bestätigt", systemImage: "checkmark.circle")
                case "pending": Button("Status prüfen") { retry += 1 }
                case "failed": Label("Zahlung nicht abgeschlossen", systemImage: "exclamationmark.circle")
                default: ProgressView().controlSize(.small)
                }
            }.task(id: retry) {
                status = ""
                for _ in 0..<10 {
                    guard !Task.isCancelled else { return }
                    if let result = try? await session.api.record(path),
                       !result["status"].string.isEmpty, result["status"].string != "processing" {
                        status = result["status"].string == "paid" ? "paid" : "failed"
                        if result["has_access"].bool { await refresh() }
                        return
                    }
                    do { try await Task.sleep(for: .seconds(2)) } catch { return }
                }
                status = "pending"
            }
        }
    }
}
