import SwiftUI

/// Mirrors the web comparison in studio/plan.tsx. Rates are in basis points,
/// monthly prices and revenue thresholds in the currency's smallest unit.
enum MacPlanComparison {
    static func thresholds(_ rows: [Record]) -> [String: Record] {
        let plans = rows.compactMap(PlatformEstimate.Plan.init)
        guard plans.count > 1, rows.count == plans.count, Set(plans.map(\.currency)).count == 1 else { return [:] }
        func crossing(_ first: PlatformEstimate.Plan, _ second: PlatformEstimate.Plan) -> Int {
            let saving = first.rate - second.rate
            let additional = second.price - first.price
            guard saving > 0, additional >= 0, additional <= (Int.max - 10_000) / 10_000 else { return .max }
            return (additional * 10_000 + saving - 1) / saving
        }
        var amounts = [String: Record]()
        for index in plans.indices.dropFirst() {
            let current = plans[index]
            let lower = plans[..<index].map { crossing($0, current) }.max() ?? .max
            let upper = plans.dropFirst(index + 1).map { crossing(current, $0) }.min() ?? .max
            if lower < upper { amounts[current.id] = Record(["amount_minor": lower, "currency": current.currency]) }
        }
        return amounts
    }

    static func selectable(_ code: String, current: Record) -> Bool {
        if code == current["plan"].string {
            return current["cancel_at_period_end"].bool || current["pending_plan"].exists
        }
        if code == "standard" { return !current["cancel_at_period_end"].bool }
        return !current["payment_failed"].bool && code != current["pending_plan"].string
    }

    enum Return: Equatable { case waiting, canceled, active, different }
    static func outcome(_ status: Record, target: String) -> Return {
        guard let current = status["plan"].string.nonempty else { return .waiting }
        if current == target && !status["payment_failed"].bool { return .active }
        if current != "standard" { return .different }
        return status["payment_open"].bool ? .canceled : .waiting
    }
}

@MainActor struct MacPlanChange {
    static let path = "/creators/me/plan"
    let api: API
    let current: Record
    let offer: Record
    var code: String { offer["code"].string }

    func preview() async throws -> Record {
        guard !code.isEmpty, MacPlanComparison.selectable(code, current: current) else { throw APIError.rejected }
        if current["plan"].string == "standard" {
            return Record(["due_now": offer["monthly_price"].raw, "effective_at": Date.now.ISO8601Format()])
        }
        return try await api.record(Self.path + "/preview", .post, ["plan": code])
    }

    func confirm(_ reviewed: Record, key: String) async throws -> Record {
        let live = try await api.record(Self.path)
        for field in ["plan", "pending_plan", "payment_failed", "cancel_at_period_end", "current_period_end"] {
            guard NSDictionary(dictionary: [field: current[field].raw]).isEqual(to: [field: live[field].raw]) else {
                throw PaymentIssue.changed
            }
        }
        let plans = try await api.record("/plans")
        guard let target = plans.items.first(where: { $0["code"].string == code }),
              MacCheckout.sameMoney(target["monthly_price"], offer["monthly_price"]) else { throw PaymentIssue.changed }
        let refreshed = try await preview()
        guard MacCheckout.sameMoney(refreshed["due_now"], reviewed["due_now"]) else { throw PaymentIssue.changed }
        try Task.checkCancellation()
        return try await api.record(Self.path, .post, ["plan": code, "desktop": true], key: key)
    }
}

extension MacCheckout {
    static func sameMoney(_ first: Record, _ second: Record) -> Bool {
        guard let amount = first["amount_minor"].raw as? Int, amount >= 0,
              Market.currencies.contains(first["currency"].string) else { return false }
        return second["amount_minor"].raw as? Int == amount && first["currency"].string == second["currency"].string
    }
}

struct MacPlanFeatures: View {
    let offer: Record
    let threshold: Record?
    var body: some View {
        if offer["code"].string == "pro" { Label("Empfohlen", systemImage: "star.fill").foregroundStyle(Color.ovateo) }
        if let subscription = offer["fees"].array.first(where: { $0["item_kind"].string == "subscription" }) {
            LabeledContent("Mitgliedschaften", value: (Double(subscription["fee_bps"].number) / 10_000)
                .formatted(.percent.precision(.fractionLength(0...2))))
        }
        if let threshold {
            LabeledContent("Günstigster Tarif ab monatlichem Abo-Umsatz von", value: threshold.money)
                .foregroundStyle(Color.ovateo)
        }
        DisclosureGroup("Leistungen") {
            VStack(alignment: .leading, spacing: 7) {
                Label("Eigene Seite, Mitgliedschaften und Shop", systemImage: "storefront")
                Label("Unbegrenztes Abspielen für zahlende Fans", systemImage: "play.rectangle")
                if let tip = offer["fees"].array.first(where: { $0["item_kind"].string == "tip" }) {
                    LabeledContent("Trinkgeld", value: (Double(tip["fee_bps"].number) / 10_000)
                        .formatted(.percent.precision(.fractionLength(0...2))))
                }
                LabeledContent("Link-Seiten", value: offer["link_pages"].number.formatted())
                if offer["highlight_minutes_per_month"].number > 0 {
                    LabeledContent("Highlight-Minuten pro Monat", value: offer["highlight_minutes_per_month"].number.formatted())
                }
                if offer["code"].string != "standard" { Label("Varianten", systemImage: "square.stack.3d.up") }
                if ["premium", "business"].contains(offer["code"].string) {
                    Label("Mehrere Lagerorte", systemImage: "shippingbox")
                }
                if offer["can_hide_badge"].bool { Label("Ovateo-Hinweis ausblenden", systemImage: "eye.slash") }
                if offer["team_roles"].bool { Label("Teamrollen", systemImage: "person.2") }
                if offer["public_api"].bool { Label("API-Zugriff", systemImage: "chevron.left.forwardslash.chevron.right") }
                if offer["priority_video"].bool { Label("Bevorzugte Videoverarbeitung", systemImage: "video") }
                if offer["own_email_brand"].bool { Label("E-Mails im eigenen Design", systemImage: "envelope") }
            }.padding(.vertical, 6)
        }
    }
}
