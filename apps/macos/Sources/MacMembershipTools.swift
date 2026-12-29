import SwiftUI

struct MembershipOptions {
    let item: Record

    private var active: Bool {
        item["status"].string == "active" && !item["cancel_at_period_end"].bool
    }

    var undo: [String: String]? {
        guard active, item["pending_price"].exists, !item["tier"].id.isEmpty, !item["price"].id.isEmpty else { return nil }
        return ["tier_id": item["tier"].id, "price_id": item["price"].id]
    }

    var annual: [String: String]? {
        guard active, !item["pending_price"].exists, !item["tier"].id.isEmpty,
              let price = item["annual_offer"]["price_id"].string.nonempty else { return nil }
        return ["tier_id": item["tier"].id, "price_id": price]
    }

    var discounted: Record? {
        let price = item["price"]
        let percent = item["discount"]["percent_off"].number
        guard (1...100).contains(percent), !item["cancel_at_period_end"].bool,
              let amount = Int64(exactly: price["amount_minor"].number), (0...Int64.max / 101).contains(amount) else { return nil }
        var reduced = price.object
        reduced["amount_minor"] = Int(amount - (amount * Int64(percent) + 50) / 100)
        return Record(reduced)
    }
}

struct MacMembershipTools: View {
    let item: Record
    let path: String
    let reload: () async -> Void
    @Environment(Session.self) private var session
    @State private var preview: Record?
    @State private var requestKey = UUID().uuidString

    private var options: MembershipOptions { MembershipOptions(item: item) }

    var body: some View {
        if !item["badges"].array.isEmpty {
            ForEach(item["badges"].array.map(\.string), id: \.self) { name in
                Label(name, systemImage: "rosette")
            }
        }
        if let end = item["trial_ends_at"].date.nonempty { LabeledContent("Probezeit bis", value: end) }
        if let end = item["grace_ends_at"].date.nonempty { LabeledContent("Zahlungsfrist", value: end) }
        if let reduced = options.discounted {
            Section("Rabatt") {
                LabeledContent("Preis", value: reduced.priceLabel)
                LabeledContent("Rabatt", value: "\(item["discount"]["percent_off"].number) %")
                if let end = item["discount"]["ends_at"].date.nonempty { LabeledContent("Bis", value: end) }
            }
        }
        if let body = options.undo {
            Section("Geplanter Wechsel") {
                LabeledContent("Preis", value: item["pending_price"].priceLabel)
                ActionButton("Wechsel zurücknehmen", confirm: "Die aktuelle Mitgliedschaft unverändert fortsetzen?") {
                    try await change(body)
                }
            }
        }
        if let body = options.annual {
            Section("Jahresmitgliedschaft") {
                LabeledContent("Ersparnis pro Jahr", value: item["annual_offer"]["saving"].money)
                ActionButton("Jahrespreis prüfen") {
                    preview = try await session.api.record(path + "/change-preview", .post, body)
                }
                if let preview, let amount = preview["new_amount"].money.nonempty {
                    LabeledContent("Pro Jahr", value: amount)
                    LabeledContent("Jetzt fällig", value: preview["due_now"].money)
                    LabeledContent("Ab", value: preview["effective_at"].date)
                    ActionButton("Kostenpflichtig wechseln", confirm: "Zur angezeigten Jahresmitgliedschaft wechseln?") {
                        try await change(body)
                    }
                }
            }
        }
        if !item["cancel_at_period_end"].bool && ["active", "paused", "past_due", "trialing"].contains(item["status"].string) {
            Section("Zahlungsart") {
                if item["payment_method"].exists { Text(item["payment_method"].paymentLabel) }
                NavigationLink("Zahlungsarten") { PaymentMethods(initialCurrency: item["price"]["currency"].string) }
            }
        }
    }

    private func change(_ body: [String: String]) async throws {
        if let preview, options.annual == body {
            try await MacMembershipChange(api: session.api, path: path, choice: body).confirm(preview, key: requestKey)
        } else {
            guard options.undo == body else { throw APIError.rejected }
            _ = try await session.api.record(path + "/change", .post, body, key: requestKey)
        }
        preview = nil
        requestKey = UUID().uuidString
        await reload()
    }
}

@MainActor struct MacMembershipChange {
    let api: API
    let path: String
    let choice: [String: String]

    func preview() async throws -> Record {
        guard choice["tier_id"]?.nonempty != nil, choice["price_id"]?.nonempty != nil else { throw APIError.rejected }
        return try await api.record(path + "/change-preview", .post, choice)
    }

    /// A preview may expire while a confirmation dialog is visible. Re-check amounts and
    /// whether this is an immediate charge or a scheduled change before committing.
    func confirm(_ reviewed: Record, key: String) async throws {
        let current = try await preview()
        guard MacCheckout.sameMoney(current["due_now"], reviewed["due_now"]),
              MacCheckout.sameMoney(current["new_amount"], reviewed["new_amount"]),
              current["due_now"]["amount_minor"].number > 0 ||
                current["effective_at"].string == reviewed["effective_at"].string else { throw PaymentIssue.changed }
        try Task.checkCancellation()
        _ = try await api.record(path + "/change", .post, choice, key: key)
    }
}

/// A successful retry request is not a receipt. The invoice is settled asynchronously.
struct MacOverduePayment: View {
    let path: String
    let reload: () async -> Void
    @Environment(Session.self) private var session
    @State private var waiting = false
    @State private var delay = false
    @State private var key = UUID().uuidString

    var body: some View {
        ActionButton("Zahlung wiederholen", confirm: "Offene Zahlung erneut anfordern?") {
            _ = try await session.api.record(path + "/retry-payment", .post, key: key)
            key = UUID().uuidString
            delay = false
            waiting = true
        }.disabled(waiting)
        if waiting {
            ProgressView().controlSize(.small)
                .task {
                    for pause in [1, 2, 3, 6, 8] {
                        do { try await Task.sleep(for: .seconds(pause)) } catch { return }
                        await reload()
                        if Task.isCancelled { return }
                    }
                    delay = true
                    waiting = false
                }
        } else if delay {
            Text("Die Bestätigung steht noch aus. Prüfe den Status später erneut.")
            Button("Status prüfen") { Task { await reload() } }
        }
    }
}
